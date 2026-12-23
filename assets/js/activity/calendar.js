/* Modular GitHub Activity Calendar: 53-week daily heatmap, All-Time Years×Months lifetime matrix, streaks & tooltips. */
(function (global) {
  'use strict';

  var P = global.Portfolio = global.Portfolio || {};
  var esc = P.esc;

  var GH_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var GH_DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var dayMap = {};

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

  function unpackContribPeriod(packed) {
    if (!packed || !packed.from) return null;
    var todayIso = P.activityStore.localTodayIso();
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
        ym: iso.slice(0, 7),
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

  function renderSideStats(parsed, yearKey) {
    var sideEl = document.getElementById('gh-side');
    if (!sideEl || !parsed) return;

    var isLiveTail = yearKey === 'last' || yearKey === 'all' || yearKey === String(new Date().getFullYear());
    var bs = parsed.bestStreak;
    var bsSpan = bs.len > 0 ? formatDateSpan(bs.start, bs.end) : 'No continuous run';
    var curBadge = (isLiveTail && parsed.curStreak.len > 0)
      ? '<span class="gh-cur-pill" data-gh-focus="current" title="Current active streak: ' + esc(formatDateSpan(parsed.curStreak.start, parsed.curStreak.end)) + '">Now ' + parsed.curStreak.len + 'd</span>'
      : '';
    var peakSub = parsed.peak.count > 0
      ? (GH_DOW[parsed.peak.dow] + ', ' + formatShortDate(parsed.peak.date, false))
      : 'No contributions recorded';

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
        '<div class="gh-kpi" data-gh-focus="best" title="Unbroken ' + bs.len + '-day continuous streak">' +
          '<div class="gh-kpi-top"><span class="gh-kpi-lbl">' + (yearKey === 'all' ? 'Best Streak' : 'Continuous Run') + '</span>' + curBadge + '</div>' +
          '<b>' + bs.len + ' ' + (bs.len === 1 ? 'day' : 'days') + '</b>' +
          '<span class="gh-kpi-sub">' + esc(bsSpan) + '</span>' +
        '</div>' +
        '<div class="gh-kpi">' +
          '<div class="gh-kpi-top"><span class="gh-kpi-lbl">' + (yearKey === 'all' ? 'All-Time Peak' : 'Peak Day') + '</span></div>' +
          '<b>' + parsed.peak.count.toLocaleString() + (parsed.peak.count === 1 ? ' contrib' : ' contribs') + '</b>' +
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

  function renderLifetimeMatrix(matrixRows, parsed, monthFilter, validYearKeys) {
    var scrollEl = document.getElementById('gh-cal-scroll');
    var noteEl = document.getElementById('gh-cal-note');
    if (!scrollEl || !matrixRows) return;

    // Quartile thresholds across nonzero months for crisp heat coloring
    var nonzero = [];
    var maxYrTot = 1;
    matrixRows.forEach(function (r) {
      if (r.total > maxYrTot) maxYrTot = r.total;
      (r.months || []).forEach(function (c) { if (c > 0) nonzero.push(c); });
    });
    nonzero.sort(function (a, b) { return a - b; });
    var q1 = nonzero.length ? nonzero[Math.max(0, Math.floor(nonzero.length * 0.25) - 1)] : 1;
    var q2 = nonzero.length ? nonzero[Math.max(0, Math.floor(nonzero.length * 0.50) - 1)] : 2;
    var q3 = nonzero.length ? nonzero[Math.max(0, Math.floor(nonzero.length * 0.75) - 1)] : 3;

    function lvl(c) {
      if (c <= 0) return '0';
      if (c <= q1) return '1';
      if (c <= q2) return '2';
      if (c <= q3) return '3';
      return '4';
    }

    var h = '<div class="gh-lt-matrix">';
    h += '<div class="gh-lt-head"><span>Year</span>' +
      GH_MONTHS.map(function (m) { return '<span>' + m + '</span>'; }).join('') +
      '<span class="is-tot">Total</span></div>';

    matrixRows.forEach(function (row) {
      var canDrill = validYearKeys && validYearKeys.indexOf(row.year) !== -1;
      var yrCell = canDrill
        ? '<button type="button" class="gh-lt-yr" data-gh-year="' + esc(row.year) + '" title="Open ' + esc(row.year) + ' daily calendar">' + esc(row.year) + '</button>'
        : '<span class="gh-lt-yr is-dim">' + esc(row.year) + '</span>';

      var cells = (row.months || []).map(function (cnt, mi) {
        var ym = row.year + '-' + (mi + 1 < 10 ? '0' : '') + (mi + 1);
        var isSel = monthFilter === ym;
        var label = GH_MONTHS[mi] + ' ' + row.year + ': ' + cnt.toLocaleString() + (cnt === 1 ? ' contribution' : ' contributions');
        var shortCnt = cnt >= 1000 ? ((cnt / 1000).toFixed(1) + 'k') : (cnt > 0 ? String(cnt) : '');
        if (cnt > 0) {
          return '<button type="button" class="gh-lt-cell' + (isSel ? ' active' : '') + '" data-level="' + lvl(cnt) + '" data-gh-month="' + esc(ym) + '" title="' + esc(label) + ' · Click to filter">' + esc(shortCnt) + '</button>';
        }
        return '<span class="gh-lt-cell is-zero" data-level="0" title="' + esc(label) + '"></span>';
      }).join('');

      var barW = row.total > 0 ? Math.max(5, Math.round((row.total / maxYrTot) * 100)) : 0;
      h += '<div class="gh-lt-row">' + yrCell + cells +
        '<div class="gh-lt-tot"><b>' + row.total.toLocaleString() + '</b><span class="gh-lt-bar"><i style="width:' + barW + '%"></i></span></div>' +
      '</div>';
    });
    h += '</div>';
    scrollEl.innerHTML = h;

    if (noteEl) {
      noteEl.innerHTML = '<i>Account Lifetime</i> (' + esc(formatDateSpan(parsed.from, parsed.to)) + ') · click any year for 53-week view or any month to filter';
    }
    renderSideStats(parsed, 'all');
  }

  function renderCalendar(parsed, yearKey, monthFilter, hasRichEvents) {
    var scrollEl = document.getElementById('gh-cal-scroll');
    var noteEl = document.getElementById('gh-cal-note');
    if (!scrollEl || !parsed) return;

    dayMap = {};
    parsed.days.forEach(function (d) { dayMap[d.date] = d; });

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
          var ym = firstDay.ym;
          if (hasRichEvents) {
            var isSel = monthFilter === ym;
            g += '<button type="button" class="gh-month gh-month-btn' + (isSel ? ' active' : '') + '" data-gh-month="' + esc(ym) + '" title="Filter contribution stack to ' + esc(GH_MONTHS[firstDay.month] + ' ' + firstDay.year) + '" style="grid-row:1;grid-column:' + col + '">' + GH_MONTHS[firstDay.month] + '</button>';
          } else {
            g += '<span class="gh-month" style="grid-row:1;grid-column:' + col + '">' + GH_MONTHS[firstDay.month] + '</span>';
          }
          lastMonthCol = col;
        }
        lastMonth = firstDay.month;
      }
      wk.forEach(function (cell, ri) {
        if (cell.pad) {
          g += '<span class="gh-day is-pad" style="grid-row:' + (ri + 2) + ';grid-column:' + col + '"></span>';
        } else {
          var cls = 'gh-day' + (cell.isWknd ? ' is-wknd' : '') + (monthFilter && cell.ym === monthFilter ? ' is-month-hit' : '');
          var extra = (cell.inBestStreak ? ' data-best-streak="1"' : '') +
            (cell.inCurStreak ? ' data-cur-streak="1"' : '') +
            (hasRichEvents ? (' data-ym="' + cell.ym + '"') : '');
          g += '<span class="' + cls + '" style="grid-row:' + (ri + 2) + ';grid-column:' + col + '" data-level="' + cell.level + '" data-date="' + cell.date + '" data-count="' + cell.count + '"' + extra + '></span>';
        }
      });
    });
    g += '</div>';
    scrollEl.innerHTML = g;

    if (noteEl) {
      noteEl.innerHTML = '<i>Sun</i> &amp; <i>Sat</i> mark weekend rows · click any month to filter · hover any day for streak details';
    }
    renderSideStats(parsed, yearKey);

    var curYrStr = String(new Date().getFullYear());
    if (window.innerWidth <= 860 && (yearKey === 'last' || yearKey === curYrStr)) {
      requestAnimationFrame(function () {
        scrollEl.scrollLeft = scrollEl.scrollWidth;
      });
    }
  }

  function ensureTooltip() {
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

  function showTooltip(dayEl) {
    var date = dayEl.getAttribute('data-date');
    if (!date) return;
    var rec = dayMap[date];
    var count = rec ? rec.count : (parseInt(dayEl.getAttribute('data-count'), 10) || 0);
    var isWknd = rec ? rec.isWknd : false;
    var tip = ensureTooltip();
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

  function hideTooltip() {
    var tip = document.getElementById('gh-tip');
    if (tip) tip.classList.remove('show');
  }

  P.activityCalendar = {
    unpack: unpackContribPeriod,
    render: renderCalendar,
    renderLifetimeMatrix: renderLifetimeMatrix,
    showTooltip: showTooltip,
    hideTooltip: hideTooltip,
    formatShortDate: formatShortDate,
    formatDateSpan: formatDateSpan,
    formatFullDay: formatFullDay
  };
})(window);
