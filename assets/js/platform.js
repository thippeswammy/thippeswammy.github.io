/* Host-aware platform profile resolver, layout config normalizer, and unified visibility helpers.
   Reads data/layout.json to drive one shared codebase across GitHub Pages and Hugging Face Spaces. */
(function (global) {
  'use strict';

  var P = global.Portfolio = global.Portfolio || {};

  var FALLBACK_LAYOUT = {
    schemaVersion: 1,
    defaultProfile: 'github',
    hostDetection: {
      queryParam: 'view',
      aliases: {
        gh: 'github',
        github: 'github',
        pages: 'github',
        hf: 'huggingface',
        huggingface: 'huggingface',
        space: 'huggingface'
      },
      hostnameRules: [
        { pattern: '(^|\\.)hf\\.space$', profile: 'huggingface' },
        { pattern: '(^|\\.)huggingface\\.co$', profile: 'huggingface' },
        { pattern: '(^|\\.)github\\.io$', profile: 'github' }
      ]
    },
    sections: {
      hero: { module: 'hero', enabled: true, numbered: false, showInNav: false, showInOutline: false },
      activity: { module: 'activity', enabled: true, numbered: false, showHeader: false, navLabel: 'Activity', outlineLabel: 'GitHub Activity', showInNav: true, showInOutline: true },
      huggingface: { module: 'huggingface', enabled: true, numbered: true, kicker: 'Open Hub', title: 'Hugging Face Hub', navLabel: 'Hugging Face', outlineLabel: 'Hugging Face Hub', defaultGroupOpen: 'collapsed', showInNav: true, showInOutline: true, hideHiddenProjectRepos: true },
      experience: { module: 'experience', enabled: true, numbered: true, kicker: 'Career', title: 'Experience', navLabel: 'Experience', outlineLabel: 'Experience', showInNav: true, showInOutline: true },
      'cv-ml': { module: 'project-part', partId: 'cv-ml', enabled: true, numbered: true, kicker: 'Projects', navLabel: 'CV & ML', outlineLabel: 'CV & ML', defaultGroupOpen: 'auto', showInNav: true, showInOutline: true },
      robotics: { module: 'project-part', partId: 'robotics', enabled: true, numbered: true, kicker: 'Projects', navLabel: 'Robotics', outlineLabel: 'Robotics', defaultGroupOpen: 'auto', showInNav: true, showInOutline: true },
      publication: { module: 'publication', enabled: true, numbered: true, kicker: 'Research', title: 'Publication', navLabel: 'Publication', outlineLabel: 'Publication', showInNav: true, showInOutline: true },
      'more-work': { module: 'more-work', enabled: true, numbered: true, kicker: 'Beyond the focus', title: 'More work', navLabel: 'More work', outlineLabel: 'More work', defaultGroupOpen: 'collapsed', showInNav: true, showInOutline: true },
      skills: { module: 'skills', enabled: true, numbered: true, kicker: 'Toolbox', title: 'Skills', navLabel: 'Skills', outlineLabel: 'Skills', showInNav: true, showInOutline: true },
      education: { module: 'education', enabled: true, numbered: true, kicker: 'Background', navLabel: 'Education', outlineLabel: 'Education & Certifications', showInNav: true, showInOutline: true },
      contact: { module: 'contact', enabled: true, numbered: false, navLabel: 'Contact', outlineLabel: 'Contact', isCta: true, showInNav: true, showInOutline: true }
    },
    navExtras: [
      { id: 'showreel', href: 'showreel.html', navLabel: 'Showreel', outlineLabel: 'Interactive Showreel ▶', isExternal: true, preserveViewQuery: true, position: 'before:contact' }
    ],
    profiles: {
      github: {
        label: 'GitHub Pages',
        order: ['hero', 'activity', 'experience', 'cv-ml', 'robotics', 'publication', 'more-work', 'huggingface', 'skills', 'education', 'contact'],
        hero: { ctaOrder: ['resume', 'github', 'showreel', 'huggingface', 'linkedin', 'email'], primaryCta: 'resume', contextPill: null },
        huggingface: { showSpaceButton: true, showGitHubPagesButton: false },
        sectionOverrides: { activity: { numbered: false, showHeader: false }, 'more-work': { defaultGroupOpen: 'collapsed' } }
      },
      huggingface: {
        label: 'Hugging Face Space',
        order: ['hero', 'huggingface', 'cv-ml', 'robotics', 'publication', 'more-work', 'experience', 'activity', 'skills', 'education', 'contact'],
        hero: { ctaOrder: ['huggingface', 'resume', 'showreel', 'github', 'linkedin', 'email'], primaryCta: 'huggingface', contextPill: { label: 'Hugging Face Space · Live mirror of thippeswammy.github.io', url: 'https://thippeswammy.github.io/' } },
        huggingface: { showSpaceButton: false, showGitHubPagesButton: true },
        sectionOverrides: { activity: { numbered: true, showHeader: true }, 'more-work': { defaultGroupOpen: 'collapsed' } }
      }
    }
  };

  function safeLayout(layoutCfg) {
    return (layoutCfg && layoutCfg.profiles && layoutCfg.sections) ? layoutCfg : FALLBACK_LAYOUT;
  }

  function getExplicitViewQuery(layoutCfg) {
    var cfg = safeLayout(layoutCfg);
    var det = cfg.hostDetection || {};
    var param = det.queryParam || 'view';
    var aliases = det.aliases || {};
    try {
      var qs = new URLSearchParams(global.location.search || '');
      var raw = (qs.get(param) || '').trim().toLowerCase();
      if (!raw) return null;
      var mapped = aliases[raw] || raw;
      if (cfg.profiles && cfg.profiles[mapped]) return mapped;
    } catch (e) {}
    return null;
  }

  function detectPlatform(layoutCfg) {
    var cfg = safeLayout(layoutCfg);
    var explicit = getExplicitViewQuery(cfg);
    if (explicit) {
      return { id: explicit, source: 'query', explicitQuery: explicit };
    }
    var host = '';
    try { host = String(global.location.hostname || '').toLowerCase(); } catch (e) {}
    var rules = (cfg.hostDetection && cfg.hostDetection.hostnameRules) || [];
    for (var i = 0; i < rules.length; i++) {
      var r = rules[i];
      if (!r || !r.pattern || !r.profile) continue;
      try {
        if (new RegExp(r.pattern, 'i').test(host) && cfg.profiles[r.profile]) {
          return { id: r.profile, source: 'hostname', explicitQuery: null };
        }
      } catch (e) {}
    }
    var def = cfg.defaultProfile && cfg.profiles[cfg.defaultProfile] ? cfg.defaultProfile : 'github';
    return { id: def, source: 'default', explicitQuery: null };
  }

  function resolveLayout(layoutCfg) {
    var cfg = safeLayout(layoutCfg);
    var det = detectPlatform(cfg);
    var profile = cfg.profiles[det.id] || cfg.profiles[cfg.defaultProfile] || cfg.profiles.github;
    var overrides = (profile && profile.sectionOverrides) || {};
    var order = (profile && Array.isArray(profile.order) && profile.order.length)
      ? profile.order
      : Object.keys(cfg.sections || {});

    var resolvedSections = [];
    order.forEach(function (secId) {
      var base = cfg.sections && cfg.sections[secId];
      if (!base) return;
      var merged = Object.assign({ id: secId }, base, overrides[secId] || {});
      if (merged.enabled === false) return;
      resolvedSections.push(merged);
    });

    return {
      platformId: det.id,
      detectionSource: det.source,
      explicitQuery: det.explicitQuery,
      label: profile.label || det.id,
      profile: profile,
      sections: resolvedSections,
      navExtras: Array.isArray(cfg.navExtras) ? cfg.navExtras : [],
      raw: cfg
    };
  }

  function appendViewQuery(url, explicitQuery) {
    if (!url || !explicitQuery || /^https?:|^mailto:|^#/i.test(url)) return url;
    var hashIdx = url.indexOf('#');
    var base = hashIdx >= 0 ? url.slice(0, hashIdx) : url;
    var hash = hashIdx >= 0 ? url.slice(hashIdx) : '';
    var sep = base.indexOf('?') >= 0 ? '&' : '?';
    if (/(?:^|[?&])view=/.test(base)) return url;
    return base + sep + 'view=' + encodeURIComponent(explicitQuery) + hash;
  }

  /* ---------- Unified Visibility & Cross-Module Anchor Registry ---------- */
  function isVisibleForPlatform(obj, platformId) {
    if (!obj) return false;
    if (obj.showProject === false || obj.hidden === true) return false;
    if (obj.visibility && obj.visibility.showProject === false) return false;
    if (platformId && Array.isArray(obj.platforms) && obj.platforms.length) {
      return obj.platforms.indexOf(platformId) !== -1;
    }
    return true;
  }

  function isMediaVisibleForPlatform(obj, priv, platformId) {
    if (!isVisibleForPlatform(obj, platformId)) return false;
    var sd = (obj.visibility && typeof obj.visibility.showDemo === 'boolean') ? obj.visibility.showDemo : obj.showDemo;
    if (sd === false) return false;
    if (priv && sd !== true) return false;
    return true;
  }

  function collectVisibleAnchors(portfolioData, platformId) {
    var map = Object.create(null);
    if (!portfolioData) return map;
    var slugFn = P.slug || function (s) {
      return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    };
    function scanGroups(groups) {
      (groups || []).forEach(function (g) {
        var vis = (g.items || []).filter(function (it) { return isVisibleForPlatform(it, platformId); });
        if (!vis.length) return;
        if (g.id) map[g.id] = true;
        vis.forEach(function (it) {
          if (it.name) map['repo-' + slugFn(it.name)] = true;
        });
      });
    }
    (portfolioData.parts || []).forEach(function (part) {
      if (part.id) map[part.id] = true;
      (part.featured || []).forEach(function (f) {
        if (isVisibleForPlatform(f, platformId) && f.id) map[f.id] = true;
      });
      scanGroups(part.groups);
    });
    if (portfolioData.more_work && portfolioData.more_work.groups) {
      map['more-work'] = true;
      scanGroups(portfolioData.more_work.groups);
    }
    ['experience', 'publication', 'skills', 'education', 'certifications', 'huggingface', 'activity', 'contact'].forEach(function (id) {
      map[id] = true;
    });
    return map;
  }

  function normalizeAnchorId(anchor) {
    return String(anchor || '').replace(/^#/, '').trim();
  }

  P.platform = {
    FALLBACK_LAYOUT: FALLBACK_LAYOUT,
    detectPlatform: detectPlatform,
    resolveLayout: resolveLayout,
    appendViewQuery: appendViewQuery
  };

  P.visibility = {
    isProjectVisible: isVisibleForPlatform,
    isMediaAllowed: isMediaVisibleForPlatform,
    collectVisibleAnchors: collectVisibleAnchors,
    isAnchorVisible: function (anchor, anchorMap) {
      var id = normalizeAnchorId(anchor);
      if (!id) return false;
      var m = anchorMap || (P.state && P.state.visibleAnchors) || null;
      return !!(m && m[id]);
    }
  };
})(window);
