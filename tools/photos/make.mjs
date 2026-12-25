// 架空の紙を、スマホで斜めから撮ったような写真にする。架空の画面は、スクショのまま使う。
//   node tools/photos/make.mjs [番号...]
// test/photos/camera/ に元の写真(位置情報つき、リポジトリに入れない)、
// test/photos/images/ に画面が実際に送る形(docs/photo.mjs で縮めたもの)を書く。
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { segments, withExif } from './exif.mjs';
import { PAPERS, SHOTS } from './papers.mjs';
import { SCREENS } from './screens.mjs';

const root = path.join(import.meta.dirname, '..', '..');
const at = (...parts) => path.join(root, ...parts);
const PARALLEL = 5;
const SITE = 'http://photos.test/';

const BASE = `*{box-sizing:border-box;margin:0}html,body{height:100%;background:#fff;overflow:hidden}
.cover{position:relative;display:inline-block}
.cover::after{content:"";position:absolute;z-index:2}
.finger::after{left:-30px;width:1200px;top:-35px;bottom:-35px;border-radius:95px 0 0 95px;background:radial-gradient(ellipse 95px 46px at 90px 50%,#f8dcd0 70%,#e3a78e 98%,transparent),linear-gradient(#b97f63,#e9b49a 35%,#dfa68b 65%,#ab6f55)}
.thumb::after{left:-18px;right:-18px;top:-22px;height:1200px;border-radius:90px 90px 0 0;background:radial-gradient(ellipse 42px 60px at 50% 76px,#f8dcd0 70%,#e3a78e 98%,transparent),linear-gradient(90deg,#b97f63,#e9b49a 35%,#dfa68b 65%,#ab6f55)}
.stain::after{inset:-22% -12%;border-radius:48% 52% 60% 40%/55% 45% 58% 42%;background:radial-gradient(#1d120a 70%,#3b2413);filter:blur(2px)}
.smear{filter:blur(24px)}`;

const DESKS = [
  [[0.36, 0.22, 0.13], [0.5, 0.33, 0.2]], [[0.16, 0.17, 0.19], [0.24, 0.25, 0.27]],
  [[0.62, 0.55, 0.45], [0.7, 0.63, 0.53]], [[0.3, 0.36, 0.33], [0.38, 0.45, 0.41]],
];
const TINTS = [[1, 0.93, 0.8], [0.93, 0.98, 1], [1, 0.97, 0.9], [0.98, 1, 0.92]];

/** 同じ番号なら、いつも同じ撮り方になる。 */
function shotOf(id) {
  let state = [...id].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7);
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
  next();
  const between = (low, high) => low + next() * (high - low);
  const pick = (list) => list[Math.floor(next() * list.length)];
  const signed = (low, high) => between(low, high) * (next() < 0.5 ? -1 : 1);
  return {
    yaw: signed(8, 22), pitch: signed(8, 24), roll: signed(2, 11), fill: between(0.86, 0.95), cut: 0,
    curl: between(0.008, 0.03), crease: next() < 0.4 ? 0.09 : 0, light: [signed(0.5, 1), signed(0.5, 1)],
    shadow: pick(['phone', 'blind', 'corner']), dark: between(0.35, 0.55), blur: between(1, 3), noise: between(0.015, 0.045),
    seed: between(1, 60), desk: pick(DESKS), tint: pick(TINTS), ...SHOTS[id],
  };
}

async function shrinkLikeThePage(page, bytes) {
  return Buffer.from(await page.evaluate(async (data) => {
    const { shrink } = await import('/docs/photo.mjs');
    const file = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
    return (await shrink(new File([file], 'photo'))).photo.data;
  }, bytes.toString('base64')), 'base64');
}

async function makeScreen(id, browser) {
  const screen = await browser.newPage({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.625 });
  await screen.setContent(`<!doctype html><html lang="ja"><style>${BASE}</style><body>${SCREENS[id]}</body></html>`);
  const picture = await screen.screenshot();
  await screen.close();
  const page = await browser.newPage();
  await page.goto(`${SITE}tools/photos/camera.html`);
  const sent = await shrinkLikeThePage(page, picture);
  await page.close();
  fs.writeFileSync(at('test/photos/images', `${id}.jpg`), sent);
  console.log(`${id} 画面 ${Math.round(sent.length / 1024)}KB`);
}

async function make(id, browser) {
  const { size, html } = PAPERS[id];
  const paperPage = await browser.newPage({ viewport: size, deviceScaleFactor: 2 });
  await paperPage.setContent(`<!doctype html><html lang="ja"><style>${BASE}</style><body>${html}</body></html>`);
  const picture = `data:image/png;base64,${(await paperPage.screenshot()).toString('base64')}`;
  // 反射は紙ではなく光なので、撮るときに足す。
  const glare = await paperPage.evaluate(() => {
    const box = document.querySelector('.glare')?.getBoundingClientRect();
    if (!box) return [0, 0, 0, 0];
    const longest = Math.max(innerWidth, innerHeight) / 2;
    return [box.x + box.width / 2 - innerWidth / 2, box.y + box.height / 2 - innerHeight / 2, box.width / 2, box.height / 2]
      .map((value) => value / longest);
  });
  await paperPage.close();

  const cameraPage = await browser.newPage();
  await cameraPage.goto(`${SITE}tools/photos/camera.html`);
  const landscape = size.width > size.height;
  const jpeg = Buffer.from(await cameraPage.evaluate((job) => window.shoot(job), { picture, landscape, shot: { ...shotOf(id), glare } }), 'base64');
  const photo = withExif(jpeg, landscape ? 1 : 6);
  fs.writeFileSync(at('test/photos/camera', `${id}.jpg`), photo);

  const sent = await shrinkLikeThePage(cameraPage, photo);
  await cameraPage.close();
  if (!segments(photo).includes('Exif') || segments(sent).includes('Exif')) throw new Error(`${id}: 付帯情報の確認に失敗`);
  fs.writeFileSync(at('test/photos/images', `${id}.jpg`), sent);
  console.log(`${id} 元 ${Math.round(photo.length / 1024)}KB → 送る形 ${Math.round(sent.length / 1024)}KB ${segments(sent).join(',')}`);
}

const wanted = process.argv.slice(2);
const ids = Object.keys({ ...PAPERS, ...SCREENS }).filter((id) => !wanted.length || wanted.includes(id));
for (const folder of ['camera', 'images']) fs.mkdirSync(at('test/photos', folder), { recursive: true });
const browser = await chromium.launch({ channel: 'chrome' });
try {
  const site = async (route) => {
    const file = at(new URL(route.request().url()).pathname.slice(1));
    await route.fulfill({ path: file, contentType: file.endsWith('.html') ? 'text/html' : 'text/javascript' });
  };
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    for (let id = ids.shift(); id; id = ids.shift()) {
      const own = await browser.newContext({ deviceScaleFactor: 1 });
      await own.route(`${SITE}**`, site);
      await (id in SCREENS ? makeScreen : make)(id, { newPage: async (options) => (options ? browser.newPage(options) : own.newPage()) });
      await own.close();
    }
  }));
} finally {
  await browser.close();
}
