/* Offline-resilient Service Worker for thippeswammy.github.io.
   Strategy:
   - Network-first with 4s Lie-Fi timeout and Cache fallback for same-origin HTML, JSON, JS, CSS, and SVG diagrams.
   - Complete offline precache for BOTH index.html and showreel.html (without eagerly bloating install with 489KB activity JSON).
   - Skips non-GET requests, cross-origin API POSTs, and HTTP Range video streams (preserving native 206 streaming). */
'use strict';

var CACHE_NAME = 'portfolio-shell-v26';
var NETWORK_TIMEOUT_MS = 4000;
var PRECACHE_URLS = [
  './',
  './index.html',
  './showreel.html',
  './assets/css/tokens.css',
  './assets/css/layout.css',
  './assets/css/activity.css',
  './assets/css/activity-hub.css',
  './assets/css/components.css',
  './assets/css/hf-hub.css',
  './assets/css/media-stage.css',
  './assets/css/responsive.css',
  './assets/css/showreel.css',
  './assets/js/bg-scenes.js',
  './assets/js/link-icons.js',
  './assets/js/fx.js',
  './assets/js/media-stage.js',
  './assets/js/core.js',
  './assets/js/data-client.js',
  './assets/js/platform.js',
  './assets/js/relations.js',
  './assets/js/cards.js',
  './assets/js/sections/hero.js',
  './assets/js/sections/projects.js',
  './assets/js/sections/career.js',
  './assets/js/activity/store.js',
  './assets/js/activity/marquee.js',
  './assets/js/activity/calendar.js',
  './assets/js/activity/overview.js',
  './assets/js/activity/rolling-stack.js',
  './assets/js/activity/index.js',
  './assets/js/hf-hub.js',
  './assets/js/composer.js',
  './assets/js/app.js',
  './assets/js/showreel.js',
  './data/sync_manifest.json',
  './data/portfolio.json',
  './data/layout.json',
  './data/github_live.json',
  './data/hf_live.json'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return Promise.allSettled(
        PRECACHE_URLS.map(function (url) {
          return fetch(url).then(function (res) {
            if (res && res.ok) return cache.put(url, res);
          });
        })
      );
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.map(function (k) {
          if (k !== CACHE_NAME) return caches.delete(k);
        })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

function fetchWithTimeout(req, ms) {
  if (typeof AbortController === 'undefined') return fetch(req);
  var ctrl = new AbortController();
  var timer = setTimeout(function () { ctrl.abort(); }, ms);
  return fetch(req, { signal: ctrl.signal }).then(function (res) {
    clearTimeout(timer);
    return res;
  }, function (err) {
    clearTimeout(timer);
    throw err;
  });
}

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;

  var url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }

  // Only cache same-origin shell, data, diagrams, and contribution snapshots (skip large MP4s & PDFs)
  if (url.origin !== self.location.origin) return;
  if (/\.(mp4|webm|pdf)($|\?)/i.test(url.pathname)) return;

  event.respondWith(
    fetchWithTimeout(req, NETWORK_TIMEOUT_MS)
      .then(function (res) {
        if (res && res.ok && res.status === 200) {
          var copy = res.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put(req, copy).catch(function () {});
          });
        }
        return res;
      })
      .catch(function () {
        return caches.match(req, { ignoreSearch: req.mode === 'navigate' }).then(function (cached) {
          if (cached) return cached;
          if (req.mode === 'navigate') {
            var p = url.pathname;
            if (p === '/' || p === '/index.html') return caches.match('./index.html');
            if (p === '/showreel.html') return caches.match('./showreel.html');
          }
          throw new Error('Offline and not in cache');
        });
      })
  );
});
