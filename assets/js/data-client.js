/* Unified Data Client: manifest-versioned JSON fetching, SWR cache, HF CORS refresh & freshness formatting. */
(function (global) {
  'use strict';

  var P = global.Portfolio = global.Portfolio || {};

  var MANIFEST_KEY = 'portfolio_manifest_v1';
  var CACHE_PREFIX = 'portfolio_dc_v1:';
  var CACHE_API_NAME = 'portfolio-data-v1';
  var HF_SWR_KEY = 'portfolio_hf_swr_v1';
  var HF_SWR_TTL_MS = 15 * 60 * 1000; // 15 minutes
  var MANIFEST_URL = 'data/sync_manifest.json';

  var memManifest = null;
  var inflightManifest = null;

  function isValidManifest(m) {
    return !!(m && typeof m === 'object' && m.files && typeof m.files === 'object');
  }

  function readManifestSync() {
    if (isValidManifest(memManifest)) return memManifest;
    try {
      var raw = global.localStorage && global.localStorage.getItem(MANIFEST_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      if (isValidManifest(parsed)) {
        memManifest = parsed;
        return parsed;
      }
    } catch (e) {}
    return null;
  }

  function writeManifestSync(manifest) {
    if (!isValidManifest(manifest)) return;
    memManifest = manifest;
    try {
      if (global.localStorage) global.localStorage.setItem(MANIFEST_KEY, JSON.stringify(manifest));
    } catch (e) {}
  }

  function lookupManifestEntry(manifest, key, url) {
    if (!isValidManifest(manifest)) return null;
    var files = manifest.files;
    if (key && files[key]) return files[key];
    var cleanUrl = String(url || '').split('?')[0];
    var keys = Object.keys(files);
    for (var i = 0; i < keys.length; i++) {
      var entry = files[keys[i]];
      if (entry && entry.path && cleanUrl && (cleanUrl === entry.path || cleanUrl.slice(-entry.path.length) === entry.path)) {
        return entry;
      }
    }
    return null;
  }

  function fetchWithTimeout(url, fetchOpts, timeoutMs, prePromise) {
    var ctrl = (!prePromise && typeof AbortController !== 'undefined') ? new AbortController() : null;
    var timer = null;
    var reqOpts = fetchOpts ? Object.assign({}, fetchOpts) : {};
    if (ctrl) reqOpts.signal = ctrl.signal;

    var reqPromise = prePromise || global.fetch(url, reqOpts);
    var timeoutPromise = new Promise(function (_, reject) {
      timer = setTimeout(function () {
        if (ctrl) { try { ctrl.abort(); } catch (e) {} }
        reject(new Error('Timeout fetching ' + url));
      }, timeoutMs || 8000);
    });

    return Promise.race([reqPromise, timeoutPromise]).then(function (resp) {
      clearTimeout(timer);
      return resp;
    }, function (err) {
      clearTimeout(timer);
      throw err;
    });
  }

  function parseJsonResponse(resp, url) {
    if (!resp || !resp.ok) {
      throw new Error('HTTP ' + (resp ? resp.status : 'error') + ' for ' + url);
    }
    var ct = (resp.headers && resp.headers.get && resp.headers.get('content-type')) || '';
    if (ct && /text\/html/i.test(ct)) {
      throw new Error('Unexpected HTML response for ' + url);
    }
    return resp.text().then(function (txt) {
      var trimmed = String(txt || '').trim();
      if (!trimmed || trimmed.charAt(0) === '<') {
        throw new Error('Malformed or empty JSON payload for ' + url);
      }
      return JSON.parse(trimmed);
    });
  }

  function fetchManifest(force) {
    if (!force && inflightManifest) return inflightManifest;
    if (!force && isValidManifest(memManifest)) return Promise.resolve(memManifest);
    if (!global.fetch) return Promise.resolve(readManifestSync());

    var p = fetchWithTimeout(MANIFEST_URL, { cache: 'no-cache' }, 5000, null)
      .then(function (resp) { return parseJsonResponse(resp, MANIFEST_URL); })
      .then(function (data) {
        if (!isValidManifest(data)) throw new Error('Invalid sync_manifest schema');
        writeManifestSync(data);
        return data;
      })
      .catch(function () {
        return readManifestSync();
      })
      .finally(function () {
        if (inflightManifest === p) inflightManifest = null;
      });

    inflightManifest = p;
    return p;
  }

  function readCachedRecordSync(key) {
    if (!key) return null;
    try {
      var raw = global.localStorage && global.localStorage.getItem(CACHE_PREFIX + key);
      if (!raw) return null;
      var rec = JSON.parse(raw);
      if (!rec || typeof rec !== 'object' || rec.data == null) return null;
      return rec;
    } catch (e) {
      return null;
    }
  }

  function getCachedSync(key) {
    var rec = readCachedRecordSync(key);
    return rec ? rec.data : null;
  }

  function writeCachedRecord(key, hash, data, versionedUrl) {
    if (!key || data == null) return;
    try {
      if (global.localStorage) {
        global.localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({
          hash: hash || '',
          savedAt: Date.now(),
          data: data
        }));
      }
    } catch (e) {}
    if (hash && versionedUrl && global.caches && typeof global.caches.open === 'function') {
      try {
        global.caches.open(CACHE_API_NAME).then(function (cache) {
          var body = JSON.stringify(data);
          var headers = { 'Content-Type': 'application/json', 'X-Portfolio-Hash': String(hash) };
          return cache.put(versionedUrl, new Response(body, { status: 200, headers: headers }));
        }).catch(function () {});
      } catch (e) {}
    }
  }

  function appendVersionParam(url, hash) {
    if (!hash || !url) return url;
    if (/[?&]v=/.test(url)) return url;
    return url + (url.indexOf('?') === -1 ? '?' : '&') + 'v=' + encodeURIComponent(hash);
  }

  function validatePayload(data, validateFn) {
    if (data == null || typeof data !== 'object') return false;
    if (typeof validateFn === 'function') {
      try { return !!validateFn(data); } catch (e) { return false; }
    }
    return true;
  }

  function fetchJson(key, url, opts) {
    opts = opts || {};
    var timeoutMs = opts.timeoutMs || 8000;
    var maxRetries = typeof opts.retries === 'number' ? Math.max(0, opts.retries) : 1;
    var validateFn = opts.validate;
    var manifest = opts.manifest || readManifestSync();
    var mEntry = lookupManifestEntry(manifest, key, url);
    var hash = opts.hash || (mEntry && mEntry.hash) || '';
    var targetUrl = appendVersionParam(url, hash);

    var cachedRec = readCachedRecordSync(key);
    var hasValidCache = !!(cachedRec && validatePayload(cachedRec.data, validateFn));

    if (!opts.force && !opts.prePromise && hash && hasValidCache && cachedRec.hash === hash) {
      return Promise.resolve(cachedRec.data);
    }

    if (!global.fetch && !opts.prePromise) {
      if (hasValidCache) return Promise.resolve(cachedRec.data);
      return opts.required ? Promise.reject(new Error('Offline with no cached data for ' + key)) : Promise.resolve(null);
    }

    var attempt = 0;
    function runAttempt(pre) {
      var attemptUrl = pre ? url : targetUrl;
      return fetchWithTimeout(attemptUrl, undefined, timeoutMs, pre)
        .then(function (resp) { return parseJsonResponse(resp, attemptUrl); })
        .then(function (data) {
          if (!validatePayload(data, validateFn)) {
            throw new Error('Schema validation failed for ' + (key || url));
          }
          writeCachedRecord(key, hash, data, targetUrl);
          return data;
        })
        .catch(function (err) {
          if (attempt < maxRetries) {
            attempt++;
            var waitMs = 350 * attempt;
            return new Promise(function (resolve) { setTimeout(resolve, waitMs); })
              .then(function () { return runAttempt(null); });
          }
          if (hasValidCache) return cachedRec.data;
          if (opts.required) throw err;
          return null;
        });
    }

    return runAttempt(opts.prePromise || null);
  }

  function applyHfCounts(hfData, byId) {
    if (!hfData || !Array.isArray(hfData.repos) || !byId) return null;
    var changed = false;
    var nextRepos = hfData.repos.map(function (r) {
      var upd = r && r.id ? byId[r.id] : null;
      if (!upd) return r;
      var dl = upd.downloads;
      var lk = upd.likes;
      var nextDl = (typeof dl === 'number' && isFinite(dl) && dl >= 0) ? Math.floor(dl) : r.downloads;
      var nextLk = (typeof lk === 'number' && isFinite(lk) && lk >= 0) ? Math.floor(lk) : r.likes;
      if (nextDl !== r.downloads || nextLk !== r.likes) {
        changed = true;
        return Object.assign({}, r, { downloads: nextDl, likes: nextLk });
      }
      return r;
    });
    if (!changed) return null;
    var nextSummary = Object.assign({}, hfData.summary || {});
    nextSummary.downloads = nextRepos.reduce(function (s, r) { return s + (Number(r.downloads) || 0); }, 0);
    nextSummary.likes = nextRepos.reduce(function (s, r) { return s + (Number(r.likes) || 0); }, 0);
    return Object.assign({}, hfData, {
      summary: nextSummary,
      repos: nextRepos
    });
  }

  function refreshHfLive(hfData, onUpdate) {
    if (!hfData || !Array.isArray(hfData.repos) || !hfData.repos.length) return Promise.resolve(null);

    try {
      var rawCache = global.localStorage && global.localStorage.getItem(HF_SWR_KEY);
      if (rawCache) {
        var cached = JSON.parse(rawCache);
        if (cached && cached.fetchedAt && (Date.now() - cached.fetchedAt) < HF_SWR_TTL_MS && cached.byId) {
          var cachedMerged = applyHfCounts(hfData, cached.byId);
          if (cachedMerged && typeof onUpdate === 'function') onUpdate(cachedMerged);
          return Promise.resolve(cachedMerged);
        }
      }
    } catch (e) {}

    if (!global.fetch) return Promise.resolve(null);

    var tasks = hfData.repos.map(function (repo) {
      if (!repo || !repo.id) return Promise.resolve(null);
      var prefix = repo.kind === 'dataset' ? 'datasets/' : 'models/';
      var apiUrl = 'https://huggingface.co/api/' + prefix + repo.id.split('/').map(encodeURIComponent).join('/');
      return fetchWithTimeout(apiUrl, { cache: 'no-store' }, 6000, null)
        .then(function (resp) { return parseJsonResponse(resp, apiUrl); })
        .then(function (doc) {
          if (!doc || typeof doc !== 'object') return null;
          var dlOk = typeof doc.downloads === 'number' && isFinite(doc.downloads) && doc.downloads >= 0;
          var lkOk = typeof doc.likes === 'number' && isFinite(doc.likes) && doc.likes >= 0;
          if (!dlOk && !lkOk) return null;
          return {
            id: repo.id,
            downloads: dlOk ? Math.floor(doc.downloads) : repo.downloads,
            likes: lkOk ? Math.floor(doc.likes) : repo.likes
          };
        })
        .catch(function () { return null; });
    });

    return Promise.all(tasks).then(function (results) {
      var byId = {};
      var validCount = 0;
      results.forEach(function (res) {
        if (res && res.id) {
          byId[res.id] = { downloads: res.downloads, likes: res.likes };
          validCount++;
        }
      });
      if (!validCount) return null;
      try {
        if (global.localStorage) {
          global.localStorage.setItem(HF_SWR_KEY, JSON.stringify({
            fetchedAt: Date.now(),
            byId: byId
          }));
        }
      } catch (e) {}
      var updated = applyHfCounts(hfData, byId);
      if (updated && typeof onUpdate === 'function') onUpdate(updated);
      return updated;
    }).catch(function () {
      return null;
    });
  }

  function formatFreshness(isoStr) {
    if (!isoStr && isoStr !== 0) return '';
    var ts = typeof isoStr === 'number' ? isoStr : Date.parse(String(isoStr));
    if (!isFinite(ts) || ts <= 0) return '';
    var diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (diffSec < 60) return 'Synced just now';
    var diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return 'Synced ' + diffMin + 'm ago';
    var diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return 'Synced ' + diffHr + 'h ago';
    var diffDay = Math.floor(diffHr / 24);
    if (diffDay < 30) return 'Synced ' + diffDay + 'd ago';
    var d = new Date(ts);
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return 'Synced ' + months[d.getUTCMonth()] + ' ' + d.getUTCDate();
  }

  P.dataClient = {
    fetchManifest: fetchManifest,
    fetchJson: fetchJson,
    getCachedSync: getCachedSync,
    refreshHfLive: refreshHfLive,
    formatFreshness: formatFreshness
  };
})(window);
