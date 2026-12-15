/* Renders data/portfolio.json + data/github_live.json with widescreen cycling media stages,
   responsive bento catalog grids, Lenis smooth scrolling, and GSAP ScrollTrigger reveals.
   Project narrative copy lives strictly in data/portfolio.json and is never altered here. */
(function () {
  'use strict';

  var REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var HAS_GSAP = typeof window.gsap !== 'undefined' && typeof window.ScrollTrigger !== 'undefined';
  var HEADER_OFFSET = -96;
  var lenis = null;
  var stageRegistry = {};
  var detailRegistry = {};
  var liveRepos = {};
  var liveContribs = null;
  var ghActiveYear = 'last';
  var ghCountRaf = null;
  var ghDayMap = {};

  var ICON = {
    link: '<svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 007.5.5l3-3a5 5 0 00-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 00-7.5-.5l-3 3a5 5 0 007 7l1.7-1.7"/></svg>',
    chev: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 9l6 6 6-6"/></svg>',
    resume: '<svg viewBox="0 0 24 24"><path d="M12 16l-5-5h3V4h4v7h3l-5 5zm-7 2h14v2H5v-2z"/></svg>',
    github: '<svg viewBox="0 0 24 24"><path d="M12 .5a12 12 0 00-3.8 23.4c.6.1.8-.3.8-.6v-2c-3.3.7-4-1.6-4-1.6-.6-1.4-1.4-1.8-1.4-1.8-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1.1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-6 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 016 0C17.3 4.6 18.3 5 18.3 5c.7 1.7.2 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0012 .5z"/></svg>',
    linkedin: '<svg viewBox="0 0 24 24"><path d="M20.4 20.5h-3.6v-5.6c0-1.3 0-3-1.8-3s-2.1 1.4-2.1 2.9v5.7H9.3V9h3.4v1.6c.5-.9 1.6-1.8 3.4-1.8 3.6 0 4.3 2.4 4.3 5.5v6.2zM5.3 7.4a2.1 2.1 0 110-4.2 2.1 2.1 0 010 4.2zM7.1 20.5H3.5V9h3.6v11.5zM22.2 0H1.8C.8 0 0 .8 0 1.7v20.6c0 .9.8 1.7 1.8 1.7h20.4c1 0 1.8-.8 1.8-1.7V1.7C24 .8 23.2 0 22.2 0z"/></svg>',
    mail: '<svg viewBox="0 0 24 24"><path d="M20 4H4a2 2 0 00-2 2v12a2 2 0 002 2h16a2 2 0 002-2V6a2 2 0 00-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/></svg>'
  };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  function ext(url) { return /^https?:/.test(url) ? ' target="_blank" rel="noopener"' : ''; }
  function copyBtn(id, label) { return '<button class="copy" data-copy="' + esc(id) + '" title="Copy link to ' + esc(label) + '" aria-label="Copy link to ' + esc(label) + '">' + ICON.link + '</button>'; }
  function tags(list) { return '<div class="tags">' + list.map(function (t) { return '<span class="tag">' + esc(t) + '</span>'; }).join('') + '</div>'; }

  function repoFromUrl(url) {
    if (!url) return null;
    var m = url.match(/github\.com\/([^/?#]+)\/([^/?#]+)/);
    if (!m) return null;
    return m[1] === 'thippeswammy' ? m[2] : (m[1] + '/' + m[2]);
  }

  function formatMonth(iso) {
    if (!iso || iso.length < 7) return '';
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    var parts = iso.split('-');
    var mi = parseInt(parts[1], 10) - 1;
    return (months[mi] || '') + ' ' + parts[0];
  }

  function isPrivateEntry(obj) {
    if (obj.private) return true;
    if (obj.status && obj.status.kind === 'private') return true;
    return false;
  }

  function isMediaAllowed(obj, priv) {
    if (obj.showDemo === false) return false;
    if (priv && obj.showDemo !== true) return false;
    return true;
  }

  function buildDiagramSlides(diagram, fallbackTitle) {
    if (!diagram) return [];
    var list = Array.isArray(diagram) ? diagram : [diagram];
    return list.map(function (dg) {
      return {
        type: 'image',
        src: dg.src,
        title: dg.title || fallbackTitle,
        fit: dg.fit || 'contain',
        badge: dg.badge || 'ARCHITECTURE'
      };
    });
  }

  function parseTechTags(techStr) {
    if (!techStr) return [];
    return String(techStr).split(/\s*·\s*/).map(function (s) { return s.trim(); }).filter(Boolean);
  }

  function renderFeatureTechLine(list, max) {
    if (!list || !list.length) return '';
    var shown = max && list.length > max ? list.slice(0, max) : list;
    var extra = list.length - shown.length;
    var text = shown.map(esc).join(' · ') + (extra > 0 ? ' · <span class="f-tech-more">+' + extra + ' more</span>' : '');
    return '<div class="f-tech">' + text + '</div>';
  }

  // Look up live repo data by key, or by the repo's current GitHub name (handles renamed repos)
  function getLiveRepo(name) {
    if (!name) return null;
    if (liveRepos[name]) return liveRepos[name];
    for (var k in liveRepos) {
      if (Object.prototype.hasOwnProperty.call(liveRepos, k) && liveRepos[k] && liveRepos[k].name === name) return liveRepos[k];
    }
    return null;
  }

  function collectDemos(repoNames, allowPrivate) {
    var out = [];
    (repoNames || []).forEach(function (name) {
      var r = getLiveRepo(name);
      if (!r || !r.demos || !r.demos.length) return;
      if (r.private && !allowPrivate) return;
      r.demos.forEach(function (d) { out.push(d); });
    });
    return out;
  }

  function collectRunners(repoNames) {
    var out = [];
    (repoNames || []).forEach(function (name) {
      var r = getLiveRepo(name);
      if (!r || r.private || !r.runners || !r.runners.length) return;
      r.runners.forEach(function (a) {
        out.push({ repo: name, name: a.name, url: a.url, ext: a.ext, size: a.size });
      });
    });
    return out;
  }

  function renderMetaStrip(repoName) {
    var r = repoName && getLiveRepo(repoName);
    if (!r) return '';
    var bits = [];
    if (r.stars > 0) bits.push('<span class="star">★ ' + r.stars + '</span>');
    if (r.language) bits.push(esc(r.language));
    if (r.pushedAt) bits.push('Updated ' + esc(formatMonth(r.pushedAt)));
    if (!bits.length) return '';
    return '<span class="gh-meta-strip">' + bits.join(' · ') + '</span>';
  }

  /* ---------- Dynamic GitHub Activity, Continuous Streaks & Weekday/Weekend Telemetry ---------- */
  var GH_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var GH_DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  function extractGhUsername(githubUrl) {
    var m = String(githubUrl || '').match(/github\.com\/([^/?#]+)/);
    return m ? m[1] : '';
  }

  function localTodayIso() {
    var now = new Date();
    var y = now.getFullYear();
    var m = now.getMonth() + 1;
    var d = now.getDate();
    return y + '-' + (m < 10 ? '0' : '') + m + '-' + (d < 10 ? '0' : '') + d;
  }

  function packRawDayList(rawDays, explicitTotal) {
    if (!rawDays || !rawDays.length) return null;
    var byDate = {};
    rawDays.forEach(function (d) {
      if (!d || !d.date) return;
      var cnt = parseInt(d.count != null ? d.count : d.contributionCount, 10) || 0;
      var lvl = String(d.level != null ? d.level : (d.contributionLevel != null ? d.contributionLevel : 0));
      if (!/^[0-4]$/.test(lvl)) lvl = cnt > 0 ? '1' : '0';
      byDate[d.date] = { count: cnt, level: lvl };
    });
    var dates = Object.keys(byDate).sort();
    if (!dates.length) return null;
    var startIso = dates[0], endIso = dates[dates.length - 1];
    var sp = startIso.split('-'), ep = endIso.split('-');
    var curMs = Date.UTC(parseInt(sp[0], 10), parseInt(sp[1], 10) - 1, parseInt(sp[2], 10));
    var endMs = Date.UTC(parseInt(ep[0], 10), parseInt(ep[1], 10) - 1, parseInt(ep[2], 10));
    var counts = [], levels = [], sum = 0;
    for (var ms = curMs; ms <= endMs; ms += 86400000) {
      var iso = new Date(ms).toISOString().slice(0, 10);
      var rec = byDate[iso] || { count: 0, level: '0' };
      counts.push(rec.count);
      levels.push(rec.level);
      sum += rec.count;
    }
    return {
      total: typeof explicitTotal === 'number' ? explicitTotal : sum,
      from: startIso,
      to: endIso,
      counts: counts.join(','),
      levels: levels.join('')
    };
  }

  function normalizeLiveApiPayload(apiDoc) {
    if (!apiDoc || !Array.isArray(apiDoc.contributions) || !apiDoc.contributions.length) return null;
    var todayIso = localTodayIso();
    var past = apiDoc.contributions.filter(function (d) { return d && d.date && d.date <= todayIso; });
    if (!past.length) return null;
    past.sort(function (a, b) { return a.date.localeCompare(b.date); });

    var tp = todayIso.split('-');
    var todayUtc = Date.UTC(parseInt(tp[0], 10), parseInt(tp[1], 10) - 1, parseInt(tp[2], 10));
    var cutoffIso = new Date(todayUtc - 365 * 86400000).toISOString().slice(0, 10);
    var lastSlice = past.filter(function (d) { return d.date >= cutoffIso; });
    var lastPacked = packRawDayList(lastSlice);
    if (!lastPacked) return null;

    var byYear = {};
    past.forEach(function (d) {
      var yr = d.date.slice(0, 4);
      if (!byYear[yr]) byYear[yr] = [];
      byYear[yr].push(d);
    });
    var yearsPacked = {};
    var totals = apiDoc.total || {};
    var curYr = todayIso.slice(0, 4);
    Object.keys(byYear).forEach(function (yr) {
      var list = byYear[yr];
      var sum = list.reduce(function (s, x) { return s + (parseInt(x.count, 10) || 0); }, 0);
      var tot = (yr !== curYr && typeof totals[yr] === 'number') ? totals[yr] : sum;
      var yp = packRawDayList(list, tot);
      if (yp) yearsPacked[yr] = yp;
    });
    return { lastYear: lastPacked, years: yearsPacked, fetchedAt: Date.now() };
  }

  function loadCachedLiveContribs(ghUser) {
    if (!ghUser) return null;
    try {
      var raw = localStorage.getItem('gh_live_contribs_v2:' + ghUser);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return (parsed && parsed.lastYear && parsed.years) ? parsed : null;
    } catch (e) {
      return null;
    }
  }

  function fetchLiveContributions(githubUrl) {
    var ghUser = extractGhUsername(githubUrl);
    if (!ghUser || !window.fetch) return;
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 10000) : null;
    fetch('https://github-contributions-api.jogruber.de/v4/' + encodeURIComponent(ghUser), {
      cache: 'no-store',
      signal: ctrl ? ctrl.signal : undefined
    })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (doc) {
        var fresh = normalizeLiveApiPayload(doc);
        if (!fresh) return;
        liveContribs = fresh;
        try { localStorage.setItem('gh_live_contribs_v2:' + ghUser, JSON.stringify(fresh)); } catch (e) {}
        var existing = document.getElementById('activity');
        if (!existing) {
          var hero = document.getElementById('top');
          if (hero) {
            hero.insertAdjacentHTML('afterend', renderActivitySection());
            var actEl = document.getElementById('activity');
            if (actEl && HAS_GSAP && !REDUCED) gsap.set(actEl.querySelectorAll('.reveal'), { opacity: 1, y: 0 });
          }
        } else {
          renderYearButtons();
        }
        var validYears = getContribYearKeys();
        if (ghActiveYear !== 'last' && validYears.indexOf(ghActiveYear) === -1) ghActiveYear = 'last';
        mountActivityPeriod(ghActiveYear, { animate: false });
      })
      .catch(function () {})
      .finally(function () { if (timer) clearTimeout(timer); });
  }

  function unpackContribPeriod(packed) {
    if (!packed || !packed.from) return null;
    var todayIso = localTodayIso();
    var counts = Array.isArray(packed.counts)
      ? packed.counts
      : String(packed.counts || '').split(',').map(function (x) { return parseInt(x, 10) || 0; });
    var levels = String(packed.levels || '');
    var parts = packed.from.split('-');
    var y0 = parseInt(parts[0], 10), m0 = parseInt(parts[1], 10) - 1, d0 = parseInt(parts[2], 10);
    var days = [];
    for (var i = 0; i < counts.length; i++) {
      var dt = new Date(Date.UTC(y0, m0, d0 + i));
      var iso = dt.toISOString().slice(0, 10);
      if (iso > todayIso) break;
      var dow = dt.getUTCDay();
      days.push({
        date: iso,
        dow: dow,
        isWknd: dow === 0 || dow === 6,
        month: dt.getUTCMonth(),
        year: dt.getUTCFullYear(),
        day: dt.getUTCDate(),
        count: counts[i] || 0,
        level: levels.charAt(i) || '0',
        streakLen: 0,
        streakIdx: 0,
        streakStart: '',
        streakEnd: '',
        inBestStreak: false,
        inCurStreak: false
      });
    }
    if (!days.length) return null;

    // Dynamically annotate every contiguous active run (start, end, length, day index)
    var bestStreak = { len: 0, start: '', end: '', startIdx: -1, endIdx: -1 };
    var activeDays = 0;
    var peak = { count: 0, date: '', dow: 0, isWknd: false };
    var dowStats = [0, 1, 2, 3, 4, 5, 6].map(function (w) {
      return { dow: w, name: GH_DOW[w], isWknd: w === 0 || w === 6, count: 0, activeDays: 0 };
    });

    var runStart = -1;
    function flushRun(endIdx) {
      if (runStart < 0) return;
      var len = endIdx - runStart + 1;
      var sDate = days[runStart].date, eDate = days[endIdx].date;
      for (var k = runStart; k <= endIdx; k++) {
        days[k].streakLen = len;
        days[k].streakIdx = k - runStart + 1;
        days[k].streakStart = sDate;
        days[k].streakEnd = eDate;
      }
      if (len >= bestStreak.len) {
        bestStreak = { len: len, start: sDate, end: eDate, startIdx: runStart, endIdx: endIdx };
      }
      runStart = -1;
    }

    for (var di = 0; di < days.length; di++) {
      var dayObj = days[di];
      dowStats[dayObj.dow].count += dayObj.count;
      if (dayObj.count > 0) {
        activeDays++;
        dowStats[dayObj.dow].activeDays++;
        if (runStart < 0) runStart = di;
        if (dayObj.count >= peak.count) {
          peak = { count: dayObj.count, date: dayObj.date, dow: dayObj.dow, isWknd: dayObj.isWknd };
        }
      } else {
        flushRun(di - 1);
      }
    }
    flushRun(days.length - 1);

    if (bestStreak.len > 0) {
      for (var bi = bestStreak.startIdx; bi <= bestStreak.endIdx; bi++) {
        days[bi].inBestStreak = true;
      }
    }

    // Current ongoing streak (active today or yesterday at the tail of the period)
    var curStreak = { len: 0, start: '', end: '' };
    var tailIdx = days.length - 1;
    if (tailIdx >= 0 && days[tailIdx].count === 0) tailIdx--;
    if (tailIdx >= 0 && days[tailIdx].count > 0) {
      var cLen = days[tailIdx].streakLen;
      var cStartIdx = tailIdx - cLen + 1;
      curStreak = { len: cLen, start: days[cStartIdx].date, end: days[tailIdx].date };
      for (var ci = cStartIdx; ci <= tailIdx; ci++) days[ci].inCurStreak = true;
    }

    var weeks = [];
    var cur = [];
    days.forEach(function (d, idx) {
      if (d.dow === 0 && cur.length) {
        weeks.push(cur);
        cur = [];
      }
      if (idx === 0 && d.dow > 0) {
        for (var p = 0; p < d.dow; p++) cur.push({ pad: true, isWknd: p === 0 || p === 6 });
      }
      cur.push(d);
    });
    if (cur.length) {
      while (cur.length < 7) cur.push({ pad: true, isWknd: cur.length === 0 || cur.length === 6 });
      weeks.push(cur);
    }

    var sumCounts = days.reduce(function (s, d) { return s + d.count; }, 0);
    var total = typeof packed.total === 'number' && packed.to <= todayIso ? packed.total : sumCounts;
    var maxDowCount = 0, topDow = 0;
    dowStats.forEach(function (st) {
      if (st.count > maxDowCount) { maxDowCount = st.count; topDow = st.dow; }
    });
    var wkndTotal = dowStats[0].count + dowStats[6].count;
    var wkdayTotal = Math.max(0, sumCounts - wkndTotal);
    var wkndPct = sumCounts > 0 ? Math.round((wkndTotal / sumCounts) * 100) : 0;

    return {
      total: total,
      from: days[0].date,
      to: days[days.length - 1].date,
      days: days,
      weeks: weeks,
      bestStreak: bestStreak,
      curStreak: curStreak,
      activeDays: activeDays,
      peak: peak,
      dowStats: dowStats,
      maxDowCount: maxDowCount,
      topDow: topDow,
      wkndTotal: wkndTotal,
      wkdayTotal: wkdayTotal,
      wkndPct: wkndPct,
      wkdayPct: sumCounts > 0 ? (100 - wkndPct) : 0
    };
  }

  function formatShortDate(iso, omitYear) {
    if (!iso || iso.length < 10) return '';
    var p = iso.split('-');
    var m = parseInt(p[1], 10) - 1;
    var d = parseInt(p[2], 10);
    return (GH_MONTHS[m] || '') + ' ' + d + (omitYear ? '' : (', ' + p[0]));
  }

  function formatDateSpan(startIso, endIso) {
    if (!startIso || !endIso) return '';
    if (startIso === endIso) return formatShortDate(startIso, false);
    var sameYear = startIso.slice(0, 4) === endIso.slice(0, 4);
    return formatShortDate(startIso, sameYear) + ' – ' + formatShortDate(endIso, false);
  }

  function formatFullDay(iso) {
    if (!iso || iso.length < 10) return '';
    var p = iso.split('-');
    var dt = new Date(Date.UTC(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10)));
    return GH_DOW[dt.getUTCDay()] + ', ' + GH_MONTHS[dt.getUTCMonth()] + ' ' + dt.getUTCDate() + ', ' + dt.getUTCFullYear();
  }

  function getContribYearKeys() {
    if (!liveContribs || !liveContribs.years) return [];
    var curYearStr = String(new Date().getFullYear());
    return Object.keys(liveContribs.years)
      .filter(function (yr) {
        var entry = liveContribs.years[yr];
        return yr === curYearStr || (entry && entry.total > 1);
      })
      .sort(function (a, b) { return Number(b) - Number(a); });
  }

  function buildYearButtonsHtml() {
    var yearKeys = getContribYearKeys();
    var h = '<button type="button" class="gh-yr' + (ghActiveYear === 'last' ? ' active' : '') + '" role="tab" aria-selected="' + (ghActiveYear === 'last') + '" data-gh-year="last">Last 12 Months</button>';
    yearKeys.forEach(function (yr) {
      var act = ghActiveYear === yr;
      h += '<button type="button" class="gh-yr' + (act ? ' active' : '') + '" role="tab" aria-selected="' + act + '" data-gh-year="' + esc(yr) + '">' + esc(yr) + '</button>';
    });
    return h;
  }

  function renderYearButtons() {
    var box = document.getElementById('gh-years');
    if (box) box.innerHTML = buildYearButtonsHtml();
  }

  function renderActivitySection() {
    if (!liveContribs || !liveContribs.lastYear) return '';
    var h = '<section class="part activity-part" id="activity">';
    h += '<div class="card gh-card reveal" id="gh-card">';
    h += '<div class="gh-top">';
    h += '<div class="gh-stat-row">';
    h += '<span class="gh-total" id="gh-total">0</span>';
    h += '<span class="gh-stat-lbl" id="gh-stat-lbl">contributions</span>';
    h += '<span class="gh-period" id="gh-period"></span>';
    h += copyBtn('activity', 'GitHub Activity');
    h += '</div>';
    h += '<div class="gh-years" id="gh-years" role="tablist" aria-label="Contribution period">' + buildYearButtonsHtml() + '</div>';
    h += '</div>';

    h += '<div class="gh-body">';
    h += '<div class="gh-cal-panel">';
    h += '<div class="gh-cal-scroll" id="gh-cal-scroll" data-lenis-prevent></div>';
    h += '<div class="gh-cal-meta">';
    h += '<span class="gh-cal-note" id="gh-cal-note"><i>Sun</i> &amp; <i>Sat</i> mark weekend rows · hover any day for weekday &amp; continuous-run details</span>';
    h += '<div class="gh-legend" aria-label="Contribution intensity legend"><span>Less</span>' +
      '<i class="gh-leg" data-level="0"></i><i class="gh-leg" data-level="1"></i><i class="gh-leg" data-level="2"></i><i class="gh-leg" data-level="3"></i><i class="gh-leg" data-level="4"></i>' +
      '<span>More</span></div>';
    h += '</div></div>';

    h += '<div class="gh-side" id="gh-side"></div>';
    h += '</div></div></section>';
    return h;
  }

  function animateGhNumber(el, target, durMs) {
    if (!el) return;
    if (ghCountRaf) { cancelAnimationFrame(ghCountRaf); ghCountRaf = null; }
    if (REDUCED || !durMs || durMs <= 0) {
      el.textContent = target.toLocaleString();
      return;
    }
    var t0 = performance.now();
    function step(now) {
      var p = Math.min(1, (now - t0) / durMs);
      var eased = p === 1 ? 1 : 1 - Math.pow(2, -10 * p);
      el.textContent = Math.round(eased * target).toLocaleString();
      if (p < 1) ghCountRaf = requestAnimationFrame(step);
      else ghCountRaf = null;
    }
    ghCountRaf = requestAnimationFrame(step);
  }

  function mountActivityPeriod(yearKey, opts) {
    opts = opts || {};
    if (!liveContribs) return;
    ghActiveYear = yearKey || 'last';
    var packed = ghActiveYear === 'last'
      ? liveContribs.lastYear
      : (liveContribs.years && liveContribs.years[ghActiveYear]);
    if (!packed) return;
    var parsed = unpackContribPeriod(packed);
    if (!parsed) return;

    ghDayMap = {};
    parsed.days.forEach(function (d) { ghDayMap[d.date] = d; });

    var totalEl = document.getElementById('gh-total');
    var lblEl = document.getElementById('gh-stat-lbl');
    var periodEl = document.getElementById('gh-period');
    var scrollEl = document.getElementById('gh-cal-scroll');
    var sideEl = document.getElementById('gh-side');
    if (!scrollEl) return;

    document.querySelectorAll('[data-gh-year]').forEach(function (btn) {
      var act = btn.getAttribute('data-gh-year') === ghActiveYear;
      btn.classList.toggle('active', act);
      btn.setAttribute('aria-selected', String(act));
    });

    var activePct = parsed.days.length ? Math.round((parsed.activeDays / parsed.days.length) * 100) : 0;
    if (lblEl) {
      lblEl.textContent = ghActiveYear === 'last'
        ? 'contributions in the last 12 months'
        : ('contributions in ' + ghActiveYear);
    }
    if (periodEl) {
      periodEl.textContent = formatDateSpan(parsed.from, parsed.to) + ' · ' + parsed.activeDays + '/' + parsed.days.length + ' active days (' + activePct + '%)';
    }
    animateGhNumber(totalEl, parsed.total, opts.animate ? 750 : 0);

    var W = parsed.weeks.length;
    var g = '<div class="gh-grid" style="--gh-weeks:' + W + '">';
    GH_DOW.forEach(function (name, ri) {
      var wkndCls = (ri === 0 || ri === 6) ? ' is-wknd' : '';
      g += '<span class="gh-dow' + wkndCls + '" style="grid-column:1;grid-row:' + (ri + 2) + '">' + name + '</span>';
    });

    var lastMonth = -1;
    var lastMonthCol = -99;
    parsed.weeks.forEach(function (wk, wi) {
      var col = wi + 2;
      var firstDay = null;
      for (var di = 0; di < wk.length; di++) {
        if (!wk[di].pad) { firstDay = wk[di]; break; }
      }
      if (firstDay && firstDay.month !== lastMonth) {
        if (col - lastMonthCol >= 3) {
          g += '<span class="gh-month" style="grid-row:1;grid-column:' + col + '">' + GH_MONTHS[firstDay.month] + '</span>';
          lastMonthCol = col;
        }
        lastMonth = firstDay.month;
      }
      wk.forEach(function (cell, ri) {
        if (cell.pad) {
          g += '<span class="gh-day is-pad" style="grid-row:' + (ri + 2) + ';grid-column:' + col + '"></span>';
        } else {
          var cls = 'gh-day' + (cell.isWknd ? ' is-wknd' : '');
          var extra = (cell.inBestStreak ? ' data-best-streak="1"' : '') + (cell.inCurStreak ? ' data-cur-streak="1"' : '');
          g += '<span class="' + cls + '" style="grid-row:' + (ri + 2) + ';grid-column:' + col + '" data-level="' + cell.level + '" data-date="' + cell.date + '" data-count="' + cell.count + '"' + extra + '></span>';
        }
      });
    });
    g += '</div>';
    scrollEl.innerHTML = g;

    if (sideEl) {
      var isLiveTail = ghActiveYear === 'last' || ghActiveYear === String(new Date().getFullYear());
      var bs = parsed.bestStreak;
      var bsSpan = bs.len > 0 ? formatDateSpan(bs.start, bs.end) : 'No continuous run';
      var curBadge = (isLiveTail && parsed.curStreak.len > 0)
        ? '<span class="gh-cur-pill" data-gh-focus="current" title="Current active streak: ' + esc(formatDateSpan(parsed.curStreak.start, parsed.curStreak.end)) + '">Now ' + parsed.curStreak.len + 'd</span>'
        : '';
      var peakSub = parsed.peak.count > 0
        ? (GH_DOW[parsed.peak.dow] + ', ' + formatShortDate(parsed.peak.date, false))
        : 'No commits recorded';

      var dowRows = parsed.dowStats.map(function (st) {
        var barPct = parsed.maxDowCount > 0 ? Math.max(st.count > 0 ? 4 : 0, Math.round((st.count / parsed.maxDowCount) * 100)) : 0;
        var rowCls = 'gh-dow-row' + (st.isWknd ? ' is-wknd' : '') + (st.dow === parsed.topDow && st.count > 0 ? ' is-top' : '');
        return '<div class="' + rowCls + '" title="' + esc(st.name + ': ' + st.count.toLocaleString() + ' contributions across ' + st.activeDays + ' active days') + '">' +
          '<span class="gh-dow-name">' + st.name + '</span>' +
          '<span class="gh-dow-track"><i class="gh-dow-fill" style="width:' + barPct + '%"></i></span>' +
          '<span class="gh-dow-val">' + st.count.toLocaleString() + ' <small>· ' + st.activeDays + 'd</small></span>' +
        '</div>';
      }).join('');

      sideEl.innerHTML =
        '<div class="gh-streaks">' +
          '<div class="gh-kpi" data-gh-focus="best" title="Hover to highlight this unbroken ' + bs.len + '-day continuous streak on the calendar">' +
            '<div class="gh-kpi-top"><span class="gh-kpi-lbl">Continuous Run</span>' + curBadge + '</div>' +
            '<b>' + bs.len + ' ' + (bs.len === 1 ? 'day' : 'days') + '</b>' +
            '<span class="gh-kpi-sub">' + esc(bsSpan) + '</span>' +
          '</div>' +
          '<div class="gh-kpi">' +
            '<div class="gh-kpi-top"><span class="gh-kpi-lbl">Peak Day</span></div>' +
            '<b>' + parsed.peak.count.toLocaleString() + (parsed.peak.count === 1 ? ' commit' : ' commits') + '</b>' +
            '<span class="gh-kpi-sub">' + esc(peakSub) + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="gh-dow-card">' +
          '<div class="gh-dow-head">' +
            '<span class="gh-dow-title">By Day (Sun–Sat)</span>' +
            '<span class="gh-dow-split">Mon–Fri ' + parsed.wkdayPct + '% · <i>Wknd ' + parsed.wkndPct + '%</i></span>' +
          '</div>' +
          '<div class="gh-dow-rows">' + dowRows + '</div>' +
        '</div>';
    }

    var curYrStr = String(new Date().getFullYear());
    if (window.innerWidth <= 860 && (ghActiveYear === 'last' || ghActiveYear === curYrStr)) {
      requestAnimationFrame(function () {
        scrollEl.scrollLeft = scrollEl.scrollWidth;
      });
    }
  }

  function ensureGhTooltip() {
    var tip = document.getElementById('gh-tip');
    if (!tip) {
      tip = document.createElement('div');
      tip.id = 'gh-tip';
      tip.className = 'gh-tip';
      tip.setAttribute('role', 'tooltip');
      document.body.appendChild(tip);
    }
    return tip;
  }

  function showGhTooltip(dayEl) {
    var date = dayEl.getAttribute('data-date');
    if (!date) return;
    var rec = ghDayMap[date];
    var count = rec ? rec.count : (parseInt(dayEl.getAttribute('data-count'), 10) || 0);
    var isWknd = rec ? rec.isWknd : false;
    var tip = ensureGhTooltip();
    var countTxt = count === 0 ? 'No contributions' : (count.toLocaleString() + (count === 1 ? ' contribution' : ' contributions'));
    var wkndTag = isWknd ? '<span class="gh-tip-wknd">Weekend</span>' : '';
    var subTxt = '';
    if (rec && rec.count > 0) {
      if (rec.streakLen >= 2) {
        subTxt = 'Continuous run: Day ' + rec.streakIdx + ' of ' + rec.streakLen + ' days (' + formatDateSpan(rec.streakStart, rec.streakEnd) + ')';
      } else {
        subTxt = 'Single active day';
      }
    }
    tip.innerHTML =
      '<div class="gh-tip-main"><b>' + esc(countTxt) + '</b> <span>· ' + esc(formatFullDay(date)) + '</span>' + wkndTag + '</div>' +
      (subTxt ? '<div class="gh-tip-sub">' + esc(subTxt) + '</div>' : '');
    tip.classList.add('show');
    var r = dayEl.getBoundingClientRect();
    var tr = tip.getBoundingClientRect();
    var vw = document.documentElement.clientWidth;
    var left = Math.round(r.left + r.width / 2 - tr.width / 2);
    left = Math.max(8, Math.min(vw - tr.width - 8, left));
    var top = r.top >= tr.height + 16 ? Math.round(r.top - tr.height - 8) : Math.round(r.bottom + 8);
    tip.style.transform = 'translate3d(' + left + 'px,' + top + 'px,0)';
  }

  function hideGhTooltip() {
    var tip = document.getElementById('gh-tip');
    if (tip) tip.classList.remove('show');
  }

  function buildHeroReelDemos() {
    var picks = ['AutoSegmentor', 'ADAS-for-Indian-Road-Vehicle', 'DROID_slam', 'LaneLinesDetection', 'LaneMappingTool', 'MBD-dSPACE'];
    var out = [];
    picks.forEach(function (name) {
      var r = getLiveRepo(name);
      if (!r || r.private || !r.demos || !r.demos.length) return;
      var firstVid = r.demos.find(function (d) { return d.type === 'video'; }) || r.demos[0];
      if (firstVid) {
        out.push(Object.assign({}, firstVid, { title: name + ' — ' + firstVid.title }));
      }
    });
    return out;
  }

  /* ---------- render ---------- */
  function renderFeature(p, idx) {
    var priv = isPrivateEntry(p);
    var allowMedia = isMediaAllowed(p, priv);
    var allowPriv = priv && allowMedia;
    var repoList = [];
    if (p.repo) repoList.push(p.repo);
    if (p.repos) repoList = repoList.concat(p.repos);
    if (p.mediaRepos) repoList = repoList.concat(p.mediaRepos);

    var demos = allowMedia ? collectDemos(repoList, allowPriv) : [];
    // Fallback to static portfolio.json media only when media is allowed and no synced demos exist
    if (allowMedia && !demos.length && p.media) {
      demos = [{ type: 'image', src: p.media.src, title: p.media.caption || p.media.alt || p.title, fit: 'contain' }];
    }
    // Include architecture/pipeline diagram slide(s) ONLY when media/demos are enabled (never when showDemo is false)
    if (allowMedia && p.diagram) {
      demos = demos.concat(buildDiagramSlides(p.diagram, p.title));
    }
    var isDiagramOnly = demos.length > 0 && demos.every(function (d) { return !!d.badge; });

    var hasStage = demos.length > 0 && window.MediaStage;
    var stageId = 'stage-feat-' + slug(p.id);
    var detailId = 'detail-feat-' + slug(p.id);
    var primaryRepo = p.repo || (p.repos && p.repos[0]) || null;
    var primaryUrl = (p.links && p.links.find(function (l) { return /github\.com/.test(l.url); }) || {}).url || '';
    var featRunnerSources = (p.runnerRepos || []).slice();
    if (primaryRepo && featRunnerSources.indexOf(primaryRepo) === -1) featRunnerSources.unshift(primaryRepo);
    var featRunners = collectRunners(featRunnerSources);

    var detailCfg = {
      id: stageId,
      title: p.title,
      badge: p.status ? p.status.label : '',
      repoUrl: primaryUrl,
      items: demos,
      ratio: '16/10',
      compact: false,
      details: {
        summary: p.tagline || p.short || '',
        pipeline: p.pipeline || [],
        bullets: p.bullets || [],
        metrics: p.metrics || [],
        tags: p.tags || [],
        links: p.links || [],
        runners: featRunners,
        meta: primaryRepo ? renderMetaStrip(primaryRepo) : ''
      }
    };
    detailRegistry[detailId] = detailCfg;
    if (hasStage) {
      stageRegistry[stageId] = detailCfg;
    }

    var hasBullets = p.bullets && p.bullets.length > 0;
    var bulletsHtml = hasBullets
      ? '<ul class="f-bullets" data-fit-list="points">' + p.bullets.map(function (b) {
          return '<li>' + b + '</li>';
        }).join('') + '</ul><button type="button" class="fit-more-chip" data-fit-more="points" data-open-detail="' + esc(detailId) + '" style="display:none"></button>'
      : '';

    var hasMetrics = p.metrics && p.metrics.length > 0;
    var metricsHtml = hasMetrics
      ? '<div class="metrics" data-count="' + Math.min(p.metrics.length, 4) + '" data-fit-list="metrics">' + p.metrics.slice(0, 4).map(function (m) {
          return '<div class="metric" title="' + esc(m.value + ' — ' + m.label) + '"><b>' + esc(m.value) + '</b><span>' + esc(m.label) + '</span></div>';
        }).join('') + '</div><button type="button" class="fit-more-chip" data-fit-more="metrics" data-open-detail="' + esc(detailId) + '" style="display:none"></button>'
      : '';

    var noStageSplit = !hasStage && hasMetrics;
    var h = '<article class="card feature reveal' +
      (hasStage ? ' has-stage' + (idx % 2 === 1 ? ' alt' : '') : (' no-stage' + (noStageSplit ? ' no-stage-split' : ''))) +
      '" id="' + esc(p.id) + '" data-card-detail="' + esc(detailId) + '">';
    h += '<div class="f-copy">';
    h += '<div class="f-top"><h3 class="f-title">' + esc(p.title) + '</h3><div class="f-actions">';
    if (p.status) h += '<span class="badge ' + esc(p.status.kind) + '">' + esc(p.status.label) + '</span>';
    h += renderMetaStrip(primaryRepo);
    h += copyBtn(p.id, p.title) + '</div></div>';
    h += '<p class="tagline">' + (p.tagline || p.short || '') + '</p>';
    if (hasStage && hasBullets) {
      h += bulletsHtml;
    }
    if (hasStage && hasMetrics) {
      h += metricsHtml;
    }
    h += renderFeatureTechLine(p.tags, 6);
    h += '<div class="f-links">';
    var detailLbl = hasStage
      ? (isDiagramOnly ? (demos.length > 1 ? 'Architecture & Details (' + demos.length + ')' : 'Architecture & Details') : ('Demos & Details (' + demos.length + ')'))
      : 'Read Full Details';
    h += '<button type="button" class="link-btn primary-detail" data-open-detail="' + esc(detailId) + '">' + detailLbl + '</button>';
    (p.links || []).forEach(function (l) { h += '<a href="' + esc(l.url) + '"' + ext(l.url) + '>' + esc(l.label) + '</a>'; });
    h += '</div>';
    h += '</div>';

    if (hasStage) {
      h += '<div class="f-stage">' + window.MediaStage.renderMarkup(stageRegistry[stageId]) + '</div>';
    } else if (noStageSplit) {
      h += '<div class="f-kpi-col">' + metricsHtml + '</div>';
    }
    return h + '</article>';
  }

  function repoName(it) {
    var n = it.url ? '<a href="' + esc(it.url) + '"' + ext(it.url) + '>' + esc(it.name) + '</a>' : '<span>' + esc(it.name) + '</span>';
    if (it.private) n += '<span class="badge private sm">Private</span>';
    return n;
  }

  function prepareRepoCard(it) {
    var priv = !!it.private;
    var allowMedia = isMediaAllowed(it, priv);
    var allowPriv = priv && allowMedia;
    var mainRepo = repoFromUrl(it.url) || it.repo || (it.name && it.name.indexOf(' ') === -1 ? it.name : null);
    var mediaRepos = [];
    if (mainRepo) mediaRepos.push(mainRepo);
    (it.also || []).forEach(function (a) {
      var ar = repoFromUrl(a.url) || a.repo || (a.name && a.name.indexOf(' ') === -1 ? a.name : null);
      if (ar && !a.private) mediaRepos.push(ar);
    });
    if (it.mediaRepos) mediaRepos = mediaRepos.concat(it.mediaRepos);

    var demos = allowMedia ? collectDemos(mediaRepos, allowPriv) : [];
    // Include diagram slide(s) ONLY when media/demos are enabled (strictly disabled when showDemo is false)
    if (allowMedia && it.diagram) {
      demos = demos.concat(buildDiagramSlides(it.diagram, it.name));
    }
    var isDiagramOnly = demos.length > 0 && demos.every(function (d) { return !!d.badge; });

    var runnerSources = (it.runnerRepos || []).slice();
    if (mainRepo && runnerSources.indexOf(mainRepo) === -1) runnerSources.unshift(mainRepo);
    var runners = collectRunners(runnerSources);

    var stageId = 'stage-repo-' + slug(it.name);
    var detailId = 'detail-repo-' + slug(it.name);
    var hasStage = demos.length > 0 && window.MediaStage;
    var live = mainRepo && getLiveRepo(mainRepo);

    var repoLinks = [];
    if (it.url) repoLinks.push({ label: it.name, url: it.url });
    (it.also || []).forEach(function (a) {
      if (a.url) repoLinks.push({ label: a.name, url: a.url });
    });
    // Optional standalone project pages (GitHub Pages) for the main repo and paired repos
    var pageLinks = [];
    if (it.page) pageLinks.push({ label: it.name, url: it.page });
    (it.also || []).forEach(function (a) {
      if (a.page) pageLinks.push({ label: a.name, url: a.page });
    });

    var badgeText = priv
      ? (allowPriv ? 'Private · Demo Enabled' : 'Private')
      : (isDiagramOnly ? 'Public · Architecture' : (live && live.language ? 'Public · ' + live.language : 'Public'));

    var detailCfg = {
      id: stageId,
      title: it.name + ((it.also && it.also.length) ? ' · ' + it.also.map(function (a) { return a.name; }).join(' · ') : ''),
      badge: badgeText,
      repoUrl: it.url || '',
      items: demos,
      ratio: '16/9',
      compact: true,
      details: {
        summary: it.desc || '',
        pipeline: it.pipeline || [],
        repoSections: it.repoSections || [],
        bullets: it.bullets || [],
        metrics: (it.stats || []).map(function (s) { return { value: s.value, label: s.label }; }),
        tags: parseTechTags(it.tech),
        links: pageLinks.map(function (pl) { return { label: pl.label + ' (project page)', url: pl.url }; })
          .concat(repoLinks.map(function (rl) { return { label: rl.label + ' (GitHub)', url: rl.url }; })),
        runners: runners
      }
    };
    detailRegistry[detailId] = detailCfg;
    if (hasStage) {
      stageRegistry[stageId] = detailCfg;
    }

    return {
      it: it,
      priv: priv,
      allowPriv: allowPriv,
      demos: demos,
      isDiagramOnly: isDiagramOnly,
      runners: runners,
      repoLinks: repoLinks,
      pageLinks: pageLinks,
      stageId: stageId,
      detailId: detailId,
      hasStage: hasStage,
      live: live
    };
  }

  function renderPreparedRepoCard(ctx, extraClass) {
    var it = ctx.it;
    var isWide = extraClass === 'span-wide';
    var hasRichDetails = (it.repoSections && it.repoSections.length) || (it.bullets && it.bullets.length) || (it.pipeline && it.pipeline.length) || (it.stats && it.stats.length) || (it.desc && it.desc.length > 140);

    var cls = 'repo-card ' + (ctx.hasStage ? 'has-media' : 'text-only') + (extraClass ? ' ' + extraClass : '');
    var h = '<article class="' + cls + '" id="repo-' + slug(it.name) + '" data-card-detail="' + esc(ctx.detailId) + '">';
    if (ctx.hasStage) {
      h += '<div class="rc-media">' + window.MediaStage.renderMarkup(stageRegistry[ctx.stageId]) + '</div>';
    }
    h += '<div class="rc-body">';
    h += '<div class="rc-head"><div class="i-name">' + repoName(it);
    (it.also || []).forEach(function (a) { h += '<span class="sep">·</span>' + repoName(a); });
    h += '</div><div class="rc-pills">';
    if (it.repoSections && it.repoSections.length > 1) h += '<span class="rc-pill">' + it.repoSections.length + ' paired repos</span>';
    if (ctx.live && !ctx.live.private && ctx.live.language) h += '<span class="rc-pill">' + esc(ctx.live.language) + '</span>';
    if (ctx.live && ctx.live.stars > 0) h += '<span class="rc-pill">★ ' + ctx.live.stars + '</span>';
    if (ctx.live && ctx.live.archived) h += '<span class="rc-pill">Archived</span>';
    if (ctx.priv && !ctx.allowPriv) h += '<span class="rc-pill priv-note">Demo hidden</span>';
    h += '</div></div>';

    h += '<div class="i-desc' + (isWide ? '' : ' clamp-3') + '">' + it.desc + '</div>';

    // For 1:1 horizontal spotlight cards, show top-aligned bullet points & KPIs that auto-fit to stage height (+N more if overflowing)
    if (isWide) {
      var wideBullets = [];
      if (it.bullets && it.bullets.length) {
        wideBullets = it.bullets.slice();
      } else if (it.repoSections && it.repoSections.length) {
        it.repoSections.forEach(function (sec) {
          (sec.bullets || []).forEach(function (b) {
            wideBullets.push('<span class="rc-sec-tag">' + esc(sec.name) + '</span> ' + b);
          });
        });
      }
      if (wideBullets.length) {
        h += '<ul class="rc-bullets" data-fit-list="points">' + wideBullets.map(function (b) {
          return '<li>' + b + '</li>';
        }).join('') + '</ul>';
        h += '<button type="button" class="fit-more-chip" data-fit-more="points" data-open-detail="' + esc(ctx.detailId) + '" style="display:none"></button>';
      }

      var wideStats = [];
      if (it.stats && it.stats.length) {
        wideStats = it.stats.slice(0, 4);
      } else if (it.repoSections && it.repoSections.length) {
        it.repoSections.forEach(function (sec) {
          (sec.stats || []).slice(0, 2).forEach(function (s) { wideStats.push(s); });
        });
      }
      if (wideStats.length) {
        h += '<div class="metrics rc-fit-metrics" data-count="' + Math.min(wideStats.length, 4) + '" data-fit-list="metrics">' + wideStats.slice(0, 4).map(function (s) {
          return '<div class="metric" title="' + esc(s.value + ' — ' + s.label) + '"><b>' + esc(s.value) + '</b><span>' + esc(s.label) + '</span></div>';
        }).join('') + '</div>';
        h += '<button type="button" class="fit-more-chip" data-fit-more="metrics" data-open-detail="' + esc(ctx.detailId) + '" style="display:none"></button>';
      }
    } else if (ctx.hasStage) {
      // Standard 2x2 catalog cards: consistent single-row compact KPI bar + clickable "+N highlights" chip matching 1:1 split cards
      var cardBulletCount = (it.bullets && it.bullets.length) || 0;
      if (!cardBulletCount && it.repoSections && it.repoSections.length) {
        it.repoSections.forEach(function (sec) { cardBulletCount += (sec.bullets ? sec.bullets.length : 0); });
      }
      if (cardBulletCount > 0) {
        h += '<button type="button" class="fit-more-chip" data-open-detail="' + esc(ctx.detailId) + '">+' + cardBulletCount + ' ' + (cardBulletCount === 1 ? 'highlight' : 'highlights') + ' · Full details →</button>';
      }
      if (it.stats && it.stats.length) {
        var rowStats = it.stats.slice(0, 3);
        h += '<div class="rc-kpis" data-count="' + rowStats.length + '">' + rowStats.map(function (s) {
          return '<div class="metric" title="' + esc(s.value + ' — ' + s.label) + '"><b>' + esc(s.value) + '</b><span>' + esc(s.label) + '</span></div>';
        }).join('') + '</div>';
      }
    }

    if (it.tech) h += '<span class="i-tech">' + esc(it.tech) + '</span>';

    var drawerId = 'runners-' + slug(it.name);
    h += '<div class="rc-actions">';
    var rcLbl = ctx.hasStage
      ? (ctx.isDiagramOnly ? (ctx.demos.length > 1 ? 'Architecture & Details (' + ctx.demos.length + ')' : 'Architecture & Details') : ('Demos & Details (' + ctx.demos.length + ')'))
      : (hasRichDetails ? 'Project Details' : 'View Overview');
    h += '<button type="button" class="rc-btn primary-detail" data-open-detail="' + esc(ctx.detailId) + '">' + rcLbl + '</button>';
    if (ctx.pageLinks.length === 1) {
      h += '<a class="rc-btn" href="' + esc(ctx.pageLinks[0].url) + '"' + ext(ctx.pageLinks[0].url) + '>Project page →</a>';
    } else if (ctx.pageLinks.length > 1) {
      ctx.pageLinks.forEach(function (pl) {
        h += '<a class="rc-btn" href="' + esc(pl.url) + '"' + ext(pl.url) + '>' + esc(pl.label) + ' page →</a>';
      });
    }
    if (ctx.repoLinks.length === 1) {
      h += '<a class="rc-btn" href="' + esc(ctx.repoLinks[0].url) + '"' + ext(ctx.repoLinks[0].url) + '>GitHub →</a>';
    } else if (ctx.repoLinks.length > 1) {
      ctx.repoLinks.forEach(function (rl) {
        h += '<a class="rc-btn" href="' + esc(rl.url) + '"' + ext(rl.url) + '>' + esc(rl.label) + ' →</a>';
      });
    }
    if (ctx.runners.length === 1) {
      h += '<a class="rc-btn runner" href="' + esc(ctx.runners[0].url) + '" target="_blank" rel="noopener">.' + esc(ctx.runners[0].ext) + ' ↓</a>';
    } else if (ctx.runners.length > 1) {
      h += '<button type="button" class="rc-btn runner" data-toggle-runners="' + esc(drawerId) + '">Runners (' + ctx.runners.length + ') ↓</button>';
    }
    h += '</div>';
    if (ctx.runners.length > 1) {
      h += '<div class="runner-drawer" id="' + esc(drawerId) + '">' + ctx.runners.map(function (rn) {
        return '<a class="runner-chip" href="' + esc(rn.url) + '" target="_blank" rel="noopener" title="' + esc(rn.repo) + '">' + esc(rn.name) + ' ↓</a>';
      }).join('') + '</div>';
    }

    return h + '</div></article>';
  }

  function renderGroup(g, open) {
    var count = g.items.reduce(function (n, it) { return n + 1 + (it.also ? it.also.length : 0); }, 0);
    var previewNames = [];
    g.items.forEach(function (it) {
      previewNames.push(it.name);
      (it.also || []).forEach(function (a) { previewNames.push(a.name); });
    });
    var prepared = g.items.map(prepareRepoCard);
    var mediaCards = prepared.filter(function (c) { return c.hasStage; });
    var textOnlyCards = prepared.filter(function (c) { return !c.hasStage; });

    var h = '<div class="card group reveal' + (open ? ' open' : '') + '" id="' + esc(g.id) + '">';
    h += '<button class="g-head" aria-expanded="' + (open ? 'true' : 'false') + '">';
    h += '<div class="g-info"><div class="g-title">' + esc(g.title) + '</div><div class="g-desc">' + esc(g.desc) + '</div>';
    if (previewNames.length) {
      h += '<div class="g-preview">' + previewNames.map(function (nm) {
        return '<span class="g-prev-chip">' + esc(nm) + '</span>';
      }).join('') + '</div>';
    }
    h += '</div>';
    h += '<div class="g-meta"><span class="g-count">' + count + ' ' + (count === 1 ? 'repo' : 'repos') + '</span>';
    h += '<span class="g-toggle-pill"><span class="g-toggle-lbl">' + (open ? 'Hide' : 'Explore') + '</span><span class="chev">' + ICON.chev + '</span></span></div></button>';
    h += '<div class="g-body"><div class="g-inner"><div class="items">';
    var oddMedia = mediaCards.length % 2 === 1 && mediaCards.length >= 3;
    mediaCards.forEach(function (ctx, idx) {
      h += renderPreparedRepoCard(ctx, (oddMedia && idx === 0) ? 'span-wide' : '');
    });
    textOnlyCards.forEach(function (ctx) {
      h += renderPreparedRepoCard(ctx, 'text-only-strip');
    });
    return h + '</div></div></div></div>';
  }

  function renderGroupsBlock(groups) {
    if (!groups || !groups.length) return '';
    return '<div class="groups">' + groups.map(function (g) { return renderGroup(g, true); }).join('') + '</div>';
  }

  function partHead(num, kicker, title, id, intro, jumps) {
    var h = '<div class="part-head reveal"><div class="part-num">' + esc(num) + '</div><div>';
    h += '<div class="part-kicker">' + esc(kicker) + '</div>';
    h += '<h2 class="part-title">' + esc(title) + copyBtn(id, title) + '</h2>';
    if (intro) h += '<p class="part-intro">' + intro + '</p>';
    if (jumps && jumps.length) h += '<div class="jump">' + jumps.map(function (j) { return '<a href="#' + esc(j.id) + '">' + esc(j.label) + '</a>'; }).join('') + '</div>';
    return h + '</div></div>';
  }

  function shortTitle(t) { return t.split(':')[0]; }

  function render(d) {
    stageRegistry = {};
    detailRegistry = {};
    var P = d.profile, h = '';
    var n = 0;
    function next() { n += 1; return (n < 10 ? '0' : '') + n; }

    // Hero (widescreen 2-column with avatar + live featured showreel)
    var reelDemos = buildHeroReelDemos();
    var hasHeroReel = reelDemos.length > 0 && window.MediaStage;
    if (hasHeroReel) {
      stageRegistry['stage-hero-reel'] = {
        id: 'stage-hero-reel',
        title: 'Featured Engineering Showreel',
        badge: 'Live Demos',
        kicker: 'LIVE REEL',
        items: reelDemos,
        ratio: '16/9',
        compact: true
      };
    }

    h += '<section class="hero" id="top"><div class="hero-left">';
    h += '<div class="eyebrow h-anim">' + esc(P.eyebrow) + '</div>';
    h += '<h1 class="h-anim">' + esc(P.headline) + '</h1>';
    h += '<p class="lead h-anim">' + P.summary + '</p>';
    h += '<div class="btns h-anim">';
    h += '<a class="btn primary" href="' + esc(P.resume) + '" target="_blank" rel="noopener">' + ICON.resume + 'Resume (PDF)</a>';
    h += '<a class="btn" href="' + esc(P.github) + '" target="_blank" rel="noopener">' + ICON.github + 'GitHub</a>';
    h += '<a class="btn" href="' + esc(P.linkedin) + '" target="_blank" rel="noopener">' + ICON.linkedin + 'LinkedIn</a>';
    h += '<a class="btn" href="mailto:' + esc(P.email) + '">' + ICON.mail + 'Email</a>';
    h += '</div>';
    h += '<div class="facts h-anim">' + d.facts.map(function (f) {
      var tag = f.href ? 'a' : 'div';
      return '<' + tag + ' class="fact"' + (f.href ? ' href="' + esc(f.href) + '"' : '') + '><b>' + esc(f.title) + '</b><span>' + esc(f.text) + '</span></' + tag + '>';
    }).join('') + '</div>';
    h += '<div class="scroll-hint h-anim"><i></i>scroll to explore</div></div>';

    h += '<div class="hero-right">';
    if (hasHeroReel) {
      h += '<div class="hero-reel h-anim">' + window.MediaStage.renderMarkup(stageRegistry['stage-hero-reel']) + '</div>';
    }
    h += '</div></section>';

    // GitHub Activity & Contributions (top dashboard right below Hero)
    var hasActivity = !!(liveContribs && liveContribs.lastYear);
    if (hasActivity) {
      h += renderActivitySection();
    }

    // Experience
    h += '<section class="part" id="experience">' + partHead(next(), 'Career', 'Experience', 'experience');
    h += '<div class="timeline">' + d.experience.map(function (j) {
      var s = '<div class="card job reveal"><span class="dot"></span><div class="j-head"><div><div class="j-role">' + esc(j.role) + '</div><div class="j-org">' + esc(j.org) + '</div></div><div class="j-when">' + esc(j.when) + '</div></div>';
      s += '<ul>' + j.points.map(function (p) { return '<li>' + p + '</li>'; }).join('') + '</ul>';
      if (j.note) s += '<p class="j-note">' + esc(j.note) + '</p>';
      return s + '</div>';
    }).join('') + '</div></section>';

    // Project parts
    d.parts.forEach(function (part) {
      h += '<section class="part" id="' + esc(part.id) + '">';
      h += partHead(next(), 'Projects', part.title, part.id, part.intro,
        part.featured.map(function (f) { return { id: f.id, label: shortTitle(f.title) }; })
          .concat(part.groups.map(function (g) { return { id: g.id, label: g.title }; })));
      var stageCount = 0;
      part.featured.forEach(function (f) {
        h += renderFeature(f, stageCount);
        if (stageRegistry['stage-feat-' + slug(f.id)]) stageCount += 1;
      });
      if (part.groups.length) {
        h += renderGroupsBlock(part.groups);
      }
      h += '</section>';
    });

    // Publication
    var pub = d.publication;
    h += '<section class="part" id="publication">' + partHead(next(), 'Research', 'Publication', 'publication');
    h += '<article class="card pub reveal"><span class="badge paper">' + esc(pub.venue) + '</span>';
    h += '<h3 class="p-title">' + (pub.url ? '<a href="' + esc(pub.url) + '" target="_blank" rel="noopener">' + esc(pub.title) + '</a>' : esc(pub.title)) + '</h3>';
    h += '<div class="p-venue">' + pub.authors + '</div><p class="p-abs">' + esc(pub.abstract) + '</p>';
    if (pub.links && pub.links.length) {
      h += '<div class="f-links">' + pub.links.map(function (l) {
        return '<a href="' + esc(l.url) + '"' + ext(l.url) + '>' + esc(l.label) + '</a>';
      }).join('') + '</div>';
    }
    h += '</article></section>';

    // Skills
    h += '<section class="part" id="skills">' + partHead(next(), 'Toolbox', 'Skills', 'skills');
    h += '<div class="skills">' + d.skills.map(function (s) { return '<div class="card skill reveal"><h4>' + esc(s.title) + '</h4>' + tags(s.items) + '</div>'; }).join('') + '</div></section>';

    // Education
    h += '<section class="part" id="education">' + partHead(next(), 'Background', 'Education', 'education');
    h += '<div class="edu">' + d.education.map(function (e) { return '<div class="card reveal"><div><b>' + esc(e.title) + '</b><br><span>' + esc(e.place) + '</span></div><span>' + esc(e.when) + '</span></div>'; }).join('') + '</div></section>';

    // More work (default open first group + prominent category tabs so visitors never miss Software & Apps)
    var mw = d.more_work;
    h += '<section class="part" id="more-work">' + partHead(next(), 'Beyond the focus', 'More work', 'more-work', esc(mw.intro), mw.groups.map(function (g) { return { id: g.id, label: g.title }; }));
    h += renderGroupsBlock(mw.groups) + '</section>';

    // Contact
    var emailReq = !!P.contact_email_required;
    h += '<section class="part" id="contact"><div class="card contact reveal"><div class="c-side"><h2>Let\'s talk</h2><p>I\'m looking for ' + esc(P.looking_for) + '. Send a message directly from this page' + (emailReq ? '' : ' (no email required)') + ', or use Gmail / your mail app.</p><div class="c-links">';
    h += '<a class="btn" href="mailto:' + esc(P.email) + '">' + ICON.mail + esc(P.email) + '</a>';
    h += '<a class="btn" href="' + esc(P.linkedin) + '" target="_blank" rel="noopener">' + ICON.linkedin + 'LinkedIn</a>';
    h += '<a class="btn" href="' + esc(P.github) + '" target="_blank" rel="noopener">' + ICON.github + 'GitHub</a>';
    h += '<a class="btn" href="' + esc(P.resume) + '" target="_blank" rel="noopener">' + ICON.resume + 'Resume</a></div></div>';
    h += '<form class="cform" id="contact-form" data-to="' + esc(P.email) + '" data-email-required="' + (emailReq ? '1' : '0') + '" novalidate>';
    h += '<label>Your name (optional)<input name="name" autocomplete="name" placeholder="Jane Doe"></label>';
    h += '<label>Your email ' + (emailReq ? '(required)' : '(optional — if you\'d like a reply)') + '<input name="email" type="email" autocomplete="email"' + (emailReq ? ' required' : '') + ' placeholder="jane@company.com"></label>';
    h += '<label>Message<textarea name="message" required placeholder="Hi Thippeswamy, I\'d love to connect about a project, collaboration, or idea..."></textarea></label>';
    h += '<div class="btns"><button type="submit" class="btn primary" data-send="direct">' + ICON.mail + 'Send message</button>';
    h += '<button type="button" class="btn" data-send="gmail">Gmail</button><button type="button" class="btn" data-send="mailto">Mail app</button><button type="button" class="btn" data-send="copy">Copy email</button></div>';
    h += '<p class="hint" id="contact-status" role="status" aria-live="polite">Sends directly to my inbox from thippeswammy.github.io — no mail app required.</p></form></div></section>';

    document.getElementById('app').innerHTML = h;

    // Nav
    var nav = (hasActivity ? [{ id: 'activity', label: 'Activity' }] : [])
      .concat([{ id: 'experience', label: 'Experience' }])
      .concat(d.parts.map(function (p) { return { id: p.id, label: p.nav }; }))
      .concat([{ id: 'publication', label: 'Publication' }, { id: 'skills', label: 'Skills' },
        { id: 'education', label: 'Education' }, { id: 'more-work', label: 'More work' }]);
    document.getElementById('nav').innerHTML = nav.map(function (l) { return '<a href="#' + l.id + '" data-nav="' + l.id + '">' + esc(l.label) + '</a>'; }).join('') +
      '<a href="#contact" class="cta-nav" data-nav="contact">Contact</a>';

    document.getElementById('footer').innerHTML = '© ' + new Date().getFullYear() + ' ' + esc(P.name) +
      (hasActivity ? ' · <a href="#activity">GitHub activity</a>' : '') +
      ' · <a href="' + esc(P.github) + '?tab=repositories" target="_blank" rel="noopener">Browse all repositories on GitHub →</a>';

    // Collapsible Page Outline / Skeleton Navigator
    var oldOl = document.getElementById('outline-wrap');
    if (oldOl) oldOl.remove();
    var olItems = (hasActivity ? [{ id: 'activity', label: 'GitHub Activity', children: [] }] : [])
      .concat([{ id: 'experience', label: 'Experience', children: [] }]);
    d.parts.forEach(function (part) {
      var kids = part.featured.map(function (f) { return { id: f.id, label: shortTitle(f.title) }; })
        .concat(part.groups.map(function (g) { return { id: g.id, label: g.title }; }));
      olItems.push({ id: part.id, label: part.nav || part.title, children: kids });
    });
    olItems.push({ id: 'publication', label: 'Publication', children: [] });
    olItems.push({ id: 'skills', label: 'Skills', children: [] });
    olItems.push({ id: 'education', label: 'Education', children: [] });
    olItems.push({
      id: 'more-work',
      label: 'More work',
      children: (mw.groups || []).map(function (g) { return { id: g.id, label: g.title }; })
    });
    olItems.push({ id: 'contact', label: 'Contact', children: [] });

    var olHtml = '<button type="button" class="outline-toggle" data-outline-toggle aria-expanded="false" aria-label="Toggle page outline">☰ Outline</button>' +
      '<div class="outline-panel" role="navigation" aria-label="Page outline" data-lenis-prevent>' +
      '<div class="outline-head"><span>Page Outline</span><button type="button" class="outline-min" data-outline-toggle aria-label="Minimize outline">−</button></div>' +
      '<div class="outline-list">' +
      olItems.map(function (sec) {
        var s = '<a class="outline-sec" href="#' + esc(sec.id) + '" data-ol-sec="' + esc(sec.id) + '"><span class="ol-dot"></span><span>' + esc(sec.label) + '</span></a>';
        if (sec.children && sec.children.length) {
          s += sec.children.map(function (c) {
            return '<a class="outline-sub" href="#' + esc(c.id) + '" title="' + esc(c.label) + '">' + esc(c.label) + '</a>';
          }).join('');
        }
        return s;
      }).join('') +
      '</div></div>';
    var olWrap = document.createElement('div');
    olWrap.id = 'outline-wrap';
    olWrap.className = 'outline-wrap';
    olWrap.innerHTML = olHtml;
    document.body.appendChild(olWrap);

    if (hasActivity) {
      mountActivityPeriod('last', { animate: true });
    }
    if (window.MediaStage) {
      window.MediaStage.mountAll(stageRegistry);
    }
    requestAnimationFrame(function () {
      fitAllSplitCards();
      observeSplitCardStages();
    });
  }

  /* ---------- Dynamic Stage-Height Fitting (+N more folding on 1:1 split cards) ---------- */
  function fitOneSplitCard(card) {
    var isFeat = card.classList.contains('feature');
    var stage = card.querySelector(isFeat ? '.f-stage' : '.rc-media');
    var copy = card.querySelector(isFeat ? '.f-copy' : '.rc-body');
    if (!stage || !copy) return;

    var bulletsList = copy.querySelector('[data-fit-list="points"]');
    var bulletsMore = copy.querySelector('[data-fit-more="points"]');
    var metricsList = copy.querySelector('[data-fit-list="metrics"]');
    var metricsMore = copy.querySelector('[data-fit-more="metrics"]');

    var bulletItems = bulletsList ? Array.prototype.slice.call(bulletsList.children) : [];
    var metricItems = metricsList ? Array.prototype.slice.call(metricsList.children) : [];

    // Reset to natural full content before measuring
    copy.style.minHeight = '';
    bulletItems.forEach(function (el) { el.style.display = ''; });
    metricItems.forEach(function (el) { el.style.display = ''; });
    if (bulletsList) bulletsList.style.display = '';
    if (metricsList) metricsList.style.display = '';
    if (bulletsMore) bulletsMore.style.display = 'none';
    if (metricsMore) metricsMore.style.display = 'none';

    var stageRect = stage.getBoundingClientRect();
    var copyRect = copy.getBoundingClientRect();
    if (stageRect.height < 60) return; // hidden inside collapsed group

    var sideBySide = Math.abs(stageRect.left - copyRect.left) > 120;
    if (!sideBySide) {
      // Stacked mobile/tablet mode: show up to 2 concise points + "+N more" chip
      if (bulletItems.length > 2) {
        var hiddenMob = 0;
        for (var mi = 2; mi < bulletItems.length; mi++) {
          bulletItems[mi].style.display = 'none';
          hiddenMob++;
        }
        if (bulletsMore && hiddenMob > 0) {
          bulletsMore.textContent = '+' + hiddenMob + ' more ' + (hiddenMob === 1 ? 'point' : 'points') + ' →';
          bulletsMore.style.display = 'inline-flex';
        }
      }
      return;
    }

    // Side-by-side 1:1 mode: fit text cleanly from the TOP within the media stage height
    var budget = Math.floor(stageRect.height);
    var hiddenBullets = 0;
    var hiddenMetrics = 0;

    function overflows() {
      return Math.ceil(copy.getBoundingClientRect().height) > budget + 4;
    }

    // Phase 1: Fold trailing bullet points cleanly into "+N more"
    for (var bi = bulletItems.length - 1; bi >= 0 && overflows(); bi--) {
      bulletItems[bi].style.display = 'none';
      hiddenBullets++;
      if (bulletsList && hiddenBullets === bulletItems.length) {
        bulletsList.style.display = 'none';
      }
      if (bulletsMore) {
        bulletsMore.textContent = hiddenBullets === bulletItems.length
          ? ('+' + hiddenBullets + ' highlights · Read full details →')
          : ('+' + hiddenBullets + ' more ' + (hiddenBullets === 1 ? 'point' : 'points') + ' →');
        bulletsMore.style.display = 'inline-flex';
      }
    }

    // Phase 2: If still taller than stage (e.g. narrow laptop viewport), fold trailing metric cells cleanly
    if (overflows() && metricItems.length > 0) {
      for (var ki = metricItems.length - 1; ki >= 0 && overflows(); ki--) {
        metricItems[ki].style.display = 'none';
        hiddenMetrics++;
        if (metricsList && hiddenMetrics === metricItems.length) {
          metricsList.style.display = 'none';
        }
        if (metricsMore) {
          metricsMore.textContent = '+' + hiddenMetrics + ' more ' + (hiddenMetrics === 1 ? 'metric' : 'metrics');
          metricsMore.style.display = 'inline-flex';
        }
      }
    }

    // Lock column min-height to stage height so action buttons align flush with stage bottom while header stays anchored at TOP
    copy.style.minHeight = budget + 'px';
  }

  function fitAllSplitCards() {
    var cards = document.querySelectorAll('.feature.has-stage, .repo-card.span-wide');
    Array.prototype.forEach.call(cards, fitOneSplitCard);
  }

  var splitResizeObserver = null;
  var splitResizeListenerBound = false;
  var fitRaf = null;
  function scheduleFitSplitCards() {
    if (fitRaf) cancelAnimationFrame(fitRaf);
    fitRaf = requestAnimationFrame(function () {
      fitRaf = null;
      fitAllSplitCards();
    });
  }

  function observeSplitCardStages() {
    if (splitResizeObserver) splitResizeObserver.disconnect();
    if ('ResizeObserver' in window) {
      splitResizeObserver = new ResizeObserver(scheduleFitSplitCards);
      document.querySelectorAll('.feature.has-stage .f-stage, .repo-card.span-wide .rc-media').forEach(function (el) {
        splitResizeObserver.observe(el);
      });
    }
    if (!splitResizeListenerBound) {
      splitResizeListenerBound = true;
      window.addEventListener('resize', scheduleFitSplitCards, { passive: true });
    }
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(scheduleFitSplitCards);
    }
  }

  /* ---------- behaviour ---------- */
  function scrollToEl(el, instant) {
    if (!el) return;
    if (lenis && !instant) lenis.scrollTo(el, { offset: HEADER_OFFSET, duration: 1.4 });
    else window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY + HEADER_OFFSET, behavior: instant || REDUCED ? 'auto' : 'smooth' });
  }

  function openAncestorGroup(el) {
    var g = el.closest('.group');
    if (g && !g.classList.contains('open')) toggleGroup(g, true);
  }

  function flash(el) {
    var target = el.classList.contains('repo-card') || el.classList.contains('card') ? el : el.querySelector('.card');
    if (!target) return;
    target.classList.remove('flash'); void target.offsetWidth; target.classList.add('flash');
  }

  function goToHash(hash, opts) {
    opts = opts || {};
    var id = decodeURIComponent((hash || '').replace(/^#/, ''));
    if (!id) return;
    if (id === 'top') { if (lenis) lenis.scrollTo(0); else window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    var el = document.getElementById(id);
    if (!el) return;
    openAncestorGroup(el);
    setTimeout(function () {
      if (lenis) lenis.resize();
      scrollToEl(el, opts.instant);
      if (!el.matches('section.part')) setTimeout(function () { flash(el); }, opts.instant ? 50 : 700);
    }, el.closest('.group') ? 320 : 0);
  }

  function syncGroupTabs(groupEl) {
    var sec = groupEl && groupEl.closest('section.part');
    if (!sec) return;
    var tabBar = sec.querySelector('.group-tabs');
    if (!tabBar) return;
    var allGroups = Array.prototype.slice.call(sec.querySelectorAll('.group'));
    var allOpen = allGroups.length > 0 && allGroups.every(function (x) { return x.classList.contains('open'); });
    tabBar.querySelectorAll('[data-group-tab]').forEach(function (btn) {
      var target = document.getElementById(btn.getAttribute('data-group-tab'));
      var isOpen = !!(target && target.classList.contains('open'));
      btn.classList.toggle('active', isOpen);
      btn.setAttribute('aria-pressed', String(isOpen));
    });
    var allBtn = tabBar.querySelector('[data-group-expand-all]');
    if (allBtn) {
      allBtn.textContent = allOpen ? 'Collapse all' : 'Show all';
      allBtn.classList.toggle('active', allOpen);
    }
  }

  var groupMidTimer = null;
  var groupEndTimer = null;
  function toggleGroup(g, force) {
    var open = typeof force === 'boolean' ? force : !g.classList.contains('open');
    g.classList.toggle('open', open);
    g.querySelector('.g-head').setAttribute('aria-expanded', String(open));
    var lbl = g.querySelector('.g-toggle-lbl');
    if (lbl) lbl.textContent = open ? 'Hide' : 'Explore';
    syncGroupTabs(g);
    if (open) {
      scheduleFitSplitCards();
      clearTimeout(groupMidTimer);
      groupMidTimer = setTimeout(fitAllSplitCards, 260);
    }
    clearTimeout(groupEndTimer);
    groupEndTimer = setTimeout(function () {
      fitAllSplitCards();
      if (lenis) lenis.resize();
      if (HAS_GSAP) ScrollTrigger.refresh();
    }, 600);
  }

  var toastTimer;
  function toast(msg) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); }, 1800);
  }

  function copyLink(id) {
    var url = location.origin + location.pathname + '#' + id;
    history.replaceState(null, '', '#' + id);
    var done = function () { toast('Link copied: #' + id); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(url).then(done, function () { toast(url); });
    else { var ta = document.createElement('textarea'); ta.value = url; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (e) { toast(url); } ta.remove(); }
  }

  function bindEvents() {
    document.addEventListener('click', function (e) {
      var ghy = e.target.closest('[data-gh-year]');
      if (ghy) {
        e.preventDefault();
        mountActivityPeriod(ghy.getAttribute('data-gh-year'), { animate: true });
        return;
      }
      var ghFocus = e.target.closest('[data-gh-focus]');
      if (ghFocus) {
        e.preventDefault();
        var ghCard = document.getElementById('gh-card');
        if (ghCard) {
          var mode = ghFocus.getAttribute('data-gh-focus');
          var clsName = mode === 'current' ? 'focus-current' : 'focus-streak';
          var otherCls = mode === 'current' ? 'focus-streak' : 'focus-current';
          ghCard.classList.remove(otherCls);
          ghCard.classList.toggle(clsName);
        }
        return;
      }
      var od = e.target.closest('[data-open-detail]');
      if (od && window.MediaStage) {
        e.preventDefault();
        var did = od.getAttribute('data-open-detail');
        if (detailRegistry[did]) window.MediaStage.openLightbox(detailRegistry[did], 0);
        return;
      }
      var os = e.target.closest('[data-open-stage]');
      if (os && window.MediaStage) {
        e.preventDefault();
        var sid = os.getAttribute('data-open-stage');
        if (stageRegistry[sid]) window.MediaStage.openLightbox(stageRegistry[sid], 0);
        return;
      }
      var tr = e.target.closest('[data-toggle-runners]');
      if (tr) {
        e.preventDefault();
        var drawer = document.getElementById(tr.getAttribute('data-toggle-runners'));
        if (drawer) {
          drawer.classList.toggle('open');
          if (lenis) setTimeout(function () { lenis.resize(); }, 50);
        }
        return;
      }
      var gtab = e.target.closest('[data-group-tab]');
      if (gtab) {
        e.preventDefault();
        var targetId = gtab.getAttribute('data-group-tab');
        var sec = gtab.closest('section.part');
        var targetGroup = document.getElementById(targetId);
        if (sec && targetGroup) {
          // Focus clicked tab's group (open it, collapse sibling groups so switching feels instant like real tabs)
          sec.querySelectorAll('.group').forEach(function (gr) {
            toggleGroup(gr, gr === targetGroup);
          });
          setTimeout(function () { scrollToEl(targetGroup); }, 60);
        }
        return;
      }
      var gall = e.target.closest('[data-group-expand-all]');
      if (gall) {
        e.preventDefault();
        var secAll = gall.closest('section.part');
        if (secAll) {
          var groups = Array.prototype.slice.call(secAll.querySelectorAll('.group'));
          var allOpen = groups.every(function (gr) { return gr.classList.contains('open'); });
          groups.forEach(function (gr, idx) {
            toggleGroup(gr, allOpen ? (idx === 0) : true);
          });
        }
        return;
      }
      var c = e.target.closest('[data-copy]');
      if (c) { e.preventDefault(); copyLink(c.getAttribute('data-copy')); return; }
      var gh = e.target.closest('.g-head');
      if (gh) { toggleGroup(gh.closest('.group')); return; }
      var ow = document.getElementById('outline-wrap');
      var olt = e.target.closest('[data-outline-toggle]');
      if (olt) {
        e.preventDefault();
        if (ow) {
          var isOpen = ow.classList.toggle('open');
          var tBtn = ow.querySelector('.outline-toggle');
          if (tBtn) tBtn.setAttribute('aria-expanded', String(isOpen));
        }
        return;
      }
      // Click anywhere outside the outline panel automatically minimizes it
      if (ow && ow.classList.contains('open') && !e.target.closest('#outline-wrap')) {
        ow.classList.remove('open');
        var tBtnOut = ow.querySelector('.outline-toggle');
        if (tBtnOut) tBtnOut.setAttribute('aria-expanded', 'false');
      }
      var a = e.target.closest('a[href^="#"]');
      if (a) {
        var hash = a.getAttribute('href');
        if (hash.length < 2) return;
        e.preventDefault();
        if (ow && a.closest('#outline-wrap')) {
          ow.classList.remove('open');
          var tBtnIn = ow.querySelector('.outline-toggle');
          if (tBtnIn) tBtnIn.setAttribute('aria-expanded', 'false');
        }
        history.pushState(null, '', hash);
        goToHash(hash);
        return;
      }
      // Clicking the non-interactive surface of a compact project card expands its full details/demos modal
      if (!e.target.closest('a, button, .stage, .runner-drawer, input, textarea') && window.MediaStage) {
        var card = e.target.closest('[data-card-detail]');
        if (card) {
          var sel = window.getSelection && window.getSelection().toString();
          if (!sel) {
            var cid = card.getAttribute('data-card-detail');
            if (detailRegistry[cid]) window.MediaStage.openLightbox(detailRegistry[cid], 0);
          }
        }
      }
    });
    window.addEventListener('popstate', function () { goToHash(location.hash); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        var ow = document.getElementById('outline-wrap');
        if (ow && ow.classList.contains('open')) {
          ow.classList.remove('open');
          var tBtn = ow.querySelector('.outline-toggle');
          if (tBtn) tBtn.setAttribute('aria-expanded', 'false');
        }
      }
    });

    // mouse glow + contribution heatmap hover tooltip + streak highlight
    document.addEventListener('mousemove', function (e) {
      var ghDay = e.target.closest && e.target.closest('.gh-day:not(.is-pad)');
      if (ghDay) showGhTooltip(ghDay);
      else hideGhTooltip();
      var ghCard = document.getElementById('gh-card');
      if (ghCard) {
        var focusEl = e.target.closest && e.target.closest('[data-gh-focus]');
        var fMode = focusEl ? focusEl.getAttribute('data-gh-focus') : '';
        ghCard.classList.toggle('focus-streak', fMode === 'best');
        ghCard.classList.toggle('focus-current', fMode === 'current');
      }
      var card = e.target.closest && e.target.closest('.card');
      if (!card) return;
      var r = card.getBoundingClientRect();
      card.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      card.style.setProperty('--my', (e.clientY - r.top) + 'px');
    }, { passive: true });
    document.addEventListener('touchstart', function (e) {
      var ghDay = e.target.closest && e.target.closest('.gh-day:not(.is-pad)');
      if (ghDay) showGhTooltip(ghDay);
      else hideGhTooltip();
    }, { passive: true });

    // header hide / progress / back-to-top / active nav
    var header = document.getElementById('header'), bar = document.getElementById('progress'), top = document.getElementById('to-top');
    var last = window.scrollY, ticking = false;
    function syncOutlineOffset() {
      var owSync = document.getElementById('outline-wrap');
      if (!owSync || !header) return;
      var hr = header.getBoundingClientRect();
      var vw = document.documentElement.clientWidth;
      var rightSpace = vw - hr.right;
      var btnW = 108;
      if (rightSpace >= btnW + 24) {
        // Wide screen: place outside header.top, directly to the right of Contact, vertically centered with header
        owSync.style.right = Math.round(rightSpace - btnW - 12) + 'px';
        owSync.style.setProperty('--ol-y', Math.max(0, Math.round((header.offsetHeight - 34) / 2)) + 'px');
      } else {
        // Normal / mobile screen: align flush with header.top right edge, just below header
        owSync.style.right = Math.max(10, Math.round(rightSpace)) + 'px';
        owSync.style.setProperty('--ol-y', (header.offsetHeight + 10) + 'px');
      }
      owSync.classList.toggle('header-hidden', header.classList.contains('hidden'));
    }
    var wasMobileCal = window.innerWidth <= 860;
    syncOutlineOffset();
    window.addEventListener('resize', function () {
      syncOutlineOffset();
      var nowMobileCal = window.innerWidth <= 860;
      if (nowMobileCal && !wasMobileCal) {
        var sc = document.getElementById('gh-cal-scroll');
        if (sc && (ghActiveYear === 'last' || ghActiveYear === String(new Date().getFullYear()))) {
          sc.scrollLeft = sc.scrollWidth;
        }
      }
      wasMobileCal = nowMobileCal;
    }, { passive: true });
    top.addEventListener('click', function () { history.replaceState(null, '', location.pathname); if (lenis) lenis.scrollTo(0, { duration: 1.6 }); else window.scrollTo({ top: 0, behavior: 'smooth' }); });
    function onScroll() {
      hideGhTooltip();
      var y = window.scrollY, max = document.documentElement.scrollHeight - window.innerHeight;
      bar.style.width = (max > 0 ? (y / max) * 100 : 0) + '%';
      if (y <= 30) header.classList.remove('hidden');
      else if (Math.abs(y - last) > 6) header.classList.toggle('hidden', y > last && y > 140);
      syncOutlineOffset();
      revealAboveViewport();
      header.classList.toggle('scrolled', y > 50);
      top.classList.toggle('show', y > 900);
      last = y; ticking = false;
    }
    window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });

    var navLinks = document.querySelectorAll('[data-nav]');
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (!en.isIntersecting) return;
          navLinks.forEach(function (l) { l.classList.toggle('active', l.getAttribute('data-nav') === en.target.id && !l.classList.contains('cta-nav')); });
          document.querySelectorAll('[data-ol-sec]').forEach(function (l) { l.classList.toggle('active', l.getAttribute('data-ol-sec') === en.target.id); });
          var act = document.querySelector('[data-nav].active');
          if (act && act.scrollIntoView && window.innerWidth < 920) act.parentNode.scrollTo({ left: act.offsetLeft - 40, behavior: 'smooth' });
        });
      }, { rootMargin: '-45% 0px -50% 0px' });
      document.querySelectorAll('section.part').forEach(function (s) { io.observe(s); });
    }
  }

  function initMotion() {
    if (REDUCED || !HAS_GSAP) return;
    gsap.registerPlugin(ScrollTrigger);
    if (typeof window.Lenis !== 'undefined') {
      lenis = new Lenis({ duration: 1.15, easing: function (t) { return Math.min(1, 1.001 - Math.pow(2, -10 * t)); }, smoothWheel: true });
      window.lenis = lenis;
      lenis.on('scroll', ScrollTrigger.update);
      gsap.ticker.add(function (time) { lenis.raf(time * 1000); });
      gsap.ticker.lagSmoothing(0);
    }
    gsap.from('.h-anim', { opacity: 0, y: 26, duration: 1.0, ease: 'power3.out', stagger: 0.1, delay: 0.08 });
    gsap.set('.reveal', { opacity: 0, y: 36 });
    ScrollTrigger.batch('.reveal', {
      start: 'top 92%', once: true,
      onEnter: function (els) { gsap.to(els, { opacity: 1, y: 0, duration: 0.75, ease: 'power3.out', stagger: 0.06, overwrite: true }); },
      onEnterBack: function (els) { gsap.to(els, { opacity: 1, y: 0, duration: 0.45, ease: 'power2.out', overwrite: true }); }
    });
    gsap.utils.toArray('.part-num').forEach(function (el) {
      gsap.fromTo(el, { yPercent: 22 }, { yPercent: -14, ease: 'none', scrollTrigger: { trigger: el, start: 'top bottom', end: 'bottom top', scrub: true } });
    });
    revealAboveViewport();
    window.addEventListener('load', function () { ScrollTrigger.refresh(); revealAboveViewport(); });
  }

  function revealAboveViewport() {
    if (!HAS_GSAP || REDUCED) return;
    var limit = window.scrollY + window.innerHeight + 160;
    var pending = document.querySelectorAll('.reveal:not(.revealed)');
    for (var i = 0; i < pending.length; i++) {
      var r = pending[i];
      if (r.getBoundingClientRect().top + window.scrollY <= limit) {
        r.classList.add('revealed');
        gsap.to(r, { opacity: 1, y: 0, duration: 0.45, ease: 'power2.out', overwrite: true });
      }
    }
  }

  function revealAllNow() {
    if (!HAS_GSAP || REDUCED) return;
    var id = decodeURIComponent(location.hash.replace(/^#/, ''));
    var el = id && document.getElementById(id);
    if (!el) { revealAboveViewport(); return; }
    var y = el.getBoundingClientRect().top + window.scrollY;
    document.querySelectorAll('.reveal').forEach(function (r) {
      if (r.getBoundingClientRect().top + window.scrollY <= y + window.innerHeight) gsap.set(r, { opacity: 1, y: 0 });
    });
  }

  var booted = false;
  var eventsBound = false;

  function bootPortfolio() {
    if (booted) return;
    var pre = window.__BOOT_FETCH;
    window.__BOOT_FETCH = null;
    var pPortfolio = (pre && pre[0]) ? pre[0] : fetch('data/portfolio.json');
    var pLive = (pre && pre[1]) ? pre[1] : fetch('data/github_live.json');
    Promise.all([
      pPortfolio.then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }),
      pLive.then(function (r) { return r.ok ? r.json() : { repos: {} }; }).catch(function () { return { repos: {} }; })
    ])
      .then(function (results) {
        booted = true;
        var data = results[0];
        var ghUrl = data && data.profile && data.profile.github;
        window.__portfolioGhUrl = ghUrl || '';
        liveRepos = (results[1] && results[1].repos) || {};
        var cachedLive = loadCachedLiveContribs(extractGhUsername(ghUrl));
        var bundledLive = (results[1] && results[1].contributions) || null;
        liveContribs = cachedLive || bundledLive;
        render(data);
        if (!eventsBound) {
          eventsBound = true;
          bindEvents();
        }
        initMotion();
        if (window.__fxAfterRender) window.__fxAfterRender();
        // Always refresh live contribution data dynamically on every page open
        fetchLiveContributions(ghUrl);
        if (location.hash) {
          revealAllNow();
          requestAnimationFrame(function () { goToHash(location.hash, { instant: true }); });
        }
      })
      .catch(function (err) {
        var appEl = document.getElementById('app');
        if (!appEl) return;
        appEl.innerHTML = '<div class="loading"><div class="loading-card"><div class="loading-title">Unable to load portfolio</div><div class="loading-sub">' +
          (!navigator.onLine ? 'No internet connection — will load automatically once online' : ('Connection issue (' + esc(err && err.message ? err.message : 'failed') + ')')) +
          '</div><button type="button" class="btn primary" id="retry-boot-btn">Retry Now</button></div></div>';
        var retryBtn = document.getElementById('retry-boot-btn');
        if (retryBtn) {
          retryBtn.addEventListener('click', function () {
            appEl.innerHTML = '<div class="loading" role="status" aria-live="polite"><div class="loading-card"><span class="spin-ring" aria-hidden="true"></span><div class="loading-title">Reconnecting…</div></div></div>';
            bootPortfolio();
          });
        }
      });
  }

  window.addEventListener('online', function () {
    if (!booted) bootPortfolio();
    else if (window.__portfolioGhUrl) fetchLiveContributions(window.__portfolioGhUrl);
    var brandImg = document.querySelector('.brand img.img-err');
    if (brandImg) {
      brandImg.classList.remove('img-err');
      brandImg.src = brandImg.getAttribute('src');
    }
  });

  bootPortfolio();
})();
