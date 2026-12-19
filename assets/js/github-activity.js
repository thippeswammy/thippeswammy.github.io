/* Dynamic GitHub Activity heatmap, continuous streaks & weekday/weekend telemetry. */
(function (global) {
  'use strict';

  var P = global.Portfolio;
  var S = P.state;
  var REDUCED = P.REDUCED;
  var HAS_GSAP = P.HAS_GSAP;
  var esc = P.esc;
  var copyBtn = P.copyBtn;

  var ghActiveYear = 'last';
  var ghCountRaf = null;
  var ghDayMap = {};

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
        S.liveContribs = fresh;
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
    if (!S.liveContribs || !S.liveContribs.years) return [];
    var curYearStr = String(new Date().getFullYear());
    return Object.keys(S.liveContribs.years)
      .filter(function (yr) {
        var entry = S.liveContribs.years[yr];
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
    if (!S.liveContribs || !S.liveContribs.lastYear) return '';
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
    if (!S.liveContribs) return;
    ghActiveYear = yearKey || 'last';
    var packed = ghActiveYear === 'last'
      ? S.liveContribs.lastYear
      : (S.liveContribs.years && S.liveContribs.years[ghActiveYear]);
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
        '<button type="button" class="gh-mob-more-btn" data-mob-more-gh aria-expanded="false"><span>+ More stats (By Day)</span><span class="mob-more-chev" aria-hidden="true">▾</span></button>' +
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


  P.activity = {
    extractGhUsername: extractGhUsername,
    loadCachedLiveContribs: loadCachedLiveContribs,
    fetchLiveContributions: fetchLiveContributions,
    renderSection: renderActivitySection,
    mountPeriod: mountActivityPeriod,
    showTooltip: showGhTooltip,
    hideTooltip: hideGhTooltip,
    getActiveYear: function () { return ghActiveYear; }
  };
})(window);
