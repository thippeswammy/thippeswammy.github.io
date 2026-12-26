/* Offline-resilient Service Worker for thippeswammy.github.io.
   Strategy:
   - Network-first with Cache fallback for same-origin HTML, JSON, JS, CSS, and SVG diagrams.
     Online visitors always receive the freshest deploy immediately; offline reloads work seamlessly.
   - Skips non-GET requests, cross-origin API POSTs, and HTTP Range video streams (preserving native 206 streaming). */
'use strict';

var CACHE_NAME = 'portfolio-shell-v20';
var PRECACHE_URLS = [
  './',
  './index.html',
  './showreel.html',
  './explorer.html',
  './assets/css/tokens.css',
  './assets/css/layout.css',
  './assets/css/activity.css',
  './assets/css/activity-hub.css',
  './assets/css/components.css',
  './assets/css/hf-hub.css',
  './assets/css/media-stage.css',
  './assets/css/responsive.css',
  './assets/js/bg-scenes.js',
  './assets/js/link-icons.js',
  './assets/js/fx.js',
  './assets/js/media-stage.js',
  './assets/js/core.js',
  './assets/js/platform.js',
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
  './data/portfolio.json',
  './data/layout.json',
  './data/github_live.json',
  './data/github_activity.json',
  './data/hf_live.json'
];

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return Promise.allSettled(
        PRECACHE_URLS.map(function (url) {
          return fetch(url, { cache: 'no-cache' }).then(function (res) {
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

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;

  var url;
  try {
    url = new URL(req.url);
  } catch (e) {
    return;
  }

  // Only cache same-origin shell, data, diagrams, and contribution snapshots (skip large MP4s)
  if (url.origin !== self.location.origin) return;
  if (/\.mp4($|\?)/i.test(url.pathname)) return;

  event.respondWith(
    fetch(req)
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
            return caches.match('./index.html');
          }
          throw new Error('Offline and not in cache');
        });
      })
  );
});
