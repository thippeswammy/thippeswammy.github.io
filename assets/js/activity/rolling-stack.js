/* Modular Rolling Contribution Stack: chronological monthly timeline with anonymous private blocks & load-more pagination. */
(function (global) {
  'use strict';

  var P = global.Portfolio = global.Portfolio || {};
  var esc = P.esc;

  var TYPE_TABS = [
    { id: 'all', label: 'All' },
    { id: 'commits', label: 'Commits' },
    { id: 'pr', label: 'PRs' },
    { id: 'review', label: 'Reviews' },
    { id: 'issue', label: 'Issues' },
    { id: 'repo', label: 'Repos' }
  ];

  var BADGE_LABEL = {
    commits: 'Commits',
    pr: 'Pull Request',
    review: 'Code Review',
    issue: 'Issue',
    repo: 'New Repo',
    private: 'Private'
  };

  function renderStatePill(st) {
    if (!st) return '';
    var up = String(st).toUpperCase();
    var cls = 'gh-st-pill';
    var txt = up.replace(/_/g, ' ');
    if (up === 'MERGED' || up === 'APPROVED') cls += ' is-ok';
    else if (up === 'OPEN') cls += ' is-open';
    else if (up === 'CHANGES_REQUESTED') { cls += ' is-warn'; txt = 'CHANGES REQ'; }
    else cls += ' is-muted';
    return '<span class="' + cls + '">' + esc(txt) + '</span>';
  }

  function renderCommitBreakdown(ev, expanded) {
    if (!ev.breakdown || !ev.breakdown.length) return '';
    var maxC = 1;
    ev.breakdown.forEach(function (b) { if (b.count > maxC) maxC = b.count; });
    var btnLbl = expanded
      ? ('Hide ' + ev.breakdown.length + ' repo breakdown ▴')
      : ('Inspect ' + ev.breakdown.length + ' ' + (ev.breakdown.length === 1 ? 'repository' : 'repositories') + ' ▾');
    var rows = ev.breakdown.map(function (b) {
      var pct = Math.max(8, Math.round((b.count / maxC) * 100));
      var portLink = b.portfolioAnchor
        ? '<a class="gh-brk-port" href="#' + esc(b.portfolioAnchor) + '" title="Jump to project in portfolio">Portfolio</a>'
        : '';
      return '<div class="gh-brk-row">' +
        '<a class="gh-brk-repo" href="' + esc(b.url) + '" target="_blank" rel="noopener">' + esc(b.repo) + '</a>' +
        '<span class="gh-brk-track"><i style="width:' + pct + '%"></i></span>' +
        '<span class="gh-brk-cnt">' + b.count.toLocaleString() + '</span>' +
        portLink +
      '</div>';
    }).join('');
    return '<div class="gh-brk-wrap">' +
      '<button type="button" class="gh-link-btn" data-gh-toggle-commits="' + esc(ev.id) + '" aria-expanded="' + (!!expanded) + '">' + esc(btnLbl) + '</button>' +
      '<div class="gh-brk-list' + (expanded ? ' open' : '') + '">' + rows + '</div>' +
    '</div>';
  }

  function renderEventCard(ev, ui) {
    var tCls = 'is-' + (ev.type || 'commits');
    var badge = BADGE_LABEL[ev.type] || 'Activity';

    if (ev.type === 'private') {
      var dayTxt = (ev.activeDays || 1) + ' active ' + ((ev.activeDays || 1) === 1 ? 'day' : 'days');
      return '<article class="gh-tl-card is-private">' +
        '<span class="gh-tl-dot" aria-hidden="true"></span>' +
        '<div class="gh-tl-top">' +
          '<div class="gh-tl-meta">' +
            '<span class="gh-tl-badge is-priv">' + esc(badge) + '</span>' +
            '<span class="gh-tl-repo">Private repositories · ' + esc(dayTxt) + '</span>' +
          '</div>' +
          '<span class="gh-tl-date">' + esc(ev.dateLabel || ev.monthLabel) + '</span>' +
        '</div>' +
        '<div class="gh-tl-title">' + esc(ev.title) + '</div>' +
        '<div class="gh-tl-foot">' +
          '<span class="gh-priv-r">Repository names &amp; details intentionally hidden</span>' +
          (ui.visibility !== 'private'
            ? '<button type="button" class="gh-mini-btn" data-gh-vis="private">Private days view</button>'
            : '') +
        '</div>' +
      '</article>';
    }

    var ref = ev.repo + (ev.number ? (' #' + ev.number) : '');
    var diffHtml = (typeof ev.additions === 'number' && (ev.additions > 0 || ev.deletions > 0))
      ? '<span class="gh-diff"><i class="add">+' + ev.additions.toLocaleString() + '</i> <i class="del">-' + (ev.deletions || 0).toLocaleString() + '</i></span>'
      : '';
    var langHtml = ev.language
      ? '<span class="gh-repo-lang"><i style="background:' + esc(ev.languageColor || '#94a3b8') + '"></i>' + esc(ev.language) + '</span>'
      : '';
    var portBtn = ev.portfolioAnchor
      ? '<a class="gh-mini-btn is-port" href="#' + esc(ev.portfolioAnchor) + '">View in Portfolio →</a>'
      : '';
    var ghBtn = ev.url
      ? '<a class="gh-mini-btn" href="' + esc(ev.url) + '" target="_blank" rel="noopener">Open on GitHub ↗</a>'
      : '';

    return '<article class="gh-tl-card ' + tCls + '">' +
      '<span class="gh-tl-dot" aria-hidden="true"></span>' +
      '<div class="gh-tl-top">' +
        '<div class="gh-tl-meta">' +
          '<span class="gh-tl-badge">' + esc(badge) + '</span>' +
          '<span class="gh-tl-repo">' + esc(ref) + '</span>' +
          renderStatePill(ev.state) +
        '</div>' +
        '<span class="gh-tl-date">' + esc(ev.dateLabel || ev.date) + '</span>' +
      '</div>' +
      '<div class="gh-tl-title">' + esc(ev.title) + '</div>' +
      '<div class="gh-tl-foot">' +
        '<div class="gh-tl-stats">' + diffHtml + langHtml + '</div>' +
        '<div class="gh-tl-actions">' + portBtn + ghBtn + '</div>' +
      '</div>' +
      (ev.type === 'commits' ? renderCommitBreakdown(ev, !!ui.expandedCommits[ev.id]) : '') +
    '</article>';
  }

  function renderRollingStack(events, totals, ui) {
    var shown = events.slice(0, ui.visibleCount);
    var remaining = Math.max(0, events.length - shown.length);
    var isPriv = ui.visibility === 'private';

    var tabsHtml = isPriv
      ? ''
      : '<div class="gh-st-tabs" data-lenis-prevent>' + TYPE_TABS.map(function (t) {
          var act = ui.type === t.id;
          return '<button type="button" class="gh-st-tab' + (act ? ' active' : '') + '" data-gh-type="' + t.id + '" aria-pressed="' + act + '">' + t.label + '</button>';
        }).join('') + '</div>';

    var activeFilters = [];
    if (ui.repoFilter) {
      activeFilters.push('<button type="button" class="gh-filter-chip" data-gh-clear="repo">Repo: ' + esc(ui.repoFilter) + ' ×</button>');
    }
    if (ui.monthFilter) {
      activeFilters.push('<button type="button" class="gh-filter-chip" data-gh-clear="month">Month: ' + esc(ui.monthFilter) + ' ×</button>');
    }
    if (ui.search) {
      activeFilters.push('<button type="button" class="gh-filter-chip" data-gh-clear="search">Search: "' + esc(ui.search) + '" ×</button>');
    }
    var filterBar = activeFilters.length
      ? '<div class="gh-active-filters"><span>Active filters:</span>' + activeFilters.join('') + '</div>'
      : '';

    var groups = [];
    var groupMap = {};
    shown.forEach(function (ev) {
      var mk = ev.month || 'other';
      if (!groupMap[mk]) {
        groupMap[mk] = { month: mk, label: ev.monthLabel || mk, items: [] };
        groups.push(groupMap[mk]);
      }
      groupMap[mk].items.push(ev);
    });

    var bodyHtml = '';
    if (!groups.length) {
      bodyHtml = '<div class="gh-empty">No contribution milestones match the active filters.</div>';
    } else {
      bodyHtml = groups.map(function (g) {
        return '<div class="gh-tl-group">' +
          '<div class="gh-tl-mhead">' +
            '<span class="gh-tl-mlbl">' + esc(g.label) + '</span>' +
            '<i class="gh-tl-mline"></i>' +
            '<span class="gh-tl-mcnt">' + g.items.length + ' ' + (g.items.length === 1 ? 'item' : 'items') + '</span>' +
          '</div>' +
          '<div class="gh-tl-rail">' +
            g.items.map(function (ev) { return renderEventCard(ev, ui); }).join('') +
          '</div>' +
        '</div>';
      }).join('');
    }

    var loadStep = Math.min(ui.pageStep, remaining);
    var footHtml =
      '<div class="gh-stack-foot">' +
        '<span class="gh-stack-prog">' +
          (remaining > 0
            ? ('Showing ' + shown.length + ' of ' + events.length + ' milestones · ' + remaining + ' more available')
            : ('All ' + events.length + ' matching milestones loaded')) +
        '</span>' +
        '<div class="gh-stack-btns">' +
          (remaining > 0
            ? '<button type="button" class="gh-more-btn" data-gh-more="' + ui.pageStep + '">Show more activity (+' + loadStep + ' more)</button>'
            : '') +
          (remaining > ui.pageStep
            ? '<button type="button" class="gh-mini-btn" data-gh-more="all">Load all (' + events.length + ')</button>'
            : '') +
          (ui.visibleCount > ui.pageStep && events.length > ui.pageStep
            ? '<button type="button" class="gh-mini-btn" data-gh-collapse-stack>Collapse</button>'
            : '') +
        '</div>' +
      '</div>';

    return '<div class="gh-stack-panel">' +
      '<div class="gh-stack-head">' +
        '<div class="gh-stack-hcopy">' +
          '<div class="gh-stack-htop">' +
            '<h3 class="gh-ov-title">' + (isPriv ? 'Private Monthly Activity' : 'Contribution Activity Timeline') + '</h3>' +
            '<span class="gh-scope-pill">' + shown.length + ' / ' + events.length + '</span>' +
          '</div>' +
          '<p class="gh-ov-sub">' + (isPriv
            ? 'Anonymous monthly totals & active days in private repositories (zero repo names exposed)'
            : 'Chronological activity grouped by month — commits, PRs, code reviews, issues & anonymous private totals') + '</p>' +
        '</div>' +
        '<div class="gh-stack-ctrls">' +
          tabsHtml +
          '<input type="search" class="gh-stack-search" data-gh-search value="' + esc(ui.search) + '" placeholder="' + (isPriv ? 'Filter month…' : 'Filter repo, org, PR…') + '" aria-label="Filter contribution activity">' +
        '</div>' +
      '</div>' +
      filterBar +
      '<div class="gh-tl-wrap">' + bodyHtml + '</div>' +
      footHtml +
    '</div>';
  }

  P.activityStack = {
    render: renderRollingStack
  };
})(window);
