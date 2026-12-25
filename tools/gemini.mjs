// 採点の道具が使う、Gemini とのやりとり。無料枠の速さを守り、返った答えを取っておいて続きから始められるようにする。
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import loadGas from './load-gas.js';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));
const CACHE_DIR = path.join(ROOT, 'test', '.eval-cache');
const PARALLEL = 8;
const MAX_ATTEMPTS = 5;
const REQUEST_TIMEOUT_MS = 120_000;
const LONGEST_WAIT_MS = 120_000;

// 無料枠の1分あたりの回数は、上位の Flash が軽いモデルの半分もない。
const HEAVY_MODEL_PACE = 0.35;

const modelUrl = loadGas(['Core.js'])('modelUrl');

export class NoAnswer extends Error {}
class ModelBusy extends NoAnswer {}

export function stop(message) {
  console.error(message);
  process.exit(1);
}

export function readApiKey() {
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

export function createGemini({ key, rpm }) {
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

export async function runAll(cases, work) {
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

export function saveJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, `${JSON.stringify(value, null, 2)}\n`);
  fs.renameSync(`${file}.tmp`, file);
}
