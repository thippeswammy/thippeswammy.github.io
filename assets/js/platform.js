/* Host-aware platform profile resolver, layout config normalizer, cross-host anchor router, and unified visibility helpers.
   Reads data/layout.json to drive one shared codebase across GitHub Pages and Hugging Face Spaces. */
(function (global) {
  'use strict';

  var P = global.Portfolio = global.Portfolio || {};

  var FALLBACK_LAYOUT = {
    schemaVersion: 2,
    defaultProfile: 'github',
    crossHost: {
      githubSiteUrl: 'https://thippeswammy.github.io/',
      hfSpaceUrl: 'https://huggingface.co/spaces/Thippeswammy/portfolio',
      hfProfileUrl: 'https://huggingface.co/Thippeswammy'
    },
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
      activity: { module: 'activity', enabled: true, numbered: false, mode: 'full', showHeader: false, navLabel: 'Activity', outlineLabel: 'GitHub Activity', showInNav: true, showInOutline: true },
      huggingface: { module: 'huggingface', enabled: true, numbered: true, mode: 'full', kicker: 'Open Hub', title: 'Hugging Face Hub', navLabel: 'Hugging Face', outlineLabel: 'Hugging Face Hub', defaultGroupOpen: 'collapsed', showInNav: true, showInOutline: true, hideHiddenProjectRepos: true },
      'github-directory': { module: 'github-directory', enabled: false, numbered: true, mode: 'directory', kicker: 'Engineering Codebase', title: 'GitHub Projects & Robotics Index', navLabel: 'GitHub Projects', outlineLabel: 'GitHub Projects Index', showInNav: true, showInOutline: true },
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
        appearance: { defaultTheme: 'amber', defaultBgScene: 'highway', bgAutoCycle: true, bgCycleSeconds: 14, bgEnabled: true },
        order: ['hero', 'activity', 'experience', 'publication', 'cv-ml', 'robotics', 'more-work', 'huggingface', 'skills', 'education', 'contact'],
        hero: { ctaOrder: ['resume', 'github', 'showreel', 'huggingface', 'linkedin', 'email'], primaryCta: 'resume', contextPill: null, reelRepos: ['AutoSegmentor', 'ADAS-for-Indian-Road-Vehicle', 'DROID_slam', 'LaneLinesDetection', 'LaneMappingTool', 'MBD-dSPACE'] },
        huggingface: { showSpaceButton: true, showGitHubPagesButton: false },
        sectionOverrides: { activity: { mode: 'full', numbered: false, showHeader: false }, huggingface: { mode: 'teaser' }, 'more-work': { defaultGroupOpen: 'collapsed' }, 'github-directory': { enabled: false } },
        showreel: { detailsTarget: 'local' }
      },
      huggingface: {
        label: 'Hugging Face Space',
        appearance: { defaultTheme: 'indigo', defaultBgScene: 'neural', bgAutoCycle: true, bgCycleSeconds: 14, bgEnabled: true },
        order: ['hero', 'huggingface', 'publication', 'github-directory', 'activity', 'experience', 'skills', 'education', 'contact'],
        hero: { ctaOrder: ['huggingface', 'showreel', 'resume', 'github', 'linkedin', 'email'], primaryCta: 'huggingface', eyebrow: 'Open Models · Autonomous Driving Datasets · Embodied AI', contextPill: { label: 'Hugging Face Hub Space · Full Code & Robotics Portfolio on GitHub Pages', url: 'https://thippeswammy.github.io/' }, reelRepos: ['ADAS-for-Indian-Road-Vehicle', 'AutoSegmentor', 'Comparative-Visual-Odometry', 'LaneLinesDetection', 'DROID_slam'] },
        huggingface: { showSpaceButton: false, showGitHubPagesButton: true },
        sectionOverrides: { huggingface: { mode: 'full', defaultGroupOpen: 'open', showMediaPreviews: true, showUsageTabs: true, showSpacesGroup: true }, 'cv-ml': { enabled: false }, robotics: { enabled: false }, 'more-work': { enabled: false }, 'github-directory': { enabled: true, mode: 'directory' }, activity: { mode: 'teaser', numbered: true, showHeader: true } },
        showreel: { detailsTarget: 'github' }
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

  function getCrossHostUrls(resolvedLayout) {
    var rl = resolvedLayout || (P.state && P.state.resolvedLayout) || null;
    var ch = (rl && rl.raw && rl.raw.crossHost) || FALLBACK_LAYOUT.crossHost;
    return {
      githubSiteUrl: ch.githubSiteUrl || FALLBACK_LAYOUT.crossHost.githubSiteUrl,
      hfSpaceUrl: ch.hfSpaceUrl || FALLBACK_LAYOUT.crossHost.hfSpaceUrl,
      hfProfileUrl: ch.hfProfileUrl || FALLBACK_LAYOUT.crossHost.hfProfileUrl
    };
  }

  function collectAllProjectAnchors(portfolioData, platformId) {
    var map = Object.create(null);
    if (!portfolioData) return map;
    var slugFn = P.slug || function (s) {
      return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    };
    function scanGroups(groups) {
      (groups || []).forEach(function (g) {
        var vis = (g.items || []).filter(function (it) { return isVisibleForPlatform(it, platformId); });
        if (!vis.length) return;
        if (g.id) map[g.id] = { kind: 'group', label: g.title || g.id };
        vis.forEach(function (it) {
          if (it.name) map['repo-' + slugFn(it.name)] = { kind: 'repo', label: it.name };
        });
      });
    }
    (portfolioData.parts || []).forEach(function (part) {
      var visFeat = (part.featured || []).filter(function (f) { return isVisibleForPlatform(f, platformId); });
      var visGrp = (part.groups || []).some(function (g) {
        return (g.items || []).some(function (it) { return isVisibleForPlatform(it, platformId); });
      });
      if ((visFeat.length || visGrp) && part.id) {
        map[part.id] = { kind: 'part', label: part.title || part.id };
      }
      visFeat.forEach(function (f) {
        if (f.id) map[f.id] = { kind: 'featured', label: f.title || f.id };
      });
      scanGroups(part.groups);
    });
    if (portfolioData.more_work && portfolioData.more_work.groups) {
      var hasMw = portfolioData.more_work.groups.some(function (g) {
        return (g.items || []).some(function (it) { return isVisibleForPlatform(it, platformId); });
      });
      if (hasMw) map['more-work'] = { kind: 'part', label: 'More work' };
      scanGroups(portfolioData.more_work.groups);
    }
    return map;
  }

  function collectVisibleAnchors(portfolioData, platformId, resolvedLayout) {
    var map = Object.create(null);
    if (!portfolioData) return map;
    var slugFn = P.slug || function (s) {
      return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    };
    var hasLayout = !!(resolvedLayout && Array.isArray(resolvedLayout.sections));
    var enabledSectionIds = Object.create(null);
    var enabledPartIds = Object.create(null);
    if (hasLayout) {
      resolvedLayout.sections.forEach(function (sec) {
        if (!sec || sec.enabled === false) return;
        enabledSectionIds[sec.id] = true;
        if (sec.module === 'project-part') {
          enabledPartIds[sec.partId || sec.id] = true;
        }
      });
    }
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
      if (hasLayout && !enabledPartIds[part.id]) return;
      if (part.id) map[part.id] = true;
      (part.featured || []).forEach(function (f) {
        if (isVisibleForPlatform(f, platformId) && f.id) map[f.id] = true;
      });
      scanGroups(part.groups);
    });
    if (portfolioData.more_work && portfolioData.more_work.groups && (!hasLayout || enabledSectionIds['more-work'])) {
      map['more-work'] = true;
      scanGroups(portfolioData.more_work.groups);
    }
    if (hasLayout && enabledSectionIds['github-directory']) {
      map['github-directory'] = true;
    }
    ['experience', 'publication', 'skills', 'education', 'huggingface', 'activity', 'contact'].forEach(function (id) {
      if (!hasLayout || enabledSectionIds[id]) map[id] = true;
    });
    if (!hasLayout || enabledSectionIds['education']) {
      map['certifications'] = true;
    }
    return map;
  }

  function normalizeAnchorId(anchor) {
    return String(anchor || '').replace(/^#/, '').trim();
  }

  function resolveAnchorHref(anchor, opts) {
    opts = opts || {};
    var id = normalizeAnchorId(anchor);
    if (!id) return null;
    var vis = opts.visibleAnchors || (P.state && P.state.visibleAnchors) || null;
    var allProj = opts.allProjectAnchors || (P.state && P.state.allProjectAnchors) || null;
    var ch = getCrossHostUrls(opts.resolvedLayout);

    if (vis && vis[id]) {
      return { href: '#' + id, external: false, anchor: id };
    }
    if (allProj && allProj[id]) {
      var entry = allProj[id];
      var base = String(ch.githubSiteUrl || 'https://thippeswammy.github.io/');
      if (base.charAt(base.length - 1) !== '/') base += '/';
      if (entry && (entry.kind === 'featured' || entry.kind === 'repo')) {
        return { href: base + '?open=details#' + encodeURIComponent(id), external: true, anchor: id };
      }
      return { href: base + '#' + encodeURIComponent(id), external: true, anchor: id };
    }
    if (id === 'activity') {
      var ghBase = String(ch.githubSiteUrl || 'https://thippeswammy.github.io/');
      if (ghBase.charAt(ghBase.length - 1) !== '/') ghBase += '/';
      return { href: ghBase + '#activity', external: true, anchor: id };
    }
    if (id === 'huggingface' || /^hf-/.test(id)) {
      return { href: ch.hfSpaceUrl, external: true, anchor: id };
    }
    return null;
  }

  P.platform = {
    FALLBACK_LAYOUT: FALLBACK_LAYOUT,
    detectPlatform: detectPlatform,
    resolveLayout: resolveLayout,
    appendViewQuery: appendViewQuery,
    getCrossHostUrls: getCrossHostUrls,
    resolveAnchorHref: resolveAnchorHref
  };

  P.visibility = {
    isProjectVisible: isVisibleForPlatform,
    isMediaAllowed: isMediaVisibleForPlatform,
    collectAllProjectAnchors: collectAllProjectAnchors,
    collectVisibleAnchors: collectVisibleAnchors,
    isAnchorVisible: function (anchor, anchorMap) {
      var id = normalizeAnchorId(anchor);
      if (!id) return false;
      var m = anchorMap || (P.state && P.state.visibleAnchors) || null;
      return !!(m && m[id]);
    }
  };
})(window);
