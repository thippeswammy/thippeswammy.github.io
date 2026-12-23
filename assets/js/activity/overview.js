/* Modular GitHub Activity Overview: Rolling KPI Strip, Rolling Org Dock, 4-axis Radar SVG, Repos & Private Telemetry. */
(function (global) {
  'use strict';

  var P = global.Portfolio = global.Portfolio || {};
  var esc = P.esc;

  function monogram(label) {
    var parts = String(label || '?').split(/[-_\s]+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return String(label || '?').slice(0, 2).toUpperCase();
  }

  function renderAvatar(avatarUrl, label, cls) {
    var mono = esc(monogram(label));
    if (!avatarUrl) {
      return '<span class="' + cls + ' is-mono" aria-hidden="true">' + mono + '</span>';
    }
    return '<span class="' + cls + '" aria-hidden="true">' +
      '<img src="' + esc(avatarUrl) + '" alt="" loading="lazy" decoding="async" onerror="this.remove()">' +
      '<i>' + mono + '</i>' +
    '</span>';
  }

  function renderTypeKpiStrip(period, totals, scopes, repos, ui) {
    var raw = period.totals || {};
    var isPrivMode = ui.visibility === 'private';
    var ossOrgCount = Math.max(0, (scopes || []).filter(function (s) { return s.kind === 'OSS' || s.kind === 'Lab / Org'; }).length);

    var cards = [
      { key: 'commits', label: 'Commits', val: isPrivMode ? 0 : totals.commits, sub: isPrivMode ? 'Public only' : 'Public commits', cls: 'is-commits' },
      { key: 'pr', label: 'Pull Requests', val: isPrivMode ? 0 : totals.prs, sub: isPrivMode ? 'Public only' : 'Opened & merged', cls: 'is-pr' },
      { key: 'review', label: 'Code Reviews', val: isPrivMode ? 0 : totals.reviews, sub: isPrivMode ? 'Public only' : 'OSS PR reviews', cls: 'is-review' },
      { key: 'issue', label: 'Issues', val: isPrivMode ? 0 : totals.issues, sub: isPrivMode ? 'Public only' : 'Filed & tracked', cls: 'is-issue' },
      { key: 'repo', label: 'Repos Created', val: isPrivMode ? 0 : totals.createdRepos, sub: isPrivMode ? 'Public only' : 'New public repos', cls: 'is-repo' }
    ];

    var items = cards.map(function (c) {
      var active = !isPrivMode && ui.type === c.key;
      return '<button type="button" class="gh-mix-kpi is-roll ' + c.cls + (active ? ' active' : '') + (isPrivMode ? ' is-dim' : '') + '" data-gh-type="' + c.key + '" aria-pressed="' + active + '">' +
        '<span class="gh-mix-lbl">' + c.label + '</span>' +
        '<b class="gh-mix-val">' + c.val.toLocaleString() + '</b>' +
        '<span class="gh-mix-sub">' + c.sub + '</span>' +
      '</button>';
    });

    // Private Activity rolling block
    var privVal = ui.visibility === 'public' ? 0 : (raw.restricted || 0);
    var privActive = isPrivMode;
    var privSub = isPrivMode
      ? 'Dates & counts only'
      : (ui.visibility === 'public' ? 'Hidden in Public' : 'Click for private');
    items.push(
      '<button type="button" class="gh-mix-kpi is-roll is-priv' + (privActive ? ' active' : (ui.visibility === 'all' ? ' is-on' : '')) + '" data-gh-vis="' + (privActive ? 'all' : 'private') + '" aria-pressed="' + privActive + '" title="Show only private contribution days & counts (zero private repo names exposed)">' +
        '<span class="gh-mix-lbl">Private Activity</span>' +
        '<b class="gh-mix-val">' + privVal.toLocaleString() + '</b>' +
        '<span class="gh-mix-sub">' + privSub + '</span>' +
      '</button>'
    );

    // Extra expandable live stats blocks (Public Repos + Organizations)
    items.push(
      '<button type="button" class="gh-mix-kpi is-roll is-meta' + (isPrivMode ? ' is-dim' : '') + '" data-gh-open-drawer="repos">' +
        '<span class="gh-mix-lbl">Public Repos</span>' +
        '<b class="gh-mix-val">' + (isPrivMode ? 0 : (repos || []).length).toLocaleString() + '</b>' +
        '<span class="gh-mix-sub">Contributed to</span>' +
      '</button>'
    );
    items.push(
      '<button type="button" class="gh-mix-kpi is-roll is-meta' + (ui.org === 'oss' ? ' active' : '') + (isPrivMode ? ' is-dim' : '') + '" data-gh-org="oss">' +
        '<span class="gh-mix-lbl">Organizations</span>' +
        '<b class="gh-mix-val">' + (isPrivMode ? 0 : ossOrgCount).toLocaleString() + '</b>' +
        '<span class="gh-mix-sub">OSS &amp; research labs</span>' +
      '</button>'
    );

    if (P.activityMarquee) {
      return P.activityMarquee.render({
        id: 'kpi',
        kicker: 'Contribution Stats',
        countText: items.length + ' metrics',
        itemsHtml: items.join(''),
        itemCount: items.length,
        durationSec: 34,
        paused: !!(ui.marqueePaused && ui.marqueePaused.kpi),
        extraCls: 'is-kpi' + (isPrivMode ? ' is-priv' : '')
      });
    }
    return '<div class="gh-mix-grid">' + items.join('') + '</div>';
  }

  function renderOrgDock(scopes, ui) {
    if (ui.visibility === 'private') return '';
    var activeScope = scopes.find(function (s) { return s.id === ui.org; }) || scopes[0];
    var chips = scopes.map(function (s) {
      var act = s.id === ui.org;
      var kindTag = (s.kind && s.kind !== 'all' && s.kind !== 'group')
        ? '<span class="gh-org-kind">' + esc(s.kind) + '</span>'
        : '';
      return '<button type="button" class="gh-org-chip' + (act ? ' active' : '') + '" data-gh-org="' + esc(s.id) + '" aria-pressed="' + act + '">' +
        renderAvatar(s.avatarUrl, s.label, 'gh-org-av') +
        '<span class="gh-org-name">' + esc(s.label) + '</span>' +
        kindTag +
        '<span class="gh-org-cnt">' + s.periodCount.toLocaleString() + '</span>' +
      '</button>';
    });

    var spotHtml = '';
    if (activeScope && activeScope.id !== 'all') {
      var repoWord = activeScope.repoCount === 1 ? 'repository' : 'repositories';
      spotHtml =
        '<div class="gh-org-spot">' +
          '<div class="gh-org-spot-l">' +
            renderAvatar(activeScope.avatarUrl, activeScope.label, 'gh-org-av is-lg') +
            '<div class="gh-org-spot-copy">' +
              '<div class="gh-org-spot-top">' +
                '<b>' + esc(activeScope.displayName || activeScope.label) + '</b>' +
                '<span class="gh-org-spot-meta">' + activeScope.repoCount + ' contributed ' + repoWord + ' in period</span>' +
              '</div>' +
              '<p>' + esc(activeScope.description || '') + '</p>' +
            '</div>' +
          '</div>' +
          '<div class="gh-org-spot-r">' +
            (activeScope.url && activeScope.id !== 'oss'
              ? '<a class="gh-mini-btn is-accent" href="' + esc(activeScope.url) + '" target="_blank" rel="noopener">Open on GitHub ↗</a>'
              : '') +
            '<button type="button" class="gh-mini-btn" data-gh-org="all">All scopes</button>' +
          '</div>' +
        '</div>';
    }

    if (P.activityMarquee) {
      return P.activityMarquee.render({
        id: 'org',
        kicker: 'Organizations & Scopes',
        countText: scopes.length + ' scopes',
        itemsHtml: chips.join(''),
        itemCount: chips.length,
        durationSec: Math.max(28, chips.length * 3.6),
        reverse: true,
        paused: !!(ui.marqueePaused && ui.marqueePaused.org),
        extraCls: 'is-org',
        footerHtml: spotHtml
      });
    }

    return '<div class="gh-org-panel">' +
      '<div class="gh-org-dock" data-lenis-prevent>' + chips.join('') + '</div>' +
      spotHtml +
    '</div>';
  }

  function renderPrivateOverview(period) {
    var t = period.totals || {};
    var allTot = Math.max(1, t.all || 0);
    var privTot = t.restricted || 0;
    var privPct = Math.round((privTot / allTot) * 100);
    var pEvents = (period.privateEvents || []).slice(0, 14);
    var maxM = 1;
    pEvents.forEach(function (ev) { if (ev.count > maxM) maxM = ev.count; });

    var monthBars = pEvents.length
      ? pEvents.map(function (ev) {
          var w = Math.max(6, Math.round((ev.count / maxM) * 100));
          return '<div class="gh-pm-row">' +
            '<span class="gh-pm-lbl">' + esc(ev.monthLabel) + '</span>' +
            '<span class="gh-pm-track"><i style="width:' + w + '%"></i></span>' +
            '<span class="gh-pm-val">' + ev.count.toLocaleString() + ' <small>· ' + ev.activeDays + 'd</small></span>' +
          '</div>';
        }).join('')
      : '<div class="gh-empty">No private contributions recorded in this period.</div>';

    return '<div class="gh-ov-grid">' +
      '<div class="gh-ov-card gh-priv-ov-card">' +
        '<div class="gh-ov-head">' +
          '<div>' +
            '<h3 class="gh-ov-title">Private Activity Breakdown</h3>' +
            '<p class="gh-ov-sub">Monthly anonymous volume &amp; active days (zero repo details)</p>' +
          '</div>' +
          '<span class="gh-scope-pill">' + privPct + '% of total</span>' +
        '</div>' +
        '<div class="gh-pm-bars">' + monthBars + '</div>' +
      '</div>' +
      '<div class="gh-ov-card gh-priv-policy-card">' +
        '<div class="gh-ov-head">' +
          '<div>' +
            '<h3 class="gh-ov-title">GitHub-Style Privacy Protection</h3>' +
            '<p class="gh-ov-sub">Matches GitHub\'s public profile private-contribution model</p>' +
          '</div>' +
          '<span class="gh-priv-tag">Protected</span>' +
        '</div>' +
        '<ul class="gh-priv-rules">' +
          '<li>Only <b>calendar dates, daily counts, streaks, and monthly totals</b> are shown here.</li>' +
          '<li>Private repository names, organizations, URLs, PR titles, and commit messages are <b>scrubbed server-side</b> before sync and never published.</li>' +
          '<li>The heatmap, streaks, peak day, and weekday bars above dynamically reflect <b>private-only workdays</b>.</li>' +
        '</ul>' +
        '<div class="gh-priv-actions">' +
          '<button type="button" class="gh-mini-btn is-accent" data-gh-vis="all">Show All (Public + Private)</button>' +
          '<button type="button" class="gh-mini-btn" data-gh-vis="public">Switch to Public Only</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function renderRadarSvg(totals) {
    var sum = Math.max(1, (totals.commits || 0) + (totals.prs || 0) + (totals.reviews || 0) + (totals.issues || 0));
    var pC = (totals.commits || 0) / sum;
    var pP = (totals.prs || 0) / sum;
    var pR = (totals.reviews || 0) / sum;
    var pI = (totals.issues || 0) / sum;

    function rad(v) {
      if (v <= 0) return 8;
      return Math.min(72, Math.round(14 + Math.pow(v, 0.42) * 58));
    }
    var cx = 175, cy = 118;
    var rL = rad(pC), rT = rad(pR), rR = rad(pI), rB = rad(pP);
    var poly = (cx - rL) + ',' + cy + ' ' + cx + ',' + (cy - rT) + ' ' + (cx + rR) + ',' + cy + ' ' + cx + ',' + (cy + rB);

    function pct(v) {
      if (v <= 0) return '0%';
      if (v * 100 < 1) return (v * 100).toFixed(1) + '%';
      return Math.round(v * 100) + '%';
    }

    return '<svg class="gh-radar-svg" viewBox="0 0 350 236" role="img" aria-label="4-axis contribution distribution">' +
      '<defs>' +
        '<linearGradient id="ghRadarGrad" x1="0%" y1="0%" x2="100%" y2="100%">' +
          '<stop offset="0%" stop-color="var(--indigo)" stop-opacity="0.42"/>' +
          '<stop offset="100%" stop-color="var(--cyan)" stop-opacity="0.30"/>' +
        '</linearGradient>' +
      '</defs>' +
      '<polygon points="' + (cx - 72) + ',' + cy + ' ' + cx + ',' + (cy - 72) + ' ' + (cx + 72) + ',' + cy + ' ' + cx + ',' + (cy + 72) + '" fill="none" stroke="rgba(255,255,255,0.1)" stroke-dasharray="3 3"/>' +
      '<polygon points="' + (cx - 38) + ',' + cy + ' ' + cx + ',' + (cy - 38) + ' ' + (cx + 38) + ',' + cy + ' ' + cx + ',' + (cy + 38) + '" fill="none" stroke="rgba(255,255,255,0.07)" stroke-dasharray="2 3"/>' +
      '<line x1="' + (cx - 78) + '" y1="' + cy + '" x2="' + (cx + 78) + '" y2="' + cy + '" stroke="rgba(255,255,255,0.15)" stroke-width="1.2"/>' +
      '<line x1="' + cx + '" y1="' + (cy - 78) + '" x2="' + cx + '" y2="' + (cy + 78) + '" stroke="rgba(255,255,255,0.15)" stroke-width="1.2"/>' +
      '<polygon points="' + poly + '" fill="url(#ghRadarGrad)" stroke="var(--indigo)" stroke-width="2" stroke-linejoin="round"/>' +
      '<circle cx="' + (cx - rL) + '" cy="' + cy + '" r="4.5" fill="var(--indigo)" stroke="#06060f" stroke-width="1.5"/>' +
      '<circle cx="' + cx + '" cy="' + (cy - rT) + '" r="4.5" fill="#38bdf8" stroke="#06060f" stroke-width="1.5"/>' +
      '<circle cx="' + (cx + rR) + '" cy="' + cy + '" r="4.5" fill="#a78bfa" stroke="#06060f" stroke-width="1.5"/>' +
      '<circle cx="' + cx + '" cy="' + (cy + rB) + '" r="4.5" fill="var(--cyan)" stroke="#06060f" stroke-width="1.5"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="2.8" fill="rgba(255,255,255,0.55)"/>' +
      '<text x="' + cx + '" y="20" text-anchor="middle" class="gh-rad-lbl">Code review</text>' +
      '<text x="' + cx + '" y="34" text-anchor="middle" class="gh-rad-num">' + (totals.reviews || 0) + ' (' + pct(pR) + ')</text>' +
      '<text x="' + cx + '" y="214" text-anchor="middle" class="gh-rad-lbl">Pull requests</text>' +
      '<text x="' + cx + '" y="228" text-anchor="middle" class="gh-rad-num">' + (totals.prs || 0) + ' (' + pct(pP) + ')</text>' +
      '<text x="10" y="' + (cy - 4) + '" text-anchor="start" class="gh-rad-lbl">Commits</text>' +
      '<text x="10" y="' + (cy + 11) + '" text-anchor="start" class="gh-rad-num">' + (totals.commits || 0).toLocaleString() + ' (' + pct(pC) + ')</text>' +
      '<text x="340" y="' + (cy - 4) + '" text-anchor="end" class="gh-rad-lbl">Issues</text>' +
      '<text x="340" y="' + (cy + 11) + '" text-anchor="end" class="gh-rad-num">' + (totals.issues || 0) + ' (' + pct(pI) + ')</text>' +
    '</svg>';
  }

  function renderContributedRepos(repos, ui) {
    var store = P.activityStore;
    var slice = ui.showAllRepos ? repos : repos.slice(0, 6);
    var maxTot = 1;
    repos.forEach(function (r) {
      var t = store.repoContribTotal(r);
      if (t > maxTot) maxTot = t;
    });

    if (!slice.length) {
      return '<div class="gh-empty">No public repositories matched this organization filter in the selected period.</div>';
    }

    return '<div class="gh-repo-grid">' + slice.map(function (r) {
      var isSel = ui.repoFilter === r.nameWithOwner;
      var tot = store.repoContribTotal(r);
      var barW = Math.max(8, Math.round((tot / maxTot) * 100));
      var bits = [];
      if (r.commits) bits.push(r.commits.toLocaleString() + ' commit' + (r.commits === 1 ? '' : 's'));
      if (r.prs) bits.push(r.prs + ' PR' + (r.prs === 1 ? '' : 's'));
      if (r.reviews) bits.push(r.reviews + ' review' + (r.reviews === 1 ? '' : 's'));
      if (r.issues) bits.push(r.issues + ' issue' + (r.issues === 1 ? '' : 's'));
      if (!bits.length) bits.push('Created repo');

      var portfolioBtn = r.portfolioAnchor
        ? '<a class="gh-repo-pill is-port" href="#' + esc(r.portfolioAnchor) + '" title="Jump to matching project card in portfolio">Portfolio →</a>'
        : '';
      var langHtml = r.language
        ? '<span class="gh-repo-lang"><i style="background:' + esc(r.languageColor || '#94a3b8') + '"></i>' + esc(r.language) + '</span>'
        : '';

      return '<div class="gh-repo-card' + (isSel ? ' active' : '') + '" data-gh-repo="' + esc(r.nameWithOwner) + '" role="button" tabindex="0" title="Click to filter activity timeline to ' + esc(r.nameWithOwner) + '">' +
        '<div class="gh-repo-top">' +
          '<div class="gh-repo-id">' +
            '<span class="gh-repo-owner">' + esc(r.owner) + '/</span>' +
            '<strong class="gh-repo-name">' + esc(r.name) + '</strong>' +
          '</div>' +
          '<div class="gh-repo-links">' +
            portfolioBtn +
            '<a class="gh-repo-pill" href="' + esc(r.url) + '" target="_blank" rel="noopener" aria-label="Open ' + esc(r.nameWithOwner) + ' on GitHub" title="Open repository on GitHub">↗</a>' +
          '</div>' +
        '</div>' +
        '<div class="gh-repo-bar"><i style="width:' + barW + '%"></i></div>' +
        '<div class="gh-repo-foot">' +
          '<span class="gh-repo-stats">' + esc(bits.join(' · ')) + '</span>' +
          langHtml +
        '</div>' +
      '</div>';
    }).join('') + '</div>';
  }

  function renderOverviewSection(period, totals, scopes, repos, ui) {
    if (ui.visibility === 'private') {
      return renderPrivateOverview(period);
    }

    var activeScope = scopes.find(function (s) { return s.id === ui.org; }) || scopes[0];
    var moreBtn = repos.length > 6
      ? '<button type="button" class="gh-link-btn" data-gh-toggle-repos>' +
          (ui.showAllRepos ? 'Show top 6 ▴' : ('Show all ' + repos.length + ' repositories ▾')) +
        '</button>'
      : '';

    return '<div class="gh-ov-grid">' +
      '<div class="gh-ov-card gh-radar-card">' +
        '<div class="gh-ov-head">' +
          '<div>' +
            '<h3 class="gh-ov-title">Activity Overview</h3>' +
            '<p class="gh-ov-sub">Contribution balance across public engineering work</p>' +
          '</div>' +
          '<span class="gh-scope-pill">' + esc(activeScope ? activeScope.label : 'All') + '</span>' +
        '</div>' +
        '<div class="gh-radar-wrap">' + renderRadarSvg(totals) + '</div>' +
        '<div class="gh-radar-legend">' +
          '<span><i class="dot-c"></i>Commits <b>' + (totals.commits || 0).toLocaleString() + '</b></span>' +
          '<span><i class="dot-p"></i>PRs <b>' + (totals.prs || 0).toLocaleString() + '</b></span>' +
          '<span><i class="dot-r"></i>Reviews <b>' + (totals.reviews || 0).toLocaleString() + '</b></span>' +
          '<span><i class="dot-i"></i>Issues <b>' + (totals.issues || 0).toLocaleString() + '</b></span>' +
        '</div>' +
      '</div>' +

      '<div class="gh-ov-card gh-repos-card">' +
        '<div class="gh-ov-head">' +
          '<div>' +
            '<h3 class="gh-ov-title">Contributed Repositories</h3>' +
            '<p class="gh-ov-sub">Click a repo to filter its timeline, or jump directly to GitHub / Portfolio</p>' +
          '</div>' +
          '<span class="gh-scope-pill">' + repos.length + ' public</span>' +
        '</div>' +
        renderContributedRepos(repos, ui) +
        (moreBtn ? '<div class="gh-ov-foot">' + moreBtn + '</div>' : '') +
      '</div>' +
    '</div>';
  }

  P.activityOverview = {
    renderTypeKpiStrip: renderTypeKpiStrip,
    renderOrgDock: renderOrgDock,
    renderOverviewSection: renderOverviewSection
  };
})(window);
