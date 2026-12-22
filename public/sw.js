const CACHE_NAME = 'ms-bismillah-traders-v1';
const APP_SHELL_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
];

const BYPASS_HOST_PATTERNS = [
  'googleapis.com',
  'firebaseio.com',
  'firebaseapp.com',
  'firebasestorage.app',
  'firebase.google.com',
  'identitytoolkit',
  'securetoken',
  'accounts.google.com',
  'apis.google.com',
  'gstatic.com',
];

function shouldBypassRequest(request, url) {
  // Never intercept non-GET requests (POST, PUT, DELETE, PATCH, etc.)
  if (request.method !== 'GET') {
    return true;
  }

  // Only handle http(s) requests
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return true;
  }

  // Never intercept Firebase or Google API traffic
  const hostname = url.hostname.toLowerCase();
  const fullUrl = url.href.toLowerCase();
  for (const pattern of BYPASS_HOST_PATTERNS) {
    if (hostname.includes(pattern) || fullUrl.includes(pattern)) {
      return true;
    }
  }

  // Never intercept Firebase reserved paths or backend API routes
  if (url.pathname.startsWith('/__/') || url.pathname.startsWith('/api/')) {
    return true;
  }

  // Only cache same-origin app shell & assets
  if (url.origin !== self.location.origin) {
    return true;
  }

  return false;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(APP_SHELL_URLS.map((assetUrl) => cache.add(assetUrl)))
      )
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((oldKey) => caches.delete(oldKey))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (shouldBypassRequest(request, url)) {
    return;
  }

  const isNavigation =
    request.mode === 'navigate' ||
    (request.headers.get('accept') || '').includes('text/html');

  // Network-First strategy for HTML/app shell & same-origin GET assets
  if (isNavigation) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(request, copy).catch(() => {});
            });
          }
          return response;
        })
        .catch(async () => {
          const cached =
            (await caches.match(request)) ||
            (await caches.match('/index.html')) ||
            (await caches.match('/'));
          return (
            cached ||
            new Response('অফলাইন অবস্থা। অনুগ্রহ করে ইন্টারনেট সংযোগ পরীক্ষা করুন।', {
              status: 503,
              headers: { 'Content-Type': 'text/plain; charset=utf-8' },
            })
          );
        })
    );
    return;
  }

  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(request, copy).catch(() => {});
          });
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request);
        if (cached) {
          return cached;
        }
        throw new Error('Network unavailable and asset not cached');
      })
  );
});
