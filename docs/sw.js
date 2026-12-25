// Another app shares a picture or a text by sending a POST here, which GitHub Pages cannot answer.
// It waits in memory until the page asks for it, and is never written anywhere.
// Every other request goes to the network as if this file did not exist.
const PATIENCE_MS = 30_000;

let shared = Promise.resolve(null);
let taken = () => {};

addEventListener('install', () => skipWaiting());
addEventListener('activate', (event) => event.waitUntil(clients.claim()));

addEventListener('fetch', (event) => {
  const { method, url } = event.request;
  if (method !== 'POST' || url !== new URL('share', registration.scope).href) return;
  shared = event.request.formData().then(contentOf).catch(() => null);
  event.respondWith(Response.redirect('./?shared', 303));
  // The browser may stop this worker, and drop what it holds, as soon as it looks idle.
  event.waitUntil(new Promise((resolve) => {
    taken = resolve;
    setTimeout(resolve, PATIENCE_MS);
  }));
});

addEventListener('message', (event) => {
  if (event.data !== 'take-shared') return;
  const content = shared;
  shared = Promise.resolve(null);
  event.waitUntil(content.then((found) => {
    event.ports[0].postMessage(found);
    taken();
  }));
});

function contentOf(form) {
  const files = form.getAll('picture').filter((value) => typeof value !== 'string' && value.size > 0);
  // Android puts the subject of a mail in `title`, and a link in `text`.
  const text = ['title', 'text', 'url'].map((name) => form.get(name)?.trim()).filter(Boolean).join('\n');
  return { files, text };
}
