// Service worker: офлайн-оболонка і кеш статичних файлів.
// Змінюйте CACHE_VERSION при кожному релізі — старі кеші видаляються в activate.
const CACHE_VERSION = 'v10';
const CACHE = `nep-static-${CACHE_VERSION}`;
const ASSETS = [
  '/',
  '/index.html',
  '/404.html',
  '/privacy.html',
  '/robots.txt',
  '/styles.css',
  '/manifest.webmanifest',
  '/src/app.js',
  '/src/calc-page.js',
  '/src/privacy.js',
  '/src/lib/install.js',
  '/src/lib/config.js',
  '/src/lib/analytics.js',
  '/src/lib/calc.js',
  '/src/lib/data.js',
  '/src/lib/delivery.js',
  '/src/lib/hours.js',
  '/src/lib/lead.js',
  '/src/lib/phone.js',
  '/src/lib/queue.js',
  '/src/lib/quiz.js',
  '/src/lib/ref.js',
  '/src/lib/remember.js',
  '/src/lib/utm.js',
  '/icons/icon.svg',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/maskable-192.png',
  '/icons/maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('nep-static-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const ASSET_PATHS = new Set(ASSETS);

/** Мережа спочатку; вдалу відповідь кладемо в кеш лише для точних шляхів з ASSETS (без query). */
const networkFirst = async (req, url) => {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res && res.ok && res.type === 'basic' && url.search === '' && ASSET_PATHS.has(url.pathname)) {
      await cache.put(req, res.clone());
    }
    return res;
  } catch (err) {
    const cached = await cache.match(req);
    if (cached) return cached;
    throw err;
  }
};

const OFFLINE_HTML = `<!doctype html>
<html lang="uk">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>Немає інтернету — НЕП Насоси</title>
  <link rel="stylesheet" href="/styles.css">
</head>
<body>
  <main id="main">
    <section class="screen">
      <h1>Немає інтернету</h1>
      <p>Цю сторінку не збережено на пристрої. Дзвінок працює без інтернету — подзвоніть, і менеджер допоможе з підбором.</p>
      <a class="btn btn-call btn-block" href="tel:+380974722555">Подзвонити: 097 47 22 555</a>
      <a class="btn btn-secondary btn-block" href="/">На головну</a>
    </section>
  </main>
</body>
</html>`;

const offlineNavigation = async (req, url) => {
  const cached = await caches.match(req);
  if (cached) return cached;
  if (url.pathname === '/' || url.pathname === '/index.html') {
    const shell = (await caches.match('/index.html')) || (await caches.match('/'));
    if (shell) return shell;
  }
  return new Response(OFFLINE_HTML, { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } });
};

self.addEventListener('fetch', (event) => {
  const req = event.request;
  // POST (заявки) та сторонні запити не чіпаємо.
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    // Мережа спочатку. Офлайн: точно закешована сторінка; для головної — оболонка;
    // для інших сторінок — проста офлайн-сторінка з телефоном (а не головна мовчки).
    event.respondWith(fetch(req).catch(() => offlineNavigation(req, url)));
    return;
  }

  // Код і стилі — завжди свіжі з мережі; кеш лише як офлайн-запас.
  event.respondWith(networkFirst(req, url));
});
