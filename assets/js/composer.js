/* Declarative Portfolio Composer:
   Resolves host-aware profile from data/layout.json, invokes registered section modules in exact profile order,
   assigns sequential 01..NN numbers, and builds #app, #nav, #outline-wrap, and #footer from ONE single source of truth. */
(function (global) {
  'use strict';

  var P = global.Portfolio = global.Portfolio || {};
  var S = P.state;
  var esc = P.esc;

  function pad2(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function insertNavExtras(pageSections, navExtras, explicitQuery) {
    var out = pageSections.slice();
    (navExtras || []).forEach(function (ex) {
      if (!ex || !ex.id || !ex.href) return;
      var href = (ex.preserveViewQuery && P.platform && P.platform.appendViewQuery)
        ? P.platform.appendViewQuery(ex.href, explicitQuery)
        : ex.href;
      var entry = {
        id: ex.id,
        href: href,
        navLabel: ex.navLabel || ex.id,
        outlineLabel: ex.outlineLabel || ex.navLabel || ex.id,
        isExternal: ex.isExternal !== false,
        isCta: !!ex.isCta,
        showInNav: ex.showInNav !== false,
        showInOutline: ex.showInOutline !== false,
        children: []
      };
      var pos = String(ex.position || 'end');
      if (pos.indexOf('before:') === 0) {
        var targetBefore = pos.slice(7);
        var idxB = out.findIndex(function (s) { return s.id === targetBefore; });
        if (idxB >= 0) { out.splice(idxB, 0, entry); return; }
      } else if (pos.indexOf('after:') === 0) {
        var targetAfter = pos.slice(6);
        var idxA = out.findIndex(function (s) { return s.id === targetAfter; });
        if (idxA >= 0) { out.splice(idxA + 1, 0, entry); return; }
      }
      out.push(entry);
    });
    return out;
  }

  function renderAll(data, layoutCfg) {
    S.stageRegistry = {};
    S.detailRegistry = {};

    var resolved = P.platform.resolveLayout(layoutCfg || S.layoutData);
    S.resolvedLayout = resolved;
    S.visibleAnchors = P.visibility.collectVisibleAnchors(data, resolved.platformId, resolved);
    S.allProjectAnchors = P.visibility.collectAllProjectAnchors
      ? P.visibility.collectAllProjectAnchors(data, resolved.platformId)
      : {};
    S.portfolioData = data;
    if (P.relations && P.relations.buildIndex) {
      P.relations.buildIndex(data);
    }

    // Tag document root with active platform profile for CSS/debugging/inspection
    document.documentElement.setAttribute('data-platform', resolved.platformId);

    var prof = (data && data.profile) || {};
    var htmlParts = [];
    var pageSections = [];
    var numCounter = 0;
    var renderedActivity = false;

    resolved.sections.forEach(function (secCfg) {
      var mod = P.sections.get(secCfg.module);
      if (!mod || typeof mod.render !== 'function') return;

      var wantsNumber = secCfg.numbered !== false;
      var numStr = wantsNumber ? pad2(numCounter + 1) : '';
      var ctx = {
        data: data,
        section: secCfg,
        profile: resolved.profile,
        platformId: resolved.platformId,
        explicitQuery: resolved.explicitQuery,
        visibleAnchors: S.visibleAnchors,
        allProjectAnchors: S.allProjectAnchors,
        crossHost: (resolved.raw && resolved.raw.crossHost) || null,
        num: numStr
      };

      var result = mod.render(ctx);
      if (!result || !result.html) return;

      if (wantsNumber) numCounter += 1;
      if (secCfg.id === 'activity') renderedActivity = true;

      htmlParts.push(result.html);

      if (secCfg.showInNav !== false || secCfg.showInOutline !== false) {
        pageSections.push({
          id: result.id || secCfg.id,
          navLabel: result.navLabel || secCfg.navLabel || secCfg.title || secCfg.id,
          outlineLabel: result.outlineLabel || secCfg.outlineLabel || secCfg.navLabel || secCfg.title || secCfg.id,
          isCta: !!secCfg.isCta,
          isExternal: false,
          showInNav: secCfg.showInNav !== false,
          showInOutline: secCfg.showInOutline !== false,
          children: result.children || []
        });
      }
    });

    var navRegistry = insertNavExtras(pageSections, resolved.navExtras, resolved.explicitQuery);

    document.getElementById('app').innerHTML = htmlParts.join('');

    // Top Nav (#nav) — derived exclusively from resolved navRegistry
    document.getElementById('nav').innerHTML = navRegistry
      .filter(function (sec) { return sec.showInNav !== false; })
      .map(function (sec) {
        var href = sec.href || ('#' + sec.id);
        var cls = sec.isCta ? ' class="cta-nav"' : '';
        var attr = sec.isExternal ? (' data-nav-ext="' + esc(sec.id) + '"') : (' data-nav="' + esc(sec.id) + '"');
        return '<a href="' + esc(href) + '"' + cls + attr + '>' + esc(sec.navLabel) + '</a>';
      }).join('');

    // Footer (#footer) — context-aware cross-platform links
    var srHref = P.platform.appendViewQuery('showreel.html', resolved.explicitQuery);
    var siteUrl = (data && data.site) || 'https://thippeswammy.github.io/';
    var footerBits = [
      '© ' + new Date().getFullYear() + ' ' + esc(prof.name),
      '<a href="' + esc(srHref) + '">Interactive Showreel</a>'
    ];
    if (renderedActivity) footerBits.push('<a href="#activity">GitHub activity</a>');
    if (resolved.platformId === 'huggingface') {
      footerBits.push('<a href="' + esc(siteUrl) + '" target="_blank" rel="noopener">Full Site (GitHub Pages) ↗</a>');
    } else if (prof.huggingface) {
      footerBits.push('<a href="' + esc(prof.huggingface) + '" target="_blank" rel="noopener">Hugging Face</a>');
    }
    if (prof.github) {
      footerBits.push('<a href="' + esc(prof.github) + '?tab=repositories" target="_blank" rel="noopener">Browse all repositories on GitHub →</a>');
    }
    document.getElementById('footer').innerHTML = footerBits.join(' · ');

    // Collapsible Page Outline (#outline-wrap) — derived from exact same navRegistry
    var oldOl = document.getElementById('outline-wrap');
    if (oldOl) oldOl.remove();
    var olHtml = '<button type="button" class="outline-toggle" data-outline-toggle aria-expanded="false" aria-label="Toggle page outline">☰ Outline</button>' +
      '<div class="outline-panel" role="navigation" aria-label="Page outline" data-lenis-prevent>' +
      '<div class="outline-head"><span>Page Outline</span><button type="button" class="outline-min" data-outline-toggle aria-label="Minimize outline">−</button></div>' +
      '<div class="outline-list">' +
      navRegistry
        .filter(function (sec) { return sec.showInOutline !== false; })
        .map(function (sec) {
          var href = sec.href || ('#' + sec.id);
          var attr = sec.isExternal ? (' data-ol-ext="' + esc(sec.id) + '"') : (' data-ol-sec="' + esc(sec.id) + '"');
          var s = '<a class="outline-sec" href="' + esc(href) + '"' + attr + '><span class="ol-dot"></span><span>' + esc(sec.outlineLabel || sec.navLabel) + '</span></a>';
          if (sec.children && sec.children.length) {
            s += sec.children.map(function (c) {
              return '<a class="outline-sub" href="#' + esc(c.id) + '" title="' + esc(c.label) + '">' + esc(c.label) + '</a>';
            }).join('');
          }
          return s;
        }).join('') +
      '</div></div>';
    var olWrap = document.createElement('div');
    olWrap.id = 'outline-wrap';
    olWrap.className = 'outline-wrap';
    olWrap.innerHTML = olHtml;
    document.body.appendChild(olWrap);

    if (renderedActivity && P.activity) {
      P.activity.mountPeriod('last', { animate: true });
    }
    if (window.MediaStage) {
      window.MediaStage.mountAll(S.stageRegistry);
    }
    requestAnimationFrame(function () {
      P.layout && P.layout.fitAllSplitCards();
      P.layout && P.layout.observeSplitCardStages();
    });
  }

  P.composer = {
    renderAll: renderAll
  };
  // Backwards-compatible alias
  P.render = {
    renderAll: renderAll
  };
})(window);
