/* Modular Hugging Face Hub Matrix renderer (reads data/hf_live.json).
   Consolidates Models, Datasets, and Collections into collapsed-by-default .card.group accordions
   (matching More work) paired with a GitHub-style top filter bar & interactive KPI tiles.
   Shares 100% of tokens.css variables across thippeswammy.github.io and the HF Static Space.
   Registers itself with Portfolio.sections ('huggingface') and enforces cross-module visibility rules. */
(function (global) {
  'use strict';

  var P = global.Portfolio = global.Portfolio || {};

  var SORT_LABELS = {
    default: 'Default',
    downloads: 'Most downloads',
    likes: 'Most likes',
    updated: 'Recently updated',
    name: 'Name (A–Z)'
  };

  var TYPE_LABELS = {
    model: 'Models',
    dataset: 'Datasets',
    collection: 'Collections'
  };

  var GROUP_META = {
    model: {
      id: 'hf-models',
      title: 'Models',
      singular: 'model',
      plural: 'models',
      desc: 'Pre-trained perception weights and fine-tuned checkpoints ready for inference via Hugging Face Hub.'
    },
    dataset: {
      id: 'hf-datasets',
      title: 'Datasets',
      singular: 'dataset',
      plural: 'datasets',
      desc: 'Annotated driving imagery and multi-sensor robotics benchmarks hosted on Hugging Face.'
    },
    collection: {
      id: 'hf-collections',
      title: 'Collections',
      singular: 'collection',
      plural: 'collections',
      desc: 'Curated Hub bundles grouping related weights, datasets, and live Spaces.'
    }
  };

  var state = {
    type: 'all',
    search: '',
    task: 'all',
    license: 'all',
    sort: 'default',
    openGroups: {}
  };

  var defaultOpenMode = 'collapsed';
  var eventsBound = false;

  function esc(s) { return P.esc ? P.esc(s) : String(s == null ? '' : s); }

  function fmtNum(n) {
    var v = Number(n || 0);
    if (v >= 1000000) return (v / 1000000).toFixed(1) + 'M';
    if (v >= 1000) return (v / 1000).toFixed(1) + 'k';
    return String(v);
  }

  function resolveDefaultOpen(mode) {
    if (mode === true || mode === 'open') return true;
    if (mode === false || mode === 'collapsed') return false;
    return global.innerWidth > 768;
  }

  function uniqueSorted(values) {
    var seen = Object.create(null);
    var out = [];
    values.forEach(function (v) {
      var s = String(v || '').trim();
      if (!s) return;
      var k = s.toLowerCase();
      if (seen[k]) return;
      seen[k] = true;
      out.push(s);
    });
    return out.sort(function (a, b) { return a.toLowerCase().localeCompare(b.toLowerCase()); });
  }

  function toEpoch(iso) {
    if (!iso) return 0;
    var ts = Date.parse(String(iso));
    return isFinite(ts) ? ts : 0;
  }

  function refreshLayout() {
    if (P.state && P.state.lenis && typeof P.state.lenis.resize === 'function') {
      P.state.lenis.resize();
    }
    if (P.HAS_GSAP && global.ScrollTrigger && typeof global.ScrollTrigger.refresh === 'function') {
      global.ScrollTrigger.refresh();
    }
  }

  function setGroupOpenVisual(groupEl, open) {
    if (!groupEl) return;
    groupEl.classList.toggle('open', !!open);
    var head = groupEl.querySelector('.g-head');
    if (head) head.setAttribute('aria-expanded', open ? 'true' : 'false');
    var lbl = groupEl.querySelector('.g-toggle-lbl');
    if (lbl) lbl.textContent = open ? 'Hide' : 'Explore';
  }

  function countLabel(shown, total, meta, filtered) {
    var noun = total === 1 ? meta.singular : meta.plural;
    if (filtered && shown !== total) {
      return shown + ' of ' + total + ' ' + noun;
    }
    return total + ' ' + noun;
  }

  function sortGridItems(gridEl, sortKey) {
    if (!gridEl) return;
    var cards = Array.prototype.slice.call(gridEl.querySelectorAll('.hf-card'));
    if (cards.length < 2) return;
    cards.sort(function (a, b) {
      var ia = Number(a.getAttribute('data-hf-idx') || 0);
      var ib = Number(b.getAttribute('data-hf-idx') || 0);
      if (sortKey === 'downloads') {
        var dd = Number(b.getAttribute('data-hf-downloads') || 0) - Number(a.getAttribute('data-hf-downloads') || 0);
        return dd !== 0 ? dd : (ia - ib);
      }
      if (sortKey === 'likes') {
        var dl = Number(b.getAttribute('data-hf-likes') || 0) - Number(a.getAttribute('data-hf-likes') || 0);
        return dl !== 0 ? dl : (ia - ib);
      }
      if (sortKey === 'updated') {
        var du = Number(b.getAttribute('data-hf-updated') || 0) - Number(a.getAttribute('data-hf-updated') || 0);
        return du !== 0 ? du : (ia - ib);
      }
      if (sortKey === 'name') {
        var na = String(a.getAttribute('data-hf-name') || '').toLowerCase();
        var nb = String(b.getAttribute('data-hf-name') || '').toLowerCase();
        var dn = na.localeCompare(nb);
        return dn !== 0 ? dn : (ia - ib);
      }
      return ia - ib;
    });
    cards.forEach(function (card) { gridEl.appendChild(card); });
  }

  function syncControls(sec) {
    var searchEl = sec.querySelector('[data-hf-search]');
    if (searchEl && searchEl.value !== state.search) searchEl.value = state.search;

    var taskEl = sec.querySelector('[data-hf-task]');
    if (taskEl) {
      var hasTaskOpt = Array.prototype.some.call(taskEl.options, function (o) { return o.value === state.task; });
      if (!hasTaskOpt) state.task = 'all';
      taskEl.value = state.task;
    } else {
      state.task = 'all';
    }

    var licEl = sec.querySelector('[data-hf-license]');
    if (licEl) {
      var hasLicOpt = Array.prototype.some.call(licEl.options, function (o) { return o.value === state.license; });
      if (!hasLicOpt) state.license = 'all';
      licEl.value = state.license;
    } else {
      state.license = 'all';
    }

    var sortEl = sec.querySelector('[data-hf-sort]');
    if (sortEl) sortEl.value = state.sort;

    sec.querySelectorAll('[data-hf-filter]').forEach(function (btn) {
      var active = btn.getAttribute('data-hf-filter') === state.type;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    sec.querySelectorAll('[data-hf-kpi]').forEach(function (btn) {
      var active = btn.getAttribute('data-hf-kpi') === state.type;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  function renderActiveBar(sec, shownTotal, grandTotal, isFiltered) {
    var bar = sec.querySelector('#hf-active-bar');
    if (!bar) return;

    var chips = [];
    if (state.type !== 'all') {
      chips.push('<button type="button" class="hf-filter-chip" data-hf-clear="type">Type: ' + esc(TYPE_LABELS[state.type] || state.type) + ' <span aria-hidden="true">×</span></button>');
    }
    if (state.search.trim()) {
      chips.push('<button type="button" class="hf-filter-chip" data-hf-clear="search">Search: &ldquo;' + esc(state.search.trim()) + '&rdquo; <span aria-hidden="true">×</span></button>');
    }
    if (state.task !== 'all') {
      chips.push('<button type="button" class="hf-filter-chip" data-hf-clear="task">Task: ' + esc(state.task) + ' <span aria-hidden="true">×</span></button>');
    }
    if (state.license !== 'all') {
      chips.push('<button type="button" class="hf-filter-chip" data-hf-clear="license">License: ' + esc(state.license) + ' <span aria-hidden="true">×</span></button>');
    }
    if (state.sort !== 'default') {
      chips.push('<button type="button" class="hf-filter-chip" data-hf-clear="sort">Sort: ' + esc(SORT_LABELS[state.sort] || state.sort) + ' <span aria-hidden="true">×</span></button>');
    }

    if (!chips.length) {
      bar.hidden = true;
      bar.innerHTML = '';
      return;
    }

    var summary = isFiltered
      ? ('Showing ' + shownTotal + ' of ' + grandTotal)
      : (grandTotal + ' artifacts · ' + (SORT_LABELS[state.sort] || state.sort));

    bar.hidden = false;
    bar.innerHTML =
      '<span class="hf-active-summary">' + esc(summary) + '</span>' +
      '<div class="hf-active-chips">' + chips.join('') + '</div>' +
      '<button type="button" class="hf-clear-all" data-hf-clear="all">Clear all</button>';
  }

  function applyFilters(opts) {
    opts = opts || {};
    var sec = document.getElementById('huggingface');
    if (!sec) return;

    syncControls(sec);

    var q = state.search.trim().toLowerCase();
    var hasSearch = q.length > 0;
    var hasTask = state.task !== 'all';
    var hasLicense = state.license !== 'all';
    var hasFacet = hasSearch || hasTask || hasLicense;
    var isFiltered = hasFacet || state.type !== 'all';
    var taskTok = '|' + state.task.toLowerCase() + '|';
    var licTok = '|' + state.license.toLowerCase() + '|';
    var baseOpen = resolveDefaultOpen(defaultOpenMode);

    var groups = Array.prototype.slice.call(sec.querySelectorAll('.hf-group[data-hf-group]'));
    var grandTotal = 0;
    var shownTotal = 0;

    groups.forEach(function (groupEl) {
      var kind = groupEl.getAttribute('data-hf-group');
      var meta = GROUP_META[kind];
      var gridEl = groupEl.querySelector('#hf-grid-' + kind);
      var itemSel = kind === 'collection' ? '.hf-col-card' : '.hf-card';
      var items = gridEl ? Array.prototype.slice.call(gridEl.querySelectorAll(itemSel)) : [];
      var groupTotal = items.length;
      grandTotal += groupTotal;

      if (kind !== 'collection') {
        sortGridItems(gridEl, state.sort);
      }

      var typeAllowed = (state.type === 'all' || state.type === kind);
      var matched = 0;

      items.forEach(function (itemEl) {
        var ok = typeAllowed;
        if (ok && hasSearch) {
          var haystack = itemEl.getAttribute('data-hf-search-text') || '';
          ok = haystack.indexOf(q) !== -1;
        }
        if (ok && hasTask) {
          if (kind === 'collection') {
            var tasks = itemEl.getAttribute('data-hf-tasks') || '';
            ok = tasks.indexOf(taskTok) !== -1;
          } else {
            ok = (itemEl.getAttribute('data-hf-task') || '').toLowerCase() === state.task.toLowerCase();
          }
        }
        if (ok && hasLicense) {
          if (kind === 'collection') {
            var lics = itemEl.getAttribute('data-hf-licenses') || '';
            ok = lics.indexOf(licTok) !== -1;
          } else {
            ok = (itemEl.getAttribute('data-hf-license') || '').toLowerCase() === state.license.toLowerCase();
          }
        }
        itemEl.hidden = !ok;
        itemEl.style.display = ok ? '' : 'none';
        if (ok) matched += 1;
      });

      shownTotal += matched;
      if (gridEl) gridEl.setAttribute('data-count', String(matched));

      var countEl = groupEl.querySelector('.g-count');
      if (countEl && meta) {
        countEl.textContent = countLabel(matched, groupTotal, meta, hasFacet);
      }

      var showGroup = typeAllowed && (!hasFacet || matched > 0);
      groupEl.hidden = !showGroup;
      groupEl.style.display = showGroup ? '' : 'none';

      if (showGroup) {
        if (state.type === kind || hasFacet) {
          setGroupOpenVisual(groupEl, true);
        } else if (opts.preserveManualOpen && Object.prototype.hasOwnProperty.call(state.openGroups, kind)) {
          setGroupOpenVisual(groupEl, !!state.openGroups[kind]);
        } else {
          setGroupOpenVisual(groupEl, baseOpen);
        }
      }
    });

    var emptyEl = sec.querySelector('#hf-empty');
    if (emptyEl) {
      var noMatches = isFiltered && shownTotal === 0;
      emptyEl.hidden = !noMatches;
      emptyEl.style.display = noMatches ? '' : 'none';
    }

    renderActiveBar(sec, shownTotal, grandTotal, isFiltered);
    refreshLayout();
  }

  function resetAllFilters() {
    state.type = 'all';
    state.search = '';
    state.task = 'all';
    state.license = 'all';
    state.sort = 'default';
    state.openGroups = {};
    applyFilters({ preserveManualOpen: false });
  }

  function onGroupToggle(groupEl, isOpen) {
    if (!groupEl) return;
    var kind = groupEl.getAttribute('data-hf-group');
    if (kind) state.openGroups[kind] = !!isOpen;
  }

  function bindEvents() {
    if (eventsBound) return;
    eventsBound = true;

    document.addEventListener('click', function (e) {
      var tab = e.target.closest('[data-hf-filter]');
      if (tab) {
        e.preventDefault();
        var nextType = tab.getAttribute('data-hf-filter') || 'all';
        state.type = nextType;
        if (nextType === 'all') state.openGroups = {};
        applyFilters({ preserveManualOpen: false });
        return;
      }

      var kpi = e.target.closest('[data-hf-kpi]');
      if (kpi) {
        e.preventDefault();
        var kType = kpi.getAttribute('data-hf-kpi') || 'all';
        state.type = (state.type === kType) ? 'all' : kType;
        if (state.type === 'all') state.openGroups = {};
        applyFilters({ preserveManualOpen: false });
        return;
      }

      var clr = e.target.closest('[data-hf-clear]');
      if (clr) {
        e.preventDefault();
        var what = clr.getAttribute('data-hf-clear');
        if (what === 'all') {
          resetAllFilters();
          return;
        }
        if (what === 'type') state.type = 'all';
        if (what === 'search') state.search = '';
        if (what === 'task') state.task = 'all';
        if (what === 'license') state.license = 'all';
        if (what === 'sort') state.sort = 'default';
        if (state.type === 'all' && !state.search.trim() && state.task === 'all' && state.license === 'all') {
          state.openGroups = {};
        }
        applyFilters({ preserveManualOpen: true });
        return;
      }
    });

    document.addEventListener('input', function (e) {
      var inp = e.target.closest && e.target.closest('[data-hf-search]');
      if (!inp) return;
      state.search = inp.value || '';
      applyFilters({ preserveManualOpen: true });
    });

    document.addEventListener('change', function (e) {
      var tSel = e.target.closest && e.target.closest('[data-hf-task]');
      if (tSel) {
        state.task = tSel.value || 'all';
        applyFilters({ preserveManualOpen: true });
        return;
      }
      var lSel = e.target.closest && e.target.closest('[data-hf-license]');
      if (lSel) {
        state.license = lSel.value || 'all';
        applyFilters({ preserveManualOpen: true });
        return;
      }
      var sSel = e.target.closest && e.target.closest('[data-hf-sort]');
      if (sSel) {
        state.sort = sSel.value || 'default';
        applyFilters({ preserveManualOpen: true });
      }
    });
  }

  function renderRepoCard(r, idx, visCheck) {
    var kindLbl = r.kind === 'dataset' ? 'Dataset' : 'Model';
    var pills = [];
    if (r.pipelineTag) pills.push(r.pipelineTag);
    if (r.license) pills.push(r.license);
    if (r.downloads > 0) pills.push('↓ ' + fmtNum(r.downloads));
    if (r.likes > 0) pills.push('♥ ' + fmtNum(r.likes));

    var searchText = [
      r.id || '',
      r.summary || '',
      r.pipelineTag || '',
      r.license || '',
      (r.tags || []).join(' ')
    ].join(' ').toLowerCase();

    var h = '<article class="hf-card"' +
      ' data-hf-kind="' + esc(r.kind) + '"' +
      ' data-hf-idx="' + esc(idx) + '"' +
      ' data-hf-name="' + esc(r.id || '') + '"' +
      ' data-hf-task="' + esc(r.pipelineTag || '') + '"' +
      ' data-hf-license="' + esc(r.license || '') + '"' +
      ' data-hf-downloads="' + esc(Number(r.downloads || 0)) + '"' +
      ' data-hf-likes="' + esc(Number(r.likes || 0)) + '"' +
      ' data-hf-updated="' + esc(toEpoch(r.lastModified)) + '"' +
      ' data-hf-search-text="' + esc(searchText) + '">';
    h += '<div class="hf-card-top">';
    h += '<span class="badge ' + (r.kind === 'dataset' ? 'paper' : 'public') + '">' + esc(kindLbl) + '</span>';
    h += '<div class="rc-pills">' + pills.map(function (pl) { return '<span class="rc-pill">' + esc(pl) + '</span>'; }).join('') + '</div>';
    h += '</div>';
    h += '<h3 class="hf-card-title"><a href="' + esc(r.url) + '" target="_blank" rel="noopener">' + esc(r.id) + '</a></h3>';
    h += '<p class="hf-card-desc">' + esc(r.summary || '') + '</p>';
    if (r.tags && r.tags.length) {
      h += '<div class="tags">' + r.tags.slice(0, 5).map(function (tg) { return '<span class="tag">' + esc(tg) + '</span>'; }).join('') + '</div>';
    }
    if (r.snippet) {
      h += '<div class="hf-snip"><code>' + esc(r.snippet) + '</code>';
      h += '<button type="button" class="hf-copy-btn" data-copy-text="' + esc(r.snippet) + '" title="Copy command">Copy</button></div>';
    }
    h += '<div class="hf-card-actions">';
    h += P.renderActionLink('Open on Hugging Face', r.url, 'rc-btn');
    if (r.portfolioAnchor && visCheck(r.portfolioAnchor)) {
      h += P.renderActionLink('Project Details', r.portfolioAnchor, 'rc-btn');
    }
    h += '</div></article>';
    return h;
  }

  function renderCollectionCard(col, idx, repoById) {
    var tasks = [];
    var lics = [];
    var itemIds = [];
    (col.items || []).forEach(function (it) {
      if (it.id) itemIds.push(it.id);
      var linked = it.id ? repoById[it.id] : null;
      if (linked) {
        if (linked.pipelineTag) tasks.push(String(linked.pipelineTag).toLowerCase());
        if (linked.license) lics.push(String(linked.license).toLowerCase());
      }
    });
    var tasksToken = tasks.length ? ('|' + uniqueSorted(tasks).join('|') + '|') : '';
    var licsToken = lics.length ? ('|' + uniqueSorted(lics).join('|') + '|') : '';
    var searchText = [
      col.title || '',
      col.description || '',
      col.slug || '',
      itemIds.join(' ')
    ].join(' ').toLowerCase();

    var h = '<div class="hf-col-card"' +
      ' data-hf-kind="collection"' +
      ' data-hf-idx="' + esc(idx) + '"' +
      ' data-hf-name="' + esc(col.title || '') + '"' +
      ' data-hf-tasks="' + esc(tasksToken) + '"' +
      ' data-hf-licenses="' + esc(licsToken) + '"' +
      ' data-hf-search-text="' + esc(searchText) + '">';
    h += '<div class="hf-col-head"><div><span class="hf-col-kicker">COLLECTION</span><h4><a href="' + esc(col.url) + '" target="_blank" rel="noopener">' + esc(col.title) + ' ↗</a></h4></div>';
    h += '<span class="rc-pill">' + (col.items ? col.items.length : 0) + ' items</span></div>';
    if (col.description) h += '<p class="hf-col-desc">' + esc(col.description) + '</p>';
    if (col.items && col.items.length) {
      h += '<div class="hf-col-items">' + col.items.map(function (it) {
        return '<a class="g-prev-chip hf-col-chip" href="' + esc(it.url) + '" target="_blank" rel="noopener">' + esc(it.type) + ' · ' + esc(it.id) + '</a>';
      }).join('') + '</div>';
    }
    h += '</div>';
    return h;
  }

  function renderGroupDrawer(kind, previewChips, innerHtml, total, open) {
    var meta = GROUP_META[kind];
    var chev = (P.ICON && P.ICON.chev) ? P.ICON.chev : '▾';
    var h = '<div class="card group hf-group reveal' + (open ? ' open' : '') + '" id="' + esc(meta.id) + '" data-hf-group="' + esc(kind) + '">';
    h += '<button type="button" class="g-head" aria-expanded="' + (open ? 'true' : 'false') + '">';
    h += '<div class="g-info"><div class="g-title">' + esc(meta.title) + '</div><div class="g-desc">' + esc(meta.desc) + '</div>';
    if (previewChips.length) {
      h += '<div class="g-preview">' + previewChips.map(function (nm) {
        return '<span class="g-prev-chip">' + esc(nm) + '</span>';
      }).join('') + '</div>';
    }
    h += '</div>';
    h += '<div class="g-meta"><span class="g-count">' + esc(countLabel(total, total, meta, false)) + '</span>';
    h += '<span class="g-toggle-pill"><span class="g-toggle-lbl">' + (open ? 'Hide' : 'Explore') + '</span><span class="chev">' + chev + '</span></span></div></button>';
    h += '<div class="g-body"><div class="g-inner"><div class="hf-group-body">' + innerHtml + '</div></div></div></div>';
    return h;
  }

  function renderSection(hf, partHeadFn, sectionNum, prof, opts) {
    opts = opts || {};
    if (!hf || !hf.repos || !hf.repos.length) return '';

    bindEvents();

    defaultOpenMode = typeof opts.defaultGroupOpen !== 'undefined' ? opts.defaultGroupOpen : 'collapsed';
    var initialOpen = resolveDefaultOpen(defaultOpenMode);

    var visCheck = function (anchor) {
      if (!anchor) return false;
      if (P.visibility && P.visibility.isAnchorVisible) {
        return P.visibility.isAnchorVisible(anchor, opts.visibleAnchors);
      }
      return true;
    };

    var rawRepos = hf.repos || [];
    var hiddenRepoIds = Object.create(null);
    var repos = rawRepos.filter(function (r) {
      if (opts.hideHiddenProjectRepos && r.portfolioAnchor && !visCheck(r.portfolioAnchor)) {
        if (r.id) hiddenRepoIds[r.id] = true;
        return false;
      }
      return true;
    });
    if (!repos.length) return '';

    var repoById = Object.create(null);
    repos.forEach(function (r) {
      if (r.id) repoById[r.id] = r;
    });

    var rawCols = hf.collections || [];
    var cols = rawCols.map(function (col) {
      if (!opts.hideHiddenProjectRepos) return col;
      var filteredItems = (col.items || []).filter(function (it) { return !hiddenRepoIds[it.id]; });
      return Object.assign({}, col, { items: filteredItems });
    }).filter(function (col) { return (col.items || []).length > 0; });

    var models = repos.filter(function (r) { return r.kind !== 'dataset'; });
    var datasets = repos.filter(function (r) { return r.kind === 'dataset'; });
    var grandTotal = repos.length + cols.length;
    var totalDownloads = repos.reduce(function (sum, r) { return sum + Number(r.downloads || 0); }, 0);
    var totalLikes = repos.reduce(function (sum, r) { return sum + Number(r.likes || 0); }, 0);
    var profileUrl = (prof && prof.huggingface) || ('https://huggingface.co/' + (hf.username || 'Thippeswammy'));
    var siteUrl = opts.siteUrl || 'https://thippeswammy.github.io/';
    var showSpaceBtn = opts.showSpaceButton !== false && !!hf.spaceUrl;
    var showGhPagesBtn = opts.showGitHubPagesButton === true;

    var tasks = uniqueSorted(repos.map(function (r) { return r.pipelineTag; }));
    var licenses = uniqueSorted(repos.map(function (r) { return r.license; }));

    var jumps = [];
    if (models.length) jumps.push({ id: GROUP_META.model.id, label: 'Models (' + models.length + ')' });
    if (datasets.length) jumps.push({ id: GROUP_META.dataset.id, label: 'Datasets (' + datasets.length + ')' });
    if (cols.length) jumps.push({ id: GROUP_META.collection.id, label: 'Collections (' + cols.length + ')' });

    var kicker = opts.kicker || 'Open Hub';
    var title = opts.title || 'Hugging Face Hub';
    var intro = opts.intro || 'Open-source perception weights, multi-sensor autonomous driving datasets, and curated Hub collections synced directly via the Hugging Face API.';

    var h = '<section class="part" id="huggingface">';
    h += partHeadFn(sectionNum, kicker, title, 'huggingface', intro, jumps);

    // Unified summary KPI strip (Open Models / Datasets / Collections act as interactive category toggles)
    h += '<div class="card hf-summary reveal">';
    h += '<div class="hf-sum-left">';
    h += '<div class="hf-sum-kicker">' + (P.ICON ? P.ICON.huggingface : '') + '<span>huggingface.co/' + esc(hf.username || 'Thippeswammy') + '</span></div>';
    h += '<div class="hf-sum-kpis">';
    if (models.length) {
      h += '<button type="button" class="metric hf-kpi-btn" data-hf-kpi="model" aria-pressed="false"><b>' + esc(models.length) + '</b><span>Open Models</span></button>';
    } else {
      h += '<div class="metric"><b>0</b><span>Open Models</span></div>';
    }
    if (datasets.length) {
      h += '<button type="button" class="metric hf-kpi-btn" data-hf-kpi="dataset" aria-pressed="false"><b>' + esc(datasets.length) + '</b><span>Datasets</span></button>';
    } else {
      h += '<div class="metric"><b>0</b><span>Datasets</span></div>';
    }
    if (cols.length) {
      h += '<button type="button" class="metric hf-kpi-btn" data-hf-kpi="collection" aria-pressed="false"><b>' + esc(cols.length) + '</b><span>Collections</span></button>';
    } else {
      h += '<div class="metric"><b>0</b><span>Collections</span></div>';
    }
    h += '<div class="metric"><b>' + esc(fmtNum(totalDownloads)) + '</b><span>30d Downloads</span></div>';
    h += '<div class="metric"><b>' + esc(fmtNum(totalLikes)) + '</b><span>Hub Likes</span></div>';
    h += '</div></div>';
    h += '<div class="hf-sum-actions">';
    h += '<a class="btn primary" href="' + esc(profileUrl) + '" target="_blank" rel="noopener">' + (P.ICON ? P.ICON.huggingface : '') + 'Open HF Profile ↗</a>';
    if (showSpaceBtn) {
      h += '<a class="btn" href="' + esc(hf.spaceUrl) + '" target="_blank" rel="noopener">Portfolio Space ↗</a>';
    }
    if (showGhPagesBtn) {
      h += '<a class="btn" href="' + esc(siteUrl) + '" target="_blank" rel="noopener">Full Site (GitHub Pages) ↗</a>';
    }
    h += '</div></div>';

    // GitHub-style Top Filter Bar
    h += '<div class="hf-filter-bar reveal" id="hf-matrix">';
    h += '<div class="hf-filter-row">';
    h += '<div class="hf-type-seg" role="tablist" aria-label="Filter Hugging Face artifacts">';
    h += '<button type="button" class="hf-tab active" data-hf-filter="all" aria-selected="true">All (' + grandTotal + ')</button>';
    if (models.length) {
      h += '<button type="button" class="hf-tab" data-hf-filter="model" aria-selected="false">Models (' + models.length + ')</button>';
    }
    if (datasets.length) {
      h += '<button type="button" class="hf-tab" data-hf-filter="dataset" aria-selected="false">Datasets (' + datasets.length + ')</button>';
    }
    if (cols.length) {
      h += '<button type="button" class="hf-tab" data-hf-filter="collection" aria-selected="false">Collections (' + cols.length + ')</button>';
    }
    h += '</div>';

    h += '<div class="hf-filter-inputs">';
    h += '<input type="search" class="hf-search-input" data-hf-search placeholder="Filter models, datasets, tags…" aria-label="Filter Hugging Face models, datasets, and collections">';
    if (tasks.length) {
      h += '<select class="hf-select" data-hf-task aria-label="Filter by task"><option value="all">All tasks</option>';
      tasks.forEach(function (t) { h += '<option value="' + esc(t) + '">' + esc(t) + '</option>'; });
      h += '</select>';
    }
    if (licenses.length) {
      h += '<select class="hf-select" data-hf-license aria-label="Filter by license"><option value="all">All licenses</option>';
      licenses.forEach(function (lic) { h += '<option value="' + esc(lic) + '">' + esc(lic) + '</option>'; });
      h += '</select>';
    }
    h += '<select class="hf-select" data-hf-sort aria-label="Sort Hugging Face artifacts">';
    h += '<option value="default">Sort: Default</option>';
    h += '<option value="downloads">Most downloads</option>';
    h += '<option value="likes">Most likes</option>';
    h += '<option value="updated">Recently updated</option>';
    h += '<option value="name">Name (A–Z)</option>';
    h += '</select>';
    h += '</div></div>';
    h += '<div class="hf-active-bar" id="hf-active-bar" hidden></div>';
    h += '</div>';

    // Consolidated collapsible category drawers (collapsed by default like More work)
    h += '<div class="groups hf-groups" id="hf-groups">';
    if (models.length) {
      var modelGrid = '<div class="hf-grid" id="hf-grid-model" data-count="' + models.length + '">' +
        models.map(function (r, i) { return renderRepoCard(r, i, visCheck); }).join('') +
        '</div>';
      h += renderGroupDrawer('model', models.map(function (r) { return r.id; }), modelGrid, models.length, initialOpen);
    }
    if (datasets.length) {
      var dsGrid = '<div class="hf-grid" id="hf-grid-dataset" data-count="' + datasets.length + '">' +
        datasets.map(function (r, i) { return renderRepoCard(r, i, visCheck); }).join('') +
        '</div>';
      h += renderGroupDrawer('dataset', datasets.map(function (r) { return r.id; }), dsGrid, datasets.length, initialOpen);
    }
    if (cols.length) {
      var colGrid = '<div class="hf-cols" id="hf-grid-collection" data-count="' + cols.length + '">' +
        cols.map(function (col, i) { return renderCollectionCard(col, i, repoById); }).join('') +
        '</div>';
      h += renderGroupDrawer('collection', cols.map(function (c) { return c.title; }), colGrid, cols.length, initialOpen);
    }
    h += '<div class="hf-empty" id="hf-empty" hidden><p>No Hugging Face artifacts match the current filters.</p><button type="button" class="hf-tab" data-hf-clear="all">Reset filters</button></div>';
    h += '</div>';

    h += '</section>';
    return h;
  }

  P.hfHub = {
    state: state,
    renderSection: renderSection,
    applyFilters: applyFilters,
    onGroupToggle: onGroupToggle,
    resetAllFilters: resetAllFilters
  };

  if (P.sections && P.sections.register) {
    P.sections.register('huggingface', {
      render: function (ctx) {
        var hf = P.state && P.state.hfData;
        if (!hf || !hf.repos || !hf.repos.length) return null;
        var hfProfile = (ctx.profile && ctx.profile.huggingface) || {};
        var hideHidden = ctx.section.hideHiddenProjectRepos !== false;
        var defaultOpen = typeof ctx.section.defaultGroupOpen !== 'undefined' ? ctx.section.defaultGroupOpen : 'collapsed';
        var html = renderSection(hf, P.cards.partHead, ctx.num, ctx.data && ctx.data.profile, {
          kicker: ctx.section.kicker,
          title: ctx.section.title,
          intro: ctx.section.intro,
          defaultGroupOpen: defaultOpen,
          hideHiddenProjectRepos: hideHidden,
          showSpaceButton: hfProfile.showSpaceButton !== false,
          showGitHubPagesButton: !!hfProfile.showGitHubPagesButton,
          siteUrl: ctx.data && ctx.data.site,
          visibleAnchors: ctx.visibleAnchors
        });
        if (!html) return null;
        var hiddenIds = Object.create(null);
        var visibleRepos = hf.repos.filter(function (r) {
          if (hideHidden && r.portfolioAnchor && !P.visibility.isAnchorVisible(r.portfolioAnchor, ctx.visibleAnchors)) {
            if (r.id) hiddenIds[r.id] = true;
            return false;
          }
          return true;
        });
        var visibleModels = visibleRepos.filter(function (r) { return r.kind !== 'dataset'; });
        var visibleDatasets = visibleRepos.filter(function (r) { return r.kind === 'dataset'; });
        var visibleCols = (hf.collections || []).filter(function (col) {
          if (!hideHidden) return true;
          return (col.items || []).some(function (it) { return !hiddenIds[it.id]; });
        });
        var hfKids = [];
        if (visibleModels.length) hfKids.push({ id: GROUP_META.model.id, label: 'Models (' + visibleModels.length + ')' });
        if (visibleDatasets.length) hfKids.push({ id: GROUP_META.dataset.id, label: 'Datasets (' + visibleDatasets.length + ')' });
        if (visibleCols.length) hfKids.push({ id: GROUP_META.collection.id, label: 'Collections (' + visibleCols.length + ')' });
        return {
          html: html,
          children: hfKids
        };
      }
    });
  }
})(window);
