// 使い方: node tools/eval.mjs <gold|dev> [--audio フォルダ] [--rpm 12]
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs, parseEnv } from 'node:util';
import loadGas from './load-gas.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CACHE_DIR = path.join(ROOT, 'test', '.eval-cache');
const PARALLEL = 8;
const MAX_ATTEMPTS = 5;
const REQUEST_TIMEOUT_MS = 120_000;
const LONGEST_WAIT_MS = 120_000;

const { HEARING_MODELS, READING_MODELS, modelUrl, buildHearingRequest, buildReadingRequest, parseHearing, parseReading } =
  loadGas(['Core.js'])(
    '({ HEARING_MODELS, READING_MODELS, modelUrl, buildHearingRequest, buildReadingRequest, parseHearing, parseReading })',
  );
// 無料枠の1分あたりの回数は、上位の Flash が軽いモデルの半分もない。
const HEAVY_MODEL_PACE = 0.35;

class NoAnswer extends Error {}
class ModelBusy extends NoAnswer {}

function stop(message) {
  console.error(message);
  process.exit(1);
}

function readOptions() {
  const usage = '使い方: node tools/eval.mjs <gold|dev> [--audio フォルダ] [--rpm 12]';
  let parsed;
  try {
    parsed = parseArgs({
      allowPositionals: true,
      options: { audio: { type: 'string' }, rpm: { type: 'string', default: '12' } },
    });
  } catch {
    stop(usage);
  }
  const { values, positionals } = parsed;
  const rpm = Number(values.rpm);
  if (positionals.length !== 1 || !['gold', 'dev'].includes(positionals[0]) || !(rpm > 0)) stop(usage);
  return { set: positionals[0], audioDir: values.audio, rpm };
}

function readApiKey() {
  const file = path.join(ROOT, '.env');
  const key = fs.existsSync(file) ? parseEnv(fs.readFileSync(file, 'utf8')).GEMINI_API_KEY : '';
  if (!key) {
    stop('Gemini の鍵がありません。リポジトリ直下の .env に GEMINI_API_KEY=... を書いてから、もう一度実行してください。');
  }
  return key;
}

function createPacer(rpm) {
  let next = 0;
  let line = Promise.resolve();
  return {
    turn() {
      line = line.then(async () => {
        while (Date.now() < next) await sleep(next - Date.now());
        next = Date.now() + 60_000 / rpm;
      });
      return line;
    },
    pause(ms) {
      next = Math.max(next, Date.now() + ms);
    },
  };
}

function createGemini({ key, rpm }) {
  const pacers = new Map();
  const pacerOf = (model) => {
    if (!pacers.has(model)) pacers.set(model, createPacer(model.includes('lite') ? rpm : rpm * HEAVY_MODEL_PACE));
    return pacers.get(model);
  };
  const usedUp = new Map();

  async function askModel(model, body) {
    let reason;
    const pacer = pacerOf(model);
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      if (!usedUp.has(model)) await pacer.turn();
      if (usedUp.has(model)) throw new ModelBusy(usedUp.get(model));
      let response;
      let payload;
      try {
        response = await fetch(modelUrl(model), {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
          body,
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        payload = await response.json();
      } catch (error) {
        reason = `通信の失敗 (${error.name})`;
        await sleep(backoff(attempt));
        continue;
      }
      if (response.ok) return payload;

      const error = payload.error ?? {};
      const details = JSON.stringify(error.details ?? []);
      reason = `${response.status} ${error.status ?? ''} ${error.message ?? ''}`.replaceAll(key, '***').trim();
      if ([401, 403, 404].includes(response.status) || details.includes('API_KEY_INVALID')) {
        stop(`鍵かモデル名が使えないため、止めました。\n${model}: ${reason}`);
      }
      if (response.status !== 429 && response.status < 500) throw new NoAnswer(`${model}: ${reason}`);

      const wait = serverDelay(response, error) ?? backoff(attempt);
      if (details.includes('PerDay') || wait > LONGEST_WAIT_MS) {
        usedUp.set(model, reason);
        throw new ModelBusy(reason);
      }
      if (response.status === 429) pacer.pause(wait);
      else await sleep(wait);
    }
    throw new ModelBusy(reason);
  }

  return async function ask(models, request) {
    const body = JSON.stringify(request);
    const cached = models.map((model) => ({ model, file: cacheFile(model, body) })).find(({ file }) => fs.existsSync(file));
    if (cached) return { model: cached.model, payload: JSON.parse(fs.readFileSync(cached.file, 'utf8')) };

    const reasons = [];
    for (const model of models) {
      try {
        const payload = await askModel(model, body);
        saveJson(cacheFile(model, body), payload);
        return { model, payload };
      } catch (error) {
        if (!(error instanceof ModelBusy)) throw error;
        reasons.push(`${model}: ${error.message}`);
      }
    }
    throw new NoAnswer(reasons.join(' / '));
  };
}

async function runAll(cases, work) {
  const rows = [];
  let next = 0;
  const worker = async () => {
    while (next < cases.length) {
      const index = next++;
      rows[index] = await work(cases[index]);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  return rows;
}

function backoff(attempt) {
  return 1000 * 2 ** attempt;
}

function serverDelay(response, error) {
  const info = (error.details ?? []).find((detail) => detail['@type']?.endsWith('RetryInfo'));
  const seconds = Number.parseFloat(info?.retryDelay ?? response.headers.get('retry-after'));
  return Number.isFinite(seconds) ? seconds * 1000 : undefined;
}

function cacheFile(model, body) {
  return path.join(CACHE_DIR, `${crypto.createHash('sha256').update(`${model}\n${body}`).digest('hex')}.json`);
}

function saveJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, `${JSON.stringify(value, null, 2)}\n`);
  fs.renameSync(`${file}.tmp`, file);
}

function readAudio(id, audioDir) {
  const file = path.join(audioDir, `${id}.wav`);
  if (!fs.existsSync(file)) throw new NoAnswer(`音声がありません: ${id}.wav`);
  return { mime: 'audio/wav', data: fs.readFileSync(file).toString('base64') };
}

function slot({ start, end, allDay }) {
  return JSON.stringify([start, end, allDay]);
}

function slots(events) {
  return JSON.stringify(events.map(slot).sort());
}

function countTitles(expected, actual) {
  const rest = [...actual];
  return expected.filter((want) => {
    const index = rest.findIndex((got) => slot(got) === slot(want) && got.title.includes(want.title));
    if (index >= 0) rest.splice(index, 1);
    return index >= 0;
  }).length;
}

async function runCase(testCase, { ask, audioDir }) {
  const { id, now, say, events: expected } = testCase;
  const row = { id, now, say, heardBy: null, heard: null, model: null, expected, actual: null, pass: null, titlesMatched: 0 };
  let answer;
  try {
    if (audioDir) {
      const hearing = await ask(HEARING_MODELS, buildHearingRequest(readAudio(id, audioDir)));
      row.heardBy = hearing.model;
      row.heard = parseHearing(hearing.payload);
    }
    answer = await ask(READING_MODELS, buildReadingRequest(row.heard ?? say, now));
  } catch (error) {
    if (!(error instanceof NoAnswer)) throw error;
    return { ...row, error: error.message };
  }
  row.model = answer.model;
  try {
    row.actual = parseReading(answer.payload, now);
  } catch (error) {
    return { ...row, pass: false, error: `答えの形が崩れています (${error.message})` };
  }
  return { ...row, pass: slots(row.actual) === slots(expected), titlesMatched: countTitles(expected, row.actual) };
}

function report(rows, resultFile) {
  const show = (events) => (events ?? []).map(({ title, start, end }) => `${title} ${start}〜${end}`).join(' | ') || 'なし';
  for (const row of rows.filter(({ pass }) => pass !== true)) {
    console.log(`\n${row.pass === null ? '未実施' : '不正解'} ${row.id}: ${row.say} (今 ${row.now})`);
    if (row.heard) console.log(`  聞き取り: ${row.heard}`);
    if (row.error) console.log(`  理由: ${row.error}`);
    if (row.pass === false) console.log(`  正解: ${show(row.expected)}\n  答え: ${show(row.actual)}`);
  }

  const passed = rows.filter(({ pass }) => pass === true).length;
  const failed = rows.filter(({ pass }) => pass === false).length;
  const notRun = rows.length - passed - failed;
  const answered = rows.filter(({ pass }) => pass !== null);
  const titles = answered.reduce((sum, { expected }) => sum + expected.length, 0);
  const titlesMatched = answered.reduce((sum, row) => sum + row.titlesMatched, 0);

  console.log(`\n日時の正解: ${rows.length}件中 ${passed}件 (不正解 ${failed}件、未実施 ${notRun}件)`);
  console.log(`予定の名前: 答えが返った${titles}予定のうち、日時も名前も合ったもの ${titlesMatched}予定`);
  for (const [role, field] of [['聞き取り', 'heardBy'], ['読み取り', 'model']]) {
    for (const model of new Set(rows.map((row) => row[field]).filter(Boolean))) {
      const used = rows.filter((row) => row[field] === model);
      console.log(`${role} ${model}: ${used.length}件中 ${used.filter(({ pass }) => pass).length}件正解`);
    }
  }
  if (notRun) console.log(`未実施の${notRun}件は、APIの失敗などで答えがなく、正解に数えていません。もう一度実行すると続きから始めます。`);
  console.log(`結果: ${path.relative(process.cwd(), resultFile)}`);
  return notRun;
}

const { set, audioDir, rpm } = readOptions();
const ask = createGemini({ key: readApiKey(), rpm });
const cases = JSON.parse(fs.readFileSync(path.join(ROOT, 'test', `${set}.json`), 'utf8'));
const rows = await runAll(cases, (testCase) => runCase(testCase, { ask, audioDir }));
const resultFile = path.join(ROOT, 'test', `results-${set}${audioDir ? '-audio' : ''}.json`);
saveJson(resultFile, rows);
process.exitCode = report(rows, resultFile) ? 1 : 0;
