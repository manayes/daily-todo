// 서비스 워커: 앱 파일을 저장해 두어 인터넷이 없어도 앱이 열리게 한다.
// 온라인일 때는 항상 최신 파일을 받아 오고, 실패했을 때만 저장본을 쓴다.

const CACHE = 'todo-app-v7';

const SHELL = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './store.js',
  './parse.js',
  './voice.js',
  './ai.js',
  './sync.js',
  './firebase-config.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  // Firebase SDK는 버전이 주소에 들어 있어 내용이 바뀌지 않는다. 한 번 받으면 저장본을 쓴다.
  // 이게 있어야 오프라인에서도 동기화 대기열이 동작한다.
  if (url.origin === 'https://www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          })
      )
    );
    return;
  }

  // 그 밖에 다른 서버로 가는 요청(AI, 로그인 등)은 건드리지 않는다.
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request, { ignoreSearch: true });
        if (cached) return cached;
        if (request.mode === 'navigate') return caches.match('./index.html');
        return Response.error();
      })
  );
});
