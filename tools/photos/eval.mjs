// 使い方: node tools/photos/eval.mjs <gold|hidden|dev|share|share-dev> [--shared] [--rpm 12]
// --shared を付けると、紙の写真を、ほかのアプリから共有されたものとして読む。
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { NoAnswer, ROOT, createGemini, readApiKey, runAll, saveJson, stop } from '../gemini.mjs';
import loadGas from '../load-gas.js';

const DIR = path.join(ROOT, 'test', 'photos');
const { DRAFT_MODELS, buildDraftRequest, parseDrafts } = loadGas(['Core.js'])('({ DRAFT_MODELS, buildDraftRequest, parseDrafts })');
const SETS = ['gold', 'hidden', 'dev', 'share', 'share-dev'];
const WHEN = ['date', 'time', 'endDate', 'endTime'];

function readOptions() {
  const usage = `使い方: node tools/photos/eval.mjs <${SETS.join('|')}> [--shared] [--rpm 12]`;
  let parsed;
  try {
    parsed = parseArgs({ allowPositionals: true, options: { rpm: { type: 'string', default: '12' }, shared: { type: 'boolean', default: false } } });
  } catch {
    stop(usage);
  }
  const { values, positionals } = parsed;
  const rpm = Number(values.rpm);
  if (positionals.length !== 1 || !SETS.includes(positionals[0]) || !(rpm > 0)) stop(usage);
  const [set] = positionals;
  if (set.startsWith('share')) return { set, rpm, isShared: true, name: set };
  return { set, rpm, isShared: values.shared, name: values.shared ? `${set}-shared` : set };
}

// 読める紙の正解は予定の形、読めないところのある紙の正解は下書きの形で書いてある。
function toDraft({ title, start, end, allDay, ...draft }) {
  if (start === undefined) return { title, allDay, ...draft };
  const [date, time = null] = start.split('T');
  const [endDate, endTime = null] = end.split('T');
  return { title, date, time, endDate, endTime, allDay };
}

const slot = (draft) => JSON.stringify([...WHEN.map((field) => draft[field]), draft.allDay]);
const slots = (drafts) => JSON.stringify(drafts.map(slot).sort());

const isEmpty = (draft, field) => draft[field] === null && !(draft.allDay && field.toLowerCase().endsWith('time'));

function pairUp(expected, actual) {
  const rest = [...actual];
  const likeness = (want, got) => WHEN.filter((field) => got[field] === want[field]).length + 2 * (got.title ?? '').includes(want.title);
  return expected.map((want) => {
    const best = rest.reduce((a, b) => (likeness(want, b) > likeness(want, a) ? b : a), rest[0]);
    rest.splice(rest.indexOf(best), 1);
    return [want, best];
  }).filter(([, got]) => got);
}

function judge(expected, actual) {
  const fields = pairUp(expected, actual).flatMap(([want, got]) => WHEN.map((field) => ({
    name: `${want.title}の${field}`,
    hidden: isEmpty(want, field),
    empty: isEmpty(got, field),
  })));
  return {
    pass: slots(actual) === slots(expected),
    guessed: fields.filter(({ hidden, empty }) => hidden && !empty).map(({ name }) => name),
    leftEmpty: fields.filter(({ hidden, empty }) => !hidden && empty).map(({ name }) => name),
  };
}

async function runCase({ id, kind, paper, text, now, events }, isShared, ask) {
  const expected = events.map(toDraft);
  const row = { id, kind, paper, now, model: null, expected, actual: null, pass: null, guessed: [], leftEmpty: [] };
  const photo = () => ({ mime: 'image/jpeg', data: fs.readFileSync(path.join(DIR, 'images', `${id}.jpg`)).toString('base64') });
  try {
    const { model, payload } = await ask(DRAFT_MODELS, buildDraftRequest({ ...(text ? { text } : { photo: photo() }), isShared }));
    row.model = model;
    row.actual = parseDrafts(payload, now);
  } catch (error) {
    if (error instanceof NoAnswer) return { ...row, error: error.message };
    if (row.model) return { ...row, pass: false, error: `答えの形が崩れています (${error.message})` };
    throw error;
  }
  return { ...row, ...judge(expected, row.actual) };
}

function report(rows, resultFile) {
  const show = (drafts) => (drafts ?? []).map((draft) =>
    `\n    ${draft.title} ${draft.date} ${draft.allDay ? '終日' : draft.time}〜${draft.endDate} ${draft.allDay ? '' : draft.endTime}`).join('') || 'なし';
  for (const row of rows.filter(({ pass }) => pass !== true)) {
    console.log(`\n${row.pass === null ? '未実施' : '不正解'} ${row.id}: ${row.paper} (今 ${row.now}、${row.model})`);
    if (row.error) console.log(`  理由: ${row.error}`);
    if (row.pass === false) console.log(`  正解: ${show(row.expected)}\n  答え: ${show(row.actual)}`);
  }

  const passed = rows.filter(({ pass }) => pass === true).length;
  const failed = rows.filter(({ pass }) => pass === false).length;
  const notRun = rows.length - passed - failed;
  const guessed = rows.flatMap(({ id, guessed }) => guessed.map((name) => `${id} ${name}`));
  const leftEmpty = rows.flatMap(({ id, leftEmpty }) => leftEmpty.map((name) => `${id} ${name}`));
  console.log(`\n件数と日時が全部合ったもの: ${rows.length}件中 ${passed}件 (不正解 ${failed}件、未実施 ${notRun}件)`);
  console.log(`読めないところを埋めた: ${guessed.length}か所 ${guessed.join('、')}`);
  console.log(`読めるところを空けた: ${leftEmpty.length}か所 ${leftEmpty.join('、')}`);
  for (const model of new Set(rows.map((row) => row.model).filter(Boolean))) {
    const used = rows.filter((row) => row.model === model);
    console.log(`${model}: ${used.length}件中 ${used.filter(({ pass }) => pass).length}件正解`);
  }
  if (notRun) console.log(`未実施の${notRun}件は、APIの失敗などで答えがなく、正解に数えていません。もう一度実行すると続きから始めます。`);
  console.log(`結果: ${path.relative(process.cwd(), resultFile)}`);
  return notRun;
}

const { set, rpm, isShared, name } = readOptions();
const ask = createGemini({ key: readApiKey(), rpm });
const cases = JSON.parse(fs.readFileSync(path.join(DIR, `${set}.json`), 'utf8'));
const rows = await runAll(cases, (testCase) => runCase(testCase, isShared, ask));
const resultFile = path.join(DIR, `results-${name}.json`);
saveJson(resultFile, rows);
process.exitCode = report(rows, resultFile) ? 1 : 0;
