/* Modular Hugging Face Hub Matrix renderer (reads data/hf_live.json).
   Shares 100% of tokens.css variables & theme presets across thippeswammy.github.io
   and the mirrored Hugging Face Static Space (Thippeswammy/portfolio).
   Registers itself with Portfolio.sections ('huggingface') and enforces cross-module visibility rules. */
(function (global) {
  'use strict';

  var P = global.Portfolio = global.Portfolio || {};

  function esc(s) { return P.esc ? P.esc(s) : String(s == null ? '' : s); }

  function fmtNum(n) {
    var v = Number(n || 0);
    if (v >= 1000000) return (v / 1000000).toFixed(1) + 'M';
    if (v >= 1000) return (v / 1000).toFixed(1) + 'k';
    return String(v);
  }

  function renderSection(hf, partHeadFn, sectionNum, prof, opts) {
    opts = opts || {};
    if (!hf || !hf.repos || !hf.repos.length) return '';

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

    var rawCols = hf.collections || [];
    var cols = rawCols.map(function (col) {
      if (!opts.hideHiddenProjectRepos) return col;
      var filteredItems = (col.items || []).filter(function (it) { return !hiddenRepoIds[it.id]; });
      return Object.assign({}, col, { items: filteredItems });
    }).filter(function (col) { return (col.items || []).length > 0; });

    var modelCnt = repos.filter(function (r) { return r.kind !== 'dataset'; }).length;
    var dsCnt = repos.filter(function (r) { return r.kind === 'dataset'; }).length;
    var totalDownloads = repos.reduce(function (sum, r) { return sum + Number(r.downloads || 0); }, 0);
    var totalLikes = repos.reduce(function (sum, r) { return sum + Number(r.likes || 0); }, 0);
    var profileUrl = (prof && prof.huggingface) || ('https://huggingface.co/' + (hf.username || 'Thippeswammy'));
    var siteUrl = opts.siteUrl || 'https://thippeswammy.github.io/';
    var showSpaceBtn = opts.showSpaceButton !== false && !!hf.spaceUrl;
    var showGhPagesBtn = opts.showGitHubPagesButton === true;

    var jumps = [
      { id: 'hf-matrix', label: 'Models & Datasets (' + repos.length + ')' }
    ];
    if (cols.length) jumps.push({ id: 'hf-collections', label: 'Collections (' + cols.length + ')' });

    var kicker = opts.kicker || 'Open Hub';
    var title = opts.title || 'Hugging Face Hub';
    var intro = opts.intro || 'Open-source perception weights, multi-sensor autonomous driving datasets, and curated Hub collections synced directly via the Hugging Face API.';

    var h = '<section class="part" id="huggingface">';
    h += partHeadFn(sectionNum, kicker, title, 'huggingface', intro, jumps);

    // Unified summary KPI strip (matches portfolio .card + .metrics tokens)
    h += '<div class="card hf-summary reveal">';
    h += '<div class="hf-sum-left">';
    h += '<div class="hf-sum-kicker">' + (P.ICON ? P.ICON.huggingface : '') + '<span>huggingface.co/' + esc(hf.username || 'Thippeswammy') + '</span></div>';
    h += '<div class="hf-sum-kpis">';
    h += '<div class="metric"><b>' + esc(modelCnt) + '</b><span>Open Models</span></div>';
    h += '<div class="metric"><b>' + esc(dsCnt) + '</b><span>Datasets</span></div>';
    h += '<div class="metric"><b>' + esc(cols.length) + '</b><span>Collections</span></div>';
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

    // Filter tabs + Models/Datasets matrix
    h += '<div class="hf-controls reveal" id="hf-matrix" role="tablist" aria-label="Filter Hugging Face artifacts">';
    h += '<button type="button" class="hf-tab active" data-hf-filter="all" aria-selected="true">All (' + repos.length + ')</button>';
    h += '<button type="button" class="hf-tab" data-hf-filter="model" aria-selected="false">Models (' + modelCnt + ')</button>';
    h += '<button type="button" class="hf-tab" data-hf-filter="dataset" aria-selected="false">Datasets (' + dsCnt + ')</button>';
    h += '</div>';

    h += '<div class="hf-grid" id="hf-grid">';
    repos.forEach(function (r) {
      var kindLbl = r.kind === 'dataset' ? 'Dataset' : 'Model';
      var pills = [];
      if (r.pipelineTag) pills.push(r.pipelineTag);
      if (r.license) pills.push(r.license);
      if (r.downloads > 0) pills.push('↓ ' + fmtNum(r.downloads));
      if (r.likes > 0) pills.push('♥ ' + fmtNum(r.likes));

      h += '<article class="card hf-card reveal" data-hf-kind="' + esc(r.kind) + '">';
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
    });
    h += '</div>';

    // Curated Hub Collections strip (compact, zero visual bloat)
    if (cols.length) {
      h += '<div class="hf-cols reveal" id="hf-collections">';
      cols.forEach(function (col) {
        h += '<div class="card hf-col-card">';
        h += '<div class="hf-col-head"><div><span class="hf-col-kicker">COLLECTION</span><h4><a href="' + esc(col.url) + '" target="_blank" rel="noopener">' + esc(col.title) + ' ↗</a></h4></div>';
        h += '<span class="rc-pill">' + (col.items ? col.items.length : 0) + ' items</span></div>';
        if (col.description) h += '<p class="hf-col-desc">' + esc(col.description) + '</p>';
        if (col.items && col.items.length) {
          h += '<div class="hf-col-items">' + col.items.map(function (it) {
            return '<a class="g-prev-chip hf-col-chip" href="' + esc(it.url) + '" target="_blank" rel="noopener">' + esc(it.type) + ' · ' + esc(it.id) + '</a>';
          }).join('') + '</div>';
        }
        h += '</div>';
      });
      h += '</div>';
    }

    h += '</section>';
    return h;
  }

  P.hfHub = {
    renderSection: renderSection
  };

  if (P.sections && P.sections.register) {
    P.sections.register('huggingface', {
      render: function (ctx) {
        var hf = P.state && P.state.hfData;
        if (!hf || !hf.repos || !hf.repos.length) return null;
        var hfProfile = (ctx.profile && ctx.profile.huggingface) || {};
        var hideHidden = ctx.section.hideHiddenProjectRepos !== false;
        var html = renderSection(hf, P.cards.partHead, ctx.num, ctx.data && ctx.data.profile, {
          kicker: ctx.section.kicker,
          title: ctx.section.title,
          intro: ctx.section.intro,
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
        var visibleCols = (hf.collections || []).filter(function (col) {
          if (!hideHidden) return true;
          return (col.items || []).some(function (it) { return !hiddenIds[it.id]; });
        });
        var hfKids = [{ id: 'hf-matrix', label: 'Models & Datasets (' + visibleRepos.length + ')' }];
        if (visibleCols.length) {
          hfKids.push({ id: 'hf-collections', label: 'Collections (' + visibleCols.length + ')' });
        }
        return {
          html: html,
          children: hfKids
        };
      }
    });
  }
})(window);
