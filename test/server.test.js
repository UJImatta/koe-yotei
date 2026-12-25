const test = require('node:test');
const assert = require('node:assert/strict');
const { startApp, geminiAnswer, geminiText, spoken, printed, KEY, GEMINI_KEY, SECRET_DETAIL } = require('./fake-google.js');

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

const JPEG = '/9j/4AAQSkZJRg==';
const read = (fields) => ({ action: 'read', key: KEY, photo: { mime: 'image/jpeg', data: JPEG }, ...fields });
const save = (fields) => ({ action: 'save', key: KEY, requestId: REQUEST_ID, events: confirmed, ...fields });

const concert = printed('演奏会', { phrase: '2月13日(土) 14:00', month: 2, day: 13, weekday: '土', time: '14:00' });
const paper = geminiAnswer({ events: [concert, printed('面談', { phrase: '1月□日 16:20', time: '16:20', unreadable: ['date'] })] });
const confirmed = [
  { title: '演奏会', start: '2027-02-13T14:00', end: '2027-02-13T15:00', allDay: false },
  { title: '作品展', start: '2027-02-22', end: '2027-02-26', allDay: true },
  { title: '申込の締切', start: '2027-01-15', end: '2027-01-15', allDay: true },
];

test('紙の写真は下書きになって返り、カレンダーにも保存場所にも何も残らない', () => {
  const app = readyApp(paper);
  const stored = app.storedProperties();
  // カレンダーに書く処理が動いている間でも読める。
  app.lockFree = false;
  assert.deepEqual(app.post(read()), {
    ok: true,
    drafts: [
      {
        title: '演奏会',
        date: '2027-02-13',
        time: '14:00',
        endDate: '2027-02-13',
        endTime: '15:00',
        allDay: false,
        phrase: '2月13日(土) 14:00',
        doubts: [],
      },
      {
        title: '面談',
        date: null,
        time: '16:20',
        endDate: null,
        endTime: '17:20',
        allDay: false,
        phrase: '1月□日 16:20',
        doubts: [],
      },
    ],
  });
  assert.deepEqual(app.calendarCalls, []);
  assert.equal(app.cache.size, 0);
  assert.equal(app.storedProperties(), stored);
});

test('写真はそのまま Gemini に渡り、鍵は URL に入れない', () => {
  const app = readyApp(paper);
  app.post(read());
  assert.equal(app.geminiCalls.length, 1);
  const [{ url, headers, payload }] = app.geminiCalls;
  const { contents, generationConfig } = JSON.parse(payload);
  assert.deepEqual(contents, [{ role: 'user', parts: [{ inlineData: { mimeType: 'image/jpeg', data: JPEG } }] }]);
  assert.equal(generationConfig.temperature, 0);
  // Gemini は、件数の上限を付けたこの形を断る。
  assert.ok(!payload.includes('maxItems'));
  assert.equal(headers['x-goog-api-key'], GEMINI_KEY);
  assert.ok(!url.includes(GEMINI_KEY));
});

test('写真を送り直すと、読み直す', () => {
  const app = readyApp(paper, geminiAnswer({ events: [concert] }));
  assert.equal(app.post(read()).drafts.length, 2);
  assert.equal(app.post(read()).drafts.length, 1);
});

test('共有された文章も、カレンダーに触れずに下書きにする', () => {
  const app = readyApp(geminiAnswer({ events: [printed('大掃除', { relative: '明日', time: '10:00' })] }));
  const reply = app.post({ action: 'read', key: KEY, text: ' 明日の10時から大掃除 ' });
  assert.deepEqual(reply.drafts.map(({ date, time, doubts }) => [date, time, doubts]), [['2026-12-26', '10:00', ['relative']]]);
  assert.deepEqual(app.calendarCalls, []);
  assert.match(JSON.stringify(JSON.parse(app.geminiCalls[0].payload).contents), /明日の10時から大掃除"/);
});

test('「明日」のような言い方の決まりは、共有されたものにだけ渡す', () => {
  const app = readyApp(paper);
  for (const fields of [{}, { shared: 'yes' }, { shared: true }, { photo: undefined, text: '明日10時' }]) app.post(read(fields));
  const requests = app.geminiCalls.map(({ payload }) => JSON.parse(payload));
  assert.deepEqual(requests.map(({ systemInstruction }) => /明日/.test(JSON.stringify(systemInstruction))), [false, false, true, true]);
  assert.deepEqual(requests.map(({ generationConfig }) => 'relative' in generationConfig.responseJsonSchema.properties.events.items.properties), [false, false, true, true]);
});

test('文章と写真の両方、どちらも無し、空、長すぎる文章は、Gemini に送らない', () => {
  const app = readyApp(paper);
  for (const fields of [{ text: '明日10時' }, { photo: undefined }, { photo: undefined, text: ' ' }, { photo: undefined, text: 'あ'.repeat(5001) }, { photo: undefined, text: 5 }]) {
    assert.deepEqual(app.post(read(fields)), { ok: false, error: 'bad_request' });
  }
  assert.deepEqual(app.geminiCalls, []);
});

test('写真に予定が無ければ no_event になる', () => {
  const app = readyApp(geminiAnswer({ events: [] }));
  assert.deepEqual(app.post(read()), { ok: false, error: 'no_event' });
});

test('写真を読むモデルが混んでいれば次を試し、全部だめなら quota になる', () => {
  const app = readyApp({ status: 429 }, { status: 503 }, paper);
  assert.equal(app.post(read()).ok, true);
  assert.notEqual(app.geminiCalls.at(-1).url, app.geminiCalls[0].url);

  const full = readyApp({ status: 429 });
  assert.deepEqual(full.post(read()), { ok: false, error: 'quota' });
  assert.equal(full.geminiCalls.length, 3);
});

test('写真への答えが全体として崩れていれば upstream になる', () => {
  const replies = [
    { status: 400, body: { error: { message: SECRET_DETAIL } } },
    { status: 200, body: SECRET_DETAIL },
    { status: 200, body: { promptFeedback: { blockReason: 'SAFETY' } } },
    { status: 200, body: { candidates: [{ content: { parts: [{ text: '{"events":[' }] } }] } },
    geminiAnswer(null),
    geminiAnswer({}),
    geminiAnswer({ events: 'なし' }),
    undefined,
  ];
  for (const reply of replies) {
    assert.deepEqual(readyApp(reply).post(read()), { ok: false, error: 'upstream' }, JSON.stringify(reply));
  }
});

test('JPEG でないもの、大きすぎるもの、壊れたものは、Gemini に送らない', () => {
  const app = readyApp(paper);
  const limit = 6 * 1024 * 1024;
  const jpeg = (data) => ({ mime: 'image/jpeg', data });
  const photos = [
    undefined,
    null,
    JPEG,
    {},
    { mime: 'image/png', data: JPEG },
    { data: JPEG },
    jpeg(undefined),
    jpeg(''),
    jpeg([JPEG]),
    jpeg('<script>'),
    jpeg('QUJ'),
    jpeg(`data:image/jpeg;base64,${JPEG}`),
    jpeg('A'.repeat(limit + 4)),
    jpeg(`${'A'.repeat(limit - 4)}A!AA`),
  ];
  for (const photo of photos) assert.deepEqual(app.post(read({ photo })), { ok: false, error: 'bad_request' });
  assertUntouched(app);
  assert.equal(app.post(read({ photo: jpeg('A'.repeat(limit)) })).ok, true);
});

test('確かめた予定が、専用のカレンダーに入る', () => {
  const app = readyApp();
  assert.deepEqual(app.post(save()), {
    ok: true,
    events: confirmed.map((event, index) => ({ id: eventId(index), ...event })),
  });
  assert.deepEqual([...app.calendars.values()].map(({ summary }) => summary), ['声の予定']);
  assert.deepEqual(
    app.events().map(({ id, summary, start, end }) => ({ id, summary, start, end })),
    [
      {
        id: eventId(0),
        summary: '演奏会',
        start: { dateTime: '2027-02-13T14:00:00+09:00', timeZone: 'Asia/Tokyo' },
        end: { dateTime: '2027-02-13T15:00:00+09:00', timeZone: 'Asia/Tokyo' },
      },
      { id: eventId(1), summary: '作品展', start: { date: '2027-02-22' }, end: { date: '2027-02-27' } },
      { id: eventId(2), summary: '申込の締切', start: { date: '2027-01-15' }, end: { date: '2027-01-16' } },
    ],
  );
  assert.deepEqual(app.geminiCalls, []);

  assert.deepEqual(app.post({ action: 'undo', key: KEY, id: eventId(1) }), { ok: true });
  assert.deepEqual(app.events().map((event) => event.id), [eventId(0), eventId(2)]);
});

test('読んだ下書きは、埋まっていればそのまま保存できる', () => {
  const app = readyApp(
    geminiAnswer({
      events: [
        printed('夜行バス', { month: 1, day: 3, time: '22:50', endTime: '6:20' }),
        printed('企画展', { month: 1, day: 9, endMonth: 2, endDay: 28, time: '9:30' }),
        printed('作品展', { month: 2, day: 22, endDay: 26 }),
      ],
    }),
  );
  const events = app.post(read()).drafts.map(({ title, date, time, endDate, endTime, allDay }) => ({
    title,
    start: allDay ? date : `${date}T${time}`,
    end: allDay ? endDate : `${endDate}T${endTime}`,
    allDay,
  }));
  assert.equal(app.post(save({ events })).ok, true);
  assert.deepEqual(
    app.events().map(({ start, end }) => [start.dateTime ?? start.date, end.dateTime ?? end.date]),
    [
      ['2027-01-03T22:50:00+09:00', '2027-01-04T06:20:00+09:00'],
      ['2027-01-09T09:30:00+09:00', '2027-03-01T00:00:00+09:00'],
      ['2027-02-22', '2027-02-27'],
    ],
  );
});

test('40件まで一度に入る', () => {
  const app = readyApp();
  assert.equal(app.post(save({ events: Array(40).fill(confirmed[0]) })).events.length, 40);
  assert.equal(app.events().length, 40);
});

test('同じ requestId で保存し直しても、予定は増えず、同じ返事になる', () => {
  const app = readyApp();
  const first = app.post(save());
  assert.deepEqual(app.post(save()), first);
  assert.equal(app.events().length, 3);
  app.post(save({ requestId: OTHER_ID }));
  assert.equal(app.events().length, 6);
});

test('保存が途中で失敗しても、送り直せば残りだけが入る', () => {
  const app = readyApp();
  app.calendarFault = (name, resource) => name === 'Events.insert' && resource.id === eventId(1) && 500;
  assert.deepEqual(app.post(save()), { ok: false, error: 'calendar' });
  assert.deepEqual(app.events().map((event) => event.id), [eventId(0)]);

  app.calendarFault = null;
  assert.equal(app.post(save()).ok, true);
  assert.deepEqual(app.events().map((event) => event.id), [eventId(0), eventId(1), eventId(2)]);
  assert.equal(app.calendars.size, 1);
});

test('ほかの処理が終わらないときは、保存も失敗を返す', () => {
  const app = readyApp();
  app.lockFree = false;
  assert.deepEqual(app.post(save()), { ok: false, error: 'calendar' });
  assert.deepEqual(app.calendarCalls, []);
});

test('保存する予定の、決まった項目以外はどこにも渡らない', () => {
  const app = readyApp();
  const [event] = confirmed;
  const extra = { ...event, title: ' 演奏会 ', id: 'other', attendees: ['someone'], phrase: '2月13日', doubts: ['past'] };
  assert.deepEqual(app.post(save({ events: [extra] })).events, [{ id: eventId(0), ...event }]);
  const [added] = app.events();
  assert.deepEqual(Object.keys(added).sort(), ['end', 'id', 'start', 'status', 'summary']);
  assert.deepEqual([added.id, added.summary], [eventId(0), '演奏会']);
});

test('形の違う予定が1件でもあれば、カレンダーに触れずに断る', () => {
  const app = readyApp();
  const [timed, days] = confirmed;
  const badEvents = [
    null,
    '演奏会',
    [],
    {},
    { ...timed, title: undefined },
    { ...timed, title: null },
    { ...timed, title: ' \u3000' },
    { ...timed, title: 5 },
    { ...timed, title: 'あ'.repeat(201) },
    { ...timed, allDay: undefined },
    { ...timed, allDay: 'false' },
    { ...timed, allDay: 0 },
    { ...timed, allDay: true },
    { ...days, allDay: false },
    { ...timed, start: null },
    { ...timed, end: undefined },
    { ...timed, start: [timed.start] },
    { ...timed, start: '2027-02-13T14:00:00' },
    { ...timed, start: '2027-02-13T14:00+09:00' },
    { ...timed, start: '2027-02-13 14:00' },
    { ...timed, end: '2027-02-13T24:00' },
    { ...timed, end: '2027-02-13T15:60' },
    { ...timed, end: '2027-02-30T15:00' },
    { ...timed, end: `${timed.end}\n` },
    { ...timed, end: timed.start },
    { ...timed, end: '2027-02-13T13:59' },
    { ...days, start: '2027-2-22' },
    { ...days, start: '2027-02-29' },
    { ...days, end: '2027-02-21' },
  ];
  for (const event of badEvents) {
    assert.deepEqual(app.post(save({ events: [timed, event] })), { ok: false, error: 'bad_request' }, JSON.stringify(event));
  }
  const badRequests = [
    { events: undefined },
    { events: null },
    { events: timed },
    { events: [] },
    { events: Array(41).fill(timed) },
    { requestId: undefined },
    { requestId: 'short' },
    { requestId: REQUEST_ID.toUpperCase() },
  ];
  for (const fields of badRequests) assert.deepEqual(app.post(save(fields)), { ok: false, error: 'bad_request' });
  assertUntouched(app);
  assert.equal(app.post(save({ events: [{ ...timed, title: 'あ'.repeat(200) }, { ...days, end: days.start }] })).ok, true);
});

test('Gemini の鍵が無くても、写真は not_ready になるだけで、保存はできる', () => {
  const app = startApp();
  assert.deepEqual(app.post(read()), { ok: false, error: 'not_ready' });
  assertUntouched(app);
  assert.equal(app.post(save()).ok, true);
  assert.equal(app.events().length, 3);
});

test('持ち主の鍵が違えば、写真も保存も断る', () => {
  const app = readyApp(paper);
  for (const key of ['x'.repeat(40), '', undefined, null]) {
    assert.deepEqual(app.post(read({ key })), { ok: false, error: 'auth' });
    assert.deepEqual(app.post(save({ key })), { ok: false, error: 'auth' });
  }
  assertUntouched(app);
});

test('写真と保存の返事にも、鍵、指示文、内部のエラーの文は出ない', () => {
  const app = readyApp(paper, { status: 400, body: { error: { message: `${SECRET_DETAIL} ${GEMINI_KEY}` } } }, undefined);
  app.post(read());
  app.post(read());
  app.post(read());
  app.calendarFault = () => 500;
  app.post(save());
  app.post(save({ events: [{ title: SECRET_DETAIL }] }));
  assert.deepEqual(
    app.responses.map((text) => JSON.parse(text).error),
    [undefined, undefined, 'upstream', 'upstream', 'calendar', 'bad_request'],
  );
  const instructions = JSON.parse(app.geminiCalls[0].payload).systemInstruction.parts[0].text;
  const secrets = [KEY, GEMINI_KEY, SECRET_DETAIL, ...instructions.split('\n').filter(Boolean)];
  for (const text of app.responses) for (const secret of secrets) assert.ok(!text.includes(secret));
});
