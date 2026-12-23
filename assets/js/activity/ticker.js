/* Rolling Electric Micro-Block Stream: compact moving contribution cards with hover-pause & manual step controls. */
(function (global) {
  'use strict';

  var P = global.Portfolio = global.Portfolio || {};
  var esc = P.esc;

  var TYPE_TAG = {
    commits: 'COMMITS',
    pr: 'PR',
    review: 'REVIEW',
    issue: 'ISSUE',
    repo: 'NEW REPO',
    private: 'PRIVATE'
  };

  function shortDate(ev) {
    if (ev.type === 'private') return ev.monthLabel || ev.month;
    if (ev.dateLabel) return ev.dateLabel.replace(/,\s*\d{4}/g, '');
    return ev.date || '';
  }

  function renderBlock(ev) {
    var tCls = 'is-' + (ev.type || 'commits');
    var tag = TYPE_TAG[ev.type] || 'ACTIVITY';
    if (ev.type === 'pr' && ev.state === 'MERGED') tag = 'PR MERGED';
    if (ev.type === 'review' && ev.state === 'APPROVED') tag = 'APPROVED';

    var subLine = '';
    var titleLine = '';
    if (ev.type === 'private') {
      subLine = 'Private repositories · hidden';
      titleLine = ev.count.toLocaleString() + ' contributions · ' + (ev.activeDays || 1) + ' active ' + ((ev.activeDays || 1) === 1 ? 'day' : 'days');
    } else if (ev.type === 'commits') {
      var repoCount = ev.breakdown ? ev.breakdown.length : 1;
      subLine = ev.org + (repoCount > 1 ? (' · ' + repoCount + ' repos') : ('/' + ev.repo.split('/').pop()));
      titleLine = ev.title;
    } else {
      subLine = ev.repo + (ev.number ? (' #' + ev.number) : '');
      titleLine = ev.title;
    }

    var inner =
      '<div class="gh-tb-top">' +
        '<span class="gh-tb-badge"><i></i>' + esc(tag) + '</span>' +
        '<span class="gh-tb-date">' + esc(shortDate(ev)) + '</span>' +
      '</div>' +
      '<div class="gh-tb-repo">' + esc(subLine) + '</div>' +
      '<div class="gh-tb-title">' + esc(titleLine) + '</div>';

    if (ev.type === 'private') {
      return '<button type="button" class="gh-tblock ' + tCls + '" data-gh-vis="private" title="Switch to Private Only view (dates &amp; counts only — zero repo names exposed)">' + inner + '</button>';
    }
    if (ev.url) {
      return '<a class="gh-tblock ' + tCls + '" href="' + esc(ev.url) + '" target="_blank" rel="noopener" title="' + esc(ev.repo + ' — ' + ev.title) + '">' + inner + '</a>';
    }
    return '<div class="gh-tblock ' + tCls + '">' + inner + '</div>';
  }

  function renderTicker(items, ui) {
    if (!items || !items.length) return '';

    var modeLabel = ui.visibility === 'private'
      ? 'Private · Counts Only'
      : (ui.visibility === 'public' ? 'Public Only' : 'Live Rolling Stream');

    var shouldLoop = items.length >= 3;
    var cardsHtml = items.map(renderBlock).join('');
    // Seamless double-track loop when enough items exist
    var trackHtml = shouldLoop ? (cardsHtml + cardsHtml) : cardsHtml;
    var durSec = Math.max(22, Math.round(items.length * 4.4));

    return '<div class="gh-ticker-panel' + (ui.tickerPaused ? ' is-paused' : '') + (ui.visibility === 'private' ? ' is-priv' : '') + '" id="gh-ticker-panel">' +
      '<div class="gh-ticker-head">' +
        '<div class="gh-ticker-hl">' +
          '<span class="gh-elec-dot" aria-hidden="true"></span>' +
          '<span class="gh-ticker-kicker">' + esc(modeLabel) + '</span>' +
          '<span class="gh-ticker-cnt">' + items.length + ' blocks</span>' +
        '</div>' +
        '<div class="gh-ticker-ctrls">' +
          '<button type="button" class="gh-tk-btn" data-gh-ticker-step="-1" aria-label="Scroll stream left" title="Step back">‹</button>' +
          '<button type="button" class="gh-tk-btn" data-gh-ticker-toggle aria-label="' + (ui.tickerPaused ? 'Resume rolling stream' : 'Pause rolling stream') + '" title="' + (ui.tickerPaused ? 'Resume rolling' : 'Pause rolling') + '">' + (ui.tickerPaused ? '▶' : '⏸') + '</button>' +
          '<button type="button" class="gh-tk-btn" data-gh-ticker-step="1" aria-label="Scroll stream right" title="Step forward">›</button>' +
        '</div>' +
      '</div>' +
      '<div class="gh-ticker-viewport" id="gh-ticker-viewport" data-lenis-prevent>' +
        '<div class="gh-ticker-track' + (shouldLoop ? ' is-loop' : '') + '" style="--gh-roll-dur:' + durSec + 's">' +
          trackHtml +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function stepViewport(dir) {
    var vp = document.getElementById('gh-ticker-viewport');
    if (!vp) return;
    var panel = document.getElementById('gh-ticker-panel');
    if (panel) panel.classList.add('is-paused');
    P.activityStore.ui.tickerPaused = true;
    var toggleBtn = panel && panel.querySelector('[data-gh-ticker-toggle]');
    if (toggleBtn) toggleBtn.textContent = '▶';
    vp.scrollBy({ left: dir * 260, behavior: 'smooth' });
  }

  P.activityTicker = {
    render: renderTicker,
    step: stepViewport
  };
})(window);
