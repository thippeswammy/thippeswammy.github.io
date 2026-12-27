/* Modular GitHub Activity Orchestrator: Unified Stats, Heatmap/Lifetime Matrix, Rolling Org Dock & Expandable Details. */
(function (global) {
  'use strict';

  var P = global.Portfolio = global.Portfolio || {};
  var S = P.state;
  var REDUCED = P.REDUCED;
  var HAS_GSAP = P.HAS_GSAP;
  var HEADER_OFFSET = P.HEADER_OFFSET || -96;
  var esc = P.esc;
  var copyBtn = P.copyBtn;

  var countRaf = null;
  var delegatedBound = false;
  var activeMode = 'full';
  var teaserSiteUrl = 'https://thippeswammy.github.io/';

  function resizeSmoothScroll() {
    if (S.lenis) {
      setTimeout(function () {
        S.lenis.resize();
        if (HAS_GSAP && global.ScrollTrigger) global.ScrollTrigger.refresh();
      }, 60);
    }
  }

  function scrollToElement(el) {
    if (!el) return;
    setTimeout(function () {
      if (S.lenis) {
        S.lenis.resize();
        S.lenis.scrollTo(el, { offset: HEADER_OFFSET - 8, duration: 0.9 });
      } else {
        var top = el.getBoundingClientRect().top + window.scrollY + HEADER_OFFSET - 8;
        window.scrollTo({ top: Math.max(0, top), behavior: REDUCED ? 'auto' : 'smooth' });
      }
    }, 80);
  }

  function animateNumber(el, target, durMs) {
    if (!el) return;
    if (countRaf) { cancelAnimationFrame(countRaf); countRaf = null; }
    if (REDUCED || !durMs || durMs <= 0) {
      el.textContent = target.toLocaleString();
      return;
    }
    var t0 = performance.now();
    function step(now) {
      var p = Math.min(1, (now - t0) / durMs);
      var eased = p === 1 ? 1 : 1 - Math.pow(2, -10 * p);
      el.textContent = Math.round(eased * target).toLocaleString();
      if (p < 1) countRaf = requestAnimationFrame(step);
      else countRaf = null;
    }
    countRaf = requestAnimationFrame(step);
  }

  function buildYearButtonsHtml() {
    var store = P.activityStore;
    var active = store.ui.year;
    var yearKeys = store.getYearKeys();
    var h = '';
    if (store.hasAllTimePeriod()) {
      h += '<button type="button" class="gh-yr' + (active === 'all' ? ' active' : '') + '" role="tab" aria-selected="' + (active === 'all') + '" data-gh-year="all">All Time</button>';
    }
    h += '<button type="button" class="gh-yr' + (active === 'last' ? ' active' : '') + '" role="tab" aria-selected="' + (active === 'last') + '" data-gh-year="last">Last 12 Months</button>';
    yearKeys.forEach(function (yr) {
      var act = active === yr;
      h += '<button type="button" class="gh-yr' + (act ? ' active' : '') + '" role="tab" aria-selected="' + act + '" data-gh-year="' + esc(yr) + '">' + esc(yr) + '</button>';
    });
    return h;
  }

  function buildVisButtonsHtml() {
    var vis = P.activityStore.ui.visibility;
    var opts = [
      { id: 'all', label: 'All' },
      { id: 'public', label: 'Public' },
      { id: 'private', label: 'Private' }
    ];
    return opts.map(function (o) {
      var act = vis === o.id;
      return '<button type="button" class="gh-vis-btn' + (act ? ' active' : '') + (o.id === 'private' ? ' is-priv' : '') + '" data-gh-vis="' + o.id + '" aria-pressed="' + act + '">' + o.label + '</button>';
    }).join('');
  }

  function renderYearButtons() {
    var box = document.getElementById('gh-years');
    if (box) box.innerHTML = buildYearButtonsHtml();
  }

  function renderSection(opts) {
    opts = opts || {};
    var store = P.activityStore;
    if (!store.hasAnyData()) return '';
    activeMode = opts.mode === 'teaser' ? 'teaser' : 'full';
    if (opts.siteUrl) teaserSiteUrl = String(opts.siteUrl);
    var hasPartHead = !!(opts.showHeader && P.cards && P.cards.partHead);
    if (activeMode === 'teaser') {
      var ghBase = teaserSiteUrl;
      if (ghBase.charAt(ghBase.length - 1) !== '/') ghBase += '/';
      var ghUser = store.getUserLogin ? store.getUserLogin() : 'thippeswammy';
      var hT = '<section class="part activity-part activity-teaser-part' + (hasPartHead ? ' has-part-head' : '') + '" id="activity">';
      if (hasPartHead) {
        hT += P.cards.partHead(opts.num || '', opts.kicker || 'Open Source Pulse', opts.title || 'GitHub Activity', 'activity', opts.intro || '');
      }
      hT += '<div class="card gh-teaser-card reveal" id="gh-teaser-card">';
      hT += '<div class="gh-pulse-wrap" id="gh-pulse-strip"></div>';
      hT += '<div class="gh-pulse-actions">';
      hT += '<a class="btn primary" href="' + esc(ghBase + '#activity') + '" target="_blank" rel="noopener">' + (P.ICON ? P.ICON.github : '') + 'Explore Full Heatmap &amp; Timeline ↗</a>';
      hT += '<a class="btn" href="' + esc('https://github.com/' + ghUser) + '" target="_blank" rel="noopener">GitHub Profile ↗</a>';
      hT += '</div></div></section>';
      return hT;
    }
    var h = '<section class="part activity-part' + (hasPartHead ? ' has-part-head' : '') + '" id="activity">';
    if (hasPartHead) {
      h += P.cards.partHead(opts.num || '', opts.kicker || 'Open Source Pulse', opts.title || 'GitHub Activity', 'activity', opts.intro || '');
    }
    h += '<div class="card gh-card reveal" id="gh-card">';
    h += '<div class="gh-top">';
    h += '<div class="gh-stat-row">';
    h += '<span class="gh-total" id="gh-total">0</span>';
    h += '<span class="gh-stat-lbl" id="gh-stat-lbl">contributions</span>';
    h += '<span class="gh-period" id="gh-period"></span>';
    h += '<span class="gh-fresh-wrap" id="gh-fresh-wrap" style="display:inline-flex;align-items:center;gap:5px">' +
      '<span class="gh-period gh-freshness" id="gh-freshness" style="display:none" title="Last data sync"></span>' +
      '<button type="button" class="gh-tk-btn gh-refresh-btn" id="gh-refresh-btn" data-gh-refresh title="Refresh live public contributions" aria-label="Refresh live public contributions">↻</button>' +
    '</span>';
    h += copyBtn('activity', 'GitHub Activity');
    h += '</div>';
    h += '<div class="gh-top-ctrls">';
    h += '<div class="gh-vis-seg" id="gh-vis-seg" role="group" aria-label="Contribution visibility scope">' + buildVisButtonsHtml() + '</div>';
    h += '<div class="gh-years" id="gh-years" role="tablist" aria-label="Contribution period">' + buildYearButtonsHtml() + '</div>';
    h += '</div>';
    h += '</div>';

    // Unified 5-card Contribution Stats Strip (static, crisp, mathematically aligned with headline)
    h += '<div class="gh-hub-top" id="gh-hub-top"></div>';

    // Daily Heatmap (or All-Time Years×Months Lifetime Matrix) + Streaks + Weekday/Weekend Panel
    h += '<div class="gh-body">';
    h += '<div class="gh-cal-panel">';
    h += '<div class="gh-cal-scroll" id="gh-cal-scroll" data-lenis-prevent></div>';
    h += '<div class="gh-cal-meta">';
    h += '<span class="gh-cal-note" id="gh-cal-note"><i>Sun</i> &amp; <i>Sat</i> mark weekend rows · click any month to filter · hover any day for streak details</span>';
    h += '<div class="gh-legend" aria-label="Contribution intensity legend"><span>Less</span>' +
      '<i class="gh-leg" data-level="0"></i><i class="gh-leg" data-level="1"></i><i class="gh-leg" data-level="2"></i><i class="gh-leg" data-level="3"></i><i class="gh-leg" data-level="4"></i>' +
      '<span>More</span></div>';
    h += '</div></div>';

    h += '<div class="gh-side" id="gh-side"></div>';
    h += '</div>';

    // Always-visible Rolling Organizations & Scopes Bar (outside the hidden drawer!)
    h += '<div class="gh-org-slot" id="gh-org-slot"></div>';

    // Expandable Full Overview & Chronological Timeline Drawer (collapsed by default; opens on org/type click)
    h += '<div class="gh-hub-body" id="gh-hub-body"></div>';
    h += '</div></section>';
    return h;
  }

  function formatFreshnessFallback(ts) {
    if (!ts || !isFinite(ts)) return '';
    var sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (sec < 60) return 'Synced just now';
    var min = Math.floor(sec / 60);
    if (min < 60) return 'Synced ' + min + 'm ago';
    var hr = Math.floor(min / 60);
    if (hr < 24) return 'Synced ' + hr + 'h ago';
    var day = Math.floor(hr / 24);
    return 'Synced ' + day + 'd ago';
  }

  function updateFreshnessBadge(period) {
    var freshEl = document.getElementById('gh-freshness');
    if (!freshEl) return;
    var hub = P.activityStore.getHubData();
    var hubIso = hub && ((hub._meta && hub._meta.generatedAt) || hub.generatedAt);
    var hubTs = hubIso ? Date.parse(hubIso) : 0;
    var liveTs = (S.liveContribs && S.liveContribs.fetchedAt) ? Number(S.liveContribs.fetchedAt) : 0;
    var bestTs = Math.max(isFinite(hubTs) ? hubTs : 0, isFinite(liveTs) ? liveTs : 0);
    if (!bestTs) {
      freshEl.style.display = 'none';
      return;
    }
    var label = (P.dataClient && P.dataClient.formatFreshness)
      ? P.dataClient.formatFreshness(bestTs)
      : formatFreshnessFallback(bestTs);
    if (period && period.liveDeltaApplied > 0) {
      label += ' · +' + period.liveDeltaApplied + ' live';
    }
    freshEl.textContent = label;
    freshEl.style.display = '';
    freshEl.title = 'Synced ' + new Date(bestTs).toLocaleString();
  }

  function mountTeaser() {
    var stripEl = document.getElementById('gh-pulse-strip');
    if (!stripEl) return;
    var store = P.activityStore;
    var calMod = P.activityCalendar;
    var lastPeriod = store.getPeriod('last');
    var allPeriod = store.hasAllTimePeriod && store.hasAllTimePeriod() ? store.getPeriod('all') : null;
    var lastCal = lastPeriod ? store.getActiveCalendar(lastPeriod) : null;
    var parsedLast = lastCal && calMod ? calMod.unpack(lastCal) : null;
    var lastTotal = parsedLast ? parsedLast.total : (lastPeriod && lastPeriod.totals ? lastPeriod.totals.all : 0);
    var allTotal = 0;
    if (allPeriod) {
      allTotal = (allPeriod.totals && allPeriod.totals.all) || (allPeriod.calendar && allPeriod.calendar.total) || 0;
    }
    var bestStreak = parsedLast && parsedLast.bestStreak ? parsedLast.bestStreak.len : 0;
    var activeDays = parsedLast ? parsedLast.activeDays : 0;
    var scopes = (lastPeriod && lastPeriod.hasRichData && store.getOrgScopes) ? store.getOrgScopes(lastPeriod).filter(function (s) { return s.id !== 'all'; }) : [];

    var h = '<div class="gh-pulse-kpis">';
    h += '<div class="metric"><b>' + esc(Number(lastTotal || 0).toLocaleString()) + '</b><span>Contributions (12m)</span></div>';
    if (allTotal > 0) {
      h += '<div class="metric"><b>' + esc(Number(allTotal).toLocaleString()) + '</b><span>All-Time Total</span></div>';
    }
    h += '<div class="metric"><b>' + esc(Number(activeDays || 0).toLocaleString()) + '</b><span>Active Days (12m)</span></div>';
    if (bestStreak > 0) {
      h += '<div class="metric"><b>' + esc(bestStreak + 'd') + '</b><span>Best Streak (12m)</span></div>';
    }
    h += '</div>';
    if (scopes.length) {
      h += '<div class="gh-pulse-orgs" aria-label="Active GitHub organizations and scopes">';
      scopes.slice(0, 6).forEach(function (sc) {
        h += '<span class="g-prev-chip">' + esc(sc.label || sc.id) + (sc.total ? (' · ' + sc.total) : '') + '</span>';
      });
      h += '</div>';
    }
    stripEl.innerHTML = h;
  }

  function mountPeriod(yearKey, opts) {
    opts = opts || {};
    if (activeMode === 'teaser' || (!document.getElementById('gh-cal-scroll') && document.getElementById('gh-pulse-strip'))) {
      mountTeaser();
      return;
    }
    var store = P.activityStore;
    var calMod = P.activityCalendar;
    var ovMod = P.activityOverview;
    var stMod = P.activityStack;
    var ui = store.ui;

    if (yearKey && yearKey !== ui.year) {
      ui.year = yearKey;
      ui.repoFilter = '';
      ui.monthFilter = '';
      store.resetPagination();
    }

    var period = store.getPeriod(ui.year);
    if (!period) return;
    var activeCal = store.getActiveCalendar(period);
    var parsed = activeCal ? calMod.unpack(activeCal) : null;

    var cardEl = document.getElementById('gh-card');
    var totalEl = document.getElementById('gh-total');
    var lblEl = document.getElementById('gh-stat-lbl');
    var periodEl = document.getElementById('gh-period');
    var visBox = document.getElementById('gh-vis-seg');
    var hubTopEl = document.getElementById('gh-hub-top');
    var orgSlotEl = document.getElementById('gh-org-slot');
    var hubBodyEl = document.getElementById('gh-hub-body');
    if (!document.getElementById('gh-cal-scroll')) return;

    if (cardEl) {
      cardEl.classList.toggle('is-private-mode', ui.visibility === 'private');
      cardEl.classList.toggle('is-all-time', !!period.isAllTime);
    }
    if (visBox) {
      visBox.innerHTML = buildVisButtonsHtml();
      visBox.style.display = period.hasRichData ? '' : 'none';
    }
    renderYearButtons();

    var scopes = store.getOrgScopes(period);
    var activeScope = scopes.find(function (s) { return s.id === ui.org; }) || scopes[0];
    if (!activeScope) ui.org = 'all';
    var totals = store.getFilteredTotals(period, parsed ? parsed.total : undefined);

    if (lblEl) {
      var sinceTxt = period.from ? ('since ' + calMod.formatShortDate(period.from, false).replace(/\s+\d+,/, '')) : 'all time';
      var periodPhrase = ui.year === 'all'
        ? sinceTxt
        : (ui.year === 'last' ? 'in the last 12 months' : ('in ' + ui.year));
      if (ui.visibility === 'private') {
        lblEl.textContent = 'private contributions ' + periodPhrase + ' (repos hidden)';
      } else if (ui.org !== 'all') {
        lblEl.textContent = 'public contributions in ' + (activeScope ? activeScope.label : ui.org) + ' ' + periodPhrase;
      } else if (ui.visibility === 'public') {
        lblEl.textContent = 'public contributions ' + periodPhrase;
      } else {
        lblEl.textContent = 'contributions ' + periodPhrase;
      }
    }
    if (periodEl && parsed) {
      var activePct = parsed.days.length ? Math.round((parsed.activeDays / parsed.days.length) * 100) : 0;
      var dayLbl = ui.visibility === 'private' ? 'private active days' : (ui.visibility === 'public' ? 'public active days' : 'active days');
      periodEl.textContent = calMod.formatDateSpan(parsed.from, parsed.to) + ' · ' + parsed.activeDays.toLocaleString() + ' ' + dayLbl + (period.isAllTime ? '' : (' (' + activePct + '%)'));
    }
    updateFreshnessBadge(period);
    animateNumber(totalEl, totals.displayTotal, opts.animate ? 600 : 0);

    // 1. Calendar (All-Time Lifetime Matrix OR 53-week Daily Heatmap) + Streaks
    if (parsed) {
      var matrix = store.getActiveMatrix(period);
      if (period.isAllTime && matrix) {
        calMod.renderLifetimeMatrix(matrix, parsed, ui.monthFilter, store.getYearKeys());
      } else {
        calMod.render(parsed, ui.year, ui.monthFilter, period.hasRichData);
      }
    }

    // 2. Rich Activity Hub: Unified KPIs + Rolling Organizations Strip + Default-Collapsed Details Drawer
    if (period.hasRichData) {
      var repos = store.getFilteredRepos(period);
      var events = store.getFilteredEvents(period);

      if (hubTopEl) {
        hubTopEl.innerHTML = ovMod.renderTypeKpiStrip(period, totals, ui);
      }
      if (orgSlotEl) {
        orgSlotEl.innerHTML = ovMod.renderOrgDock(scopes, ui);
      }
      if (hubBodyEl) {
        var metaSummary = ui.visibility === 'private'
          ? ((period.privateEvents || []).length + ' private months · zero repo details')
          : (repos.length + ' repos · ' + events.length + ' milestones');
        var toggleLbl = ui.hubOpen
          ? 'Hide Activity Overview & Full Timeline'
          : (ui.visibility === 'private'
            ? 'Explore Private Monthly Breakdown & Policy'
            : 'Explore Activity Overview, Repos & Full Timeline');
        var toggleBar =
          '<div class="gh-hub-toggle-bar">' +
            '<button type="button" class="gh-hub-toggle' + (ui.hubOpen ? ' is-open' : '') + '" data-gh-toggle-hub aria-expanded="' + ui.hubOpen + '">' +
              '<span>' + toggleLbl + '</span>' +
              '<span class="gh-hub-toggle-meta">' + esc(metaSummary) + '</span>' +
              '<span class="gh-hub-chev" aria-hidden="true">' + (ui.hubOpen ? '▴' : '▾') + '</span>' +
            '</button>' +
          '</div>';
        hubBodyEl.innerHTML = toggleBar + (ui.hubOpen
          ? ('<div class="gh-hub-content" id="gh-hub-content">' +
              ovMod.renderOverviewSection(period, totals, scopes, repos, ui) +
              stMod.render(events, totals, ui) +
            '</div>')
          : '');
      }
    } else {
      if (hubTopEl) hubTopEl.innerHTML = '';
      if (orgSlotEl) orgSlotEl.innerHTML = '';
      if (hubBodyEl) hubBodyEl.innerHTML = '';
    }

    if (opts.preserveFocusSearch) {
      var searchInput = document.querySelector('[data-gh-search]');
      if (searchInput) {
        searchInput.focus();
        var len = searchInput.value.length;
        try { searchInput.setSelectionRange(len, len); } catch (e) {}
      }
    }

    if (opts.scrollToDetails) {
      var spot = document.getElementById('gh-org-spot') || document.getElementById('gh-hub-content');
      if (spot) scrollToElement(spot);
    }

    bindDelegatedEvents();
  }

  function bindDelegatedEvents() {
    if (delegatedBound) return;
    delegatedBound = true;
    var store = P.activityStore;
    var ui = store.ui;

    document.addEventListener('click', function (e) {
      var visBtn = e.target.closest('[data-gh-vis]');
      if (visBtn) {
        e.preventDefault();
        var nextVis = visBtn.getAttribute('data-gh-vis') || 'all';
        ui.visibility = nextVis;
        if (nextVis === 'private') {
          ui.org = 'all';
          ui.type = 'all';
          ui.repoFilter = '';
        }
        store.resetPagination();
        mountPeriod(ui.year, { animate: true });
        resizeSmoothScroll();
        return;
      }

      var orgBtn = e.target.closest('[data-gh-org]');
      if (orgBtn) {
        e.preventDefault();
        var nextOrg = orgBtn.getAttribute('data-gh-org') || 'all';
        ui.org = nextOrg;
        if (ui.visibility === 'private') ui.visibility = 'all';
        ui.repoFilter = '';
        ui.showAllRepos = false;
        if (nextOrg !== 'all') ui.hubOpen = true;
        store.resetPagination();
        mountPeriod(ui.year, { animate: true, scrollToDetails: nextOrg !== 'all' });
        resizeSmoothScroll();
        return;
      }

      var scrollDet = e.target.closest('[data-gh-scroll-details]');
      if (scrollDet) {
        e.preventDefault();
        ui.hubOpen = true;
        mountPeriod(ui.year, { animate: false });
        var detEl = document.getElementById('gh-ov-details') || document.getElementById('gh-hub-content');
        if (detEl) scrollToElement(detEl);
        return;
      }

      var typeBtn = e.target.closest('[data-gh-type]');
      if (typeBtn) {
        e.preventDefault();
        var t = typeBtn.getAttribute('data-gh-type') || 'all';
        if (ui.visibility === 'private') {
          if (t === 'commits') {
            ui.hubOpen = true;
            mountPeriod(ui.year, { animate: false, scrollToDetails: true });
            return;
          }
          ui.visibility = 'public';
        }
        ui.type = (typeBtn.classList.contains('gh-mix-kpi') && ui.type === t) ? 'all' : t;
        if (ui.type !== 'all') ui.hubOpen = true;
        store.resetPagination();
        mountPeriod(ui.year, { animate: false, scrollToDetails: ui.type !== 'all' && typeBtn.classList.contains('gh-mix-kpi') });
        resizeSmoothScroll();
        return;
      }

      var monthBtn = e.target.closest('[data-gh-month]');
      if (monthBtn) {
        e.preventDefault();
        var mk = monthBtn.getAttribute('data-gh-month') || '';
        ui.monthFilter = ui.monthFilter === mk ? '' : mk;
        ui.hubOpen = true;
        store.resetPagination();
        mountPeriod(ui.year, { animate: false, scrollToDetails: !!ui.monthFilter });
        resizeSmoothScroll();
        return;
      }

      var repoCard = e.target.closest('[data-gh-repo]');
      if (repoCard && !e.target.closest('a')) {
        e.preventDefault();
        var rk = repoCard.getAttribute('data-gh-repo') || '';
        ui.repoFilter = ui.repoFilter === rk ? '' : rk;
        store.resetPagination();
        mountPeriod(ui.year, { animate: false });
        resizeSmoothScroll();
        return;
      }

      var toggleRepos = e.target.closest('[data-gh-toggle-repos]');
      if (toggleRepos) {
        e.preventDefault();
        ui.showAllRepos = !ui.showAllRepos;
        mountPeriod(ui.year, { animate: false });
        resizeSmoothScroll();
        return;
      }

      var toggleCommits = e.target.closest('[data-gh-toggle-commits]');
      if (toggleCommits) {
        e.preventDefault();
        var cid = toggleCommits.getAttribute('data-gh-toggle-commits');
        ui.expandedCommits[cid] = !ui.expandedCommits[cid];
        mountPeriod(ui.year, { animate: false });
        resizeSmoothScroll();
        return;
      }

      var moreBtn = e.target.closest('[data-gh-more]');
      if (moreBtn) {
        e.preventDefault();
        var step = moreBtn.getAttribute('data-gh-more');
        if (step === 'all') ui.visibleCount = 9999;
        else ui.visibleCount += (parseInt(step, 10) || ui.pageStep);
        mountPeriod(ui.year, { animate: false });
        resizeSmoothScroll();
        return;
      }

      var colBtn = e.target.closest('[data-gh-collapse-stack]');
      if (colBtn) {
        e.preventDefault();
        store.resetPagination();
        mountPeriod(ui.year, { animate: false });
        resizeSmoothScroll();
        return;
      }

      var clrBtn = e.target.closest('[data-gh-clear]');
      if (clrBtn) {
        e.preventDefault();
        var what = clrBtn.getAttribute('data-gh-clear');
        if (what === 'repo') ui.repoFilter = '';
        if (what === 'month') ui.monthFilter = '';
        if (what === 'search') ui.search = '';
        store.resetPagination();
        mountPeriod(ui.year, { animate: false });
        resizeSmoothScroll();
        return;
      }

      var hubToggle = e.target.closest('[data-gh-toggle-hub]');
      if (hubToggle) {
        e.preventDefault();
        ui.hubOpen = !ui.hubOpen;
        mountPeriod(ui.year, { animate: false });
        resizeSmoothScroll();
        return;
      }

      var mqToggle = e.target.closest('[data-gh-mq-toggle]');
      if (mqToggle && P.activityMarquee) {
        e.preventDefault();
        P.activityMarquee.toggle(mqToggle.getAttribute('data-gh-mq-toggle'));
        return;
      }

      var mqStep = e.target.closest('[data-gh-mq-step]');
      if (mqStep && P.activityMarquee) {
        e.preventDefault();
        var parts = String(mqStep.getAttribute('data-gh-mq-step') || '').split(':');
        P.activityMarquee.step(parts[0], parseInt(parts[1], 10) || 1);
        return;
      }

      var refreshBtn = e.target.closest('[data-gh-refresh]');
      if (refreshBtn) {
        e.preventDefault();
        var ghUrl = global.__portfolioGhUrl || ('https://github.com/' + store.getUserLogin());
        fetchLiveContributions(ghUrl, true);
        return;
      }
    });

    document.addEventListener('keydown', function (e) {
      if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.matches('[data-gh-repo]')) {
        e.preventDefault();
        e.target.click();
      }
    });

    var searchTimer = null;
    document.addEventListener('input', function (e) {
      if (!e.target || !e.target.matches('[data-gh-search]')) return;
      ui.search = e.target.value || '';
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () {
        store.resetPagination();
        mountPeriod(ui.year, { animate: false, preserveFocusSearch: true });
        resizeSmoothScroll();
      }, 140);
    });
  }

  var LIVE_CONTRIBS_TTL_MS = 15 * 60 * 1000; // 15 minutes

  function setRefreshLoading(loading) {
    var btn = document.getElementById('gh-refresh-btn');
    if (!btn) return;
    btn.disabled = !!loading;
    btn.setAttribute('aria-busy', loading ? 'true' : 'false');
    btn.style.opacity = loading ? '0.55' : '';
  }

  function fetchLiveContributions(githubUrl, force) {
    var store = P.activityStore;
    var ghUser = store.extractGhUsername(githubUrl);
    if (!ghUser || !global.fetch) return;
    var hub = store.getHubData();
    var hubTs = (hub && hub.generatedAt) ? Date.parse(hub.generatedAt) : 0;
    var isStaleVsHub = !!(hubTs && S.liveContribs && S.liveContribs.fetchedAt && S.liveContribs.fetchedAt < hubTs);
    if (!force && !isStaleVsHub && S.liveContribs && S.liveContribs.fetchedAt && (Date.now() - S.liveContribs.fetchedAt) < LIVE_CONTRIBS_TTL_MS) {
      updateFreshnessBadge(store.getPeriod(store.ui.year));
      return;
    }
    setRefreshLoading(true);
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 10000) : null;
    fetch('https://github-contributions-api.jogruber.de/v4/' + encodeURIComponent(ghUser), {
      cache: 'no-store',
      signal: ctrl ? ctrl.signal : undefined
    })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
      .then(function (doc) {
        var fresh = store.normalizeLiveApiPayload(doc);
        if (!fresh) return;
        var prevLast = S.liveContribs && S.liveContribs.lastYear;
        var unchanged = !force && !!(prevLast && fresh.lastYear && prevLast.total === fresh.lastYear.total && prevLast.to === fresh.lastYear.to);
        S.liveContribs = fresh;
        try { localStorage.setItem('gh_live_contribs_v2:' + ghUser, JSON.stringify(fresh)); } catch (e) {}
        var existing = document.getElementById('activity');
        if (existing && unchanged) {
          updateFreshnessBadge(store.getPeriod(store.ui.year));
          return;
        }
        if (activeMode === 'teaser' && document.getElementById('gh-teaser-card')) {
          mountTeaser();
          return;
        }
        if (!existing) {
          var rl = S.resolvedLayout;
          var actCfg = rl && rl.sections && rl.sections.find(function (s) { return s.id === 'activity'; });
          if (actCfg) {
            var idx = rl.sections.indexOf(actCfg);
            var anchorEl = null;
            for (var si = idx + 1; si < rl.sections.length; si++) {
              anchorEl = document.getElementById(rl.sections[si].id);
              if (anchorEl) break;
            }
            var html = renderSection({
              showHeader: !!actCfg.showHeader,
              num: '',
              kicker: actCfg.kicker,
              title: actCfg.title,
              intro: actCfg.intro
            });
            if (anchorEl) anchorEl.insertAdjacentHTML('beforebegin', html);
            else {
              var hero = document.getElementById('top');
              if (hero) hero.insertAdjacentHTML('afterend', html);
            }
            var actEl = document.getElementById('activity');
            if (actEl && HAS_GSAP && !REDUCED) gsap.set(actEl.querySelectorAll('.reveal'), { opacity: 1, y: 0 });
          }
        } else {
          renderYearButtons();
        }
        var validYears = store.getYearKeys();
        if (store.ui.year !== 'last' && store.ui.year !== 'all' && validYears.indexOf(store.ui.year) === -1) store.ui.year = 'last';
        mountPeriod(store.ui.year, { animate: false });
      })
      .catch(function () {})
      .finally(function () {
        if (timer) clearTimeout(timer);
        setRefreshLoading(false);
      });
  }

  P.activity = {
    extractGhUsername: P.activityStore.extractGhUsername,
    loadCachedLiveContribs: P.activityStore.loadCachedLiveContribs,
    fetchLiveContributions: fetchLiveContributions,
    renderSection: renderSection,
    mountPeriod: mountPeriod,
    showTooltip: P.activityCalendar.showTooltip,
    hideTooltip: P.activityCalendar.hideTooltip,
    getActiveYear: function () { return P.activityStore.ui.year; }
  };

  if (P.sections && P.sections.register) {
    P.sections.register('activity', {
      render: function (ctx) {
        var hasActivity = !!(P.activityStore ? P.activityStore.hasAnyData() : (S.liveContribs && S.liveContribs.lastYear));
        if (!hasActivity) return null;
        var mode = ctx.section.mode === 'teaser' ? 'teaser' : 'full';
        var html = renderSection({
          mode: mode,
          showHeader: !!ctx.section.showHeader,
          num: ctx.num,
          kicker: ctx.section.kicker,
          title: ctx.section.title,
          intro: ctx.section.intro,
          siteUrl: (ctx.data && ctx.data.site) || (ctx.crossHost && ctx.crossHost.githubSiteUrl)
        });
        return html ? { html: html, children: [] } : null;
      }
    });
  }
})(window);
