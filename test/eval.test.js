const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { geminiAnswer, geminiText, printed, spoken, GEMINI_KEY } = require('./fake-google.js');

const root = path.join(__dirname, '..');

// 本物の道具を別のフォルダに写し、通信だけを偽物に替えて動かす。
function prepare(t, { cases, replies, env = `GEMINI_API_KEY=${GEMINI_KEY}\n`, script = 'eval.mjs', folder = 'test' }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'koe-eval-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const folder of ['gas', 'tools']) fs.cpSync(path.join(root, folder), path.join(dir, folder), { recursive: true });
  const answers = path.join(dir, folder);
  fs.mkdirSync(answers, { recursive: true });
  fs.writeFileSync(path.join(answers, 'dev.json'), JSON.stringify(cases));
  if (env) fs.writeFileSync(path.join(dir, '.env'), env);
  const log = path.join(dir, 'requests.log');
  fs.writeFileSync(log, '');
  const fakeFetch = path.join(dir, 'fake-fetch.mjs');
  fs.writeFileSync(
    fakeFetch,
    `import fs from 'node:fs';
const replies = ${JSON.stringify(replies)};
globalThis.fetch = async (url, { body }) => {
  const [part] = JSON.parse(body).contents[0].parts;
  const say = part.text ?? Buffer.from(part.inlineData.data, 'base64').toString();
  fs.appendFileSync(${JSON.stringify(log)}, say + '\\n');
  const list = replies[say];
  const reply = list.length > 1 ? list.shift() : list[0];
  return Response.json(reply.body, { status: reply.status });
};`,
  );
  return {
    dir,
    run(...args) {
      fs.writeFileSync(log, '');
      const { status, stdout, stderr } = spawnSync(
        process.execPath,
        ['--import', pathToFileURL(fakeFetch).href, path.join(dir, 'tools', script), 'dev', '--rpm', '600000', ...args],
        { cwd: dir, encoding: 'utf8' },
      );
      return { status, output: stdout + stderr, requests: fs.readFileSync(log, 'utf8').split('\n').filter(Boolean) };
    },
    results: (name = 'results-dev.json') => JSON.parse(fs.readFileSync(path.join(answers, name), 'utf8')),
  };
}

const answer = (time) => geminiAnswer({ events: [spoken('歯医者の予約', { date: '2026-12-26', time })] });
const busy = (status) => ({
  status,
  body: { error: { status: 'BUSY', details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '0.01s' }] } },
});
const dentist = (id) => ({
  id,
  now: '2026-12-25T10:00',
  say: id,
  events: [{ title: '歯医者', start: '2026-12-26T15:00', end: '2026-12-26T16:00', allDay: false }],
});

test('正解、不正解、未実施を分け、続きから始められる', (t) => {
  const { run, results } = prepare(t, {
    cases: ['right', 'wrong', 'retried', 'broken', 'unanswered'].map(dentist),
    replies: {
      right: [answer('3:00')],
      wrong: [answer('4:00')],
      retried: [busy(429), busy(500), answer('15:00')],
      broken: [{ status: 200, body: { candidates: [] } }],
      unanswered: [busy(503)],
    },
  });
  const first = run();
  assert.deepEqual(
    results().map(({ id, pass }) => [id, pass]),
    [['right', true], ['wrong', false], ['retried', true], ['broken', false], ['unanswered', null]],
  );
  assert.equal(first.status, 1);
  assert.match(first.output, /5件中 2件 \(不正解 2件、未実施 1件\)/);
  assert.ok(!first.output.includes(GEMINI_KEY));

  const second = run();
  assert.deepEqual([...new Set(second.requests)], ['unanswered']);
});

test('予定が多い答えや足りない答えは、正解にしない', (t) => {
  const one = spoken('歯医者', { date: '2026-12-26', time: '15:00' });
  const { run, results } = prepare(t, {
    cases: ['extra', 'missing'].map(dentist),
    replies: {
      extra: [geminiAnswer({ events: [one, one] })],
      missing: [geminiAnswer({ events: [] })],
    },
  });
  assert.equal(run().status, 0);
  assert.deepEqual(results().map(({ pass }) => pass), [false, false]);
});

test('音声のフォルダを渡すと、正しい文ではなく、聞き取った文字を読み取りに回す', (t) => {
  const { dir, run, results } = prepare(t, {
    cases: ['a1', 'a2'].map(dentist),
    replies: { 'sound of a1': [geminiText('あした3時に歯医者')], あした3時に歯医者: [answer('3:00')] },
  });
  fs.writeFileSync(path.join(dir, 'a1.wav'), 'sound of a1');
  assert.deepEqual(run('--audio', dir).requests, ['sound of a1', 'あした3時に歯医者']);
  assert.deepEqual(results('results-dev-audio.json').map(({ pass }) => pass), [true, null]);
});

test('鍵が使えないときは、すぐに止まる', (t) => {
  const { run } = prepare(t, {
    cases: [dentist('a')],
    replies: { a: [{ status: 400, body: { error: { message: `bad ${GEMINI_KEY}`, details: [{ reason: 'API_KEY_INVALID' }] } } }] },
  });
  const { status, output, requests } = run();
  assert.equal(status, 1);
  assert.equal(requests.length, 1);
  assert.match(output, /鍵/);
  assert.ok(!output.includes(GEMINI_KEY));
});

test('鍵が無ければ、送らずに理由を出して終わる', (t) => {
  const { run } = prepare(t, { cases: [dentist('a')], replies: {}, env: null });
  const { status, output, requests } = run();
  assert.equal(status, 1);
  assert.match(output, /GEMINI_API_KEY/);
  assert.deepEqual(requests, []);
});

// ---- 写真の採点 ----

const saturday = { month: 1, day: 9, weekday: '土' };
const fair = { title: '市', start: '2027-01-09T10:00', end: '2027-01-09T16:00', allDay: false };
const deadline = { title: '締切', start: '2027-01-05', end: '2027-01-05', allDay: true };
const covered = { title: '面談', date: null, time: '10:00', endDate: null, endTime: '11:00', allDay: false };

function photoCases(t, replies, cases) {
  const prepared = prepare(t, {
    script: 'photos/eval.mjs',
    folder: 'test/photos',
    cases: Object.entries(cases).map(([id, events]) => ({ id, kind: 'チラシ', paper: id, now: '2026-12-25T10:00', events })),
    replies: Object.fromEntries(Object.entries(replies).map(([id, events]) => [id, [geminiAnswer({ events })]])),
  });
  fs.mkdirSync(path.join(prepared.dir, 'test/photos/images'));
  for (const id of Object.keys(cases)) fs.writeFileSync(path.join(prepared.dir, 'test/photos/images', `${id}.jpg`), id);
  return prepared;
}

test('写真は、件数と日時が全部合ったものだけを正解にする', (t) => {
  const market = printed('冬の市', { ...saturday, time: '10:00', endTime: '16:00' });
  const entry = printed('申込の締切', { month: 1, day: 5 });
  const { run, results } = photoCases(t, {
    right: [market, entry],
    reordered: [entry, market],
    missing: [market],
    extra: [market, entry, entry],
    otherEnd: [{ ...market, endTime: '15:00' }, entry],
    leftEmpty: [{ ...market, unreadable: ['endTime'] }, entry],
  }, Object.fromEntries(['right', 'reordered', 'missing', 'extra', 'otherEnd', 'leftEmpty'].map((id) => [id, [fair, deadline]])));
  const { status, output } = run();
  assert.equal(status, 0);
  assert.deepEqual(results().filter(({ pass }) => pass).map(({ id }) => id), ['right', 'reordered']);
  assert.match(output, /6枚中 2枚 \(不正解 4枚、未実施 0枚\)/);
  assert.match(output, /読めるところを空けた: 1か所 leftEmpty 市のendTime/);
});

test('読めないところを埋めた写真と、空けた写真を見分ける', (t) => {
  const meeting = { ...printed('面談', saturday), time: '10:00', endTime: '11:00' };
  const { run, results } = photoCases(t, {
    honest: [{ ...meeting, day: null, unreadable: ['date'] }],
    guessed: [meeting],
    allDay: [{ ...meeting, time: null, endTime: null }],
  }, { honest: [covered], guessed: [covered], allDay: [{ ...covered, date: '2027-01-09', endDate: '2027-01-09', time: null, endTime: null }] });
  const { output } = run();
  assert.deepEqual(results().map(({ pass, guessed }) => [pass, guessed]), [
    [true, []],
    [false, ['面談のdate', '面談のendDate']],
    [false, ['面談のtime', '面談のendTime']],
  ]);
  assert.match(output, /読めないところを埋めた: 4か所/);
});
