/* Interactive 3-Slot Rolling Coverflow Showreel Engine
   - Dynamically collects ALL enabled projects with demos from data/portfolio.json + data/github_live.json
   - Strictly respects showProject / showDemo privacy hierarchy (identical to core.js + render.js)
   - Persistent 5-slot GPU-composited ring buffer for silky 60fps rolling transitions
   - Strictly 1 active <video> decoder at a time (Center Spotlight only; side slots display crisp posters)
   - 100% exact anchor navigation: index.html?open=details#<exact-active-anchor> + deep-linking via location.hash */
(function (global) {
  'use strict';

  var P = global.Portfolio || {};
  var REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var IMG_DURATION_MS = 6500;
  var MAX_VIDEO_PREVIEW_MS = 18000;

  /* ---------- Utilities (reuses core.js when present, with safe standalone fallbacks) ---------- */
  var esc = P.esc || function (s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  };
  var slug = P.slug || function (s) {
    return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  };
  var repoFromUrl = P.repoFromUrl || function (url) {
    if (!url) return null;
    var m = String(url).match(/github\.com\/([^/?#]+)\/([^/?#]+)/);
    if (!m) return null;
    return m[1] === 'thippeswammy' ? m[2] : (m[1] + '/' + m[2]);
  };
  var isPrivateEntry = P.isPrivateEntry || function (obj) {
    if (!obj) return false;
    return !!(obj.private || (obj.status && obj.status.kind === 'private'));
  };
  function isProjectVisible(obj, platformId) {
    if (P.visibility && P.visibility.isProjectVisible) {
      return P.visibility.isProjectVisible(obj, platformId);
    }
    if (!obj) return false;
    if (obj.showProject === false || obj.hidden === true) return false;
    if (obj.visibility && obj.visibility.showProject === false) return false;
    return true;
  }
  function isMediaAllowed(obj, priv, platformId) {
    if (P.visibility && P.visibility.isMediaAllowed) {
      return P.visibility.isMediaAllowed(obj, priv, platformId);
    }
    if (!isProjectVisible(obj, platformId)) return false;
    var sd = (obj.visibility && typeof obj.visibility.showDemo === 'boolean') ? obj.visibility.showDemo : obj.showDemo;
    if (sd === false) return false;
    if (priv && sd !== true) return false;
    return true;
  }
  var buildDiagramSlides = P.buildDiagramSlides || function (diagram, fallbackTitle) {
    if (!diagram) return [];
    var list = Array.isArray(diagram) ? diagram : [diagram];
    return list.map(function (dg) {
      return {
        type: 'image',
        src: dg.src,
        title: dg.title || fallbackTitle,
        fit: dg.fit || 'contain',
        badge: dg.badge || 'ARCHITECTURE'
      };
    });
  };
  var parseTechTags = P.parseTechTags || function (techStr) {
    if (!techStr) return [];
    return String(techStr).split(/\s*·\s*/).map(function (s) { return s.trim(); }).filter(Boolean);
  };

  function pad2(n) {
    return (n < 10 ? '0' : '') + n;
  }

  function stripHtml(html) {
    return String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function shortTitle(t) {
    var s = String(t || '');
    var idx = s.indexOf(':');
    return idx > 0 && idx < 36 ? s.slice(0, idx).trim() : s;
  }

  function monogram(title) {
    var words = String(title || 'PR').replace(/[^A-Za-z0-9\s]/g, ' ').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return 'PR';
    if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
    return (words[0][0] + words[1][0]).toUpperCase();
  }

  function shouldContain(demo) {
    if (!demo) return false;
    if (demo.fit === 'contain' || demo.badge) return true;
    if (demo.fit === 'cover') return false;
    if (demo.width && demo.height) {
      var r = demo.width / demo.height;
      return Math.abs(r - (16 / 9)) / (16 / 9) > 0.14;
    }
    return false;
  }

  function demoTypeBadge(demo) {
    if (!demo) return 'DEMO';
    if (demo.badge) return demo.badge;
    if (demo.type === 'video') {
      return demo.speedFactor && demo.speedFactor > 1 ? ('VIDEO · ' + demo.speedFactor + '×') : 'VIDEO';
    }
    return 'IMAGE';
  }

  var activeViewQuery = null;
  var activeResolvedLayout = null;

  function withView(url) {
    return (P.platform && P.platform.appendViewQuery)
      ? P.platform.appendViewQuery(url, activeViewQuery)
      : url;
  }

  function isExternalDetailsTarget() {
    if (!activeResolvedLayout) return false;
    var srCfg = (activeResolvedLayout.profile && activeResolvedLayout.profile.showreel) || {};
    if (srCfg.detailsTarget === 'github') return true;
    var hasLocalProjects = (activeResolvedLayout.sections || []).some(function (s) {
      return s.module === 'project-part' && s.enabled !== false;
    });
    return !hasLocalProjects;
  }

  function detailsHrefFor(anchor) {
    if (isExternalDetailsTarget()) {
      var ch = (P.platform && P.platform.getCrossHostUrls)
        ? P.platform.getCrossHostUrls(activeResolvedLayout)
        : { githubSiteUrl: 'https://thippeswammy.github.io/' };
      var base = String(ch.githubSiteUrl || 'https://thippeswammy.github.io/');
      if (base.charAt(base.length - 1) !== '/') base += '/';
      return base + '?open=details#' + encodeURIComponent(anchor);
    }
    return withView('index.html?open=details#' + encodeURIComponent(anchor));
  }

  function applyDetailsLinkAttrs(el, anchor) {
    if (!el) return;
    el.setAttribute('href', detailsHrefFor(anchor));
    el.setAttribute('data-anchor', anchor);
    if (isExternalDetailsTarget()) {
      el.setAttribute('target', '_blank');
      el.setAttribute('rel', 'noopener');
    } else {
      el.removeAttribute('target');
      el.removeAttribute('rel');
    }
  }

  var activePlatformId = 'github';

  function syncShowreelChrome(portfolio, layoutData) {
    if (!P.platform || !P.platform.resolveLayout) return;
    var resolved = P.platform.resolveLayout(layoutData);
    activeResolvedLayout = resolved;
    activeViewQuery = resolved.explicitQuery;
    activePlatformId = resolved.platformId;
    document.documentElement.setAttribute('data-platform', resolved.platformId);

    var brand = document.querySelector('header.top a.brand');
    if (brand) brand.setAttribute('href', withView('index.html'));

    var navEl = document.getElementById('nav');
    if (!navEl) return;
    var prof = (portfolio && portfolio.profile) || {};
    var isHf = resolved.platformId === 'huggingface';
    var items = [
      '<a href="' + esc(withView('index.html')) + '">← Portfolio</a>'
    ];
    if (isHf && prof.huggingface) {
      items.push('<a href="' + esc(prof.huggingface) + '" target="_blank" rel="noopener">← Hugging Face</a>');
    } else if (prof.github) {
      items.push('<a href="' + esc(prof.github) + '" target="_blank" rel="noopener">← GitHub</a>');
    }
    items.push('<a href="' + esc(withView('showreel.html')) + '" class="active" aria-current="page">Showreel</a>');

    var featuredNavIds = { 'huggingface': true, 'github-directory': true, 'cv-ml': true, 'robotics': true, 'more-work': true, 'publication': true };
    resolved.sections.forEach(function (sec) {
      if (!featuredNavIds[sec.id] || sec.showInNav === false) return;
      items.push('<a href="' + esc(withView('index.html#' + sec.id)) + '">' + esc(sec.navLabel || sec.title || sec.id) + '</a>');
    });
    items.push('<a href="' + esc(withView('index.html#contact')) + '" class="cta-nav">Contact</a>');
    navEl.innerHTML = items.join('');
  }

  /* ---------- Fallback Theme Sync (if fx.js is unavailable) ---------- */
  function fallbackApplyTheme(appearance) {
    var THEMES = {
      amber:   ['#f59e0b', '#fb7185', '#f97316', '245,158,11', '251,113,133'],
      rose:    ['#f43f5e', '#a78bfa', '#fb923c', '244,63,94',  '167,139,250'],
      emerald: ['#10b981', '#22d3ee', '#84cc16', '16,185,129', '34,211,238'],
      indigo:  ['#6366f1', '#06b6d4', '#a855f7', '99,102,241', '6,182,212']
    };
    var saved = {};
    try { saved = JSON.parse(localStorage.getItem('portfolio_prefs_v3') || '{}') || {}; } catch (e) {}
    var defTheme = (appearance && appearance.defaultTheme) || 'amber';
    var key = THEMES[saved.theme] ? saved.theme : (THEMES[defTheme] ? defTheme : 'amber');
    var t = THEMES[key];
    var r = document.documentElement;
    r.style.setProperty('--indigo', t[0]);
    r.style.setProperty('--cyan', t[1]);
    r.style.setProperty('--purple', t[2]);
    r.style.setProperty('--accent-rgb', t[3]);
    r.style.setProperty('--accent2-rgb', t[4]);
    r.style.setProperty('--grad', 'linear-gradient(90deg,' + t[0] + ',' + t[1] + ')');
  }

  /* ---------- Dynamic Project + Demo Collection (Zero Hardcoding) ---------- */
  function buildProjectCatalog(portfolio, liveData, platformId) {
    var liveRepos = (liveData && liveData.repos) || {};
    if (P.state) P.state.liveRepos = liveRepos;

    function getLiveRepo(name) {
      if (!name) return null;
      if (liveRepos[name]) return liveRepos[name];
      for (var k in liveRepos) {
        if (Object.prototype.hasOwnProperty.call(liveRepos, k) && liveRepos[k] && liveRepos[k].name === name) {
          return liveRepos[k];
        }
      }
      return null;
    }

    function collectDemos(repoNames, allowPrivate) {
      var out = [];
      (repoNames || []).forEach(function (name) {
        var r = getLiveRepo(name);
        if (!r || !r.demos || !r.demos.length) return;
        if (r.private && !allowPrivate) return;
        r.demos.forEach(function (d) { out.push(d); });
      });
      return out;
    }

    var allProjects = [];

    function pushGroupItems(groups, categoryId, categoryLabel) {
      (groups || []).forEach(function (g) {
        (g.items || []).filter(function (it) { return isProjectVisible(it, platformId); }).forEach(function (it) {
          var priv = isPrivateEntry(it);
          var allowMedia = isMediaAllowed(it, priv, platformId);
          if (!allowMedia) return;
          var allowPriv = priv && allowMedia;
          var visibleAlso = (it.also || []).filter(function (a) { return isProjectVisible(a, platformId); });
          var mainRepo = repoFromUrl(it.url) || it.repo || (it.name && it.name.indexOf(' ') === -1 ? it.name : null);
          var mediaRepos = [];
          var alsoPrivAllowed = false;
          if (mainRepo) mediaRepos.push(mainRepo);
          visibleAlso.forEach(function (a) {
            var aPriv = isPrivateEntry(a);
            if (!isMediaAllowed(a, aPriv, platformId)) return;
            var ar = repoFromUrl(a.url) || a.repo || (a.name && a.name.indexOf(' ') === -1 ? a.name : null);
            if (ar) {
              mediaRepos.push(ar);
              if (aPriv) alsoPrivAllowed = true;
            }
          });
          if (it.mediaRepos) mediaRepos = mediaRepos.concat(it.mediaRepos);

          var demos = collectDemos(mediaRepos, allowPriv || alsoPrivAllowed);
          if (it.diagram) {
            demos = demos.concat(buildDiagramSlides(it.diagram, it.name));
          }
          if (!demos.length) return;

          var displayName = it.name + (visibleAlso.length ? ' · ' + visibleAlso.map(function (a) { return a.name; }).join(' · ') : '');
          allProjects.push({
            anchor: 'repo-' + slug(it.name),
            title: displayName,
            shortName: it.name,
            summary: stripHtml(it.desc || ''),
            categoryId: categoryId,
            categoryLabel: categoryLabel,
            statusLabel: priv ? 'Private Project' : '',
            isPrivate: priv,
            tags: parseTechTags(it.tech).slice(0, 4),
            repoUrl: it.url || '',
            pageUrl: it.page || '',
            demos: demos
          });
        });
      });
    }

    (portfolio.parts || []).forEach(function (part) {
      var catId = part.id || slug(part.nav || part.title);
      var catLabel = part.nav || part.title;

      (part.featured || []).filter(function (p) { return isProjectVisible(p, platformId); }).forEach(function (p) {
        var priv = isPrivateEntry(p);
        var allowMedia = isMediaAllowed(p, priv, platformId);
        if (!allowMedia) return;
        var allowPriv = priv && allowMedia;
        var repoList = [];
        if (p.repo) repoList.push(p.repo);
        if (p.repos) repoList = repoList.concat(p.repos);
        if (p.mediaRepos) repoList = repoList.concat(p.mediaRepos);

        var demos = collectDemos(repoList, allowPriv);
        if (!demos.length && p.media) {
          demos = [{ type: 'image', src: p.media.src, title: p.media.caption || p.media.alt || p.title, fit: 'contain' }];
        }
        if (p.diagram) {
          demos = demos.concat(buildDiagramSlides(p.diagram, p.title));
        }
        if (!demos.length) return;

        var primaryRepoUrl = (p.links && (p.links.find(function (l) { return /github\.com/.test(l.url); }) || {}).url) || '';
        var primaryPageUrl = p.page || (p.links && (p.links.find(function (l) { return /\.github\.io\//.test(l.url); }) || {}).url) || '';
        allProjects.push({
          anchor: p.id,
          title: p.title,
          shortName: shortTitle(p.title),
          summary: stripHtml(p.tagline || p.short || ''),
          categoryId: catId,
          categoryLabel: catLabel,
          statusLabel: p.status ? p.status.label : (priv ? 'Private Project' : ''),
          isPrivate: priv,
          tags: (p.tags || []).slice(0, 4),
          repoUrl: primaryRepoUrl,
          pageUrl: primaryPageUrl,
          demos: demos
        });
      });

      pushGroupItems(part.groups, catId, catLabel);
    });

    if (portfolio.more_work && portfolio.more_work.groups) {
      pushGroupItems(portfolio.more_work.groups, 'more-work', 'More Work');
    }

    return allProjects;
  }

  /* ---------- Interactive 3-Slot Rolling Coverflow Controller ---------- */
  function mountShowreel(allProjects, portfolio) {
    var root = document.getElementById('showreel-app');
    if (!root) return;

    if (!allProjects.length) {
      root.innerHTML = '<div class="sr-empty"><h2>No projects found</h2><p>Return to the <a href="index.html">main portfolio</a>.</p></div>';
      return;
    }

    var prof = (portfolio && portfolio.profile) || {};
    var job = (portfolio && portfolio.experience && portfolio.experience[0]) || null;
    var roleText = prof.role || 'Computer Vision, Machine Learning & Robotics Software Engineer';
    var bioLine = 'I build computer vision, machine learning, and robotics software — plus the tools around them. Browse, replay, or open any project below to dive deeper.';
    var nowLine = job ? (job.role + ' · ' + job.org) : '';

    // Build dynamic category tabs (All + distinct categories in source order)
    var categories = [{ id: 'all', label: 'All', count: allProjects.length }];
    var catMap = {};
    allProjects.forEach(function (pr) {
      if (!catMap[pr.categoryId]) {
        catMap[pr.categoryId] = { id: pr.categoryId, label: pr.categoryLabel, count: 0 };
        categories.push(catMap[pr.categoryId]);
      }
      catMap[pr.categoryId].count += 1;
    });

    // Render static shell once
    root.innerHTML =
      '<div class="sr-topbar">' +
        '<div class="sr-heading-group">' +
          '<div class="sr-kicker">' + esc(roleText) + (nowLine ? ('  ·  ' + esc(nowLine)) : '') + '</div>' +
          '<div class="sr-heading-row">' +
            '<h1 class="sr-title">' + esc(prof.name || 'Thippeswamy K.S.') + ' — Work in Motion</h1>' +
          '</div>' +
          '<p class="sr-about-line">' + esc(bioLine) + '</p>' +
        '</div>' +
        '<div class="sr-filters" id="sr-filters" role="tablist" aria-label="Filter projects by category">' +
          categories.map(function (c) {
            return '<button type="button" class="sr-filter-btn' + (c.id === 'all' ? ' active' : '') + '" data-sr-cat="' + esc(c.id) + '" role="tab" aria-selected="' + (c.id === 'all' ? 'true' : 'false') + '">' +
              '<span>' + esc(c.label) + '</span><span class="sr-filter-count">' + c.count + '</span></button>';
          }).join('') +
        '</div>' +
      '</div>' +

      '<section class="sr-stage-wrap" id="sr-stage-wrap" aria-label="3-slot project showreel stage">' +
        '<button type="button" class="sr-nav-arrow prev" id="sr-arrow-prev" data-sr-act="prev" aria-label="Previous project" title="Previous project (←)">‹</button>' +
        '<div class="sr-stage-track" id="sr-track"></div>' +
        '<button type="button" class="sr-nav-arrow next" id="sr-arrow-next" data-sr-act="next" aria-label="Next project" title="Next project (→)">›</button>' +
      '</section>' +

      '<div class="sr-controls-deck" role="toolbar" aria-label="Showreel playback controls">' +
        '<div class="sr-ctrl-group">' +
          '<button type="button" class="sr-ctrl-btn icon-only" data-sr-act="prev" title="Previous project (←)" aria-label="Previous project">‹</button>' +
          '<button type="button" class="sr-ctrl-btn" data-sr-act="replay" id="sr-btn-replay" title="Restart active demo (R)" aria-label="Replay active demo">↺ Replay</button>' +
          '<button type="button" class="sr-ctrl-btn primary-play" data-sr-act="toggle-play" id="sr-btn-play" title="Play or pause (Space)" aria-label="Pause playback" aria-pressed="false">⏸ Pause</button>' +
          '<button type="button" class="sr-ctrl-btn icon-only" data-sr-act="toggle-mute" id="sr-btn-mute" title="Toggle audio" aria-label="Toggle audio" style="display:none">🔇</button>' +
          '<button type="button" class="sr-ctrl-btn icon-only" data-sr-act="next" title="Next project (→)" aria-label="Next project">›</button>' +
        '</div>' +
        '<div class="sr-counter-pill" aria-live="polite">' +
          '<span class="sr-counter-num" id="sr-counter-num"><strong>01</strong> / ' + pad2(allProjects.length) + '</span>' +
          '<span class="sr-counter-sep">·</span>' +
          '<span class="sr-counter-name" id="sr-counter-name"></span>' +
        '</div>' +
        '<div class="sr-ctrl-group">' +
          '<button type="button" class="sr-ctrl-btn is-active" data-sr-act="toggle-auto" id="sr-btn-auto" aria-pressed="true" title="Toggle automatic advance to next project">' +
            '<span class="sr-auto-dot" aria-hidden="true"></span><span id="sr-auto-lbl">Auto-Roll</span>' +
          '</button>' +
          '<button type="button" class="sr-ctrl-btn" data-sr-act="copy-link" title="Copy direct showreel link to this project" aria-label="Copy direct link">🔗 Link</button>' +
        '</div>' +
      '</div>' +

      '<section class="sr-strip-wrap" aria-label="Project quick jump strip">' +
        '<div class="sr-strip-head">' +
          '<strong>Quick Jump · 01 – ' + pad2(allProjects.length) + '</strong>' +
          '<span class="sr-keys-hint"><kbd>←</kbd><kbd>→</kbd> Roll · <kbd>Space</kbd> Play/Pause · <kbd>R</kbd> Replay</span>' +
        '</div>' +
        '<div class="sr-strip" id="sr-strip" role="navigation" aria-label="Numbered project index"></div>' +
      '</section>';

    var stageWrap = document.getElementById('sr-stage-wrap');
    var track = document.getElementById('sr-track');
    var stripEl = document.getElementById('sr-strip');
    var filtersEl = document.getElementById('sr-filters');
    var counterNumEl = document.getElementById('sr-counter-num');
    var counterNameEl = document.getElementById('sr-counter-name');
    var stripHeadStrong = root.querySelector('.sr-strip-head strong');
    var btnPlay = document.getElementById('sr-btn-play');
    var btnMute = document.getElementById('sr-btn-mute');
    var btnAuto = document.getElementById('sr-btn-auto');
    var autoLbl = document.getElementById('sr-auto-lbl');
    var arrowPrev = document.getElementById('sr-arrow-prev');
    var arrowNext = document.getElementById('sr-arrow-next');

    /* ---------- Build 5 Persistent Reusable Card Slots ---------- */
    var SLOTS = ['far-left', 'left', 'center', 'right', 'far-right'];
    function createCardElement() {
      var art = document.createElement('article');
      art.className = 'sr-card';
      art.setAttribute('data-slot', 'hidden');
      art.innerHTML =
        '<div class="sr-media-box">' +
          '<div class="sr-ambient" aria-hidden="true"></div>' +
          '<div class="sr-poster-layer"></div>' +
          '<div class="sr-active-layer"></div>' +
          '<div class="sr-media-hud">' +
            '<div class="sr-hud-left">' +
              '<span class="sr-pill idx" data-el="idx">01</span>' +
              '<span class="sr-pill cat" data-el="cat"></span>' +
              '<span class="sr-pill" data-el="mtype">VIDEO</span>' +
            '</div>' +
            '<div class="sr-hud-right">' +
              '<span class="sr-pill status-private" data-el="status" style="display:none"></span>' +
              '<span class="sr-pill state-paused" data-el="paused">PAUSED</span>' +
            '</div>' +
          '</div>' +
          '<div class="sr-side-cue" aria-hidden="true"><span data-el="cue">Roll to Spotlight</span></div>' +
          '<div class="sr-feedback-icon" data-el="feedback" aria-hidden="true"></div>' +
          '<div class="sr-progress-track" aria-hidden="true"><span class="sr-progress-fill" data-el="prog"></span></div>' +
        '</div>' +
        '<div class="sr-card-body">' +
          '<div class="sr-demo-bar">' +
            '<span class="sr-demo-caption" data-el="caption"></span>' +
            '<div class="sr-demo-switcher" data-el="switcher" hidden>' +
              '<button type="button" class="sr-demo-step" data-sr-demo-step="-1" title="Previous demo clip" aria-label="Previous demo clip">‹</button>' +
              '<span class="sr-demo-label" data-el="demo-lbl">1 / 1</span>' +
              '<div class="sr-demo-dots" data-el="dots" role="tablist" aria-label="Select project demo"></div>' +
              '<button type="button" class="sr-demo-step" data-sr-demo-step="1" title="Next demo clip" aria-label="Next demo clip">›</button>' +
            '</div>' +
          '</div>' +
          '<div class="sr-project-head">' +
            '<a class="sr-title-link" data-el="title-link" href="index.html">' +
              '<span data-el="title"></span><span class="sr-title-arrow" aria-hidden="true">↗</span>' +
            '</a>' +
            '<p class="sr-desc" data-el="desc"></p>' +
          '</div>' +
          '<div class="sr-card-foot">' +
            '<div class="sr-tags" data-el="tags"></div>' +
            '<div class="sr-card-ctas">' +
              '<a class="sr-ext-pill" data-el="repo-link" href="#" target="_blank" rel="noopener" style="display:none">GitHub ↗</a>' +
              '<a class="btn primary sr-details-cta" data-el="details-cta" href="index.html">Explore Project ↗</a>' +
            '</div>' +
          '</div>' +
        '</div>';
      return {
        el: art,
        mediaBox: art.querySelector('.sr-media-box'),
        ambient: art.querySelector('.sr-ambient'),
        posterLayer: art.querySelector('.sr-poster-layer'),
        activeLayer: art.querySelector('.sr-active-layer'),
        idxEl: art.querySelector('[data-el="idx"]'),
        catEl: art.querySelector('[data-el="cat"]'),
        mtypeEl: art.querySelector('[data-el="mtype"]'),
        statusEl: art.querySelector('[data-el="status"]'),
        cueEl: art.querySelector('[data-el="cue"]'),
        feedbackEl: art.querySelector('[data-el="feedback"]'),
        progEl: art.querySelector('[data-el="prog"]'),
        captionEl: art.querySelector('[data-el="caption"]'),
        switcherEl: art.querySelector('[data-el="switcher"]'),
        demoLblEl: art.querySelector('[data-el="demo-lbl"]'),
        dotsEl: art.querySelector('[data-el="dots"]'),
        titleLinkEl: art.querySelector('[data-el="title-link"]'),
        titleEl: art.querySelector('[data-el="title"]'),
        descEl: art.querySelector('[data-el="desc"]'),
        tagsEl: art.querySelector('[data-el="tags"]'),
        repoLinkEl: art.querySelector('[data-el="repo-link"]'),
        detailsCtaEl: art.querySelector('[data-el="details-cta"]'),
        projIdx: -1,
        demoIdx: 0
      };
    }

    // Ring of 5 card slots: ring[0]=far-left, ring[1]=left, ring[2]=center, ring[3]=right, ring[4]=far-right
    var ring = [];
    for (var ri = 0; ri < 5; ri++) {
      var cObj = createCardElement();
      track.appendChild(cObj.el);
      ring.push(cObj);
    }

    /* ---------- State ---------- */
    var state = {
      category: 'all',
      list: allProjects.slice(),
      idx: 0,
      demoIdx: 0,
      isPlaying: !REDUCED,
      autoRoll: !REDUCED,
      isMuted: true,
      hoveringCenter: false,
      activeVideo: null,
      autoTimer: null,
      progressRaf: null,
      slideStartMs: 0,
      pausedElapsedMs: 0,
      toastTimer: null
    };

    function wrap(n, len) {
      if (!len) return 0;
      return ((n % len) + len) % len;
    }

    function currentProject() {
      return state.list[state.idx] || null;
    }

    function currentDemo() {
      var pr = currentProject();
      if (!pr || !pr.demos.length) return null;
      return pr.demos[wrap(state.demoIdx, pr.demos.length)];
    }

    function showToast(msg) {
      var t = document.getElementById('toast');
      if (!t) return;
      t.textContent = msg;
      t.classList.add('show');
      clearTimeout(state.toastTimer);
      state.toastTimer = setTimeout(function () { t.classList.remove('show'); }, 1800);
    }

    function flashFeedback(symbol) {
      var centerCard = ring[2];
      if (!centerCard || !centerCard.feedbackEl) return;
      centerCard.feedbackEl.textContent = symbol;
      centerCard.feedbackEl.classList.remove('pop');
      void centerCard.feedbackEl.offsetWidth;
      centerCard.feedbackEl.classList.add('pop');
    }

    /* ---------- Strictly Single Active <video> Lifecycle ---------- */
    function clearTimers() {
      if (state.autoTimer) {
        clearTimeout(state.autoTimer);
        state.autoTimer = null;
      }
      if (state.progressRaf) {
        cancelAnimationFrame(state.progressRaf);
        state.progressRaf = null;
      }
    }

    function destroyActiveMedia() {
      clearTimers();
      if (state.activeVideo) {
        try { state.activeVideo.pause(); } catch (e) {}
        state.activeVideo.removeAttribute('src');
        try { state.activeVideo.load(); } catch (e) {}
        state.activeVideo = null;
      }
      ring.forEach(function (card) {
        if (card.activeLayer.firstChild) card.activeLayer.innerHTML = '';
        card.progEl.style.width = '0%';
        card.el.classList.remove('is-paused');
      });
    }

    /* ---------- Hydrate Card Metadata & Crisp Poster ---------- */
    function renderPosterInto(card, project, demo) {
      var posterUrl = (demo && (demo.poster || (demo.type !== 'video' ? demo.src : ''))) || '';
      var contain = shouldContain(demo);
      card.mediaBox.classList.toggle('fit-contain', contain);
      card.ambient.style.backgroundImage = posterUrl ? 'url("' + posterUrl.replace(/"/g, '\\"') + '")' : '';

      if (posterUrl) {
        var img = document.createElement('img');
        img.className = 'sr-poster-img';
        img.src = posterUrl;
        img.alt = (demo && demo.title) || project.title;
        img.decoding = 'async';
        img.loading = 'eager';
        img.addEventListener('error', function () {
          card.posterLayer.innerHTML =
            '<div class="sr-poster-fallback"><div class="sr-poster-monogram">' + esc(monogram(project.shortName)) + '</div>' +
            '<span>' + esc(project.shortName) + '</span></div>';
        });
        card.posterLayer.innerHTML = '';
        card.posterLayer.appendChild(img);
      } else {
        card.posterLayer.innerHTML =
          '<div class="sr-poster-fallback"><div class="sr-poster-monogram">' + esc(monogram(project.shortName)) + '</div>' +
          '<span>' + esc(project.shortName) + '</span></div>';
      }
    }

    function hydrateCard(card, listIndex, demoIndex) {
      var len = state.list.length;
      if (!len) return;
      var pIdx = wrap(listIndex, len);
      var pr = state.list[pIdx];
      var dIdx = wrap(demoIndex || 0, pr.demos.length);
      var demo = pr.demos[dIdx];

      card.projIdx = pIdx;
      card.demoIdx = dIdx;
      card.el.setAttribute('data-anchor', pr.anchor);
      card.el.setAttribute('data-proj-idx', String(pIdx));

      renderPosterInto(card, pr, demo);

      card.idxEl.textContent = pad2(pIdx + 1) + ' / ' + pad2(len);
      card.catEl.textContent = pr.categoryLabel;
      card.mtypeEl.textContent = demoTypeBadge(demo);

      if (pr.isPrivate && pr.statusLabel) {
        card.statusEl.textContent = pr.statusLabel;
        card.statusEl.style.display = '';
      } else {
        card.statusEl.style.display = 'none';
      }

      card.captionEl.textContent = (demo && demo.title) || pr.title;
      card.captionEl.title = card.captionEl.textContent;

      if (pr.demos.length > 1) {
        card.switcherEl.hidden = false;
        card.demoLblEl.textContent = 'Demo ' + (dIdx + 1) + '/' + pr.demos.length;
        card.dotsEl.innerHTML = pr.demos.map(function (dm, i) {
          return '<button type="button" class="sr-demo-dot' + (i === dIdx ? ' active' : '') + '" data-sr-demo-idx="' + i + '" title="' + esc(dm.title || ('Demo ' + (i + 1))) + '" aria-label="Demo ' + (i + 1) + ' of ' + pr.demos.length + '" aria-selected="' + (i === dIdx ? 'true' : 'false') + '"></button>';
        }).join('');
      } else {
        card.switcherEl.hidden = true;
        card.dotsEl.innerHTML = '';
      }

      card.titleEl.textContent = pr.title;
      applyDetailsLinkAttrs(card.titleLinkEl, pr.anchor);
      card.descEl.textContent = pr.summary || pr.title;

      card.tagsEl.innerHTML = (pr.tags || []).map(function (t) {
        return '<span class="sr-tag">' + esc(t) + '</span>';
      }).join('');

      if (pr.repoUrl) {
        card.repoLinkEl.setAttribute('href', pr.repoUrl);
        card.repoLinkEl.style.display = '';
      } else {
        card.repoLinkEl.style.display = 'none';
      }

      applyDetailsLinkAttrs(card.detailsCtaEl, pr.anchor);
    }

    function applySlotAttributes() {
      var len = state.list.length;
      ring.forEach(function (card, slotPos) {
        var slotName = SLOTS[slotPos];
        // Handle small filtered sets cleanly without duplicate side previews
        if (len === 1 && slotPos !== 2) {
          slotName = 'hidden';
        } else if (len === 2 && (slotPos === 0 || slotPos === 1 || slotPos === 4)) {
          slotName = 'hidden';
        } else if (len === 3 && (slotPos === 0 || slotPos === 4)) {
          slotName = 'hidden';
        }
        card.el.setAttribute('data-slot', slotName);
        if (slotName === 'left') {
          card.el.setAttribute('tabindex', '0');
          card.el.setAttribute('role', 'button');
          card.el.setAttribute('aria-label', 'Roll previous project into spotlight');
          card.cueEl.textContent = '‹ Roll to Spotlight';
        } else if (slotName === 'right') {
          card.el.setAttribute('tabindex', '0');
          card.el.setAttribute('role', 'button');
          card.el.setAttribute('aria-label', 'Roll next project into spotlight');
          card.cueEl.textContent = 'Roll to Spotlight ›';
        } else {
          card.el.removeAttribute('tabindex');
          card.el.removeAttribute('role');
          card.el.removeAttribute('aria-label');
        }
      });
    }

    /* ---------- Center Active Media Mounting & Progress ---------- */
    function updateTransportUI() {
      var pr = currentProject();
      var demo = currentDemo();
      var len = state.list.length;

      if (btnPlay) {
        btnPlay.textContent = state.isPlaying ? '⏸ Pause' : '▶ Play';
        btnPlay.setAttribute('aria-pressed', String(!state.isPlaying));
        btnPlay.setAttribute('aria-label', state.isPlaying ? 'Pause playback' : 'Resume playback');
      }
      if (btnMute) {
        var hasAudio = !!(demo && demo.type === 'video' && demo.hasAudio);
        btnMute.style.display = hasAudio ? '' : 'none';
        btnMute.textContent = state.isMuted ? '🔇' : '🔊';
        btnMute.title = state.isMuted ? 'Unmute audio' : 'Mute audio';
      }
      if (btnAuto && autoLbl) {
        btnAuto.classList.toggle('is-active', state.autoRoll);
        btnAuto.setAttribute('aria-pressed', String(state.autoRoll));
        autoLbl.textContent = state.autoRoll ? 'Auto-Roll' : 'Manual';
      }
      if (arrowPrev) arrowPrev.disabled = len < 2;
      if (arrowNext) arrowNext.disabled = len < 2;

      var centerCard = ring[2];
      if (centerCard) {
        centerCard.el.classList.toggle('is-paused', !state.isPlaying);
      }

      if (pr) {
        counterNumEl.innerHTML = '<strong>' + pad2(state.idx + 1) + '</strong> / ' + pad2(len);
        counterNameEl.textContent = pr.shortName;
        counterNameEl.title = pr.title;
      }
    }

    function scheduleAutoAdvance(remainingMs) {
      clearTimers();
      var centerCard = ring[2];
      if (!centerCard) return;

      var demo = currentDemo();
      var isVid = !!(demo && demo.type === 'video' && state.activeVideo);
      var targetMs = Math.max(250, remainingMs);
      state.slideStartMs = performance.now() - (isVid ? 0 : state.pausedElapsedMs);

      function tick() {
        state.progressRaf = null;
        if (!state.isPlaying || document.hidden) return;
        if (isVid && state.activeVideo) {
          var v = state.activeVideo;
          var capSec = state.autoRoll
            ? Math.min(v.duration || (demo.duration || 12), MAX_VIDEO_PREVIEW_MS / 1000)
            : (v.duration || (demo.duration || 12));
          if (capSec > 0) {
            centerCard.progEl.style.width = Math.min(100, (v.currentTime / capSec) * 100).toFixed(2) + '%';
          }
        } else {
          var elapsed = performance.now() - state.slideStartMs;
          centerCard.progEl.style.width = Math.min(100, (elapsed / IMG_DURATION_MS) * 100).toFixed(2) + '%';
        }
        state.progressRaf = requestAnimationFrame(tick);
      }

      if (state.isPlaying && !document.hidden) {
        state.progressRaf = requestAnimationFrame(tick);
      }

      if (state.autoRoll && state.isPlaying && !state.hoveringCenter && state.list.length > 1 && !document.hidden) {
        state.autoTimer = setTimeout(function () {
          if (state.autoRoll && state.isPlaying && !state.hoveringCenter && !document.hidden) {
            rollBy(1, { fromAuto: true });
          }
        }, targetMs);
      }
    }

    function mountCenterMedia() {
      destroyActiveMedia();
      state.pausedElapsedMs = 0;

      var centerCard = ring[2];
      var pr = currentProject();
      var demo = currentDemo();
      if (!centerCard || !pr || !demo) return;

      // Ensure Center card metadata & exact details href are 100% synchronized
      hydrateCard(centerCard, state.idx, state.demoIdx);
      updateTransportUI();

      var contain = shouldContain(demo);
      centerCard.mediaBox.classList.toggle('fit-contain', contain);

      if (demo.type === 'video') {
        var v = document.createElement('video');
        v.muted = state.isMuted;
        v.playsInline = true;
        v.setAttribute('playsinline', '');
        v.setAttribute('muted', '');
        v.loop = !state.autoRoll || state.list.length < 2;
        v.preload = 'metadata';
        if (demo.poster) v.poster = demo.poster;
        if (contain) v.className = 'is-contain';
        v.src = demo.src;

        v.addEventListener('loadedmetadata', function () {
          if (state.activeVideo !== v) return;
          var fitC = shouldContain({ fit: demo.fit, width: v.videoWidth || demo.width, height: v.videoHeight || demo.height });
          centerCard.mediaBox.classList.toggle('fit-contain', fitC);
          v.classList.toggle('is-contain', fitC);
        });

        v.addEventListener('ended', function () {
          if (state.activeVideo !== v) return;
          if (state.autoRoll && state.isPlaying && !state.hoveringCenter && state.list.length > 1) {
            rollBy(1, { fromAuto: true });
          } else if (state.isPlaying) {
            v.currentTime = 0;
            v.play().catch(function () {});
          }
        });

        v.addEventListener('error', function () {
          if (state.activeVideo !== v) return;
          // Graceful fallback: keep crisp poster underneath & remove failed video decoder
          state.activeVideo = null;
          centerCard.activeLayer.innerHTML = '';
          centerCard.mtypeEl.textContent = 'POSTER PREVIEW';
          scheduleAutoAdvance(IMG_DURATION_MS);
        });

        centerCard.activeLayer.innerHTML = '';
        centerCard.activeLayer.appendChild(v);
        state.activeVideo = v;

        if (state.isPlaying) {
          v.play().catch(function () {});
          var capMs = demo.duration
            ? Math.min(Math.round(demo.duration * 1000) + 350, MAX_VIDEO_PREVIEW_MS)
            : MAX_VIDEO_PREVIEW_MS;
          scheduleAutoAdvance(capMs);
        }
      } else {
        // Image or architecture diagram
        var img = document.createElement('img');
        img.src = demo.src;
        img.alt = demo.title || pr.title;
        img.decoding = 'async';
        img.className = 'sr-active-img' + (contain ? ' is-contain' : '') + (!contain && !REDUCED ? ' kenburns' : '');
        img.addEventListener('error', function () {
          centerCard.activeLayer.innerHTML = '';
        });
        centerCard.activeLayer.innerHTML = '';
        centerCard.activeLayer.appendChild(img);

        if (state.isPlaying) {
          scheduleAutoAdvance(IMG_DURATION_MS);
        }
      }
    }

    /* ---------- Sync Strip, Hash & URL State ---------- */
    function syncUrlHash() {
      var pr = currentProject();
      if (!pr) return;
      var desired = '#' + pr.anchor;
      if (location.hash !== desired) {
        try { history.replaceState(null, '', desired); } catch (e) {}
      }
    }

    function renderStrip() {
      var len = state.list.length;
      if (stripHeadStrong) {
        stripHeadStrong.textContent = 'Quick Jump · 01 – ' + pad2(len);
      }
      stripEl.innerHTML = state.list.map(function (pr, i) {
        var hasVid = pr.demos.some(function (d) { return d.type === 'video'; });
        return '<button type="button" class="sr-num-btn' + (i === state.idx ? ' active' : '') + '" data-sr-idx="' + i + '" data-tip="' +
          esc(pad2(i + 1) + ' · ' + pr.shortName + ' (' + pr.demos.length + ')') +
          '" title="' + esc(pr.title) + '" aria-label="Jump to project ' + pad2(i + 1) + ': ' + esc(pr.title) + '"' +
          (i === state.idx ? ' aria-current="true"' : '') + '>' +
          '<span>' + pad2(i + 1) + '</span><span class="sr-num-dot' + (hasVid ? '' : ' is-img') + '" aria-hidden="true"></span></button>';
      }).join('');
    }

    function syncStripActive() {
      var btns = stripEl.querySelectorAll('.sr-num-btn');
      for (var i = 0; i < btns.length; i++) {
        var act = i === state.idx;
        btns[i].classList.toggle('active', act);
        if (act) {
          btns[i].setAttribute('aria-current', 'true');
          if (window.innerWidth <= 820 && btns[i].scrollIntoView) {
            btns[i].scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', inline: 'center', block: 'nearest' });
          }
        } else {
          btns[i].removeAttribute('aria-current');
        }
      }
    }

    /* ---------- Rolling Transitions (True 3-Slot Ring Rotation) ---------- */
    function hydrateAllRingSlots(instant) {
      var len = state.list.length;
      if (instant) {
        ring.forEach(function (c) { c.el.classList.add('no-anim'); });
      }
      var offsets = [-2, -1, 0, 1, 2];
      for (var i = 0; i < 5; i++) {
        var targetPIdx = wrap(state.idx + offsets[i], len);
        hydrateCard(ring[i], targetPIdx, i === 2 ? state.demoIdx : 0);
      }
      applySlotAttributes();
      if (instant) {
        void track.offsetWidth;
        ring.forEach(function (c) { c.el.classList.remove('no-anim'); });
      }
    }

    function rollBy(step, opts) {
      opts = opts || {};
      var len = state.list.length;
      if (len < 2) return;

      destroyActiveMedia();
      state.idx = wrap(state.idx + step, len);
      state.demoIdx = 0;

      if (step === 1 && len >= 3) {
        // Rotate ring forward: far-left recycles instantaneously to far-right, all visible slots glide smoothly
        var recycled = ring.shift();
        recycled.el.classList.add('no-anim');
        recycled.el.setAttribute('data-slot', 'far-right');
        hydrateCard(recycled, wrap(state.idx + 2, len), 0);
        void recycled.el.offsetWidth;
        recycled.el.classList.remove('no-anim');
        ring.push(recycled);
        // Ensure incoming right slot (formerly far-right) matches idx + 1 even after a distant jump
        var wantRight = wrap(state.idx + 1, len);
        if (ring[3].projIdx !== wantRight) hydrateCard(ring[3], wantRight, 0);
        applySlotAttributes();
      } else if (step === -1 && len >= 3) {
        // Rotate ring backward: far-right recycles instantaneously to far-left
        var recycledBack = ring.pop();
        recycledBack.el.classList.add('no-anim');
        recycledBack.el.setAttribute('data-slot', 'far-left');
        hydrateCard(recycledBack, wrap(state.idx - 2, len), 0);
        void recycledBack.el.offsetWidth;
        recycledBack.el.classList.remove('no-anim');
        ring.unshift(recycledBack);
        // Ensure incoming left slot (formerly far-left) matches idx - 1 even after a distant jump
        var wantLeft = wrap(state.idx - 1, len);
        if (ring[1].projIdx !== wantLeft) hydrateCard(ring[1], wantLeft, 0);
        applySlotAttributes();
      } else {
        hydrateAllRingSlots(false);
      }

      syncStripActive();
      syncUrlHash();
      mountCenterMedia();
    }

    function jumpToIndex(targetIdx) {
      var len = state.list.length;
      if (!len) return;
      var nextIdx = wrap(targetIdx, len);
      if (nextIdx === state.idx) {
        replayActive();
        return;
      }
      if (nextIdx === wrap(state.idx + 1, len)) {
        rollBy(1);
        return;
      }
      if (nextIdx === wrap(state.idx - 1, len)) {
        rollBy(-1);
        return;
      }

      // Distant jump: determine shortest direction and glide cleanly into Center without mid-flight text flicker
      var forwardDist = wrap(nextIdx - state.idx, len);
      var backwardDist = wrap(state.idx - nextIdx, len);
      var goForward = forwardDist <= backwardDist;

      destroyActiveMedia();
      state.idx = nextIdx;
      state.demoIdx = 0;

      if (!REDUCED && len >= 3) {
        var c0 = ring[0], c1 = ring[1], c2 = ring[2], c3 = ring[3], c4 = ring[4];
        if (goForward) {
          // Old center (c2) glides out to far-left; c4 enters from far-right -> center; c0 enters far-left -> left; c3 enters far-right -> right
          c0.el.classList.add('no-anim'); c0.el.setAttribute('data-slot', 'far-left'); hydrateCard(c0, wrap(state.idx - 1, len), 0);
          c4.el.classList.add('no-anim'); c4.el.setAttribute('data-slot', 'far-right'); hydrateCard(c4, state.idx, 0);
          c3.el.classList.add('no-anim'); c3.el.setAttribute('data-slot', 'far-right'); hydrateCard(c3, wrap(state.idx + 1, len), 0);
          c1.el.classList.add('no-anim'); c1.el.setAttribute('data-slot', 'far-right'); hydrateCard(c1, wrap(state.idx + 2, len), 0);
          void track.offsetWidth;
          c0.el.classList.remove('no-anim');
          c4.el.classList.remove('no-anim');
          c3.el.classList.remove('no-anim');
          c1.el.classList.remove('no-anim');
          ring = [c2, c0, c4, c3, c1];
        } else {
          // Old center (c2) glides out to far-right; c0 enters from far-left -> center; c4 enters far-right -> right; c1 enters far-left -> left
          c4.el.classList.add('no-anim'); c4.el.setAttribute('data-slot', 'far-right'); hydrateCard(c4, wrap(state.idx + 1, len), 0);
          c0.el.classList.add('no-anim'); c0.el.setAttribute('data-slot', 'far-left'); hydrateCard(c0, state.idx, 0);
          c1.el.classList.add('no-anim'); c1.el.setAttribute('data-slot', 'far-left'); hydrateCard(c1, wrap(state.idx - 1, len), 0);
          c3.el.classList.add('no-anim'); c3.el.setAttribute('data-slot', 'far-left'); hydrateCard(c3, wrap(state.idx - 2, len), 0);
          void track.offsetWidth;
          c4.el.classList.remove('no-anim');
          c0.el.classList.remove('no-anim');
          c1.el.classList.remove('no-anim');
          c3.el.classList.remove('no-anim');
          ring = [c3, c1, c0, c4, c2];
        }
        applySlotAttributes();
      } else {
        hydrateAllRingSlots(true);
      }

      syncStripActive();
      syncUrlHash();
      mountCenterMedia();
    }

    /* ---------- Playback Controls ---------- */
    function replayActive() {
      var demo = currentDemo();
      if (!demo) return;
      state.isPlaying = true;
      state.pausedElapsedMs = 0;
      updateTransportUI();
      flashFeedback('↺');

      if (demo.type === 'video' && state.activeVideo) {
        try {
          state.activeVideo.currentTime = 0;
          state.activeVideo.play().catch(function () {});
        } catch (e) {}
        var capMs = demo.duration
          ? Math.min(Math.round(demo.duration * 1000) + 350, MAX_VIDEO_PREVIEW_MS)
          : MAX_VIDEO_PREVIEW_MS;
        scheduleAutoAdvance(capMs);
      } else {
        mountCenterMedia();
      }
    }

    function togglePlay() {
      state.isPlaying = !state.isPlaying;
      updateTransportUI();
      flashFeedback(state.isPlaying ? '▶' : '⏸');

      var demo = currentDemo();
      if (state.isPlaying) {
        if (demo && demo.type === 'video' && state.activeVideo) {
          state.activeVideo.play().catch(function () {});
          var remSec = Math.max(1, (Math.min(state.activeVideo.duration || (demo.duration || 12), MAX_VIDEO_PREVIEW_MS / 1000)) - state.activeVideo.currentTime);
          scheduleAutoAdvance(remSec * 1000);
        } else {
          var remImg = Math.max(800, IMG_DURATION_MS - state.pausedElapsedMs);
          scheduleAutoAdvance(remImg);
        }
      } else {
        if (demo && demo.type === 'video' && state.activeVideo) {
          try { state.activeVideo.pause(); } catch (e) {}
        } else {
          state.pausedElapsedMs = Math.min(IMG_DURATION_MS, Math.max(0, performance.now() - state.slideStartMs));
        }
        clearTimers();
      }
    }

    function toggleMute() {
      state.isMuted = !state.isMuted;
      if (state.activeVideo) {
        state.activeVideo.muted = state.isMuted;
      }
      updateTransportUI();
    }

    function toggleAutoRoll() {
      state.autoRoll = !state.autoRoll;
      if (state.activeVideo) {
        state.activeVideo.loop = !state.autoRoll || state.list.length < 2;
      }
      updateTransportUI();
      if (state.autoRoll && state.isPlaying && !state.hoveringCenter) {
        var demo = currentDemo();
        if (demo && demo.type === 'video' && state.activeVideo) {
          var remSec = Math.max(2, (Math.min(state.activeVideo.duration || 12, MAX_VIDEO_PREVIEW_MS / 1000)) - state.activeVideo.currentTime);
          scheduleAutoAdvance(remSec * 1000);
        } else {
          scheduleAutoAdvance(Math.max(1500, IMG_DURATION_MS - state.pausedElapsedMs));
        }
      } else {
        if (state.autoTimer) {
          clearTimeout(state.autoTimer);
          state.autoTimer = null;
        }
      }
      showToast(state.autoRoll ? 'Auto-Roll enabled' : 'Manual mode — Auto-Roll paused');
    }

    function selectDemo(nextDemoIdx) {
      var pr = currentProject();
      if (!pr || pr.demos.length < 2) return;
      state.demoIdx = wrap(nextDemoIdx, pr.demos.length);
      state.isPlaying = true;
      mountCenterMedia();
    }

    function selectCategory(catId, preferredAnchor) {
      state.category = catId;
      state.list = catId === 'all'
        ? allProjects.slice()
        : allProjects.filter(function (pr) { return pr.categoryId === catId; });

      var keepIdx = 0;
      if (preferredAnchor) {
        for (var i = 0; i < state.list.length; i++) {
          if (state.list[i].anchor === preferredAnchor) { keepIdx = i; break; }
        }
      }
      state.idx = keepIdx;
      state.demoIdx = 0;

      // Update filter buttons UI
      filtersEl.querySelectorAll('[data-sr-cat]').forEach(function (b) {
        var act = b.getAttribute('data-sr-cat') === catId;
        b.classList.toggle('active', act);
        b.setAttribute('aria-selected', String(act));
      });

      renderStrip();
      hydrateAllRingSlots(true);
      syncUrlHash();
      mountCenterMedia();
    }

    function copyCurrentLink() {
      var pr = currentProject();
      if (!pr) return;
      var url = (P.showreelShareUrl)
        ? P.showreelShareUrl(pr.anchor)
        : ('https://thippeswammy.github.io/s/' + encodeURIComponent(pr.anchor) + '.html');
      if (P.copyText) {
        P.copyText(url).then(function (ok) {
          showToast(ok ? 'Showreel share link copied (with thumbnail preview)' : url);
        });
      } else {
        showToast(url);
      }
    }

    /* ---------- Event Binding ---------- */
    root.addEventListener('click', function (e) {
      // Category filter pills
      var catBtn = e.target.closest('[data-sr-cat]');
      if (catBtn) {
        var curAnchor = currentProject() ? currentProject().anchor : '';
        selectCategory(catBtn.getAttribute('data-sr-cat'), curAnchor);
        return;
      }

      // Transport & nav buttons
      var actBtn = e.target.closest('[data-sr-act]');
      if (actBtn) {
        var act = actBtn.getAttribute('data-sr-act');
        if (act === 'prev') rollBy(-1);
        else if (act === 'next') rollBy(1);
        else if (act === 'replay') replayActive();
        else if (act === 'toggle-play') togglePlay();
        else if (act === 'toggle-mute') toggleMute();
        else if (act === 'toggle-auto') toggleAutoRoll();
        else if (act === 'copy-link') copyCurrentLink();
        return;
      }

      // Numbered project strip jump
      var numBtn = e.target.closest('[data-sr-idx]');
      if (numBtn) {
        var idx = parseInt(numBtn.getAttribute('data-sr-idx'), 10);
        if (!isNaN(idx)) jumpToIndex(idx);
        return;
      }

      // Multi-demo step / dot buttons inside Center card
      var dStep = e.target.closest('[data-sr-demo-step]');
      if (dStep) {
        e.stopPropagation();
        var delta = parseInt(dStep.getAttribute('data-sr-demo-step'), 10);
        if (!isNaN(delta)) selectDemo(state.demoIdx + delta);
        return;
      }
      var dDot = e.target.closest('[data-sr-demo-idx]');
      if (dDot) {
        e.stopPropagation();
        var dIdx = parseInt(dDot.getAttribute('data-sr-demo-idx'), 10);
        if (!isNaN(dIdx)) selectDemo(dIdx);
        return;
      }

      // Guarantee 100% accurate navigation for details CTA & active project title link
      var detailLink = e.target.closest('[data-el="details-cta"], [data-el="title-link"]');
      if (detailLink) {
        var activePr = currentProject();
        if (activePr) {
          applyDetailsLinkAttrs(detailLink, activePr.anchor);
        }
        return;
      }

      // Click Left or Right preview card -> smoothly roll into Center Spotlight!
      var sideCard = e.target.closest('.sr-card[data-slot="left"], .sr-card[data-slot="right"]');
      if (sideCard) {
        var slot = sideCard.getAttribute('data-slot');
        if (slot === 'left') rollBy(-1);
        else if (slot === 'right') rollBy(1);
        return;
      }

      // Click Center media viewport -> Play / Pause toggle
      var centerMedia = e.target.closest('.sr-card[data-slot="center"] .sr-media-box');
      if (centerMedia) {
        togglePlay();
      }
    });

    // Double-click Center media viewport -> instant Replay
    track.addEventListener('dblclick', function (e) {
      if (e.target.closest('.sr-card[data-slot="center"] .sr-media-box')) {
        replayActive();
      }
    });

    // Keyboard activation on focused Left/Right preview cards
    track.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var sideCard = e.target.closest('.sr-card[data-slot="left"], .sr-card[data-slot="right"]');
      if (!sideCard) return;
      e.preventDefault();
      rollBy(sideCard.getAttribute('data-slot') === 'left' ? -1 : 1);
    });

    // Gently pause auto-advance countdown while hovering over the active Center card
    track.addEventListener('pointerenter', function (e) {
      if (ring[2] && e.target === ring[2].el) {
        state.hoveringCenter = true;
        if (state.autoTimer) { clearTimeout(state.autoTimer); state.autoTimer = null; }
      }
    }, true);

    track.addEventListener('pointerleave', function (e) {
      if (ring[2] && e.target === ring[2].el) {
        state.hoveringCenter = false;
        if (state.autoRoll && state.isPlaying && !document.hidden) {
          var demo = currentDemo();
          if (demo && demo.type === 'video' && state.activeVideo) {
            var remSec = Math.max(2, (Math.min(state.activeVideo.duration || 12, MAX_VIDEO_PREVIEW_MS / 1000)) - state.activeVideo.currentTime);
            scheduleAutoAdvance(remSec * 1000);
          } else {
            scheduleAutoAdvance(Math.max(1500, IMG_DURATION_MS - state.pausedElapsedMs));
          }
        }
      }
    }, true);

    // Touch swipe support on the 3-slot stage
    var touchStartX = 0, touchStartY = 0, touchActive = false;
    stageWrap.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) return;
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
      touchActive = true;
    }, { passive: true });

    stageWrap.addEventListener('touchend', function (e) {
      if (!touchActive || !e.changedTouches.length) return;
      touchActive = false;
      var dx = e.changedTouches[0].clientX - touchStartX;
      var dy = e.changedTouches[0].clientY - touchStartY;
      if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        rollBy(dx < 0 ? 1 : -1);
      }
    }, { passive: true });

    // Global Keyboard Shortcuts: ArrowLeft, ArrowRight, Space, R
    document.addEventListener('keydown', function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || (e.target && e.target.isContentEditable)) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        rollBy(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        rollBy(1);
      } else if (e.code === 'Space' || e.key === ' ') {
        if (tag === 'button' || tag === 'a') return;
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        replayActive();
      }
    });

    // Deep-link hash navigation (showreel.html#<project-anchor>)
    function navigateToAnchor(rawHash, instant) {
      var id = decodeURIComponent(String(rawHash || '').replace(/^#/, ''));
      if (!id) return false;
      for (var i = 0; i < state.list.length; i++) {
        if (state.list[i].anchor === id) {
          if (instant) {
            state.idx = i;
            state.demoIdx = 0;
            renderStrip();
            hydrateAllRingSlots(true);
            mountCenterMedia();
          } else {
            jumpToIndex(i);
          }
          return true;
        }
      }
      // If hash belongs to another category, switch back to All and focus it
      if (state.category !== 'all') {
        for (var j = 0; j < allProjects.length; j++) {
          if (allProjects[j].anchor === id) {
            selectCategory('all', id);
            return true;
          }
        }
      }
      return false;
    }

    window.addEventListener('hashchange', function () {
      navigateToAnchor(location.hash, false);
    });

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        clearTimers();
        if (state.activeVideo) {
          try { state.activeVideo.pause(); } catch (e) {}
        }
      } else if (state.isPlaying) {
        if (state.activeVideo) {
          var v = state.activeVideo;
          v.play().catch(function () {});
          var dur = (v.duration && isFinite(v.duration)) ? Math.min(v.duration, MAX_VIDEO_PREVIEW_MS / 1000) : (MAX_VIDEO_PREVIEW_MS / 1000);
          var remMs = Math.max(900, (dur - (v.currentTime || 0)) * 1000);
          scheduleAutoAdvance(remMs);
        } else {
          scheduleAutoAdvance(IMG_DURATION_MS);
        }
      }
    });

    /* ---------- Initial Mount ---------- */
    if (!location.hash || !navigateToAnchor(location.hash, true)) {
      renderStrip();
      hydrateAllRingSlots(true);
      syncUrlHash();
      mountCenterMedia();
    }
  }

  /* ---------- Boot Showreel Data ---------- */
  function fetchJsonTimed(url, prePromise, timeoutMs, required) {
    var ctrl = (!prePromise && typeof AbortController !== 'undefined') ? new AbortController() : null;
    var timer = null;
    var p = prePromise || fetch(url, ctrl ? { signal: ctrl.signal } : undefined);
    var timeoutP = new Promise(function (_, reject) {
      timer = setTimeout(function () {
        if (ctrl) { try { ctrl.abort(); } catch (e) {} }
        reject(new Error('Timeout fetching ' + url));
      }, timeoutMs || 8000);
    });
    return Promise.race([p, timeoutP])
      .then(function (r) {
        clearTimeout(timer);
        if (!r || !r.ok) {
          if (required) throw new Error('HTTP ' + (r ? r.status : 'error'));
          return null;
        }
        return r.json();
      })
      .catch(function (err) {
        clearTimeout(timer);
        if (required) throw err;
        return null;
      });
  }

  function fetchShowreelBundle(key, url, prePromise, required, validateFn) {
    var dc = window.Portfolio && window.Portfolio.dataClient;
    if (dc && typeof dc.fetchJson === 'function') {
      return dc.fetchJson(key, url, {
        prePromise: prePromise,
        timeoutMs: 8000,
        required: !!required,
        retries: required ? 2 : 1,
        validate: validateFn
      });
    }
    return fetchJsonTimed(url, prePromise, 8000, required);
  }

  function bootShowreel() {
    var pre = window.__BOOT_FETCH;
    window.__BOOT_FETCH = null;
    var dc = window.Portfolio && window.Portfolio.dataClient;
    var manifestReady = (dc && typeof dc.fetchManifest === 'function')
      ? dc.fetchManifest().catch(function () { return null; })
      : Promise.resolve(null);

    manifestReady.then(function () {
      return Promise.all([
        fetchShowreelBundle('portfolio', 'data/portfolio.json', pre && pre[0], true, function (d) { return !!(d && d.profile && d.parts); }),
        fetchShowreelBundle('github_live', 'data/github_live.json', pre && pre[1], false, function (d) { return !!(d && d.repos); }),
        fetchShowreelBundle('layout', 'data/layout.json', pre && pre[2], false, function (d) { return !!(d && d.profiles); })
      ]);
    })
      .then(function (res) {
        var portfolio = res[0];
        var liveData = res[1] || { repos: {} };
        var layoutData = res[2];
        syncShowreelChrome(portfolio, layoutData);
        var mergedAppearance = Object.assign(
          {},
          (portfolio && portfolio.appearance) || {},
          (activeResolvedLayout && activeResolvedLayout.profile && activeResolvedLayout.profile.appearance) || {},
          { platformId: activePlatformId }
        );
        if (typeof window.__fxApplyConfig === 'function') {
          window.__fxApplyConfig(mergedAppearance);
        } else {
          fallbackApplyTheme(mergedAppearance);
        }
        var projects = buildProjectCatalog(portfolio, liveData, activePlatformId);
        mountShowreel(projects, portfolio);
      })
      .catch(function (err) {
        var root = document.getElementById('showreel-app');
        if (!root) return;
        root.innerHTML =
          '<div class="loading"><div class="loading-card">' +
            '<div class="loading-title">Unable to load showreel</div>' +
            '<div class="loading-sub">' + esc(err && err.message ? err.message : 'Network error') + '</div>' +
            '<a class="btn primary" href="index.html">← Back to Portfolio</a>' +
          '</div></div>';
      });
  }

  bootShowreel();
})(window);
