// Offline support: serve the app shell from cache, refresh in the background.
// SHELL is maintained by hand; tests/unit/sw.test.js fails if it drifts from disk.
const CACHE = 'bust-v5';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png',
  './js/app.js',
  './js/avatars.js',
  './js/bracket.js',
  './js/config.js',
  './js/game.js',
  './js/stats.js',
  './js/status.js',
  './js/store-memory.js',
  './js/store-supabase.js',
  './js/sync.js',
  './js/teams.js',
  './js/ui/auth.js',
  './js/ui/me.js',
  './js/ui/play.js',
  './js/ui/shell.js',
  './js/ui/table.js',
  './js/ui/tournament.js',
  './js/util.js',
  './vendor/supabase.js',
];
const FONT_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  // Anything else (Supabase etc.) goes straight to the network, untouched.
  if (url.origin !== self.location.origin && !FONT_HOSTS.includes(url.hostname)) return;
  e.respondWith(caches.open(CACHE).then(async cache => {
    const hit = await cache.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then(res => {
      if (res && (res.ok || res.type === 'opaque')) cache.put(e.request, res.clone());
      return res;
    }).catch(async () => hit || (e.request.mode === 'navigate' ? cache.match('./index.html') : undefined) || Response.error());
    return hit || net;
  }));
});
