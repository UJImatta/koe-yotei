import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ERRORS, describeDay, describeWhen, encodeWav, firstState, formatElapsed, hasSpeech, hear, loudness, mixToMono,
  newEar, parseRegistration, parseReply, pushLevel, quietRing, ringPath, statusOf, toBase64, todayInJapan, transition,
} from '../docs/logic.mjs';

const KEY = 'k'.repeat(30) + '_-';
const ID = 'AKfycb-x_1';
const eventId = (n) => `koe${'0a'.repeat(16)}${String(n).padStart(2, '0')}`;

test('登録リンク: リンク全体、#から後ろ、中身だけのどれでも読める', () => {
  const expected = { deploymentId: ID, key: KEY };
  assert.deepEqual(parseRegistration(`https://example.github.io/koe-yotei/#${ID}.${KEY}`), expected);
  assert.deepEqual(parseRegistration(`#${ID}.${KEY}`), expected);
  assert.deepEqual(parseRegistration(`  ${ID}.${KEY}\n`), expected);
});

test('登録リンク: 形が違うものは受け取らない', () => {
  const bad = [
    '', '#', 'https://example.github.io/koe-yotei/', `#${ID}`, `#${ID}.${'k'.repeat(31)}`, `#.${KEY}`,
    `#${ID}.${KEY}.x`, `#${ID}/../x.${KEY}`, `#${ID}.${KEY}?a=1`, `#${ID} .${KEY}`, `#${ID}.${KEY}<script>`,
  ];
  for (const text of bad) assert.equal(parseRegistration(text), null, text);
});

test('返事: 決まった形だけを通す', () => {
  const event = { id: eventId(0), title: '歯医者', start: '2026-12-27T15:00', end: '2026-12-27T16:00', allDay: false };
  assert.deepEqual(parseReply('add', { ok: true, transcript: 'あ', events: [event] }), {
    ok: true, transcript: 'あ', events: [event],
  });
  assert.deepEqual(parseReply('undo', { ok: true }), { ok: true });
  assert.deepEqual(parseReply('add', { ok: false, error: 'quota' }), { ok: false, error: 'quota' });

  const unexpected = { ok: false, error: 'unexpected' };
  assert.deepEqual(parseReply('add', { ok: false, error: 'toString' }), unexpected);
  assert.deepEqual(parseReply('add', null), unexpected);
  assert.deepEqual(parseReply('add', { ok: true }), unexpected);
  for (const change of [{ id: 'other' }, { title: 1 }, { start: '2026-12-27' }, { allDay: true }, { end: 'x' }]) {
    const reply = { ok: true, transcript: 'あ', events: [{ ...event, ...change }] };
    assert.deepEqual(parseReply('add', reply), unexpected, JSON.stringify(change));
  }
});

/** Feeds [level, ms] stretches in 50 ms steps and reports when and why listening stopped. */
function listen(...stretches) {
  let ear = newEar();
  for (const [level, ms] of stretches) {
    for (let t = 0; t < ms; t += 50) {
      ear = hear(ear, typeof level === 'function' ? level(t) : level, 50);
      if (ear.verdict) return { verdict: ear.verdict, at: ear.totalMs };
    }
  }
  return { verdict: null, at: ear.totalMs };
}
const talking = (loud) => (t) => (t % 400 < 300 ? loud : loud / 20);

test('聞く: 話し終わって2秒で止まる', () => {
  assert.deepEqual(listen([0.001, 1000], [talking(0.1), 3000], [0.001, 9000]), { verdict: 'silence', at: 6000 });
});

test('聞く: 2秒より短い間では止まらない', () => {
  const { verdict } = listen([talking(0.1), 2000], [0.001, 1500], [talking(0.1), 2000], [0.001, 1500]);
  assert.equal(verdict, null);
});

test('聞く: 最初から話し始めても、小さな声でも聞き取る', () => {
  assert.equal(listen([talking(0.2), 2000], [0.002, 4000]).verdict, 'silence');
  assert.equal(listen([0.001, 500], [talking(0.012), 2000], [0.001, 4000]).verdict, 'silence');
});

test('聞く: 声がなければ8秒で止まる。タップの音は声に数えない', () => {
  assert.deepEqual(listen([0.001, 20000]), { verdict: 'nothing', at: 8000 });
  assert.deepEqual(listen([0, 20000]), { verdict: 'nothing', at: 8000 });
  assert.deepEqual(listen([0.001, 200], [0.3, 100], [0.001, 20000]), { verdict: 'nothing', at: 8000 });
});

test('聞く: まわりがうるさくても、声が止まれば止まる', () => {
  const { verdict, at } = listen([0.02, 1000], [talking(0.25), 3000], [0.02, 9000]);
  assert.equal(verdict, 'silence');
  assert.ok(at >= 5800 && at <= 6500, String(at));
});

test('聞く: 話し続けても60秒で止まる', () => {
  assert.deepEqual(listen([talking(0.1), 90000]), { verdict: 'limit', at: 60000 });
});

test('聞く: 音の計測が止まっている間は、無音と決めつけない', () => {
  assert.deepEqual(listen([null, 90000]), { verdict: 'limit', at: 60000 });
});

const tone = (seconds, volume) =>
  Float32Array.from({ length: seconds * 16000 }, (_, i) => volume * Math.sin((i / 16000) * 2 * Math.PI * 220));

test('録音の中に声があるかを見分ける', () => {
  const speech = new Float32Array(16000 * 3);
  speech.set(tone(1, 0.2), 16000);
  assert.equal(hasSpeech(speech, 16000), true);
  assert.equal(hasSpeech(new Float32Array(16000 * 3), 16000), false);
  assert.equal(hasSpeech(tone(3, 0.002), 16000), false);
  assert.equal(hasSpeech(new Float32Array(0), 16000), false);
});

test('音の大きさ: 直流のずれは音に数えない', () => {
  assert.ok(Math.abs(loudness(tone(1, 0.5)) - 0.5 / Math.SQRT2) < 1e-3);
  assert.ok(loudness(new Float32Array(100).fill(0.5)) < 1e-6);
});

test('WAV: 16kHz、モノラル、16ビットで書き、はみ出した音は端に丸める', () => {
  const wav = Buffer.from(encodeWav(Float32Array.of(0, 1, -1, 2, -2, 0.5), 16000));
  assert.equal(wav.length, 44 + 12);
  assert.equal(wav.toString('latin1', 0, 4), 'RIFF');
  assert.equal(wav.readUInt32LE(4), wav.length - 8);
  assert.equal(wav.toString('latin1', 8, 16), 'WAVEfmt ');
  assert.equal(wav.readUInt16LE(20), 1);
  assert.equal(wav.readUInt16LE(22), 1);
  assert.equal(wav.readUInt32LE(24), 16000);
  assert.equal(wav.readUInt32LE(28), 32000);
  assert.equal(wav.readUInt16LE(32), 2);
  assert.equal(wav.readUInt16LE(34), 16);
  assert.equal(wav.toString('latin1', 36, 40), 'data');
  assert.equal(wav.readUInt32LE(40), 12);
  const samples = [0, 1, 2, 3, 4, 5].map((i) => wav.readInt16LE(44 + i * 2));
  assert.deepEqual(samples, [0, 32767, -32768, 32767, -32768, 16384]);
});

test('ステレオはモノラルに混ぜる', () => {
  assert.deepEqual([...mixToMono([Float32Array.of(1, 0), Float32Array.of(0, 0.5)])], [0.5, 0.25]);
});

test('base64: 大きな録音でも元に戻せる', () => {
  const bytes = Uint8Array.from({ length: 100_001 }, (_, i) => i % 251);
  assert.ok(Buffer.from(toBase64(bytes), 'base64').equals(Buffer.from(bytes)));
});

test('輪: 2秒静かなら、最初の平らな形に戻る', () => {
  const flat = ringPath(quietRing());
  let levels = pushLevel(quietRing(), 0.2);
  assert.notEqual(ringPath(levels), flat);
  for (let ms = 50; ms < 2000; ms += 50) levels = pushLevel(levels, 0);
  assert.notEqual(ringPath(levels), flat);
  assert.equal(ringPath(pushLevel(levels, 0)), flat);
});

test('日付: 日本時間のきょう', () => {
  assert.equal(todayInJapan(new Date('2026-12-24T14:59:59Z')), '2026-12-24');
  assert.equal(todayInJapan(new Date('2026-12-24T15:00:00Z')), '2026-12-25');
});

test('日付: 曜日と土日の色', () => {
  assert.deepEqual(describeDay('2026-12-25'), { month: '12月', date: '25', weekday: '金曜', ink: 'weekday' });
  assert.deepEqual(describeDay('2026-12-26T09:00'), { month: '12月', date: '26', weekday: '土曜', ink: 'sat' });
  assert.deepEqual(describeDay('2027-01-03'), { month: '1月', date: '3', weekday: '日曜', ink: 'sun' });
  assert.equal(describeDay('2028-02-29').weekday, '火曜');
});

test('日付: 予定の書き方', () => {
  const when = (start, end) => describeWhen({ start, end, allDay: !start.includes('T') }, '2026-12-25');
  assert.equal(when('2026-12-27T15:00', '2026-12-27T16:00'), '12月27日(日) 15:00〜16:00');
  assert.equal(when('2026-12-27T09:05', '2026-12-27T10:05'), '12月27日(日) 9:05〜10:05');
  assert.equal(when('2027-01-04T10:00', '2027-01-04T11:00'), '2027年1月4日(月) 10:00〜11:00');
  assert.equal(when('2026-12-31T23:30', '2027-01-01T00:30'), '12月31日(木) 23:30〜翌0:30');
  assert.equal(when('2026-12-26T10:00', '2026-12-28T18:00'), '12月26日(土) 10:00〜12月28日(月) 18:00');
  assert.equal(when('2026-12-26', '2026-12-26'), '12月26日(土) 終日');
  assert.equal(when('2026-12-26', '2026-12-27'), '12月26日(土)〜12月27日(日) 終日');
  assert.equal(when('2026-12-30', '2027-01-03'), '12月30日(水)〜2027年1月3日(日) 終日');
});

test('経過時間', () => {
  assert.deepEqual([0, 5999, 60000].map(formatElapsed), ['0:00', '0:05', '1:00']);
});

const run = (state, ...events) => events.reduce(transition, state);
const request = { requestId: 'r', audio: {} };
const START = { type: 'START' };
const SEND = { type: 'SEND', request };
const failed = (code) => ({ type: 'FAILED', code });

test('流れ: 押して、話して、送って、結果が出る', () => {
  const events = [{ id: eventId(0) }, { id: eventId(1) }];
  const states = [START, { type: 'LISTENING' }, { type: 'CLOSING' }, SEND, { type: 'ADDED', transcript: 'あ', events }]
    .reduce((all, event) => [...all, transition(all.at(-1), event)], [firstState(true)]);
  assert.deepEqual(states.map(({ name, step }) => step ?? name), [
    'idle', 'opening', 'listening', 'closing', 'sending', 'done',
  ]);
  assert.deepEqual(states.at(-1).ids, [eventId(0), eventId(1)]);
  assert.equal(statusOf(states.at(-1)).title, '2件の予定を入れました');
});

test('流れ: 送り直しは同じ中身を使う', () => {
  for (const code of ['network', 'timeout', 'unexpected', 'not_ready', 'quota', 'upstream', 'calendar']) {
    const error = run(firstState(true), SEND, failed(code));
    assert.equal(error.name, 'error', code);
    const again = transition(error, { type: 'RESEND' });
    assert.equal(again.name, 'sending', code);
    assert.equal(again.request, request, code);
  }
});

test('流れ: 送り直しても変わらない失敗では、送り直せない', () => {
  for (const code of ['no_event', 'bad_request']) {
    const error = run(firstState(true), SEND, failed(code));
    assert.equal(transition(error, { type: 'RESEND' }), error, code);
  }
});

test('流れ: 鍵が違えば登録に戻る', () => {
  const state = run(firstState(true), SEND, failed('auth'));
  assert.deepEqual([state.name, state.reason], ['setup', 'auth']);
  assert.equal(transition(state, { type: 'REGISTERED' }).name, 'idle');
});

test('流れ: 登録前と送信中は、話し始められない', () => {
  assert.equal(firstState(false).name, 'setup');
  for (const state of [firstState(false), run(firstState(true), SEND), run(firstState(true), START)]) {
    assert.equal(transition(state, START), state);
  }
});

test('流れ: 途中でやめると何も送らない', () => {
  const state = run(firstState(true), START, { type: 'LISTENING' }, { type: 'CANCELLED' });
  assert.equal(state.name, 'idle');
  assert.equal(transition(state, { type: 'RESEND' }), state);
});

test('SPEC の失敗には、どれも次にすることが書いてある', () => {
  for (const code of ['not_ready', 'bad_request', 'no_event', 'quota', 'upstream', 'calendar']) {
    const { title, detail } = statusOf(run(firstState(true), SEND, failed(code)));
    assert.ok(title && detail, code);
  }
  for (const [code, { detail, resend = false }] of Object.entries(ERRORS)) {
    assert.equal(detail.includes('もう一度送る'), resend, code);
  }
});

const DRAFT = {
  title: '歯科', date: '2027-01-14', time: '10:30', endDate: '2027-01-14', endTime: '11:30', allDay: false,
  phrase: '1月14日(木) 10:30', doubts: ['weekday'],
};

test('返事: 写真の下書きは、読めなかったところが null のまま届く', () => {
  const unread = { ...DRAFT, title: null, date: null, time: null, endDate: null, endTime: null, phrase: '', doubts: [] };
  const allDay = { ...DRAFT, time: null, endTime: null, allDay: true };
  const drafts = [DRAFT, unread, allDay];
  assert.deepEqual(parseReply('read', { ok: true, drafts }), { ok: true, drafts });
  assert.deepEqual(parseReply('read', { ok: true, drafts: [] }), { ok: false, error: 'no_event' });
  assert.deepEqual(parseReply('read', { ok: false, error: 'upstream' }), { ok: false, error: 'upstream' });
});

test('返事: 形の違う下書きは通さない', () => {
  const unexpected = { ok: false, error: 'unexpected' };
  for (const reply of [{ ok: true }, { ok: true, drafts: {} }, { ok: true, drafts: [null] }]) {
    assert.deepEqual(parseReply('read', reply), unexpected);
  }
  const changes = [
    { title: 1 }, { title: undefined }, { date: '1月14日' }, { date: '' }, { date: undefined }, { time: '24:00' },
    { time: '9:00' }, { endDate: '2027-01-14T10:30' }, { endTime: 11 }, { allDay: true }, { allDay: null },
    { phrase: null }, { doubts: null }, { doubts: ['constructor'] },
  ];
  for (const change of changes) {
    assert.deepEqual(parseReply('read', { ok: true, drafts: [{ ...DRAFT, ...change }] }), unexpected, JSON.stringify(change));
  }
});

test('返事: まとめて入れた予定には、聞き取った言葉が無い', () => {
  const events = [{ id: eventId(0), title: '歯科', start: '2027-01-14T10:30', end: '2027-01-14T11:30', allDay: false }];
  assert.deepEqual(parseReply('save', { ok: true, events }), { ok: true, transcript: null, events });
  for (const wrong of [undefined, [], [{ ...events[0], id: 'other' }]]) {
    assert.deepEqual(parseReply('save', { ok: true, events: wrong }), { ok: false, error: 'unexpected' });
  }
});

const READ = { type: 'SEND', request: { action: 'read', file: {} } };
const LIST = { type: 'READ', requestId: 'r1', drafts: [{ n: 1 }, { n: 2 }] };
const SAVE = { type: 'SAVE', events: [{ title: 'a' }] };

test('流れ: 写真を読み、直し、1回でまとめて入れる', () => {
  const reading = run(firstState(true), READ);
  assert.match(statusOf(reading).title, /写真/);
  const list = run(reading, LIST);
  assert.equal(list.name, 'reviewing');
  assert.equal(statusOf(list).title, '2件の予定を読み取りました');

  const changed = run(list, { type: 'CHANGED', drafts: [{ n: 3 }] });
  const saving = run(changed, SAVE);
  assert.deepEqual(saving.request, { action: 'save', requestId: 'r1', events: SAVE.events });
  assert.deepEqual(saving.drafts, [{ n: 3 }]);
  const done = run(saving, { type: 'ADDED', transcript: null, events: [{ id: eventId(0) }] });
  assert.equal(statusOf(done).title, '1件の予定を入れました');
});

test('流れ: 入れるのに失敗したら、同じ中身を送り直すか、やめるかだけができる', () => {
  const saving = run(firstState(true), READ, LIST, SAVE);
  for (const code of ['network', 'timeout', 'unexpected', 'not_ready', 'quota', 'upstream', 'calendar']) {
    const error = run(saving, failed(code));
    assert.equal(error.name, 'error', code);
    assert.deepEqual(error.drafts, LIST.drafts, code);
    assert.equal(run(error, { type: 'CHANGED', drafts: [] }), error, code);
    assert.equal(run(error, SAVE), error, code);
    const again = run(error, { type: 'RESEND' });
    assert.equal(again.request, saving.request, code);
    assert.deepEqual(again.drafts, LIST.drafts, code);
    assert.equal(run(error, { type: 'DISCARD' }).name, 'idle', code);
  }
  assert.equal(run(saving, { type: 'CHANGED', drafts: [] }), saving);
  assert.equal(run(saving, { type: 'DISCARD' }), saving);
});

test('流れ: 送り直すのをやめたときは、入ったかもしれないと知らせる', () => {
  const gaveUp = run(firstState(true), READ, LIST, SAVE, failed('timeout'), { type: 'DISCARD' });
  assert.match(statusOf(gaveUp).detail, /入った予定があるかもしれません/);
  const discarded = run(firstState(true), READ, LIST, { type: 'DISCARD' });
  assert.deepEqual(statusOf(discarded), statusOf(firstState(true)));
});

test('流れ: 中身のせいで断られたら、同じ番号のまま直せる', () => {
  const list = run(firstState(true), READ, LIST, SAVE, failed('bad_request'));
  assert.deepEqual([list.name, list.requestId, list.drafts], ['reviewing', 'r1', LIST.drafts]);
  assert.equal(statusOf(list).title, 'まだ入れていません');
});

test('流れ: 止まった理由は、何かを直すと消える', () => {
  const list = run(firstState(true), READ, LIST);
  const refused = run(list, { type: 'REFUSED', drafts: list.drafts, words: '日付を入れてください' });
  assert.deepEqual(statusOf(refused), { title: 'まだ入れていません', detail: '日付を入れてください' });
  assert.deepEqual(statusOf(run(refused, { type: 'CHANGED', drafts: list.drafts })), statusOf(list));
});

test('流れ: 一覧があるあいだは、別のことを始めない', () => {
  const list = run(firstState(true), READ, LIST);
  for (const event of [START, SEND, READ, { type: 'SETUP', reason: 'replace' }]) assert.equal(transition(list, event), list);
});

const SHARE = { type: 'SEND', request: { action: 'share', content: Promise.resolve(null) } };

test('共有の失敗にも、何をすればよいかが書いてあり、撮り直しは勧めない', () => {
  const codes = [
    'not_ready', 'bad_request', 'no_event', 'quota', 'upstream', 'network', 'timeout', 'unexpected',
    'bad_photo', 'lost_share', 'many_pictures', 'long_text',
  ];
  for (const code of codes) {
    const state = run(firstState(true), SHARE, failed(code));
    const { title, detail } = statusOf(state);
    assert.ok(title && detail, code);
    assert.equal(detail.includes('もう一度送る'), state.request !== null, code);
    assert.ok(!/撮り直/.test(title + detail), code);
  }
  assert.match(statusOf(run(firstState(true), SHARE)).title, /共有/);
});

test('写真と一覧の失敗にも、何をすればよいかが書いてある', () => {
  const codes = ['not_ready', 'bad_request', 'no_event', 'quota', 'upstream', 'calendar', 'network', 'timeout', 'unexpected', 'bad_photo'];
  for (const code of codes) {
    const state = run(firstState(true), READ, failed(code));
    const { title, detail } = statusOf(state);
    assert.ok(title && detail, code);
    assert.equal(detail.includes('もう一度送る'), state.request !== null, code);
  }
  for (const code of ['quota', 'upstream', 'network', 'timeout', 'unexpected']) {
    assert.match(statusOf(run(firstState(true), READ, failed(code))).detail, /まだ何も入れていません/, code);
  }
  for (const code of ['upstream', 'network', 'timeout', 'unexpected', 'calendar']) {
    assert.match(statusOf(run(firstState(true), READ, LIST, SAVE, failed(code))).detail, /二重には入りません/, code);
  }
});
