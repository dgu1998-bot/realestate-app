// 더호반 브리핑 PWA 서비스워커
const CACHE = 'dhb-briefing-v1';
const SHELL = [
  './',
  './index.html',
  './style.css',
  './app.js?v=20261113-2',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png',
];
const ASSET_DESTS = ['style', 'script', 'image', 'font', 'manifest'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      // 실패해도 설치가 막히지 않도록 개별적으로 담는다
      .then((cache) => Promise.allSettled(SHELL.map((url) => cache.add(url))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // 외부 자원(지도 타일·공공데이터 API 등)은 그대로 통과시킨다
  if (url.origin !== self.location.origin) return;
  // 계약 일정 조율 앱(/contract/)은 자체 서비스워커가 처리한다
  if (url.pathname.includes('/contract/')) return;

  // 정적 자원: 캐시 우선 + 백그라운드 갱신
  if (ASSET_DESTS.includes(req.destination)) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const network = fetch(req).then((res) => {
          if (res && res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }).catch(() => cached);
        return cached || network;
      })
    );
    return;
  }

  // 페이지 탐색: 네트워크 우선, 오프라인이면 캐시된 앱 셸
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put('./index.html', copy));
        return res;
      }).catch(() => caches.match(req).then((r) => r || caches.match('./index.html')))
    );
    return;
  }

  // 그 외(데이터 요청 등): 네트워크 우선, 실패 시 캐시
  event.respondWith(
    fetch(req).catch(() => caches.match(req))
  );
});
