export const SAMPLE_RATE = 16000;

// ---- Registration link ----

const REGISTRATION = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]{32,})$/;

/** Accepts the whole link, `#id.key`, or `id.key`. Returns null for anything else. */
export function parseRegistration(text) {
  const match = REGISTRATION.exec(text.slice(text.lastIndexOf('#') + 1).trim());
  return match && { deploymentId: match[1], key: match[2] };
}

export const formatRegistration = ({ deploymentId, key }) => `${deploymentId}.${key}`;

// ---- Replies from Apps Script ----

const SERVER_ERRORS = ['auth', 'not_ready', 'bad_request', 'no_event', 'quota', 'upstream', 'calendar'];
const EVENT_ID = /^koe[0-9a-f]{32}[0-9]{2}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const MINUTE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const DOUBTS = ['relative', 'undated', 'weekday', 'past', 'endUndated', 'meridiem', 'endMeridiem'];

export function isEvent(value) {
  if (!value || typeof value.title !== 'string' || !EVENT_ID.test(value.id)) return false;
  const shape = value.allDay ? DAY : MINUTE;
  return shape.test(value.start) && shape.test(value.end);
}

function isDraft(value) {
  if (!value || typeof value.phrase !== 'string' || typeof value.allDay !== 'boolean') return false;
  if (value.title !== null && typeof value.title !== 'string') return false;
  if (!Array.isArray(value.doubts) || !value.doubts.every((doubt) => DOUBTS.includes(doubt))) return false;
  const [day, clock] = [DAY, CLOCK].map((shape) => (part) => part === null || shape.test(part));
  if (value.allDay && (value.time !== null || value.endTime !== null)) return false;
  return day(value.date) && day(value.endDate) && clock(value.time) && clock(value.endTime);
}

const UNEXPECTED = { ok: false, error: 'unexpected' };
const listOf = (isItem, list) => Array.isArray(list) && list.every(isItem);

const READERS = {
  add({ transcript, events }) {
    if (typeof transcript !== 'string' || !listOf(isEvent, events)) return UNEXPECTED;
    return events.length ? { ok: true, transcript, events } : { ok: false, error: 'no_event' };
  },
  read({ drafts }) {
    if (!listOf(isDraft, drafts)) return UNEXPECTED;
    return drafts.length ? { ok: true, drafts } : { ok: false, error: 'no_event' };
  },
  save: ({ events }) =>
    (listOf(isEvent, events) && events.length ? { ok: true, transcript: null, events } : UNEXPECTED),
  undo: () => ({ ok: true }),
};

export function parseReply(action, reply) {
  if (reply?.ok === false && SERVER_ERRORS.includes(reply.error)) return { ok: false, error: reply.error };
  return reply?.ok === true ? READERS[action](reply) : UNEXPECTED;
}

// ---- Listening ----

const SILENCE_MS = 2000;
const NO_SPEECH_MS = 8000;
const LIMIT_MS = 60000;
const VOICED_MS = 150;
const FRAME_MS = 50;

const QUIETEST_VOICE = 0.006;
const FLOOR_START = 0.01;
const VOICE_OVER_FLOOR = 3;
const VOICE_UNDER_PEAK = 0.1;
const DRIFT_MS = 4000;

export const newEar = () => ({
  totalMs: 0, listenedMs: 0, voicedMs: 0, silentMs: 0,
  floor: FLOOR_START, peak: 0, heard: false, verdict: null,
});

/**
 * Feeds one loudness reading (RMS, 0 to 1) covering the last `elapsedMs`.
 * `level` is null while the meter is not running, which must not count as silence.
 * `verdict` turns into 'silence', 'nothing' or 'limit' when it is time to stop.
 */
export function hear(ear, level, elapsedMs) {
  const next = { ...ear, totalMs: ear.totalMs + elapsedMs };
  if (level !== null) {
    const drift = 2 ** (elapsedMs / DRIFT_MS);
    next.floor = Math.min(level, ear.floor * drift);
    // A floor of exactly zero could never drift up again.
    next.floor = Math.max(next.floor, 1e-5);
    next.peak = Math.max(level, ear.peak / drift);
    const loud = level > Math.max(QUIETEST_VOICE, next.floor * VOICE_OVER_FLOOR, next.peak * VOICE_UNDER_PEAK);
    next.listenedMs += elapsedMs;
    next.voicedMs = loud ? ear.voicedMs + elapsedMs : Math.max(0, ear.voicedMs - elapsedMs);
    next.silentMs = loud ? 0 : ear.silentMs + elapsedMs;
    next.heard = ear.heard || next.voicedMs >= VOICED_MS;
  }
  if (next.totalMs >= LIMIT_MS) next.verdict = 'limit';
  else if (next.heard && next.silentMs >= SILENCE_MS) next.verdict = 'silence';
  else if (!next.heard && next.listenedMs >= NO_SPEECH_MS) next.verdict = 'nothing';
  return next;
}

export function loudness(samples) {
  let sum = 0;
  let squares = 0;
  for (const sample of samples) {
    sum += sample;
    squares += sample * sample;
  }
  const mean = sum / samples.length;
  return Math.sqrt(Math.max(0, squares / samples.length - mean * mean));
}

export function hasSpeech(samples, sampleRate) {
  const frame = Math.round((sampleRate * FRAME_MS) / 1000);
  let ear = newEar();
  for (let at = 0; at + frame <= samples.length && !ear.heard; at += frame) {
    ear = hear(ear, loudness(samples.subarray(at, at + frame)), FRAME_MS);
  }
  return ear.heard;
}

// ---- Sound file ----

export function mixToMono(channels) {
  if (channels.length === 1) return channels[0];
  return channels[0].map((_, i) => channels.reduce((sum, channel) => sum + channel[i], 0) / channels.length);
}

export function encodeWav(samples, sampleRate) {
  const view = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at, value) => [...value].forEach((char, i) => view.setUint8(at + i, char.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  text(8, 'WAVEfmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, i) => {
    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(44 + i * 2, Math.round(clamped * (clamped < 0 ? 0x8000 : 0x7fff)), true);
  });
  return new Uint8Array(view.buffer);
}

export function toBase64(bytes) {
  let binary = '';
  // One call with every byte as an argument overflows the stack.
  for (let at = 0; at < bytes.length; at += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return btoa(binary);
}

// ---- Level ring ----

// The ring shows the last two seconds, so it goes flat exactly when recording is about to stop.
const RING_SIDE = SILENCE_MS / FRAME_MS;

export const quietRing = () => new Array(RING_SIDE).fill(0);

export const pushLevel = (levels, level) => [level, ...levels.slice(0, RING_SIDE - 1)];

/** SVG path for a 200 by 200 box. The newest level is at the top and travels down both sides. */
export function ringPath(levels) {
  return levels.flatMap((level, i) => {
    const decibels = 20 * Math.log10(Math.max(level, 1e-5));
    const reach = 80 + 2 + 16 * Math.max(0, Math.min(1, (decibels + 46) / 34));
    const angle = ((i + 0.5) / levels.length) * Math.PI;
    return [angle, -angle].map((turn) => {
      const x = Math.sin(turn);
      const y = -Math.cos(turn);
      const point = (radius) => `${(100 + x * radius).toFixed(1)} ${(100 + y * radius).toFixed(1)}`;
      return `M${point(80)}L${point(reach)}`;
    });
  }).join('');
}

// ---- Dates ----

const WEEKDAYS = '日月火水木金土';
const JAPAN_OFFSET_MS = 9 * 60 * 60 * 1000;

export const todayInJapan = (now) => new Date(now.getTime() + JAPAN_OFFSET_MS).toISOString().slice(0, 10);

/** Reads `YYYY-MM-DD` with or without `THH:MM`, never through the device's time zone. */
function parts(stamp) {
  const [year, month, date, hour, minute] = stamp.split(/[-T:]/).map(Number);
  const dayNumber = Date.UTC(year, month - 1, date) / 86400000;
  const weekday = WEEKDAYS[new Date(dayNumber * 86400000).getUTCDay()];
  return { year, month, date, weekday, dayNumber, clock: `${hour}:${String(minute).padStart(2, '0')}` };
}

export function describeDay(stamp) {
  const { month, date, weekday } = parts(stamp);
  const ink = { 土: 'sat', 日: 'sun' }[weekday] ?? 'weekday';
  return { month: `${month}月`, date: String(date), weekday: `${weekday}曜`, ink };
}

const longDate = (day, from) =>
  `${day.year === from.year ? '' : `${day.year}年`}${day.month}月${day.date}日(${day.weekday})`;

export const describeDate = (day, today) => longDate(parts(day), parts(today));

/** `2027年1月4日(月) 15:00〜16:00`. The year is left out when it is this year. */
export function describeWhen({ start, end, allDay }, today) {
  const from = parts(start);
  const to = parts(end);
  const nights = to.dayNumber - from.dayNumber;
  const first = longDate(from, parts(today));
  if (allDay) return nights > 0 ? `${first}〜${longDate(to, from)} 終日` : `${first} 終日`;
  if (nights === 0) return `${first} ${from.clock}〜${to.clock}`;
  if (nights === 1) return `${first} ${from.clock}〜翌${to.clock}`;
  return `${first} ${from.clock}〜${longDate(to, from)} ${to.clock}`;
}

export const formatElapsed = (ms) =>
  `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;

// ---- Messages ----

/** `resend` offers the same request again. `type` opens the text box. */
export const ERRORS = {
  not_ready: {
    title: '受け取る側の準備がまだです',
    detail: 'PCで最初の設定を終えてから、「もう一度送る」を押してください。',
    resend: true,
  },
  bad_request: {
    title: 'うまく受け取れませんでした',
    detail: 'もう一度話すか、文字で入れてください。',
    type: true,
  },
  no_event: {
    title: '予定が見つかりませんでした',
    detail: '「あさって15時に歯医者」のように、日にちと用事を入れて話してください。',
  },
  quota: {
    title: '使える回数の上限になりました',
    detail: '1分ほど待って「もう一度送る」を押してください。だめなら、明日また使えます。',
    resend: true,
  },
  upstream: {
    title: '聞き取りがうまくいきませんでした',
    detail: '少し待って「もう一度送る」を押してください。話した内容は残っています。',
    resend: true,
  },
  calendar: {
    title: 'カレンダーに入れられませんでした',
    detail: '少し待って「もう一度送る」を押してください。二重には入りません。',
    resend: true,
  },
  network: {
    title: 'つながりませんでした',
    detail: '電波を確かめて「もう一度送る」を押してください。二重には入りません。何度もだめなら、登録リンクが古いかもしれません。',
    resend: true,
  },
  timeout: {
    title: '返事が来ませんでした',
    detail: '予定は入ったかもしれません。「もう一度送る」で確かめられます。二重には入りません。',
    resend: true,
  },
  unexpected: {
    title: '返事を読み取れませんでした',
    detail: '「もう一度送る」を押してください。二重には入りません。何度もだめなら、登録リンクが古いかもしれません。',
    resend: true,
  },
  silent: {
    title: '声が聞こえませんでした',
    detail: '何も送っていません。ボタンを押して、もう一度話してください。',
  },
  mic_denied: {
    title: 'マイクが使えません',
    detail: 'ブラウザの設定で、このページのマイクを「許可」にしてください。文字でも入れられます。',
    type: true,
  },
  mic_missing: {
    title: 'マイクが見つかりません',
    detail: 'マイクをつないでもう一度押すか、文字で入れてください。',
    type: true,
  },
  mic_busy: {
    title: 'マイクを使えませんでした',
    detail: '通話や録音中のアプリを閉じてもう一度押すか、文字で入れてください。',
    type: true,
  },
  mic_unsupported: {
    title: 'このブラウザでは録音できません',
    detail: 'SafariかChromeの新しい版で開くか、文字で入れてください。',
    type: true,
  },
  bad_recording: {
    title: '録音を読み取れませんでした',
    detail: '何も送っていません。もう一度話すか、文字で入れてください。',
    type: true,
  },
};

export const ERRORS_BY_ACTION = {
  read: {
    bad_photo: {
      title: '画像を開けませんでした',
      detail: '何も送っていません。撮り直すか、別の画像を選んでください。',
    },
    bad_request: {
      title: '写真を受け取れませんでした',
      detail: '撮り直すか、別の画像を選んでください。話すか文字でも入れられます。',
    },
    no_event: {
      title: '予定が見つかりませんでした',
      detail: '日付のところがはっきり写るように、近くから撮り直してください。',
    },
    quota: {
      title: '使える回数の上限になりました',
      detail: 'カレンダーには、まだ何も入れていません。1分ほど待って「もう一度送る」を押してください。だめなら、明日また使えます。',
      resend: true,
    },
    upstream: {
      title: 'うまく読み取れませんでした',
      detail: 'カレンダーには、まだ何も入れていません。少し待って「もう一度送る」を押してください。',
      resend: true,
    },
    network: {
      title: 'つながりませんでした',
      detail: 'カレンダーには、まだ何も入れていません。電波を確かめて「もう一度送る」を押してください。何度もだめなら、登録リンクが古いかもしれません。',
      resend: true,
    },
    timeout: {
      title: '返事が来ませんでした',
      detail: 'カレンダーには、まだ何も入れていません。「もう一度送る」を押してください。',
      resend: true,
    },
    unexpected: {
      title: '返事を読み取れませんでした',
      detail: 'カレンダーには、まだ何も入れていません。「もう一度送る」を押してください。何度もだめなら、登録リンクが古いかもしれません。',
      resend: true,
    },
  },
  share: {
    bad_photo: {
      title: '画像を開けませんでした',
      detail: '何も送っていません。スクショを撮って、もう一度共有してください。',
    },
    bad_request: {
      title: '共有されたものを受け取れませんでした',
      detail: '別の画像か文章で、もう一度共有してください。話すか文字でも入れられます。',
    },
    lost_share: {
      title: '共有されたものを受け取れませんでした',
      detail: '何も送っていません。元のアプリに戻って、もう一度共有してください。',
    },
    many_pictures: {
      title: '一度に読めるのは1枚です',
      detail: '何も送っていません。元のアプリに戻って、1枚ずつ共有してください。',
    },
    long_text: {
      title: '文章が長すぎます',
      detail: '何も送っていません。予定のところだけを選ぶか、スクショを撮って共有してください。',
    },
    no_event: {
      title: '予定が見つかりませんでした',
      detail: '日付の書かれたところを、もう一度共有してください。',
    },
  },
  save: {
    bad_request: {
      title: 'うまく受け取れませんでした',
      detail: '入れられない予定がありました。名前と日時を確かめて、もう一度押してください。',
    },
    quota: ERRORS.calendar,
    upstream: ERRORS.calendar,
  },
};

const errorOf = (action, code) =>
  ERRORS_BY_ACTION[action]?.[code] ?? (action === 'share' ? ERRORS_BY_ACTION.read[code] : null) ?? ERRORS[code];

export const SETUP_REASONS = {
  first: {
    title: 'この端末を登録します',
    detail: '最初の設定で作った登録リンクを、下の欄に貼り付けてください。登録は1回だけです。',
  },
  auth: {
    title: '登録し直してください',
    detail: 'この端末の鍵が合いませんでした。最新の登録リンクを、下の欄に貼り付けてください。',
  },
  bad_link: {
    title: '登録リンクが途中で切れています',
    detail: 'リンクの最初から最後までをコピーして、下の欄に貼り付けてください。',
  },
  cleared: {
    title: '登録を消しました',
    detail: 'また使うときは、登録リンクを下の欄に貼り付けてください。',
  },
  link: {
    title: 'この端末を登録しますか',
    detail: '自分で用意したリンクを開いたときだけ、登録してください。心当たりがなければ、このページを閉じてください。',
  },
  replace: {
    title: '別の登録に切り替えますか',
    detail: 'この端末はもう登録されています。いま開いたリンクが自分で用意したものなら、切り替えてください。心当たりがなければ、いまのまま使ってください。',
  },
};

export function statusOf(state) {
  switch (state.name) {
    case 'recording':
      if (state.step === 'opening') {
        return { title: 'マイクを準備しています', detail: '確認が出たら「許可」を押してください。' };
      }
      if (state.step === 'listening') {
        return { title: '聞いています', detail: '話し終わると、自動で送ります。' };
      }
      return SENDING;
    case 'sending':
      return READING[state.request.action] ?? SENDING;
    case 'reviewing':
      if (state.refused) return { title: 'まだ入れていません', detail: state.refused };
      return { title: `${state.drafts.length}件の予定を読み取りました`, detail: '' };
    case 'done':
      return { title: `${state.ids.length}件の予定を入れました`, detail: '違っていたら「取り消す」を押してください。' };
    case 'error':
      return errorOf(state.action, state.code);
    default:
      if (state.notice === 'gave_up') return GAVE_UP;
      return {
        title: state.notice === 'registered' ? '登録しました。予定を話してください' : '押して、予定を話してください',
        detail: '話し終わると、そのままカレンダーに入ります。',
      };
  }
}

const SENDING = { title: 'カレンダーに入れています', detail: '数秒から十数秒かかります。' };
const READING = {
  read: { title: '写真を読み取っています', detail: 'カレンダーに入れる前に、一覧で確かめられます。' },
  share: { title: '共有されたものを読み取っています', detail: 'カレンダーに入れる前に、一覧で確かめられます。' },
};
const GAVE_UP = {
  title: '送り直すのをやめました',
  detail: 'もう入った予定があるかもしれません。カレンダーを確かめてください。',
};

// ---- Screen states ----
//
// setup     { reason, candidate }   candidate is the new registration when reason is 'link' or 'replace'
// idle      { notice }
// recording { step }                'opening', 'listening' or 'closing'
// sending   { request, drafts }
// reviewing { requestId, drafts, refused }   refused says why the last press of the button saved nothing
// done      { transcript, ids }     transcript is null when the events came from a photo
// error     { action, code, request, drafts }   request is null when sending again would not help
//
// request is { action: 'add', requestId, audio or text }, { action: 'read', file },
// { action: 'share', content } with a promise of { files, text }, or { action: 'save', requestId, events }.
// A state with drafts shows the list. Only `reviewing` lets the person change it, because once a save
// was sent, part of it may be in the calendar. drafts is null when there is no list.

const setup = (_, { reason, candidate = null }) => ({ name: 'setup', reason, candidate });
const idle = (notice) => () => ({ name: 'idle', notice });
const send = (_, { request }) => ({ name: 'sending', request, drafts: null });
const step = (name) => () => ({ name: 'recording', step: name });
const review = ({ requestId, drafts }, refused) => ({ name: 'reviewing', requestId, drafts, refused });

const waiting = { START: step('opening'), SEND: send, SETUP: setup };

const TRANSITIONS = {
  setup: { REGISTERED: idle('registered'), KEEP: idle(null), SETUP: setup },
  idle: waiting,
  done: waiting,
  error: {
    ...waiting,
    RESEND: (state) => (state.request ? { name: 'sending', request: state.request, drafts: state.drafts } : state),
    DISCARD: (state) => (state.drafts ? idle('gave_up')() : state),
  },
  recording: {
    LISTENING: step('listening'),
    CLOSING: step('closing'),
    CANCELLED: idle(null),
    SEND: send,
    FAILED: (_, { code }) => ({ name: 'error', action: 'add', code, request: null, drafts: null }),
  },
  reviewing: {
    CHANGED: ({ requestId }, { drafts }) => review({ requestId, drafts }, null),
    REFUSED: (state, { drafts, words }) => review({ ...state, drafts }, words),
    SAVE: ({ requestId, drafts }, { events }) =>
      ({ name: 'sending', request: { action: 'save', requestId, events }, drafts }),
    DISCARD: idle(null),
  },
  sending: {
    READ: (_, read) => review(read, null),
    ADDED: (_, { transcript, events }) => ({ name: 'done', transcript, ids: events.map((event) => event.id) }),
    FAILED: ({ request, drafts }, { code }) => {
      if (code === 'auth') return { name: 'setup', reason: 'auth', candidate: null };
      const { action, requestId } = request;
      const { detail, resend } = errorOf(action, code);
      // Refused as a whole before anything was written, so the list may be corrected again.
      if (drafts && !resend) return review({ requestId, drafts }, detail);
      return { name: 'error', action, code, request: resend ? request : null, drafts };
    },
  },
};

export const firstState = (registered) =>
  registered ? { name: 'idle', notice: null } : { name: 'setup', reason: 'first', candidate: null };

/** An event that means nothing in the current state returns the same state object. */
export function transition(state, event) {
  const next = TRANSITIONS[state.name][event.type];
  return next ? next(state, event) : state;
}
