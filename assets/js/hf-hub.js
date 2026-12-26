/* Modular Hugging Face Hub Matrix renderer (reads data/hf_live.json).
   Shares 100% of tokens.css variables & theme presets across thippeswammy.github.io
   and the mirrored Hugging Face Static Space (Thippeswammy/portfolio). */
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

  function renderSection(hf, partHeadFn, sectionNum, prof) {
    if (!hf || !hf.repos || !hf.repos.length) return '';
    var repos = hf.repos || [];
    var cols = hf.collections || [];
    var stats = hf.summary || {};
    var profileUrl = (prof && prof.huggingface) || ('https://huggingface.co/' + (hf.username || 'Thippeswammy'));

    var jumps = [
      { id: 'hf-matrix', label: 'Models & Datasets (' + repos.length + ')' }
    ];
    if (cols.length) jumps.push({ id: 'hf-collections', label: 'Collections (' + cols.length + ')' });

    var h = '<section class="part" id="huggingface">';
    h += partHeadFn(
      sectionNum,
      'Open Hub',
      'Hugging Face Hub',
      'huggingface',
      'Open-source perception weights, multi-sensor autonomous driving datasets, and curated Hub collections synced directly via the Hugging Face API.',
      jumps
    );

    // Unified summary KPI strip (matches portfolio .card + .metrics tokens)
    h += '<div class="card hf-summary reveal">';
    h += '<div class="hf-sum-left">';
    h += '<div class="hf-sum-kicker">' + (P.ICON ? P.ICON.huggingface : '') + '<span>huggingface.co/' + esc(hf.username || 'Thippeswammy') + '</span></div>';
    h += '<div class="hf-sum-kpis">';
    h += '<div class="metric"><b>' + esc(stats.models || 0) + '</b><span>Open Models</span></div>';
    h += '<div class="metric"><b>' + esc(stats.datasets || 0) + '</b><span>Datasets</span></div>';
    h += '<div class="metric"><b>' + esc(stats.collections || cols.length) + '</b><span>Collections</span></div>';
    h += '<div class="metric"><b>' + esc(fmtNum(stats.downloads || 0)) + '</b><span>30d Downloads</span></div>';
    h += '<div class="metric"><b>' + esc(fmtNum(stats.likes || 0)) + '</b><span>Hub Likes</span></div>';
    h += '</div></div>';
    h += '<div class="hf-sum-actions">';
    h += '<a class="btn primary" href="' + esc(profileUrl) + '" target="_blank" rel="noopener">' + (P.ICON ? P.ICON.huggingface : '') + 'Open HF Profile ↗</a>';
    if (hf.spaceUrl) {
      h += '<a class="btn" href="' + esc(hf.spaceUrl) + '" target="_blank" rel="noopener">Portfolio Space ↗</a>';
    }
    h += '</div></div>';

    // Filter tabs + Models/Datasets matrix
    h += '<div class="hf-controls reveal" id="hf-matrix" role="tablist" aria-label="Filter Hugging Face artifacts">';
    h += '<button type="button" class="hf-tab active" data-hf-filter="all" aria-selected="true">All (' + repos.length + ')</button>';
    h += '<button type="button" class="hf-tab" data-hf-filter="model" aria-selected="false">Models (' + (stats.models || 0) + ')</button>';
    h += '<button type="button" class="hf-tab" data-hf-filter="dataset" aria-selected="false">Datasets (' + (stats.datasets || 0) + ')</button>';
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
      if (r.portfolioAnchor) {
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
})(window);
