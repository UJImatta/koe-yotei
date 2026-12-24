// 持ち主の鍵を作り、端末の登録ページを用意する。できたものは private/ と gas/Owner.js に置き、リポジトリには入れない。
//   node tools/owner.mjs key                  鍵を作り直す。このあと Apps Script に送ってデプロイする
//   node tools/owner.mjs connect <デプロイID>  Gemini の鍵を Apps Script に預け、private/register.html を作る
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = path.join(import.meta.dirname, '..');
const at = (...parts) => path.join(root, ...parts);
const PAGE = 'https://ujimatta.github.io/koe-yotei/';
const [command, deploymentId] = process.argv.slice(2);

if (command === 'key') makeKey();
else if (command === 'connect' && /^[A-Za-z0-9_-]+$/.test(deploymentId ?? '')) await connect();
else {
  console.error('使い方: node tools/owner.mjs key | connect <デプロイID>');
  process.exitCode = 1;
}

function makeKey() {
  const key = crypto.randomBytes(32).toString('base64url');
  const hash = crypto.createHash('sha256').update(key).digest('base64');
  makePrivateFolder();
  fs.writeFileSync(at('private', 'key'), key);
  fs.writeFileSync(at('gas', 'Owner.js'), `const OWNER_KEY_HASH = '${hash}';\n`);
  console.log('鍵を作りました。gas/ を送ってデプロイしてください。');
}

// 中のファイルも本人しか読めない。Windows では mode が効かないので icacls を使う。
function makePrivateFolder() {
  fs.mkdirSync(at('private'), { recursive: true, mode: 0o700 });
  if (process.platform !== 'win32') return fs.chmodSync(at('private'), 0o700);
  const me = os.userInfo().username;
  execFileSync('icacls', [at('private'), '/inheritance:r', '/grant:r', `${me}:(OI)(CI)F`], { stdio: 'ignore' });
}

async function connect() {
  makePrivateFolder();
  const key = fs.readFileSync(at('private', 'key'), 'utf8');
  const gemini = /^GEMINI_API_KEY=(.+)$/m.exec(fs.readFileSync(at('.env'), 'utf8'))[1].trim();
  const response = await fetch(`https://script.google.com/macros/s/${deploymentId}/exec`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify({ action: 'setup', key, gemini }),
  });
  const reply = await response.json().catch(() => ({ error: `HTTP ${response.status}。authorize の実行がまだかもしれません` }));
  if (!reply.ok) throw new Error(`設定できませんでした: ${reply.error}`);
  writeRegisterPage(`${PAGE}#${deploymentId}.${key}`);
  console.log('設定しました。private/register.html を開いて端末を登録してください。');
}

function writeRegisterPage(link) {
  const svg = execFileSync(process.execPath, [at('node_modules', 'qrcode', 'bin', 'qrcode'), '-t', 'svg', link], { encoding: 'utf8' });
  fs.writeFileSync(at('private', 'register.html'), `<!doctype html>
<html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="referrer" content="no-referrer">
<title>声の予定 端末の登録</title>
<style>body{font:16px/1.8 system-ui,sans-serif;max-width:34rem;margin:3rem auto;padding:0 1rem;color:#1c242c}svg{width:18rem;display:block}textarea{width:100%;height:7rem}</style>
<h1>端末の登録</h1>
<p>このページは鍵そのものです。人に見せたり、画面を撮って送ったりしないでください。</p>
<h2>スマホ</h2>
<p>カメラで読み取って開きます。iPhoneは先に <a href="${PAGE}">${PAGE}</a> をホーム画面に追加し、そのアプリの欄に下のリンクを貼り付けます。</p>
${svg}
<h2>このPC</h2>
<p><a href="${link}">このPCのブラウザを登録する</a></p>
<h2>リンク</h2>
<textarea readonly>${link}</textarea>
</html>
`);
}
