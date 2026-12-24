const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp, geminiAnswer, geminiText, spoken, KEY, GEMINI_KEY, SECRET_DETAIL } = require('./fake-google.js');

const REQUEST_ID = '0123456789abcdef0123456789abcdef';
const OTHER_ID = 'f'.repeat(32);
const eventId = (index, requestId = REQUEST_ID) => `koe${requestId}0${index}`;
const add = (fields) => ({ action: 'add', key: KEY, requestId: REQUEST_ID, text: '明日の15時に歯医者', ...fields });

const dentist = spoken('歯医者', { date: '2026-12-26', time: '15:00' });
const trip = spoken('旅行', { date: '2026-12-28', endDate: '2026-12-30' });
const party = spoken('忘年会', { date: '2026-12-29', time: '7:00', period: '夜' });
const threeEvents = geminiAnswer({ events: [dentist, trip, party] });
const oneEvent = geminiAnswer({ events: [dentist] });

function readyApp(...replies) {
  const app = startApp();
  assert.deepEqual(app.setup(), { ok: true });
  app.geminiReplies = replies.length ? replies : [oneEvent];
  return app;
}

function assertUntouched(app) {
  assert.deepEqual(app.geminiCalls, []);
  assert.deepEqual(app.calendarCalls, []);
}

test('話した予定が、専用のカレンダーに入る', () => {
  const app = readyApp(threeEvents);
  assert.deepEqual(app.post(add()), {
    ok: true,
    transcript: '明日の15時に歯医者',
    events: [
      { id: eventId(0), title: '歯医者', start: '2026-12-26T15:00', end: '2026-12-26T16:00', allDay: false },
      { id: eventId(1), title: '旅行', start: '2026-12-28', end: '2026-12-30', allDay: true },
      { id: eventId(2), title: '忘年会', start: '2026-12-29T19:00', end: '2026-12-29T20:00', allDay: false },
    ],
  });

  assert.equal(app.calendars.size, 1);
  const [calendar] = app.calendars.values();
  assert.equal(calendar.summary, '声の予定');
  assert.equal(calendar.timeZone, 'Asia/Tokyo');
  assert.deepEqual(
    app.events().map(({ summary, start, end }) => ({ summary, start, end })),
    [
      {
        summary: '歯医者',
        start: { dateTime: '2026-12-26T15:00:00+09:00', timeZone: 'Asia/Tokyo' },
        end: { dateTime: '2026-12-26T16:00:00+09:00', timeZone: 'Asia/Tokyo' },
      },
      { summary: '旅行', start: { date: '2026-12-28' }, end: { date: '2026-12-31' } },
      {
        summary: '忘年会',
        start: { dateTime: '2026-12-29T19:00:00+09:00', timeZone: 'Asia/Tokyo' },
        end: { dateTime: '2026-12-29T20:00:00+09:00', timeZone: 'Asia/Tokyo' },
      },
    ],
  );
});

test('日をまたぐ予定と年末の終日も、正しい日付で入る', () => {
  const app = readyApp(
    geminiAnswer({
      events: [
        spoken('夜勤', { date: '2026-12-31', time: '11:00', period: '夜', endTime: '1:00' }),
        spoken('休み', { date: '2026-12-31' }),
      ],
    }),
  );
  app.post(add());
  const [night, holiday] = app.events();
  assert.equal(night.start.dateTime, '2026-12-31T23:00:00+09:00');
  assert.equal(night.end.dateTime, '2027-01-01T01:00:00+09:00');
  assert.deepEqual([holiday.start, holiday.end], [{ date: '2026-12-31' }, { date: '2027-01-01' }]);
});

test('音声は、聞き取った文字を読み取りに回し、鍵は URL に入れない', () => {
  const app = readyApp(geminiText(' 明日の15時に歯医者\n'), oneEvent);
  const audio = { mime: 'audio/mp4;codecs=mp4a.40.2', data: 'QUJDRA==' };
  const reply = app.post(add({ text: undefined, audio }));
  assert.equal(reply.transcript, '明日の15時に歯医者');
  assert.equal(reply.events.length, 1);
  assert.deepEqual(app.geminiCalls.map(({ payload }) => JSON.parse(payload).contents[0].parts), [
    [{ inlineData: { mimeType: 'audio/m4a', data: 'QUJDRA==' } }],
    [{ text: '明日の15時に歯医者' }],
  ]);
  for (const { url, headers } of app.geminiCalls) {
    assert.equal(headers['x-goog-api-key'], GEMINI_KEY);
    assert.ok(!url.includes(GEMINI_KEY));
  }
});

test('声の入っていない録音は no_event になり、読み取りに回さない', () => {
  for (const silent of [geminiText(' '), { status: 200, body: { candidates: [{ finishReason: 'STOP' }] } }]) {
    const app = readyApp(silent);
    const audio = { mime: 'audio/wav', data: 'QUJD' };
    assert.deepEqual(app.post(add({ text: undefined, audio })), { ok: false, error: 'no_event' });
    assert.equal(app.geminiCalls.length, 1);
    assert.deepEqual(app.calendarCalls, []);
  }
});

test('鍵が違う、または無いときは、Gemini にもカレンダーにも触れない', () => {
  const app = readyApp();
  for (const key of ['x'.repeat(40), '', undefined, null, 5, { length: 40 }]) {
    assert.deepEqual(app.post(add({ key })), { ok: false, error: 'auth' });
    assert.deepEqual(app.post({ action: 'undo', key, id: eventId(0) }), { ok: false, error: 'auth' });
    assert.deepEqual(app.post({ action: 'unknown', key }), { ok: false, error: 'auth' });
  }
  assertUntouched(app);
});

test('設定する前は not_ready になる', () => {
  const app = startApp();
  assert.deepEqual(app.post(add()), { ok: false, error: 'not_ready' });
  assertUntouched(app);
});

test('持ち主の鍵がなければ、最初の設定もできない', () => {
  const app = startApp();
  app.geminiReplies = [oneEvent];
  const newKey = 'n'.repeat(40);
  assert.deepEqual(app.setup(newKey), { ok: false, error: 'auth' });
  assert.equal(app.storedProperties(), '');
  assert.deepEqual(app.setup(), { ok: true });
  assert.deepEqual(app.setup(), { ok: true });
  assert.deepEqual(app.post(add({ key: newKey })), { ok: false, error: 'auth' });
  assert.equal(app.post(add()).ok, true);
});

test('Gemini の鍵が無い設定は断り、設定は済んだことにならない', () => {
  const app = startApp();
  assert.deepEqual(app.post({ action: 'setup', key: KEY }), { ok: false, error: 'bad_request' });
  assert.deepEqual(app.post(add()), { ok: false, error: 'not_ready' });
});

test('鍵そのものは保存しない', () => {
  const app = readyApp();
  assert.ok(!app.storedProperties().includes(KEY));
});

test('同じ requestId を送り直しても、予定は増えず、同じ返事になる', () => {
  const different = geminiAnswer({ events: [party, dentist, trip] });
  const app = readyApp(threeEvents, different);
  const first = app.post(add());
  assert.deepEqual(app.post(add()), first);
  assert.equal(app.events().length, 3);
  assert.equal(app.geminiCalls.length, 1);
});

test('途中で失敗しても、送り直せば残りだけが入る', () => {
  const app = readyApp(threeEvents);
  app.calendarFault = (name, resource) => name === 'Events.insert' && resource.id === eventId(1) && 500;
  assert.deepEqual(app.post(add()), { ok: false, error: 'calendar' });
  assert.deepEqual(app.events().map((event) => event.id), [eventId(0)]);

  app.calendarFault = null;
  assert.equal(app.post(add()).ok, true);
  assert.deepEqual(app.events().map((event) => event.id), [eventId(0), eventId(1), eventId(2)]);
  assert.equal(app.calendars.size, 1);
});

test('別の requestId は、別の予定になる', () => {
  const app = readyApp();
  app.post(add());
  app.post(add({ requestId: OTHER_ID }));
  assert.deepEqual(app.events().map((event) => event.id), [eventId(0), eventId(0, OTHER_ID)]);
  assert.equal(app.calendars.size, 1);
});

test('カレンダーごと消されていたら、1回だけ作り直して全部入れる', () => {
  const app = readyApp(threeEvents);
  app.post(add({ requestId: OTHER_ID }));
  app.calendars.clear();
  assert.equal(app.post(add()).ok, true);
  assert.equal(app.calendars.size, 1);
  assert.equal(app.events().length, 3);
});

test('作り直しても入らないときは、カレンダーを増やし続けない', () => {
  const app = readyApp();
  app.post(add({ requestId: OTHER_ID }));
  app.calendarFault = (name) => name === 'Events.insert' && 404;
  assert.deepEqual(app.post(add()), { ok: false, error: 'calendar' });
  assert.equal(app.calendars.size, 2);
});

test('取り消すと消え、もう無い予定の取り消しも ok になる', () => {
  const app = readyApp();
  app.post(add());
  const undo = { action: 'undo', key: KEY, id: eventId(0) };
  assert.deepEqual(app.post(undo), { ok: true });
  assert.deepEqual(app.events(), []);
  assert.deepEqual(app.post(undo), { ok: true });
  assert.deepEqual(app.post({ ...undo, id: eventId(7) }), { ok: true });
  app.calendars.clear();
  assert.deepEqual(app.post(undo), { ok: true });
});

test('まだカレンダーが無いときの取り消しは、カレンダーを作らずに ok になる', () => {
  const app = readyApp();
  assert.deepEqual(app.post({ action: 'undo', key: KEY, id: eventId(0) }), { ok: true });
  assert.deepEqual(app.calendarCalls, []);
});

test('このツールの形でない id は取り消さず、カレンダーを呼ばない', () => {
  const app = readyApp();
  app.post(add());
  const callsBefore = app.calendarCalls.length;
  const ids = ['primary', `${eventId(0)}0`, `x${eventId(0)}`, eventId(0).toUpperCase(), `${eventId(0)}\n`, [eventId(0)], undefined];
  for (const id of ids) {
    assert.deepEqual(app.post({ action: 'undo', key: KEY, id }), { ok: false, error: 'bad_request' });
  }
  assert.equal(app.calendarCalls.length, callsBefore);
  assert.equal(app.events().length, 1);
});

test('取り消しがカレンダー側で失敗したら calendar を返す', () => {
  const app = readyApp();
  app.post(add());
  app.calendarFault = () => 500;
  assert.deepEqual(app.post({ action: 'undo', key: KEY, id: eventId(0) }), { ok: false, error: 'calendar' });
});

test('形の違う頼みは断り、Gemini にもカレンダーにも触れない', () => {
  const app = readyApp();
  const wav = { mime: 'audio/wav', data: 'QUJD' };
  const badRequests = [
    '',
    '{',
    'null',
    '[]',
    { action: 'list', key: KEY },
    add({ requestId: 'short' }),
    add({ requestId: REQUEST_ID.toUpperCase() }),
    add({ text: undefined }),
    add({ text: '  ' }),
    add({ text: 'あ'.repeat(501) }),
    add({ audio: wav }),
    add({ text: undefined, audio: null }),
    add({ text: undefined, audio: { ...wav, mime: 'text/html' } }),
    add({ text: undefined, audio: { ...wav, data: '<script>' } }),
    add({ text: undefined, audio: { ...wav, data: 'A'.repeat(3 * 1024 * 1024 + 4) } }),
  ];
  for (const body of badRequests) assert.deepEqual(app.post(body), { ok: false, error: 'bad_request' });
  assertUntouched(app);
  assert.equal(app.post(add({ text: 'あ'.repeat(500) })).ok, true);
});

test('予定が無ければ no_event になり、カレンダーに触れない', () => {
  const app = readyApp(geminiAnswer({ events: [] }));
  assert.deepEqual(app.post(add()), { ok: false, error: 'no_event' });
  assert.deepEqual(app.calendarCalls, []);
});

test('混んでいるモデルの次を試し、全部だめなら quota になる', () => {
  const audio = { mime: 'audio/wav', data: 'QUJD' };
  const app = readyApp({ status: 404 }, { status: 429 }, geminiText('明日の15時に歯医者'), { status: 503 }, oneEvent);
  assert.equal(app.post(add({ text: undefined, audio })).ok, true);
  assert.equal(new Set(app.geminiCalls.slice(0, 3).map((call) => call.url)).size, 3);
  assert.equal(new Set(app.geminiCalls.slice(3).map((call) => call.url)).size, 2);

  const full = readyApp({ status: 429 });
  assert.deepEqual(full.post(add()), { ok: false, error: 'quota' });
  assert.deepEqual(full.calendarCalls, []);
});

test('Gemini の失敗と崩れた答えは upstream になり、カレンダーに触れない', () => {
  const event = (fields) => geminiAnswer({ events: [{ ...dentist, ...fields }] });
  const replies = [
    { status: 400, body: { error: { message: SECRET_DETAIL } } },
    { status: 500 },
    { status: 200, body: SECRET_DETAIL },
    { status: 200, body: { promptFeedback: { blockReason: 'SAFETY' } } },
    { status: 200, body: { candidates: [{ content: { parts: [{ text: '{"events":[' }] } }] } },
    geminiAnswer(null),
    geminiAnswer({}),
    geminiAnswer({ events: [null] }),
    event({ title: ' ' }),
    event({ date: '2027-02-29' }),
    event({ date: '明日' }),
    event({ time: '15時' }),
    event({ time: '15:60' }),
    event({ period: 'いつか' }),
    event({ endDate: '2026-12-25' }),
    event({ durationMinutes: -30 }),
    event({ durationMinutes: 1.5 }),
    undefined,
  ];
  for (const reply of replies) {
    const app = readyApp(reply);
    assert.deepEqual(app.post(add()), { ok: false, error: 'upstream' }, JSON.stringify(reply));
    assert.deepEqual(app.calendarCalls, []);
  }
});

test('予定は一度に10件まで', () => {
  const app = readyApp(geminiAnswer({ events: Array(12).fill(dentist) }));
  assert.equal(app.post(add()).events.length, 10);
  assert.equal(app.events().length, 10);
});

test('ほかの処理が終わらないときは失敗を返し、送り直せば入る', () => {
  const app = readyApp();
  app.lockFree = false;
  assert.deepEqual(app.post(add()), { ok: false, error: 'calendar' });
  app.lockFree = true;
  assert.equal(app.post(add()).ok, true);
  assert.equal(app.events().length, 1);
});

test('authorize は、何度実行してもカレンダーを1つだけ作る', () => {
  const app = startApp();
  app.authorize();
  app.authorize();
  assert.equal(app.calendars.size, 1);
});

test('どの返事にも、鍵や内部のエラーの文は出ない', () => {
  const app = readyApp({ status: 400, body: { error: { message: `${SECRET_DETAIL} ${GEMINI_KEY}` } } }, undefined, oneEvent);
  app.post(add());
  app.post(add());
  app.calendarFault = (name) => name.startsWith('Events.') && 500;
  app.post(add());
  app.post({ action: 'undo', key: KEY, id: eventId(0) });
  app.calendarFault = null;
  app.post(add());
  app.setup('w'.repeat(40));
  app.post(add({ key: 'x'.repeat(40) }));
  assert.deepEqual(app.get(), { ok: true });
  assert.deepEqual(
    app.responses.map((text) => JSON.parse(text).error),
    [undefined, 'upstream', 'upstream', 'calendar', 'calendar', undefined, 'auth', 'auth'],
  );
  for (const text of app.responses) {
    for (const secret of [KEY, GEMINI_KEY, SECRET_DETAIL]) assert.ok(!text.includes(secret));
  }
});
