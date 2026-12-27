/* Core shared namespace, utilities, hierarchical visibility policy, and GitHub Pages/Repo link builders. */
(function (global) {
  'use strict';

  var P = global.Portfolio = global.Portfolio || {};
  P.state = {
    stageRegistry: {},
    detailRegistry: {},
    liveRepos: {},
    liveContribs: null,
    activityData: null,
    hfData: null,
    layoutData: null,
    resolvedLayout: null,
    visibleAnchors: null,
    lenis: null
  };

  /* Modular Section Registry: each section file calls Portfolio.sections.register(name, def). */
  var sectionRegistry = Object.create(null);
  P.sections = {
    register: function (name, def) {
      if (!name || !def) return;
      sectionRegistry[name] = def;
    },
    get: function (name) {
      return sectionRegistry[name] || null;
    },
    list: function () {
      return Object.keys(sectionRegistry);
    }
  };

  var REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var HAS_GSAP = typeof window.gsap !== 'undefined' && typeof window.ScrollTrigger !== 'undefined';
  var HEADER_OFFSET = -96;
  P.REDUCED = REDUCED;
  P.HAS_GSAP = HAS_GSAP;
  P.HEADER_OFFSET = HEADER_OFFSET;

  var ICON = {
    link: '<svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 007.5.5l3-3a5 5 0 00-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 00-7.5-.5l-3 3a5 5 0 007 7l1.7-1.7"/></svg>',
    chev: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 9l6 6 6-6"/></svg>',
    resume: '<svg viewBox="0 0 24 24"><path d="M12 16l-5-5h3V4h4v7h3l-5 5zm-7 2h14v2H5v-2z"/></svg>',
    github: '<svg viewBox="0 0 24 24"><path d="M12 .5a12 12 0 00-3.8 23.4c.6.1.8-.3.8-.6v-2c-3.3.7-4-1.6-4-1.6-.6-1.4-1.4-1.8-1.4-1.8-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1.1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-6 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 016 0C17.3 4.6 18.3 5 18.3 5c.7 1.7.2 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0012 .5z"/></svg>',
    huggingface: '<svg viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-3.25 7.25a1.5 1.5 0 110 3 1.5 1.5 0 010-3zm6.5 0a1.5 1.5 0 110 3 1.5 1.5 0 010-3zM12 18.2c-2.6 0-4.8-1.55-5.65-3.75h1.85c.7 1.35 2.1 2.2 3.8 2.2s3.1-.85 3.8-2.2h1.85c-.85 2.2-3.05 3.75-5.65 3.75z"/></svg>',
    page: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z"/></svg>',
    linkedin: '<svg viewBox="0 0 24 24"><path d="M20.4 20.5h-3.6v-5.6c0-1.3 0-3-1.8-3s-2.1 1.4-2.1 2.9v5.7H9.3V9h3.4v1.6c.5-.9 1.6-1.8 3.4-1.8 3.6 0 4.3 2.4 4.3 5.5v6.2zM5.3 7.4a2.1 2.1 0 110-4.2 2.1 2.1 0 010 4.2zM7.1 20.5H3.5V9h3.6v11.5zM22.2 0H1.8C.8 0 0 .8 0 1.7v20.6c0 .9.8 1.7 1.8 1.7h20.4c1 0 1.8-.8 1.8-1.7V1.7C24 .8 23.2 0 22.2 0z"/></svg>',
    play: '<svg viewBox="0 0 24 24"><path d="M8 5.14v14l11-7-11-7z"/></svg>',
    mail: '<svg viewBox="0 0 24 24"><path d="M20 4H4a2 2 0 00-2 2v12a2 2 0 002 2h16a2 2 0 002-2V6a2 2 0 00-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/></svg>'
  };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); }
  function ext(url) { return /^https?:/.test(url) ? ' target="_blank" rel="noopener"' : ''; }
  function copyBtn(id, label) { return '<button class="copy" data-copy="' + esc(id) + '" title="Copy link to ' + esc(label) + '" aria-label="Copy link to ' + esc(label) + '">' + ICON.link + '</button>'; }
  function tags(list) { return '<div class="tags">' + list.map(function (t) { return '<span class="tag">' + esc(t) + '</span>'; }).join('') + '</div>'; }

  function repoFromUrl(url) {
    if (!url) return null;
    var m = url.match(/github\.com\/([^/?#]+)\/([^/?#]+)/);
    if (!m) return null;
    return m[1] === 'thippeswammy' ? m[2] : (m[1] + '/' + m[2]);
  }

  function formatMonth(iso) {
    if (!iso || iso.length < 7) return '';
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    var parts = iso.split('-');
    var mi = parseInt(parts[1], 10) - 1;
    return (months[mi] || '') + ' ' + parts[0];
  }

  function isPrivateEntry(obj) {
    if (!obj) return false;
    if (obj.private) return true;
    if (obj.status && obj.status.kind === 'private') return true;
    return false;
  }

  function isProjectVisible(obj, platformId) {
    var pid = platformId || (P.state.resolvedLayout && P.state.resolvedLayout.platformId) || null;
    if (P.visibility && P.visibility.isProjectVisible) {
      return P.visibility.isProjectVisible(obj, pid);
    }
    if (!obj) return false;
    if (obj.showProject === false || obj.hidden === true) return false;
    if (obj.visibility && obj.visibility.showProject === false) return false;
    return true;
  }

  function isMediaAllowed(obj, priv, platformId) {
    var pid = platformId || (P.state.resolvedLayout && P.state.resolvedLayout.platformId) || null;
    if (P.visibility && P.visibility.isMediaAllowed) {
      return P.visibility.isMediaAllowed(obj, priv, pid);
    }
    // Hierarchical visibility gate: if the project itself is hidden, its demos are always off
    if (!isProjectVisible(obj, pid)) return false;
    var sd = (obj.visibility && typeof obj.visibility.showDemo === 'boolean') ? obj.visibility.showDemo : obj.showDemo;
    if (sd === false) return false;
    if (priv && sd !== true) return false;
    return true;
  }

  function isGithubPageUrl(url) {
    return window.PortfolioLinks ? window.PortfolioLinks.isGithubPageUrl(url) : /^https?:\/\/[a-z0-9-]+\.github\.io\/.+/i.test(String(url || ''));
  }

  function isGithubRepoUrl(url) {
    return window.PortfolioLinks ? window.PortfolioLinks.isGithubRepoUrl(url) : /^https?:\/\/github\.com\/.+/i.test(String(url || ''));
  }

  function renderActionLink(label, url, baseCls) {
    if (window.PortfolioLinks) return window.PortfolioLinks.renderActionLink(label, url, baseCls);
    return '<a class="' + (baseCls ? baseCls + ' ' : '') + 'ext-link" href="' + esc(url) + '"' + ext(url) + '>' + esc(label) + '</a>';
  }

  function buildDiagramSlides(diagram, fallbackTitle) {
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
  }

  function parseTechTags(techStr) {
    if (!techStr) return [];
    return String(techStr).split(/\s*·\s*/).map(function (s) { return s.trim(); }).filter(Boolean);
  }

  function renderFeatureTechLine(list, max) {
    if (!list || !list.length) return '';
    var shown = max && list.length > max ? list.slice(0, max) : list;
    var extra = list.length - shown.length;
    var text = shown.map(esc).join(' · ') + (extra > 0 ? ' · <span class="f-tech-more">+' + extra + ' more</span>' : '');
    return '<div class="f-tech">' + text + '</div>';
  }

  // Look up live repo data by key, or by the repo's current GitHub name (handles renamed repos)
  function getLiveRepo(name) {
    if (!name) return null;
    if (P.state.liveRepos[name]) return P.state.liveRepos[name];
    for (var k in P.state.liveRepos) {
      if (Object.prototype.hasOwnProperty.call(P.state.liveRepos, k) && P.state.liveRepos[k] && P.state.liveRepos[k].name === name) return P.state.liveRepos[k];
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

  function collectRunners(repoNames) {
    var out = [];
    (repoNames || []).forEach(function (name) {
      var r = getLiveRepo(name);
      if (!r || r.private || !r.runners || !r.runners.length) return;
      r.runners.forEach(function (a) {
        out.push({ repo: name, name: a.name, url: a.url, ext: a.ext, size: a.size });
      });
    });
    return out;
  }

  function copyText(text) {
    var val = String(text == null ? '' : text);
    function execFallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = val;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-9999px';
        ta.style.left = '-9999px';
        document.body.appendChild(ta);
        ta.select();
        ta.setSelectionRange(0, val.length);
        var ok = false;
        try { ok = !!document.execCommand('copy'); } catch (e) { ok = false; }
        ta.remove();
        return ok;
      } catch (e) {
        return false;
      }
    }
    if (navigator.clipboard && window.isSecureContext && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(val).then(function () {
        return true;
      }, function () {
        return execFallback();
      });
    }
    return Promise.resolve(execFallback());
  }

  var SHARE_BASE = 'https://thippeswammy.github.io/';
  function projectShareUrl(anchor) { return SHARE_BASE + 'p/' + encodeURIComponent(anchor) + '.html'; }
  function showreelShareUrl(anchor) { return SHARE_BASE + 's/' + encodeURIComponent(anchor) + '.html'; }

  function renderMetaStrip(repoName) {
    var r = repoName && getLiveRepo(repoName);
    if (!r) return '';
    var bits = [];
    if (r.stars > 0) bits.push('<span class="star">★ ' + r.stars + '</span>');
    if (r.language) bits.push(esc(r.language));
    if (r.pushedAt) bits.push('Updated ' + esc(formatMonth(r.pushedAt)));
    if (!bits.length) return '';
    return '<span class="gh-meta-strip">' + bits.join(' · ') + '</span>';
  }


  P.ICON = ICON;
  P.esc = esc;
  P.slug = slug;
  P.ext = ext;
  P.copyBtn = copyBtn;
  P.tags = tags;
  P.repoFromUrl = repoFromUrl;
  P.formatMonth = formatMonth;
  P.isPrivateEntry = isPrivateEntry;
  P.isProjectVisible = isProjectVisible;
  P.isMediaAllowed = isMediaAllowed;
  P.isGithubPageUrl = isGithubPageUrl;
  P.isGithubRepoUrl = isGithubRepoUrl;
  P.renderActionLink = renderActionLink;
  P.buildDiagramSlides = buildDiagramSlides;
  P.parseTechTags = parseTechTags;
  P.renderFeatureTechLine = renderFeatureTechLine;
  P.getLiveRepo = getLiveRepo;
  P.collectDemos = collectDemos;
  P.collectRunners = collectRunners;
  P.renderMetaStrip = renderMetaStrip;
  P.projectShareUrl = projectShareUrl;
  P.showreelShareUrl = showreelShareUrl;
  P.copyText = copyText;
})(window);
