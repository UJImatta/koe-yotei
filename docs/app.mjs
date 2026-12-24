import {
  ERRORS, SETUP_REASONS, describeDay, describeWhen, firstState, formatElapsed, formatRegistration, isEvent,
  parseRegistration, parseReply, pushLevel, quietRing, ringPath, statusOf, todayInJapan, transition,
} from './logic.mjs';
import { record } from './recorder.mjs';

const TIMEOUT_MS = 90_000;
const KEEP = 20;
const REGISTRATION = 'koe-yotei.registration';
const ADDED = 'koe-yotei.added';

const $ = (id) => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)');

// ---- What this device remembers ----

function readAdded() {
  try {
    const saved = JSON.parse(localStorage.getItem(ADDED));
    return Array.isArray(saved) ? saved.filter(isEvent) : [];
  } catch {
    return [];
  }
}

// Both read the saved list again first, so a second open tab does not lose its events.
function remember(events) {
  const ids = new Set(events.map((event) => event.id));
  const kept = [...events, ...readAdded().filter((event) => !ids.has(event.id))].slice(0, KEEP);
  localStorage.setItem(ADDED, JSON.stringify(kept));
}

function forget(id) {
  localStorage.setItem(ADDED, JSON.stringify(readAdded().filter((event) => event.id !== id)));
}

let registration = parseRegistration(localStorage.getItem(REGISTRATION) ?? '');

function register(next) {
  registration = next;
  localStorage.setItem(REGISTRATION, formatRegistration(next));
  dispatch({ type: 'REGISTERED' });
}

// ---- Apps Script ----

async function call(payload) {
  try {
    const response = await fetch(`https://script.google.com/macros/s/${registration.deploymentId}/exec`, {
      method: 'POST',
      // Any other type triggers a preflight, which Apps Script cannot answer.
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ key: registration.key, ...payload }),
      redirect: 'follow',
      referrerPolicy: 'no-referrer',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return parseReply(payload.action, await response.json());
  } catch (error) {
    const codes = { TimeoutError: 'timeout', AbortError: 'timeout', SyntaxError: 'unexpected' };
    return { ok: false, error: codes[error.name] ?? 'network' };
  }
}

const newRequest = (content) => ({ requestId: crypto.randomUUID().replaceAll('-', ''), ...content });

// ---- State ----

let state = firstState(registration !== null);
let session = null;
let levels = quietRing();

const ENTER = { recording: listen, sending: add };

function dispatch(event) {
  const previous = state;
  state = transition(state, event);
  if (state === previous) return;
  render(previous);
  if (state.name !== previous.name) ENTER[state.name]?.();
}

async function listen() {
  levels = quietRing();
  drawRing();
  session = record({
    onListening: () => dispatch({ type: 'LISTENING' }),
    onClosing: () => dispatch({ type: 'CLOSING' }),
    onLevel(level, elapsedMs) {
      levels = pushLevel(levels, level);
      drawRing();
      $('elapsed').textContent = formatElapsed(elapsedMs);
    },
  });
  const outcome = await session.result;
  session = null;
  dispatch({
    speech: () => ({ type: 'SEND', request: newRequest({ audio: outcome.audio }) }),
    silent: () => ({ type: 'FAILED', code: 'silent' }),
    cancelled: () => ({ type: 'CANCELLED' }),
    failed: () => ({ type: 'FAILED', code: outcome.code }),
  }[outcome.kind]());
}

async function add() {
  const reply = await call({ action: 'add', ...state.request });
  if (!reply.ok) return dispatch({ type: 'FAILED', code: reply.error });
  for (const event of [...reply.events].reverse()) addCard(event);
  if (state.request.text) $('text').value = '';
  dispatch({ type: 'ADDED', transcript: reply.transcript, events: reply.events });
  remember(reply.events);
}

// ---- Events on screen ----

/** Newest first. */
let cards = [];

function fillLeaf(leaf, stamp) {
  const { month, date, weekday, ink } = describeDay(stamp);
  leaf.dataset.ink = ink;
  leaf.replaceChildren($('leaf-template').content.cloneNode(true));
  leaf.querySelector('.month').textContent = month;
  leaf.querySelector('.date').textContent = date;
  leaf.querySelector('.weekday').textContent = weekday;
}

/** Lets a line break only after a space or 〜, never inside `1月3日(日)`. */
const unbroken = (text) => text.match(/[^〜 ]+〜?| /g).map((part) => {
  if (part === ' ') return part;
  const span = document.createElement('span');
  span.textContent = part;
  return span;
});

function addCard(event) {
  const node = $('event-template').content.firstElementChild.cloneNode(true);
  fillLeaf(node.querySelector('.leaf'), event.start);
  node.querySelector('h3').textContent = event.title;
  node.querySelector('.when').replaceChildren(...unbroken(describeWhen(event, todayInJapan(new Date()))));
  const button = node.querySelector('.undo');
  button.setAttribute('aria-label', `取り消す ${event.title}`);
  const card = { id: event.id, node, button, note: node.querySelector('.undo-note') };
  button.addEventListener('click', () => undo(card));
  cards = [card, ...cards.filter(({ id }) => id !== event.id)];
}

const UNDO_NOTES = {
  asked: '取り消しています',
  failed: '取り消せませんでした。もう一度押してください',
  undone: '取り消しました',
};

function showUndo(card, step) {
  card.node.dataset.undo = step;
  card.note.textContent = UNDO_NOTES[step];
  if (step === 'undone') {
    if (document.activeElement === card.button) card.note.focus();
    card.button.hidden = true;
  }
}

async function undo(card) {
  if (card.node.dataset.undo === 'asked') return;
  showUndo(card, 'asked');
  const reply = await call({ action: 'undo', id: card.id });
  if (reply.ok) forget(card.id);
  showUndo(card, reply.ok ? 'undone' : 'failed');
  if (reply.error === 'auth') dispatch({ type: 'SETUP', reason: 'auth' });
}

// ---- Drawing ----

function drawRing() {
  if (calm.matches) $('ring').style.opacity = String(0.35 + 0.65 * Math.min(1, levels[0] * 8));
  else $('ticks').setAttribute('d', ringPath(levels));
}

function render(previous) {
  const focused = document.activeElement;
  document.body.dataset.state = state.name;
  document.body.dataset.step = state.step ?? '';
  $('setup').hidden = state.name !== 'setup';
  $('home').hidden = state.name === 'setup';
  $('open-settings').hidden = ['setup', 'recording', 'sending'].includes(state.name);
  if (state.name === 'setup') renderSetup(previous);
  else renderHome();
  if (state.name !== 'setup' && focused.closest('[hidden]')) $('mic').focus();
}

function renderSetup(previous) {
  const { title, detail } = SETUP_REASONS[state.reason];
  $('setup-title').textContent = title;
  $('setup-detail').textContent = detail;
  $('setup-form').hidden = state.candidate !== null;
  $('setup-replace').hidden = state.candidate === null;
  $('replace').textContent = state.reason === 'link' ? 'この端末を登録する' : '新しい登録に切り替える';
  $('keep').hidden = state.reason === 'link';
  $('setup-error').textContent = '';
  if (previous) $('setup-title').focus();
}

function renderHome() {
  const { title, detail } = statusOf(state);
  $('status-title').textContent = title;
  $('status-detail').textContent = detail;

  const listening = state.name === 'recording' && state.step !== 'closing';
  const busy = state.name === 'sending' || state.step === 'closing';
  $('mic-label').textContent = listening ? '止めて送る' : busy ? '送信中' : state.request ? '話し直す' : '話す';
  $('mic').setAttribute('aria-disabled', String(busy));
  if (state.step === 'opening') $('elapsed').textContent = formatElapsed(0);
  $('cancel').hidden = !listening;
  $('resend').hidden = !(state.name === 'error' && state.request);
  $('toggle-text').hidden = listening;
  if (state.name === 'error' && ERRORS[state.code].type) openText(true);
  $('text-form').hidden = listening || busy || $('toggle-text').ariaExpanded !== 'true';

  if (!listening) {
    levels = quietRing();
    $('ticks').setAttribute('d', ringPath(levels));
    $('ring').style.opacity = '';
  }

  const current = new Set(state.name === 'done' ? state.ids : []);
  $('today').hidden = state.name === 'done';
  $('result').hidden = state.name !== 'done';
  fillLeaf($('today-leaf'), todayInJapan(new Date()));
  if (state.name === 'done') $('transcript').textContent = state.transcript;
  $('result-events').replaceChildren(...cards.filter(({ id }) => current.has(id)).map(({ node }) => node));
  const earlier = cards.filter(({ id }) => !current.has(id)).slice(0, KEEP);
  $('earlier-events').replaceChildren(...earlier.map(({ node }) => node));
  $('earlier').hidden = earlier.length === 0;
}

function openText(open) {
  $('toggle-text').setAttribute('aria-expanded', String(open));
  $('text-form').hidden = !open;
}

// ---- What the person does ----

$('mic').addEventListener('click', () => {
  if (state.name === 'recording') session.finish();
  else dispatch({ type: 'START' });
});
$('cancel').addEventListener('click', () => session.cancel());
$('resend').addEventListener('click', () => dispatch({ type: 'RESEND' }));

$('toggle-text').addEventListener('click', () => {
  const open = $('text-form').hidden;
  openText(open);
  if (open) $('text').focus();
});
$('text-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const text = $('text').value.trim();
  if (text) dispatch({ type: 'SEND', request: newRequest({ text }) });
  else $('text').focus();
});

$('setup-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const found = parseRegistration($('setup-link').value);
  $('setup-link').setAttribute('aria-invalid', String(!found));
  if (found) {
    $('setup-link').value = '';
    register(found);
  } else {
    $('setup-error').textContent = '登録リンクではないようです。リンク全体をコピーして貼り付けてください。';
    $('setup-link').focus();
  }
});
$('replace').addEventListener('click', () => register(state.candidate));
$('keep').addEventListener('click', () => dispatch({ type: 'KEEP' }));

$('open-settings').addEventListener('click', () => $('settings').showModal());
$('settings').addEventListener('close', () => {
  if ($('settings').returnValue !== 'clear') return;
  $('settings').returnValue = '';
  localStorage.removeItem(REGISTRATION);
  localStorage.removeItem(ADDED);
  registration = null;
  cards = [];
  dispatch({ type: 'SETUP', reason: 'cleared' });
});

/** A link that anyone could send must not silently point this device at another script. */
function takeLink() {
  const link = location.hash;
  if (link.length < 2) return;
  history.replaceState(null, '', location.pathname + location.search);
  const found = parseRegistration(link);
  if (!found) {
    if (!registration) dispatch({ type: 'SETUP', reason: 'bad_link' });
  } else if (!registration) {
    dispatch({ type: 'SETUP', reason: 'link', candidate: found });
  } else if (formatRegistration(found) !== formatRegistration(registration)) {
    dispatch({ type: 'SETUP', reason: 'replace', candidate: found });
  }
}
addEventListener('hashchange', takeLink);

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) fillLeaf($('today-leaf'), todayInJapan(new Date()));
});

for (const event of readAdded().reverse()) addCard(event);
render();
takeLink();
