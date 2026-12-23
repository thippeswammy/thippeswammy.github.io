/* Reusable Rolling Electric Marquee Engine: shared smooth conveyor for KPI stats, Org scopes, and Activity micro-blocks. */
(function (global) {
  'use strict';

  var P = global.Portfolio = global.Portfolio || {};
  var esc = P.esc;

  function render(opts) {
    if (!opts || !opts.itemsHtml || !opts.itemCount) return '';
    var id = opts.id || 'stream';
    var paused = !!opts.paused;
    var shouldLoop = opts.itemCount >= (opts.minLoop || 3);
    var trackHtml = shouldLoop ? (opts.itemsHtml + opts.itemsHtml) : opts.itemsHtml;
    var dur = Math.max(18, Math.round(opts.durationSec || (opts.itemCount * 4.2)));
    var dirCls = opts.reverse ? ' is-rev' : '';
    var extraCls = opts.extraCls ? (' ' + opts.extraCls) : '';

    return '<div class="gh-mq-panel' + extraCls + (paused ? ' is-paused' : '') + '" id="gh-mq-' + esc(id) + '" data-gh-mq="' + esc(id) + '">' +
      '<div class="gh-mq-head">' +
        '<div class="gh-mq-hl">' +
          '<span class="gh-elec-dot" aria-hidden="true"></span>' +
          '<span class="gh-mq-kicker">' + esc(opts.kicker || 'Live Stream') + '</span>' +
          (opts.countText ? '<span class="gh-mq-cnt">' + esc(opts.countText) + '</span>' : '') +
        '</div>' +
        '<div class="gh-mq-ctrls">' +
          '<button type="button" class="gh-tk-btn" data-gh-mq-step="' + esc(id) + ':-1" aria-label="Scroll left" title="Step back">‹</button>' +
          '<button type="button" class="gh-tk-btn" data-gh-mq-toggle="' + esc(id) + '" aria-label="' + (paused ? 'Resume rolling' : 'Pause rolling') + '" title="' + (paused ? 'Resume rolling' : 'Pause rolling') + '">' + (paused ? '▶' : '⏸') + '</button>' +
          '<button type="button" class="gh-tk-btn" data-gh-mq-step="' + esc(id) + ':1" aria-label="Scroll right" title="Step forward">›</button>' +
        '</div>' +
      '</div>' +
      '<div class="gh-mq-viewport" id="gh-mq-vp-' + esc(id) + '" data-lenis-prevent>' +
        '<div class="gh-mq-track' + (shouldLoop ? ' is-loop' : '') + dirCls + '" style="--gh-roll-dur:' + dur + 's">' +
          trackHtml +
        '</div>' +
      '</div>' +
      (opts.footerHtml || '') +
    '</div>';
  }

  function toggle(id) {
    var store = P.activityStore;
    if (!store || !store.ui || !store.ui.marqueePaused) return;
    var next = !store.ui.marqueePaused[id];
    store.ui.marqueePaused[id] = next;
    var panel = document.getElementById('gh-mq-' + id);
    if (panel) {
      panel.classList.toggle('is-paused', next);
      var btn = panel.querySelector('[data-gh-mq-toggle="' + id + '"]');
      if (btn) {
        btn.textContent = next ? '▶' : '⏸';
        btn.setAttribute('aria-label', next ? 'Resume rolling' : 'Pause rolling');
        btn.setAttribute('title', next ? 'Resume rolling' : 'Pause rolling');
      }
    }
  }

  function step(id, dir) {
    var vp = document.getElementById('gh-mq-vp-' + id);
    if (!vp) return;
    var store = P.activityStore;
    if (store && store.ui && store.ui.marqueePaused) {
      store.ui.marqueePaused[id] = true;
    }
    var panel = document.getElementById('gh-mq-' + id);
    if (panel) {
      panel.classList.add('is-paused');
      var btn = panel.querySelector('[data-gh-mq-toggle="' + id + '"]');
      if (btn) {
        btn.textContent = '▶';
        btn.setAttribute('aria-label', 'Resume rolling');
      }
    }
    vp.scrollBy({ left: (dir || 1) * 260, behavior: 'smooth' });
  }

  P.activityMarquee = {
    render: render,
    toggle: toggle,
    step: step
  };
})(window);
