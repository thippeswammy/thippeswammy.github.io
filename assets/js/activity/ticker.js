/* Rolling Electric Micro-Block Stream: delegates smooth rolling conveyor to P.activityMarquee. */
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
    if (!items || !items.length || !P.activityMarquee) return '';
    var modeLabel = ui.visibility === 'private'
      ? 'Private · Counts Only'
      : (ui.visibility === 'public' ? 'Public Activity Stream' : 'Live Activity Stream');

    return P.activityMarquee.render({
      id: 'stream',
      kicker: modeLabel,
      countText: items.length + ' blocks',
      itemsHtml: items.map(renderBlock).join(''),
      itemCount: items.length,
      durationSec: Math.max(24, items.length * 4.4),
      paused: !!(ui.marqueePaused && ui.marqueePaused.stream),
      extraCls: 'is-stream' + (ui.visibility === 'private' ? ' is-priv' : '')
    });
  }

  P.activityTicker = {
    render: renderTicker
  };
})(window);
