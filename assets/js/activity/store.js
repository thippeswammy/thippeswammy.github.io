/* Modular GitHub Activity Store: unified All/Public/Private totals, All-Time + Yearly periods & org filtering. */
(function (global) {
  'use strict';

  var P = global.Portfolio = global.Portfolio || {};
  var S = P.state;

  var DEFAULT_PAGE_STEP = 6;

  var ui = {
    year: 'last',           // 'all' | 'last' | '2026' | '2025' | ...
    visibility: 'all',      // 'all' | 'public' | 'private'
    org: 'all',
    type: 'all',
    repoFilter: '',
    monthFilter: '',
    search: '',
    showAllRepos: false,
    visibleCount: DEFAULT_PAGE_STEP,
    pageStep: DEFAULT_PAGE_STEP,
    focusMode: '',
    hubOpen: false,         // Collapsed by default; rolling Organizations strip stays visible outside
    marqueePaused: {
      org: false
    },
    expandedCommits: {}
  };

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

  function getHubData() {
    return S.activityData && S.activityData.periods ? S.activityData : null;
  }

  function hasAnyData() {
    return !!(getHubData() || (S.liveContribs && S.liveContribs.lastYear));
  }

  function hasAllTimePeriod() {
    var hub = getHubData();
    return !!(hub && hub.periods && hub.periods.all);
  }

  function getUserLogin() {
    var hub = getHubData();
    if (hub && hub.user && hub.user.login) return hub.user.login;
    return extractGhUsername(global.__portfolioGhUrl) || 'thippeswammy';
  }

  function getUserProfile() {
    var hub = getHubData();
    var login = getUserLogin();
    if (hub && hub.user) return hub.user;
    return { login: login, name: login, avatarUrl: '', url: 'https://github.com/' + login, createdAt: '' };
  }

  function getYearKeys() {
    var hub = getHubData();
    var curYearStr = String(new Date().getFullYear());
    var set = {};
    if (hub && Array.isArray(hub.years)) {
      hub.years.forEach(function (yr) {
        var p = hub.periods && hub.periods[yr];
        if (p && (yr === curYearStr || (p.totals && p.totals.all > 1))) set[yr] = true;
      });
    }
    if (S.liveContribs && S.liveContribs.years) {
      Object.keys(S.liveContribs.years).forEach(function (yr) {
        var entry = S.liveContribs.years[yr];
        if (yr === curYearStr || (entry && entry.total > 1)) set[yr] = true;
      });
    }
    return Object.keys(set).sort(function (a, b) { return Number(b) - Number(a); });
  }

  function hydrateRepoRecord(r, repoDict) {
    if (!r || !repoDict) return r;
    var k = r.nameWithOwner || r.name;
    var meta = k && repoDict[k];
    return meta ? Object.assign({}, meta, r) : r;
  }

  function hydrateHubPeriod(hub, key) {
    var hubPeriod = hub && hub.periods ? hub.periods[key] : null;
    if (!hubPeriod) return null;
    if (hubPeriod._hydrated) return hubPeriod;

    var repoDict = hub.repoDict || null;
    if (key === 'all' && hubPeriod.derivedFromYears) {
      var yearKeys = (Array.isArray(hub.years) ? hub.years : []).slice();
      var byRepo = Object.create(null);
      var allEvents = [];
      var allPriv = [];
      yearKeys.forEach(function (yr) {
        var yp = hydrateHubPeriod(hub, yr);
        if (!yp) return;
        (yp.repos || []).forEach(function (r) {
          var k = r.nameWithOwner || r.name;
          if (!byRepo[k]) {
            byRepo[k] = Object.assign({}, r);
          } else {
            byRepo[k].commits = (byRepo[k].commits || 0) + (r.commits || 0);
            byRepo[k].prs = (byRepo[k].prs || 0) + (r.prs || 0);
            byRepo[k].reviews = (byRepo[k].reviews || 0) + (r.reviews || 0);
            byRepo[k].issues = (byRepo[k].issues || 0) + (r.issues || 0);
            if ((r.stars || 0) > (byRepo[k].stars || 0)) byRepo[k].stars = r.stars;
          }
        });
        if (Array.isArray(yp.events)) allEvents = allEvents.concat(yp.events);
        if (Array.isArray(yp.privateEvents)) allPriv = allPriv.concat(yp.privateEvents);
      });
      allEvents.sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
      allPriv.sort(function (a, b) { return String(b.month || b.date || '').localeCompare(String(a.month || a.date || '')); });
      hubPeriod.repos = Object.keys(byRepo).map(function (k) { return byRepo[k]; })
        .sort(function (a, b) { return repoContribTotal(b) - repoContribTotal(a); });
      hubPeriod.events = allEvents;
      hubPeriod.privateEvents = allPriv;
      hubPeriod._hydrated = true;
      return hubPeriod;
    }

    if (repoDict && Array.isArray(hubPeriod.repos)) {
      hubPeriod.repos = hubPeriod.repos.map(function (r) { return hydrateRepoRecord(r, repoDict); });
    }
    hubPeriod._hydrated = true;
    return hubPeriod;
  }

  function unpackCalToMap(cal) {
    var counts = Object.create(null);
    var levels = Object.create(null);
    if (!cal || !cal.from) return { counts: counts, levels: levels };
    var fp = String(cal.from).split('-');
    var curMs = Date.UTC(parseInt(fp[0], 10), parseInt(fp[1], 10) - 1, parseInt(fp[2], 10));
    var rawCounts = typeof cal.counts === 'string' ? cal.counts.split(',') : (Array.isArray(cal.counts) ? cal.counts : []);
    var rawLevels = String(cal.levels || '');
    for (var i = 0; i < rawCounts.length; i++) {
      var iso = new Date(curMs + i * 86400000).toISOString().slice(0, 10);
      var cnt = parseInt(rawCounts[i], 10) || 0;
      if (cnt > 0) counts[iso] = cnt;
      if (i < rawLevels.length) levels[iso] = rawLevels.charAt(i);
    }
    return { counts: counts, levels: levels };
  }

  function packDateCountMap(startIso, endIso, countMap, preservedLevels) {
    var sp = String(startIso).split('-'), ep = String(endIso).split('-');
    var curMs = Date.UTC(parseInt(sp[0], 10), parseInt(sp[1], 10) - 1, parseInt(sp[2], 10));
    var endMs = Date.UTC(parseInt(ep[0], 10), parseInt(ep[1], 10) - 1, parseInt(ep[2], 10));
    var counts = [], nonzero = [], dates = [], sum = 0;
    for (var ms = curMs; ms <= endMs; ms += 86400000) {
      var iso = new Date(ms).toISOString().slice(0, 10);
      var c = Math.max(0, parseInt(countMap[iso], 10) || 0);
      dates.push(iso);
      counts.push(c);
      sum += c;
      if (c > 0) nonzero.push(c);
    }
    var q1 = 1, q2 = 1, q3 = 1;
    if (nonzero.length) {
      var sorted = nonzero.slice().sort(function (a, b) { return a - b; });
      q1 = sorted[Math.max(0, Math.floor(sorted.length * 0.25) - 1)];
      q2 = sorted[Math.max(0, Math.floor(sorted.length * 0.50) - 1)];
      q3 = sorted[Math.max(0, Math.floor(sorted.length * 0.75) - 1)];
    }
    var levels = dates.map(function (iso, idx) {
      if (preservedLevels && preservedLevels[iso] != null && /^[0-4]$/.test(preservedLevels[iso])) {
        return preservedLevels[iso];
      }
      var c = counts[idx];
      if (c <= 0) return '0';
      if (c <= q1) return '1';
      if (c <= q2) return '2';
      if (c <= q3) return '3';
      return '4';
    });
    return {
      total: sum,
      from: startIso,
      to: endIso,
      counts: counts.join(','),
      levels: levels.join('')
    };
  }

  /**
   * Delta-safe live public merge for rolling/current-year periods only.
   * Never alters frozen past years, never overwrites hubPeriod.calendar blindly,
   * and leaves calendarPrivate + totals.restricted 100% untouched.
   */
  function applyLivePublicDelta(period, liveCal) {
    if (!period || !liveCal || !liveCal.from || !liveCal.to || liveCal.counts == null) return period;
    if (period.frozen === true) return period;
    var curYearStr = String(new Date().getFullYear());
    if (period.key !== 'last' && period.key !== curYearStr) return period;
    if (period.key !== 'last' && period.key !== 'all' && Number(period.key) < Number(curYearStr)) return period;

    var snapPubCal = period.calendarPublic || period.calendar;
    var snapAllCal = period.calendar;
    if (!snapPubCal || !snapAllCal || !snapPubCal.from || !snapPubCal.to || !snapAllCal.from || !snapAllCal.to) {
      return period;
    }

    var snapTo = snapPubCal.to;
    var liveMap = unpackCalToMap(liveCal);
    var pubMap = unpackCalToMap(snapPubCal);
    var allMap = unpackCalToMap(snapAllCal);

    var totalDelta = 0;
    Object.keys(liveMap.counts).forEach(function (dt) {
      if (dt < snapTo) return;
      var liveCount = liveMap.counts[dt] || 0;
      var snapPubCount = dt === snapTo ? (pubMap.counts[dt] || 0) : 0;
      var delta = Math.max(0, liveCount - snapPubCount);
      if (delta > 0) {
        pubMap.counts[dt] = snapPubCount + delta;
        allMap.counts[dt] = (allMap.counts[dt] || 0) + delta;
        delete allMap.levels[dt];
        totalDelta += delta;
      }
    });

    var newEnd = liveCal.to > snapAllCal.to ? liveCal.to : snapAllCal.to;
    if (totalDelta <= 0 && newEnd <= snapAllCal.to) return period;

    var nextCalPublic = packDateCountMap(snapPubCal.from, newEnd, pubMap.counts, null);
    var nextCalAll = packDateCountMap(snapAllCal.from, newEnd, allMap.counts, allMap.levels);
    var prevTotals = period.totals || {};
    var nextTotals = Object.assign({}, prevTotals, {
      all: (prevTotals.all || 0) + totalDelta,
      public: (prevTotals.public || 0) + totalDelta,
      commits: (prevTotals.commits || 0) + totalDelta
    });

    return Object.assign({}, period, {
      to: newEnd,
      calendar: nextCalAll,
      calendarPublic: nextCalPublic,
      totals: nextTotals,
      liveDeltaApplied: totalDelta
    });
  }

  function getPeriod(yearKey) {
    var key = yearKey || ui.year || 'last';
    var hub = getHubData();
    var hubPeriod = hub ? hydrateHubPeriod(hub, key) : null;
    var curYearStr = String(new Date().getFullYear());
    var hubTs = (hub && hub.generatedAt) ? Date.parse(hub.generatedAt) : 0;
    var liveAllowed = !!(S.liveContribs && (!hubTs || !S.liveContribs.fetchedAt || S.liveContribs.fetchedAt >= hubTs));

    var liveCal = null;
    if (liveAllowed && key !== 'all') {
      liveCal = key === 'last'
        ? S.liveContribs.lastYear
        : (S.liveContribs.years && S.liveContribs.years[key]);
    }

    if (!hubPeriod) {
      if (!liveCal) return null;
      return {
        key: key,
        isAllTime: false,
        frozen: key !== 'last' && key !== 'all' && Number(key) < Number(curYearStr),
        from: liveCal.from || '',
        to: liveCal.to || '',
        calendar: liveCal,
        calendarPublic: liveCal,
        calendarPrivate: null,
        matrixAll: null,
        matrixPublic: null,
        matrixPrivate: null,
        totals: {
          all: liveCal.total || 0,
          public: liveCal.total || 0,
          commits: 0,
          prs: 0,
          reviews: 0,
          issues: 0,
          createdRepos: 0,
          restricted: 0
        },
        repos: [],
        events: [],
        privateEvents: [],
        hasRichData: false
      };
    }

    var isFrozen = !!(hubPeriod.frozen || (key !== 'last' && key !== 'all' && Number(key) < Number(curYearStr)));
    var period = {
      key: key,
      isAllTime: key === 'all' || !!hubPeriod.isAllTime,
      frozen: isFrozen,
      from: (hubPeriod.calendar && hubPeriod.calendar.from) || hubPeriod.from || '',
      to: (hubPeriod.calendar && hubPeriod.calendar.to) || hubPeriod.to || '',
      calendar: hubPeriod.calendar || null,
      calendarPublic: hubPeriod.calendarPublic || hubPeriod.calendar || null,
      calendarPrivate: hubPeriod.calendarPrivate || null,
      matrixAll: hubPeriod.matrixAll || null,
      matrixPublic: hubPeriod.matrixPublic || null,
      matrixPrivate: hubPeriod.matrixPrivate || null,
      totals: hubPeriod.totals || {
        all: hubPeriod.calendar ? hubPeriod.calendar.total : 0,
        public: hubPeriod.calendarPublic ? hubPeriod.calendarPublic.total : 0,
        commits: 0,
        prs: 0,
        reviews: 0,
        issues: 0,
        createdRepos: 0,
        restricted: 0
      },
      repos: Array.isArray(hubPeriod.repos) ? hubPeriod.repos : [],
      events: Array.isArray(hubPeriod.events) ? hubPeriod.events : [],
      privateEvents: Array.isArray(hubPeriod.privateEvents) ? hubPeriod.privateEvents : [],
      hasRichData: !!(hubPeriod.repos && hubPeriod.repos.length || (hubPeriod.events && hubPeriod.events.length) || (hubPeriod.privateEvents && hubPeriod.privateEvents.length))
    };

    if (liveCal && !period.frozen && (key === 'last' || key === curYearStr)) {
      period = applyLivePublicDelta(period, liveCal);
    }
    return period;
  }

  function getActiveCalendar(period) {
    if (!period) return null;
    if (ui.visibility === 'private' && period.calendarPrivate) return period.calendarPrivate;
    if (ui.visibility === 'public' && period.calendarPublic) return period.calendarPublic;
    return period.calendar;
  }

  function getActiveMatrix(period) {
    if (!period || !period.isAllTime) return null;
    if (ui.visibility === 'private' && period.matrixPrivate) return period.matrixPrivate;
    if (ui.visibility === 'public' && period.matrixPublic) return period.matrixPublic;
    return period.matrixAll;
  }

  function getOrgIndex() {
    var hub = getHubData();
    var map = {};
    if (hub && Array.isArray(hub.organizations)) {
      hub.organizations.forEach(function (o) { map[o.login] = o; });
    }
    return map;
  }

  function isExternalOssOrg(orgLogin) {
    var userLogin = getUserLogin();
    if (!orgLogin || orgLogin === userLogin) return false;
    var idx = getOrgIndex();
    var meta = idx[orgLogin];
    if (meta) return meta.kind === 'oss';
    return true;
  }

  function matchesOrg(ownerLogin, orgFilter) {
    var f = orgFilter != null ? orgFilter : ui.org;
    if (!f || f === 'all') return true;
    if (f === 'oss') return isExternalOssOrg(ownerLogin);
    return ownerLogin === f;
  }

  function repoContribTotal(r) {
    return (r.commits || 0) + (r.prs || 0) + (r.reviews || 0) + (r.issues || 0);
  }

  function getOrgScopes(period) {
    var hub = getHubData();
    var user = getUserProfile();
    var repos = (period && period.repos) || [];
    var allPublicSum = repos.reduce(function (s, r) { return s + repoContribTotal(r); }, 0);
    var ossRepos = repos.filter(function (r) { return isExternalOssOrg(r.owner); });
    var ossSum = ossRepos.reduce(function (s, r) { return s + repoContribTotal(r); }, 0);
    var personalRepos = repos.filter(function (r) { return r.owner === user.login; });
    var personalSum = personalRepos.reduce(function (s, r) { return s + repoContribTotal(r); }, 0);

    var scopes = [
      {
        id: 'all',
        label: 'All Activity',
        kind: 'all',
        avatarUrl: user.avatarUrl || '',
        url: user.url,
        description: 'Combined engineering across personal repositories, research labs, and external open-source organizations.',
        periodCount: allPublicSum,
        repoCount: repos.length,
        repos: repos.slice(0, 6)
      }
    ];

    if (ossSum > 0 || (hub && (hub.organizations || []).some(function (o) { return o.kind === 'oss'; }))) {
      scopes.push({
        id: 'oss',
        label: 'Open-Source Orgs',
        kind: 'group',
        avatarUrl: '',
        url: user.url,
        description: 'External open-source pull requests, code reviews, and issue reports across ROS 2, NVIDIA TensorRT, Ultralytics, and robotics orgs.',
        periodCount: ossSum,
        repoCount: ossRepos.length,
        repos: ossRepos.slice(0, 6)
      });
    }

    var orgs = (hub && Array.isArray(hub.organizations)) ? hub.organizations : [];
    orgs.forEach(function (o) {
      var oRepos = repos.filter(function (r) { return r.owner === o.login; });
      var pCnt = oRepos.reduce(function (s, r) { return s + repoContribTotal(r); }, 0);
      if (pCnt > 0 || o.totalContributions > 0 || o.kind === 'member') {
        scopes.push({
          id: o.login,
          label: o.login,
          displayName: o.name || o.login,
          kind: o.kind === 'member' ? 'Lab / Org' : 'OSS',
          rawKind: o.kind,
          avatarUrl: o.avatarUrl || '',
          url: o.url || ('https://github.com/' + o.login),
          description: o.description || (o.kind === 'member' ? 'Organization member & repository contributor.' : 'Open-source organization contributions.'),
          periodCount: pCnt,
          allTimeCount: o.totalContributions || 0,
          repoCount: oRepos.length,
          repos: oRepos
        });
      }
    });

    scopes.push({
      id: user.login,
      label: user.login,
      kind: 'Personal',
      avatarUrl: user.avatarUrl || '',
      url: user.url,
      description: 'Personal AI, Computer Vision, SLAM, Robotics, and Autonomous Systems repositories.',
      periodCount: personalSum,
      repoCount: personalRepos.length,
      repos: personalRepos.slice(0, 6)
    });

    return scopes;
  }

  /**
   * Unified, mathematically reconciled totals:
   * - visibility='all' (and org='all'): combines public + private cleanly so
   *   commits = (all - prs - reviews - issues - createdRepos), meaning
   *   commits + prs + reviews + issues + createdRepos === displayTotal identically!
   * - visibility='public': public-only counts (commits + prs + reviews + issues + createdRepos === displayTotal).
   * - visibility='private': private-only counts (dates & numbers only — zero private repo metadata).
   */
  function getFilteredTotals(period, calTotalOverride) {
    if (!period) {
      return { displayTotal: 0, commits: 0, publicCommits: 0, privateCount: 0, prs: 0, reviews: 0, issues: 0, createdRepos: 0, restricted: 0 };
    }
    var t = period.totals || {};

    if (ui.visibility === 'private') {
      var privOfficial = typeof t.restricted === 'number' ? t.restricted : (typeof calTotalOverride === 'number' ? calTotalOverride : 0);
      return {
        commits: privOfficial,
        publicCommits: 0,
        privateCount: privOfficial,
        prs: 0,
        reviews: 0,
        issues: 0,
        createdRepos: 0,
        restricted: privOfficial,
        displayTotal: privOfficial
      };
    }

    if (ui.org === 'all') {
      var baseAll = typeof calTotalOverride === 'number' ? calTotalOverride : (t.all || 0);
      var restricted = t.restricted || 0;
      var prs = t.prs || 0;
      var reviews = t.reviews || 0;
      var issues = t.issues || 0;
      var createdRepos = t.createdRepos || 0;
      var pubCommits = t.commits || 0;

      if (ui.visibility === 'public') {
        var pubSum = pubCommits + prs + reviews + issues + createdRepos;
        return {
          commits: pubCommits,
          publicCommits: pubCommits,
          privateCount: 0,
          prs: prs,
          reviews: reviews,
          issues: issues,
          createdRepos: createdRepos,
          restricted: 0,
          displayTotal: pubSum
        };
      }

      // Unified 'all' view: headline === commits + prs + reviews + issues + createdRepos
      var unifiedCommits = Math.max(pubCommits + restricted, baseAll - prs - reviews - issues - createdRepos);
      var unifiedTotal = unifiedCommits + prs + reviews + issues + createdRepos;
      return {
        commits: unifiedCommits,
        publicCommits: pubCommits,
        privateCount: restricted,
        prs: prs,
        reviews: reviews,
        issues: issues,
        createdRepos: createdRepos,
        restricted: restricted,
        displayTotal: unifiedTotal
      };
    }

    // Specific Organization scope (public repos only)
    var repos = (period.repos || []).filter(function (r) { return matchesOrg(r.owner); });
    var oCommits = repos.reduce(function (s, r) { return s + (r.commits || 0); }, 0);
    var oPrs = repos.reduce(function (s, r) { return s + (r.prs || 0); }, 0);
    var oReviews = repos.reduce(function (s, r) { return s + (r.reviews || 0); }, 0);
    var oIssues = repos.reduce(function (s, r) { return s + (r.issues || 0); }, 0);
    var oCreated = (period.events || []).filter(function (ev) { return ev.type === 'repo' && matchesOrg(ev.org); }).length;
    return {
      commits: oCommits,
      publicCommits: oCommits,
      privateCount: 0,
      prs: oPrs,
      reviews: oReviews,
      issues: oIssues,
      createdRepos: oCreated,
      restricted: 0,
      displayTotal: oCommits + oPrs + oReviews + oIssues + oCreated
    };
  }

  function getFilteredRepos(period) {
    if (!period || !period.repos || ui.visibility === 'private') return [];
    return period.repos.filter(function (r) { return matchesOrg(r.owner); });
  }

  function getFilteredEvents(period) {
    if (!period) return [];
    var q = String(ui.search || '').trim().toLowerCase();

    if (ui.visibility === 'private') {
      return (period.privateEvents || []).filter(function (ev) {
        if (ui.monthFilter && ev.month !== ui.monthFilter) return false;
        if (q) {
          var hay = [ev.monthLabel, ev.title, ev.dateLabel, 'private'].join(' ').toLowerCase();
          if (hay.indexOf(q) === -1) return false;
        }
        return true;
      });
    }

    var pubList = (period.events || []).filter(function (ev) {
      if (!matchesOrg(ev.org)) return false;
      if (ui.type && ui.type !== 'all' && ev.type !== ui.type) return false;
      if (ui.repoFilter) {
        var direct = ev.repo === ui.repoFilter;
        var inBrk = Array.isArray(ev.breakdown) && ev.breakdown.some(function (b) { return b.repo === ui.repoFilter; });
        if (!direct && !inBrk) return false;
      }
      if (ui.monthFilter && ev.month !== ui.monthFilter) return false;
      if (q) {
        var hay = [ev.repo, ev.org, ev.title, ev.state, ev.type, ev.monthLabel].join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) {
          var brkHit = Array.isArray(ev.breakdown) && ev.breakdown.some(function (b) {
            return String(b.repo || '').toLowerCase().indexOf(q) !== -1;
          });
          if (!brkHit) return false;
        }
      }
      return true;
    });

    // In 'all' mode (matching GitHub's profile timeline), interleave anonymous monthly private counts
    if (ui.visibility === 'all' && ui.org === 'all' && (ui.type === 'all' || ui.type === 'commits') && !ui.repoFilter && period.privateEvents && period.privateEvents.length) {
      var privList = period.privateEvents.filter(function (ev) {
        if (ui.monthFilter && ev.month !== ui.monthFilter) return false;
        if (q && [ev.monthLabel, ev.title, 'private'].join(' ').toLowerCase().indexOf(q) === -1) return false;
        return true;
      });
      var merged = pubList.concat(privList);
      merged.sort(function (a, b) {
        if (b.date !== a.date) return b.date.localeCompare(a.date);
        if (a.type === 'private' && b.type !== 'private') return 1;
        if (b.type === 'private' && a.type !== 'private') return -1;
        return 0;
      });
      return merged;
    }

    return pubList;
  }

  function resetPagination() {
    ui.visibleCount = ui.pageStep;
  }

  P.activityStore = {
    ui: ui,
    extractGhUsername: extractGhUsername,
    localTodayIso: localTodayIso,
    normalizeLiveApiPayload: normalizeLiveApiPayload,
    loadCachedLiveContribs: loadCachedLiveContribs,
    getHubData: getHubData,
    hasAnyData: hasAnyData,
    hasAllTimePeriod: hasAllTimePeriod,
    getUserLogin: getUserLogin,
    getUserProfile: getUserProfile,
    getYearKeys: getYearKeys,
    getPeriod: getPeriod,
    applyLivePublicDelta: applyLivePublicDelta,
    getActiveCalendar: getActiveCalendar,
    getActiveMatrix: getActiveMatrix,
    matchesOrg: matchesOrg,
    isExternalOssOrg: isExternalOssOrg,
    repoContribTotal: repoContribTotal,
    getOrgScopes: getOrgScopes,
    getFilteredTotals: getFilteredTotals,
    getFilteredRepos: getFilteredRepos,
    getFilteredEvents: getFilteredEvents,
    resetPagination: resetPagination
  };
})(window);
