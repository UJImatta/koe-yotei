import { MAX_DRAFTS, edit, leadOf, newDraft, readyToSave, rowOf } from './drafts.mjs';
import {
  SETUP_REASONS, describeDay, describeWhen, firstState, formatElapsed, formatRegistration, isEvent,
  parseRegistration, parseReply, pushLevel, quietRing, ringPath, statusOf, todayInJapan, transition,
} from './logic.mjs';
import { shrink } from './photo.mjs';
import { record } from './recorder.mjs';

const TIMEOUT_MS = 90_000;
const HANDOVER_MS = 10_000;
const KEEP = MAX_DRAFTS;
const MAX_SHARED_TEXT = 5000;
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

const newRequestId = () => crypto.randomUUID().replaceAll('-', '');
const newRequest = (content) => ({ action: 'add', requestId: newRequestId(), ...content });

// ---- State ----

let state = firstState(registration !== null);
let session = null;
let levels = quietRing();

const ENTER = { recording: listen, sending: deliver };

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

async function deliver() {
  const { request } = state;
  const reply = await (WAYS_TO_READ[request.action]?.(request) ?? call(request));
  if (!reply.ok) return dispatch({ type: 'FAILED', code: reply.error });
  if (reply.drafts) {
    return dispatch({ type: 'READ', requestId: newRequestId(), drafts: reply.drafts.map(newDraft) });
  }
  for (const event of [...reply.events].reverse()) addCard(event);
  if (request.text) $('text').value = '';
  dispatch({ type: 'ADDED', transcript: reply.transcript, events: reply.events });
  remember(reply.events);
}

const WAYS_TO_READ = { read: ({ file }) => readPicture(file, '撮った写真', {}), share: ({ content }) => readShared(content) };

async function readShared(content) {
  const { files, text } = (await content) ?? { files: [], text: '' };
  if (files.length > 1) return { ok: false, error: 'many_pictures' };
  if (files.length) return readPicture(files[0], '共有した画像', { shared: true });
  if (!text) return { ok: false, error: 'lost_share' };
  if (text.length > MAX_SHARED_TEXT) return { ok: false, error: 'long_text' };
  const words = document.createElement('p');
  words.textContent = text;
  showSource('共有した文章', words);
  return call({ action: 'read', text });
}

function showSource(name, node) {
  $('source-name').textContent = `${name}を見る`;
  $('source').replaceChildren(node);
}

async function readPicture(file, name, origin) {
  let small;
  try {
    small = await shrink(file);
  } catch {
    return { ok: false, error: 'bad_photo' };
  }
  small.canvas.setAttribute('role', 'img');
  small.canvas.setAttribute('aria-label', name);
  showSource(name, small.canvas);
  return call({ action: 'read', photo: small.photo, ...origin });
}

// ---- Events on screen ----

/** Newest first. */
let cards = [];

const NO_DAY = { month: '日付', date: '？', weekday: '未入力', ink: 'none' };

function fillLeaf(leaf, stamp) {
  const { month, date, weekday, ink } = stamp ? describeDay(stamp) : NO_DAY;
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

// ---- The list that was read ----

/** One per draft, in the same order. The rows stay in place while the person types in them. */
let rows = [];

function change(index, field, value) {
  dispatch({ type: 'CHANGED', drafts: state.drafts.map((draft, i) => (i === index ? edit(draft, field, value) : draft)) });
}

function makeRow(index) {
  const node = $('draft-template').content.firstElementChild.cloneNode(true);
  const inputs = [...node.querySelectorAll('[data-field]')];
  for (const input of inputs) {
    const { field } = input.dataset;
    const problem = node.querySelector(`[data-problem="${field}"]`);
    if (problem) {
      problem.id = `problem-${index}-${field}`;
      input.setAttribute('aria-describedby', problem.id);
    }
    input.addEventListener('input', () => change(index, field, input.type === 'checkbox' ? input.checked : input.value));
  }
  const fix = node.querySelector('.fix');
  fix.addEventListener('click', () => change(index, 'open', !state.drafts[index].open));
  return { node, inputs, fix };
}

function drawRow({ node, inputs, fix }, draft) {
  const { name, when, notes, problems } = rowOf(draft, todayInJapan(new Date()));
  const open = draft.chosen && draft.open;
  const find = (selector) => node.querySelector(selector);
  node.dataset.chosen = draft.chosen;
  fillLeaf(find('.leaf'), draft.date);
  find('h3').textContent = name;
  find('h3').dataset.wrong = problems.some(({ field }) => field === 'title');
  find('.when').replaceChildren(...unbroken(when));
  find('.when').dataset.wrong = problems.some(({ field }) => field !== 'title');
  find('.phrase').textContent = draft.phrase && `もとの文字: ${draft.phrase}`;
  find('.notes').replaceChildren(...notes.map((words) => {
    const item = document.createElement('li');
    item.textContent = words;
    return item;
  }));
  find('.notes').hidden = notes.length === 0;

  fix.hidden = !draft.chosen;
  fix.textContent = open ? '閉じる' : '直す';
  fix.setAttribute('aria-label', `${fix.textContent} ${name}`);
  fix.setAttribute('aria-expanded', String(open));
  find('.fields').hidden = !open;
  find('.fields').setAttribute('aria-label', name);
  for (const input of inputs) {
    const { field } = input.dataset;
    if (input.type === 'checkbox') input.checked = draft[field];
    // An input that holds a half-typed date reports an empty value, and writing to it would erase that.
    else if (input.value !== (draft[field] ?? '')) input.value = draft[field] ?? '';
    if (field === 'chosen') input.setAttribute('aria-label', `入れる ${name}`);
    if (field === 'time' || field === 'endTime') input.parentElement.hidden = draft.allDay;
  }
  for (const line of node.querySelectorAll('.problem')) {
    const words = problems.find(({ field }) => field === line.dataset.problem)?.words ?? '';
    write(line, words);
    inputs.find(({ dataset }) => dataset.field === line.dataset.problem).setAttribute('aria-invalid', String(words !== ''));
  }
}

function renderList() {
  const { drafts } = state;
  $('review').hidden = !drafts;
  if (!drafts) {
    rows = [];
    $('drafts').replaceChildren();
    $('source').replaceChildren();
    return;
  }
  if (!rows.length) {
    rows = drafts.map((_, index) => makeRow(index));
    $('drafts').replaceChildren(...rows.map(({ node }) => node));
    $('source-box').open = false;
  }
  const mayChange = state.name === 'reviewing';
  $('review-lead').textContent = leadOf(drafts, mayChange);
  $('review-limit').hidden = drafts.length < MAX_DRAFTS;
  $('draft-list').disabled = !mayChange;
  drafts.forEach((draft, index) => drawRow(rows[index], draft));
}

function save() {
  const { drafts } = state;
  const { problem, events } = readyToSave(drafts);
  if (problem) {
    const { index, field, words } = problem;
    dispatch({ type: 'REFUSED', words, drafts: drafts.map((draft, i) => (i === index ? { ...draft, open: true } : draft)) });
    // The whole row, because the words from the paper are needed to fill the gap.
    rows[index].node.scrollIntoView();
    rows[index].inputs.find(({ dataset }) => dataset.field === field).focus();
  } else if (events.length) {
    dispatch({ type: 'SAVE', events });
  } else {
    rows[0].inputs[0].focus();
  }
}

// ---- Drawing ----

/** Screen readers read a line again whenever it is written, even with the same words. */
function write(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

function drawRing() {
  if (calm.matches) $('ring').style.opacity = String(0.35 + 0.65 * Math.min(1, levels[0] * 8));
  else $('ticks').setAttribute('d', ringPath(levels));
}

const isGone = (node) => Boolean(node.closest('[hidden]')) || getComputedStyle(node).visibility === 'hidden';

/** Where the focus goes when the button that had it is gone. */
function restingPlace() {
  if (!state.drafts) return $('mic');
  return $({ reviewing: 'review-title', sending: 'save', error: 'resend' }[state.name]);
}

function render(previous) {
  const focused = document.activeElement;
  document.body.dataset.state = state.name;
  document.body.dataset.step = state.step ?? '';
  $('setup').hidden = state.name !== 'setup';
  $('home').hidden = state.name === 'setup';
  $('open-settings').hidden = ['setup', 'recording', 'sending'].includes(state.name) || Boolean(state.drafts);
  renderList();
  if (state.name === 'setup') return renderSetup(previous);
  renderHome();
  const listCameOrWent = Boolean(state.drafts) !== Boolean(previous?.drafts);
  if (listCameOrWent) scrollTo(0, 0);
  if (isGone(focused) || (listCameOrWent && state.drafts)) restingPlace().focus({ preventScroll: Boolean(state.drafts) });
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
  const { title, detail, type } = statusOf(state);
  write($('status-title'), title);
  write($('status-detail'), detail);

  const { name, drafts } = state;
  const listening = name === 'recording' && state.step !== 'closing';
  const busy = name === 'sending' || state.step === 'closing';
  const mayRepeat = state.request?.action === 'add';
  $('mic-label').textContent = listening ? '止めて送る' : busy ? '送信中' : mayRepeat ? '話し直す' : '話す';
  $('mic').setAttribute('aria-disabled', String(busy));
  if (state.step === 'opening') $('elapsed').textContent = formatElapsed(0);
  $('talk-mic').hidden = Boolean(drafts);
  $('cancel').hidden = !listening;
  $('resend').hidden = !(name === 'error' && state.request);
  $('photo-entry').hidden = Boolean(drafts);
  $('toggle-text').hidden = listening || Boolean(drafts);
  if (type) openText(true);
  $('text-form').hidden = listening || busy || Boolean(drafts) || $('toggle-text').ariaExpanded !== 'true';

  const count = drafts?.filter(({ chosen }) => chosen).length;
  $('save').hidden = !drafts || name === 'error';
  $('save').setAttribute('aria-disabled', String(busy || count === 0));
  $('save-label').textContent = busy ? '入れています' : count ? `${count}件をカレンダーに入れる` : '入れる予定を選んでください';
  $('discard').hidden = !drafts;
  $('discard').textContent = name === 'error' ? '送り直さずにやめる' : '入れずにやめる';

  if (!listening) {
    levels = quietRing();
    $('ticks').setAttribute('d', ringPath(levels));
    $('ring').style.opacity = '';
  }

  const current = new Set(name === 'done' ? state.ids : []);
  $('today').hidden = name === 'done' || Boolean(drafts);
  $('result').hidden = name !== 'done';
  fillLeaf($('today-leaf'), todayInJapan(new Date()));
  if (name === 'done') {
    $('result-title').textContent = state.transcript === null ? 'カレンダーに入れた予定' : '聞き取った言葉';
    $('transcript').hidden = state.transcript === null;
    $('transcript').textContent = state.transcript;
  }
  $('result-events').replaceChildren(...cards.filter(({ id }) => current.has(id)).map(({ node }) => node));
  const earlier = cards.filter(({ id }) => !current.has(id)).slice(0, KEEP);
  $('earlier-events').replaceChildren(...earlier.map(({ node }) => node));
  $('earlier').hidden = earlier.length === 0 || Boolean(drafts);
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
$('save').addEventListener('click', () => { if (state.name === 'reviewing') save(); });
$('discard').addEventListener('click', () => dispatch({ type: 'DISCARD' }));

// Android offers the camera only for an input with `capture`, and that input offers nothing else.
$('take-photo').hidden = !('capture' in $('camera'));
for (const [button, picker] of [['take-photo', 'camera'], ['choose-photo', 'album']]) {
  $(button).addEventListener('click', () => $(picker).click());
  $(picker).addEventListener('change', () => {
    const [file] = $(picker).files;
    // Otherwise choosing the same picture again would not count as a change.
    $(picker).value = '';
    if (file) dispatch({ type: 'SEND', request: { action: 'read', file } });
  });
}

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

/** `sw.js` holds what another app shared until this page takes it. */
function handedOver() {
  const { port1, port2 } = new MessageChannel();
  return new Promise((resolve) => {
    port1.onmessage = ({ data }) => resolve(data);
    setTimeout(resolve, HANDOVER_MS, null);
    navigator.serviceWorker?.ready.then(({ active }) => active.postMessage('take-shared', [port2]));
  });
}

function takeShare() {
  if (location.search !== '?shared') return;
  history.replaceState(null, '', location.pathname + location.hash);
  if (registration) dispatch({ type: 'SEND', request: { action: 'share', content: handedOver() } });
}

// Without it only sharing is missing, so the page goes on when the browser refuses.
navigator.serviceWorker?.register('sw.js').catch(() => {});
for (const event of readAdded().reverse()) addCard(event);
render();
takeLink();
takeShare();
