import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { encodeWav } from '../docs/logic.mjs';
import { segments, withExif } from '../tools/photos/exif.mjs';

const DOCS = path.join(import.meta.dirname, '..', 'docs');
const SITE = 'https://voice.test/';
const TYPES = { html: 'text/html', mjs: 'text/javascript', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', png: 'image/png' };
const KEY = 'k'.repeat(40);
const REGISTRATION = `AKfycb_1.${KEY}`;
const PAPER = path.join(import.meta.dirname, 'photos', 'images', 'g01.jpg');

// マイクの代わりに流す、とぎれとぎれの声のような音。
const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'koe-yotei-'));
const voice = path.join(folder, 'voice.wav');
fs.writeFileSync(voice, encodeWav(Float32Array.from({ length: 48000 * 3 }, (_, i) => {
  const t = i / 48000;
  const syllable = Math.max(0, Math.sin(2 * Math.PI * 3 * t));
  return 0.3 * syllable * [1, 2, 3, 5].reduce((sum, n) => sum + Math.sin(2 * Math.PI * 180 * n * t) / n, 0);
}), 48000));

const [browser, skip] = await chromium
  .launch({
    channel: 'chrome',
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${voice}`],
  })
  .then((found) => [found, false], (error) => {
    if (/is not found/.test(error.message)) return [null, 'この PC に Chrome がありません'];
    throw error;
  });
// 共有の受け渡し役は、作りものの住所では動かない。GitHub Pages と同じく、POST は断る。
const server = http.createServer((request, response) => {
  const name = new URL(request.url, 'http://localhost').pathname.replace('/koe-yotei/', '') || 'index.html';
  const file = path.join(DOCS, name);
  if (request.method !== 'GET' || !fs.existsSync(file)) return response.writeHead(405).end();
  response.writeHead(200, { 'content-type': TYPES[name.split('.').pop()] ?? 'application/json' }).end(fs.readFileSync(file));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const LOCAL = `http://localhost:${server.address().port}/koe-yotei/`;

after(async () => {
  server.close();
  await browser?.close();
  fs.rmSync(folder, { recursive: true });
});

const timed = (title, day, changes = {}) => ({
  title, date: day, time: '10:00', endDate: day, endTime: '11:30', allDay: false, phrase: `${title} 10:00〜11:30`, doubts: [], ...changes,
});
const TWO_AND_A_GAP = [
  timed('体操', '2027-01-13'),
  timed('排水管清掃', null, { phrase: '1月□日(火) 10:00〜11:30' }),
  timed('囲碁', '2027-01-18', { doubts: ['weekday'] }),
];
const NAMELESS = timed(null, '2027-01-20', { phrase: '□□□ 1月20日(水) 10:00〜11:30' });

const answering = (drafts) => (body) => ({
  read: () => ({ ok: true, drafts }),
  save: () => ({ ok: true, events: body.events.map((event, i) => ({ id: `koe${body.requestId}0${i}`, ...event })) }),
  undo: () => ({ ok: true }),
})[body.action]();

async function open({ reply = answering(TWO_AND_A_GAP), registered = true, hash = '', camera = false, site = SITE } = {}) {
  const context = await browser.newContext({
    viewport: { width: 360, height: 640 },
    locale: 'ja-JP',
    permissions: ['microphone'],
    storageState: {
      cookies: [],
      origins: registered
        ? [{ origin: new URL(site).origin, localStorage: [{ name: 'koe-yotei.registration', value: REGISTRATION }] }]
        : [],
    },
  });
  const sent = [];
  await context.route(`${SITE}**`, (route) => {
    const name = new URL(route.request().url()).pathname.slice(1) || 'index.html';
    return route.fulfill({ path: path.join(DOCS, name), contentType: TYPES[name.split('.').pop()] });
  });
  await context.route('https://script.google.com/**', (route) => {
    sent.push(route.request().postData());
    const answer = reply(JSON.parse(sent.at(-1)), sent.length);
    if (answer === 'offline') return route.abort();
    return route.fulfill({ json: answer, headers: { 'access-control-allow-origin': '*' } });
  });
  if (camera) {
    await context.addInitScript(() => Object.defineProperty(HTMLInputElement.prototype, 'capture', { value: '' }));
  }
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (line) => { if (/Content Security Policy/.test(line.text())) errors.push(line.text()); });
  await page.goto(site + hash);

  return {
    page,
    sent,
    bodies: () => sent.map((text) => JSON.parse(text)),
    row: (n) => page.locator('#drafts > li').nth(n),
    status: () => page.locator('#status-title').textContent(),
    waitFor: (state) => page.waitForSelector(`body[data-state="${state}"]`),
    async pick(file, button = '画像を選ぶ') {
      const [chooser] = await Promise.all([
        page.waitForEvent('filechooser'),
        page.getByRole('button', { name: button }).click(),
      ]);
      await chooser.setFiles(file);
      return chooser;
    },
    /** Sends what Android sends when another app shares something, and waits for the page that takes it. */
    async share({ files = [], ...words }) {
      await page.evaluate(() => navigator.serviceWorker.ready);
      await page.goto('about:blank');
      const fields = Object.keys(words).map((name) => `<textarea name="${name}"></textarea>`).join('');
      await page.setContent(`<form method="post" enctype="multipart/form-data" action="${LOCAL}share">${fields}<input type="file" name="picture" multiple><button>共有</button></form>`);
      for (const [name, value] of Object.entries(words)) await page.fill(`[name=${name}]`, value);
      await page.setInputFiles('input', files);
      await page.click('button');
      await page.waitForURL(LOCAL);
    },
    async close() {
      const focus = await page.evaluate(() => {
        const node = document.activeElement;
        return node === document.body ? 'nowhere' : node.checkVisibility({ visibilityProperty: true });
      });
      await context.close();
      assert.deepEqual(errors, []);
      return focus;
    },
  };
}

describe('画面', { skip, concurrency: true }, () => {
  it('写真は、位置情報を落とし、向きを直し、2048px までにして送る', async () => {
    const app = await open({ camera: true });
    // 横に寝たまま保存された写真。左半分が赤なので、正しい向きにすると上半分が赤になる。
    const lying = await app.page.evaluate(() => {
      const canvas = Object.assign(document.createElement('canvas'), { width: 3000, height: 1500 });
      const context = canvas.getContext('2d');
      for (const [color, x] of [['#f00', 0], ['#00f', 1500]]) {
        context.fillStyle = color;
        context.fillRect(x, 0, 1500, 1500);
      }
      return canvas.toDataURL('image/jpeg').split(',')[1];
    });
    const taken = withExif(Buffer.from(lying, 'base64'), 6);
    assert.ok(segments(taken).includes('Exif'));

    const chooser = await app.pick({ name: 'IMG_1.jpg', mimeType: 'image/jpeg', buffer: taken }, '写真を撮る');
    assert.equal(await chooser.element().getAttribute('capture'), 'environment');
    await app.waitFor('reviewing');

    const [body] = app.bodies();
    assert.deepEqual(Object.keys(body), ['key', 'action', 'photo']);
    assert.deepEqual([body.key, body.action, body.photo.mime], [KEY, 'read', 'image/jpeg']);
    const bytes = Buffer.from(body.photo.data, 'base64');
    assert.ok(!segments(bytes).includes('Exif'), segments(bytes).join());
    assert.ok(!bytes.includes('TestPhone'));
    const seen = await app.page.evaluate(async (data) => {
      const picture = await createImageBitmap(await (async () => {
        const raw = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
        return new Blob([raw], { type: 'image/jpeg' });
      })());
      const context = new OffscreenCanvas(picture.width, picture.height).getContext('2d');
      context.drawImage(picture, 0, 0);
      const isRed = (y) => { const [r, , b] = context.getImageData(picture.width / 2, y, 1, 1).data; return r > b; };
      return { width: picture.width, height: picture.height, top: isRed(100), bottom: isRed(picture.height - 100) };
    }, body.photo.data);
    assert.deepEqual(seen, { width: 1024, height: 2048, top: true, bottom: false });

    await app.page.getByText('撮った写真を見る').click();
    assert.ok(await app.page.getByRole('img', { name: '撮った写真' }).isVisible());
    await app.close();
  });

  it('読み取り、読めなかった日を直し、1件外して、残りだけをまとめて入れる', async () => {
    const app = await open();
    await app.pick(PAPER);
    await app.waitFor('reviewing');
    assert.equal(await app.status(), '3件の予定を読み取りました');
    assert.equal(await app.page.locator(':focus').textContent(), '読み取った予定');
    assert.match(await app.row(1).textContent(), /もとの文字: 1月□日\(火\) 10:00〜11:30/);
    assert.match(await app.row(2).textContent(), /書いてある曜日と合いません/);

    assert.equal(await app.row(0).getByLabel('始まりの日').isVisible(), false);
    await app.row(1).getByLabel('始まりの日').fill('2027-01-19');
    assert.equal(await app.row(1).getByLabel('終わりの日').inputValue(), '2027-01-19');
    await app.row(1).getByLabel('始まりの時刻').fill('13:00');
    await app.row(1).getByLabel('予定の名前').fill('排水管の清掃');
    await app.row(0).getByRole('checkbox', { name: '入れる 体操' }).uncheck();
    await app.page.getByRole('button', { name: '2件をカレンダーに入れる' }).click();
    await app.waitFor('done');

    const [, save] = app.bodies();
    assert.deepEqual(Object.keys(save), ['key', 'action', 'requestId', 'events']);
    assert.match(save.requestId, /^[0-9a-f]{32}$/);
    assert.deepEqual(save.events, [
      { title: '排水管の清掃', start: '2027-01-19T13:00', end: '2027-01-19T14:30', allDay: false },
      { title: '囲碁', start: '2027-01-18T10:00', end: '2027-01-18T11:30', allDay: false },
    ]);
    assert.equal(await app.status(), '2件の予定を入れました');
    assert.equal(await app.page.locator('#transcript').isVisible(), false);

    await app.page.getByRole('button', { name: '取り消す 囲碁' }).click();
    await app.page.getByText('取り消しました').waitFor();
    assert.deepEqual(app.bodies()[2], { key: KEY, action: 'undo', id: `koe${save.requestId}01` });

    // 写真も下書きも、どこにも残さない。
    const stored = await app.page.evaluate(async () => ({
      local: { ...localStorage },
      session: sessionStorage.length,
      databases: (await indexedDB.databases()).length,
      caches: (await caches.keys()).length,
    }));
    assert.deepEqual(Object.keys(stored.local).sort(), ['koe-yotei.added', 'koe-yotei.registration']);
    assert.equal(stored.local['koe-yotei.registration'], REGISTRATION);
    assert.deepEqual(JSON.parse(stored.local['koe-yotei.added']), [{ id: `koe${save.requestId}00`, ...save.events[0] }]);
    assert.deepEqual([stored.session, stored.databases, stored.caches], [0, 0, 0]);
    assert.equal(await app.close(), true);
  });

  it('空いているところがあるうちは入れず、そこへ連れていく', async () => {
    const app = await open({ reply: answering([...TWO_AND_A_GAP, NAMELESS]) });
    await app.pick(PAPER);
    await app.waitFor('reviewing');
    await app.row(1).getByRole('button', { name: '閉じる 排水管清掃' }).click();
    await app.page.getByRole('button', { name: '4件をカレンダーに入れる' }).click();
    assert.equal(await app.status(), 'まだ入れていません');
    const date = app.row(1).getByLabel('始まりの日');
    assert.ok(await date.evaluate((node) => node === document.activeElement && node.ariaInvalid === 'true'));
    const reason = await date.evaluate((node) => document.getElementById(node.getAttribute('aria-describedby')).textContent);
    assert.match(reason, /日付が読めませんでした/);
    await app.page.getByRole('checkbox', { name: '入れる 排水管清掃' }).uncheck();
    await app.page.getByRole('button', { name: '3件をカレンダーに入れる' }).click();
    assert.ok(await app.row(3).getByLabel('予定の名前').evaluate((node) => node === document.activeElement));

    // 読めなかった予定を外せば、残りは入れられる。全部外すと入れられない。
    for (const name of ['入れる 名前は未入力', '入れる 排水管清掃', '入れる 体操', '入れる 囲碁']) await app.page.getByRole('checkbox', { name }).uncheck();
    await app.page.getByRole('button', { name: '入れる予定を選んでください' }).click({ force: true });
    assert.equal(app.sent.length, 1);
    await app.page.getByRole('checkbox', { name: '入れる 体操' }).check();
    await app.page.getByRole('button', { name: '1件をカレンダーに入れる' }).click();
    await app.waitFor('done');
    assert.deepEqual(app.bodies()[1].events.map(({ title }) => title), ['体操']);
    await app.close();
  });

  it('入れるのに失敗しても、送り直す中身は1文字も変わらない', async () => {
    const answer = answering(TWO_AND_A_GAP.slice(0, 1));
    const app = await open({ reply: (body, count) => (count === 2 ? 'offline' : count === 3 ? { ok: false, error: 'calendar' } : answer(body)) });
    await app.pick(PAPER);
    await app.waitFor('reviewing');
    await app.page.getByRole('button', { name: '1件をカレンダーに入れる' }).click();
    await app.waitFor('error');
    assert.ok(await app.row(0).isVisible());
    assert.ok(await app.row(0).getByRole('checkbox', { name: '入れる 体操' }).isDisabled());
    assert.ok(await app.row(0).getByRole('button').isDisabled());
    assert.equal(await app.page.locator(':focus').textContent(), 'もう一度送る');

    const resend = app.page.getByRole('button', { name: 'もう一度送る' });
    await Promise.all([app.page.waitForResponse(/script\.google/), resend.click()]);
    await resend.waitFor();
    await resend.click();
    await app.waitFor('done');
    assert.equal(app.sent.length, 4);
    assert.equal(app.sent[2], app.sent[1]);
    assert.equal(app.sent[3], app.sent[1]);
    assert.equal(await app.close(), true);
  });

  it('入れずにやめると、何も送らずに最初の画面へ戻る', async () => {
    const app = await open();
    await app.pick(PAPER);
    await app.waitFor('reviewing');
    await app.page.getByRole('button', { name: '入れずにやめる' }).click();
    await app.waitFor('idle');
    assert.equal(app.sent.length, 1);
    assert.equal(await app.page.locator('#drafts > li, canvas').count(), 0);
    assert.equal(await app.close(), true);
  });

  it('写真でないファイルは、何も送らない。同じ画像を続けて選べる', async () => {
    const app = await open({ reply: () => ({ ok: false, error: 'no_event' }) });
    await app.pick({ name: 'IMG_2.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('これは写真ではありません') });
    await app.waitFor('error');
    assert.equal(await app.status(), '画像を開けませんでした');
    assert.equal(app.sent.length, 0);
    for (const count of [1, 2]) {
      await app.pick(PAPER);
      await app.page.waitForFunction(() => document.querySelector('#status-title').textContent === '予定が見つかりませんでした');
      assert.equal(app.sent.length, count);
    }
    await app.close();
  });

  it('ほかのアプリから共有された画像は、位置情報を落として読み、一覧に出すだけにする', async () => {
    const app = await open({ site: LOCAL });
    const buffer = withExif(fs.readFileSync(PAPER), 1);
    await app.share({ title: '', text: '', files: { name: 'Screenshot.jpg', mimeType: 'image/jpeg', buffer } });
    await app.waitFor('reviewing');
    const [{ action, photo, shared }, ...others] = app.bodies();
    assert.deepEqual([action, shared], ['read', true]);
    assert.deepEqual(others, []);
    assert.ok(!segments(Buffer.from(photo.data, 'base64')).includes('Exif'));
    assert.equal(await app.page.locator('#source-name').textContent(), '共有した画像を見る');
    assert.equal(await app.page.locator('canvas').count(), 1);
    await app.close();
  });

  it('共有された文章は、件名とつなげて読み、一覧から見返せる。HTML としては扱わない', async () => {
    const app = await open({ site: LOCAL });
    await app.share({ title: '打ち合わせ', text: '1月8日(金)15時から<img src=x>', url: '' });
    await app.waitFor('reviewing');
    assert.deepEqual(app.bodies(), [{ key: KEY, action: 'read', text: '打ち合わせ\n1月8日(金)15時から<img src=x>' }]);
    await app.page.getByText('共有した文章を見る').click();
    assert.equal(await app.page.locator('#source').innerText(), '打ち合わせ\n1月8日(金)15時から<img src=x>');
    await app.page.reload();
    await app.waitFor('idle');
    assert.equal(app.sent.length, 1);
    await app.close();
  });

  it('2枚以上、長すぎる文章、空の共有は、何も送らずに理由を出す', async () => {
    const app = await open({ site: LOCAL });
    for (const [content, title] of [
      [{ files: [PAPER, PAPER.replace('g01', 'g02')] }, '一度に読めるのは1枚です'],
      [{ text: 'あ'.repeat(5001) }, '文章が長すぎます'],
      [{ text: ' ' }, '共有されたものを受け取れませんでした'],
    ]) {
      await app.share(content);
      await app.waitFor('error');
      assert.equal(await app.status(), title);
      assert.equal(await app.page.getByRole('button', { name: 'もう一度送る' }).isVisible(), false);
    }
    assert.deepEqual(app.sent, []);
    await app.close();
  });

  it('渡されるはずのものがもう無ければ、待ち続けずに共有し直しを頼む', async () => {
    const app = await open({ site: LOCAL });
    await app.page.evaluate(() => navigator.serviceWorker.ready);
    await app.page.goto(`${LOCAL}?shared`);
    await app.waitFor('error');
    assert.equal(await app.status(), '共有されたものを受け取れませんでした');
    assert.deepEqual(app.sent, []);
    await app.close();
  });

  it('共有の読み取りに失敗しても、共有し直さずに送り直せる', async () => {
    const answer = answering(TWO_AND_A_GAP);
    const app = await open({ site: LOCAL, reply: (body, count) => (count === 1 ? 'offline' : answer(body)) });
    await app.share({ text: '1月13日 10時 体操' });
    await app.waitFor('error');
    await app.page.getByRole('button', { name: 'もう一度送る' }).click();
    await app.waitFor('reviewing');
    assert.equal(app.sent[1], app.sent[0]);
    await app.close();
  });

  it('登録していない端末に共有しても、何も送らずに登録を求める', async () => {
    const app = await open({ site: LOCAL, registered: false });
    await app.share({ text: '1月13日 10時 体操' });
    await app.waitFor('setup');
    assert.deepEqual(app.sent, []);
    await app.close();
  });

  it('文字で入れるときに送る中身は、前と同じ', async () => {
    const event = { title: '歯医者', start: '2026-12-27T15:00', end: '2026-12-27T16:00', allDay: false };
    const app = await open({ reply: ({ requestId, text }) => ({ ok: true, transcript: text, events: [{ id: `koe${requestId}00`, ...event }] }) });
    await app.page.getByRole('button', { name: '文字で入れる' }).click();
    await app.page.getByLabel('入れたい予定').fill('あさって15時に歯医者');
    await app.page.getByRole('button', { name: '予定に入れる' }).click();
    await app.waitFor('done');
    const { requestId } = app.bodies()[0];
    assert.match(requestId, /^[0-9a-f]{32}$/);
    assert.equal(app.sent[0], JSON.stringify({ key: KEY, action: 'add', requestId, text: 'あさって15時に歯医者' }));
    assert.equal(await app.page.locator('#transcript').textContent(), 'あさって15時に歯医者');
    assert.equal(await app.page.locator('#result-title').textContent(), '聞き取った言葉');
    await app.close();
  });

  it('声で入れるときに送る中身は、前と同じ', async () => {
    const app = await open({ reply: () => ({ ok: false, error: 'no_event' }) });
    await app.page.getByRole('button', { name: '話す' }).click();
    await app.page.waitForFunction(() => document.querySelector('#elapsed').textContent === '0:02');
    assert.equal(await app.page.getByRole('button', { name: '画像を選ぶ' }).isVisible(), false);
    await app.page.getByRole('button', { name: '止めて送る' }).click();
    await app.waitFor('error');
    const [body] = app.bodies();
    assert.deepEqual(Object.keys(body), ['key', 'action', 'requestId', 'audio']);
    assert.deepEqual([body.key, body.action, Object.keys(body.audio)], [KEY, 'add', ['mime', 'data']]);
    assert.equal(body.audio.mime, 'audio/wav');
    assert.equal(await app.status(), '予定が見つかりませんでした');
    await app.close();
  });

  it('登録済みの端末は、すぐ話せる画面で開く', async () => {
    const app = await open();
    assert.equal(await app.status(), '押して、予定を話してください');
    assert.ok(await app.page.getByRole('button', { name: '話す' }).isVisible());
    assert.equal(await app.page.locator('#setup').isVisible(), false);
    // PC の Chrome はカメラを直接は開けない。
    assert.equal(await app.page.getByRole('button', { name: '写真を撮る' }).isVisible(), false);
    assert.deepEqual(await app.page.evaluate(() => ({ ...localStorage })), { 'koe-yotei.registration': REGISTRATION });
    await app.close();
  });

  it('登録リンクは、前と同じ形で端末に残る', async () => {
    const app = await open({ registered: false, hash: `#${REGISTRATION}` });
    await app.page.getByRole('button', { name: 'この端末を登録する' }).click();
    await app.waitFor('idle');
    assert.equal(app.page.url(), SITE);
    assert.deepEqual(await app.page.evaluate(() => ({ ...localStorage })), { 'koe-yotei.registration': REGISTRATION });
    await app.close();
  });
});
