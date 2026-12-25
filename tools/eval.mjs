// 使い方: node tools/eval.mjs <gold|dev> [--audio フォルダ] [--rpm 12]
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { NoAnswer, ROOT, createGemini, readApiKey, runAll, saveJson, stop } from './gemini.mjs';
import loadGas from './load-gas.js';

const { HEARING_MODELS, READING_MODELS, buildHearingRequest, buildReadingRequest, parseHearing, parseReading } =
  loadGas(['Core.js'])(
    '({ HEARING_MODELS, READING_MODELS, buildHearingRequest, buildReadingRequest, parseHearing, parseReading })',
  );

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
