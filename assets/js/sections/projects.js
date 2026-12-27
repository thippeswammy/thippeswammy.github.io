/* Uniform project section renderers (`project-part` for CV & ML / Robotics, and `more-work` for broader foundations). */
(function (global) {
  'use strict';

  var P = global.Portfolio = global.Portfolio || {};
  var S = P.state;
  var esc = P.esc;
  var slug = P.slug;

  function isVisible(obj, platformId) {
    return (P.visibility && P.visibility.isProjectVisible)
      ? P.visibility.isProjectVisible(obj, platformId)
      : P.isProjectVisible(obj);
  }

  P.sections.register('project-part', {
    render: function (ctx) {
      var cards = P.cards;
      var parts = (ctx.data && ctx.data.parts) || [];
      var targetId = ctx.section.partId || ctx.section.id;
      var part = parts.find(function (pt) { return pt.id === targetId; });
      if (!part) return null;

      var platformId = ctx.platformId;
      var visibleFeatured = (part.featured || []).filter(function (f) { return isVisible(f, platformId); });
      var visibleGroups = (part.groups || []).filter(function (g) {
        return (g.items || []).some(function (it) { return isVisible(it, platformId); });
      });
      if (!visibleFeatured.length && !visibleGroups.length) return null;

      var partChildren = visibleFeatured.map(function (f) { return { id: f.id, label: cards.shortTitle(f.title) }; })
        .concat(visibleGroups.map(function (g) { return { id: g.id, label: g.title }; }));

      var kicker = ctx.section.kicker || 'Projects';
      var cardOpts = { platformId: platformId, explicitQuery: ctx.explicitQuery };
      var h = '<section class="part" id="' + esc(part.id) + '">';
      h += cards.partHead(ctx.num, kicker, part.title, part.id, part.intro, partChildren);
      var stageCount = 0;
      visibleFeatured.forEach(function (f) {
        h += cards.renderFeature(f, stageCount, cardOpts);
        if (S.stageRegistry['stage-feat-' + slug(f.id)]) stageCount += 1;
      });
      if (visibleGroups.length) {
        h += cards.renderGroupsBlock(visibleGroups, ctx.section.defaultGroupOpen, cardOpts);
      }
      h += '</section>';

      return {
        html: h,
        navLabel: ctx.section.navLabel || part.nav || part.title,
        outlineLabel: ctx.section.outlineLabel || part.nav || part.title,
        children: partChildren
      };
    }
  });

  P.sections.register('more-work', {
    render: function (ctx) {
      var cards = P.cards;
      var mw = ctx.data && ctx.data.more_work;
      if (!mw || !mw.groups || !mw.groups.length) return null;

      var platformId = ctx.platformId;
      var visibleGroups = mw.groups.filter(function (g) {
        return (g.items || []).some(function (it) { return isVisible(it, platformId); });
      });
      if (!visibleGroups.length) return null;

      var mwChildren = visibleGroups.map(function (g) { return { id: g.id, label: g.title }; });
      var kicker = ctx.section.kicker || 'Beyond the focus';
      var title = ctx.section.title || 'More work';
      var cardOpts = { platformId: platformId, explicitQuery: ctx.explicitQuery };
      var defaultMode = typeof ctx.section.defaultGroupOpen !== 'undefined' ? ctx.section.defaultGroupOpen : 'collapsed';

      var h = '<section class="part" id="more-work">';
      h += cards.partHead(ctx.num, kicker, title, 'more-work', esc(mw.intro), mwChildren);
      h += cards.renderGroupsBlock(visibleGroups, defaultMode, cardOpts);
      h += '</section>';

      return {
        html: h,
        navLabel: ctx.section.navLabel || title,
        outlineLabel: ctx.section.outlineLabel || title,
        children: mwChildren
      };
    }
  });

  /* Reusable compact GitHub Projects Index (`github-directory`):
     Summarizes all globally visible CV/ML, Robotics, and More Work projects and deep-links every item
     directly to its full interactive detail modal on GitHub Pages (`?open=details#<anchor>`). */
  function stripTags(html) {
    return String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  }

  function countItemDemos(entry, priv, platformId) {
    var medOk = (P.visibility && P.visibility.isMediaAllowed)
      ? P.visibility.isMediaAllowed(entry, priv, platformId)
      : P.isMediaAllowed(entry, priv);
    if (!medOk) return 0;
    var repoKeys = [];
    if (entry.repo) repoKeys.push(entry.repo);
    if (entry.url && P.repoFromUrl) {
      var rk = P.repoFromUrl(entry.url);
      if (rk) repoKeys.push(rk);
    }
    if (Array.isArray(entry.repos)) repoKeys = repoKeys.concat(entry.repos);
    if (Array.isArray(entry.mediaRepos)) repoKeys = repoKeys.concat(entry.mediaRepos);
    var demos = (P.collectDemos && repoKeys.length) ? P.collectDemos(repoKeys, priv) : [];
    var n = demos.length;
    if (!n && entry.media && entry.media.src) n += 1;
    if (entry.diagram) n += Array.isArray(entry.diagram) ? entry.diagram.length : 1;
    return n;
  }

  function pickMetaPill(entry, isFeatured, live) {
    if (isFeatured && entry.status && entry.status.label) {
      var lbl = String(entry.status.label);
      if (/IEEE/i.test(lbl)) return 'IEEE 2026';
      if (/PyPI/i.test(lbl)) return 'PyPI';
      if (/private/i.test(lbl)) return 'Private';
      if (/open source/i.test(lbl)) return 'Open Source';
      return lbl.split('·')[0].trim();
    }
    if (live && !live.private && live.language) return live.language;
    if (entry.private) return 'Private';
    if (entry.tech) return String(entry.tech).split(/\s*·\s*/)[0].trim();
    return '';
  }

  function buildDirEntry(entry, isFeatured, ghBase, platformId) {
    var priv = P.isPrivateEntry ? P.isPrivateEntry(entry) : !!(entry.private || (entry.status && entry.status.kind === 'private'));
    var anchor = isFeatured ? entry.id : ('repo-' + slug(entry.name));
    var title = isFeatured ? (P.cards ? P.cards.shortTitle(entry.title) : entry.title) : entry.name;
    var repoKey = entry.repo || (entry.url && P.repoFromUrl ? P.repoFromUrl(entry.url) : null) || (Array.isArray(entry.repos) ? entry.repos[0] : null);
    var live = repoKey && P.getLiveRepo ? P.getLiveRepo(repoKey) : null;
    var demoCount = countItemDemos(entry, priv, platformId);
    var meta = pickMetaPill(entry, isFeatured, live);
    var rawDesc = isFeatured ? (entry.short || entry.tagline || '') : (entry.desc || '');
    return {
      anchor: anchor,
      href: ghBase + '?open=details#' + encodeURIComponent(anchor),
      title: title,
      isFeatured: !!isFeatured,
      isPrivate: !!priv,
      meta: meta,
      demoCount: demoCount,
      summary: stripTags(rawDesc)
    };
  }

  P.sections.register('github-directory', {
    render: function (ctx) {
      var data = ctx.data || {};
      var platformId = ctx.platformId;
      var ch = (ctx.crossHost) || (P.platform && P.platform.getCrossHostUrls ? P.platform.getCrossHostUrls() : null) || {};
      var ghBase = String(ch.githubSiteUrl || data.site || 'https://thippeswammy.github.io/');
      if (ghBase.charAt(ghBase.length - 1) !== '/') ghBase += '/';
      var ghProfile = (data.profile && data.profile.github) || 'https://github.com/thippeswammy';

      var buckets = [];
      (data.parts || []).forEach(function (part) {
        var items = [];
        (part.featured || []).forEach(function (f) {
          if (isVisible(f, platformId)) items.push(buildDirEntry(f, true, ghBase, platformId));
        });
        (part.groups || []).forEach(function (g) {
          (g.items || []).forEach(function (it) {
            if (isVisible(it, platformId)) items.push(buildDirEntry(it, false, ghBase, platformId));
          });
        });
        if (items.length) {
          buckets.push({
            id: 'gh-dir-' + slug(part.id || part.title),
            title: part.title || part.nav || part.id,
            navLabel: part.nav || part.title || part.id,
            desc: stripTags(part.intro || ''),
            items: items
          });
        }
      });

      if (data.more_work && data.more_work.groups) {
        var mwItems = [];
        data.more_work.groups.forEach(function (g) {
          (g.items || []).forEach(function (it) {
            if (isVisible(it, platformId)) mwItems.push(buildDirEntry(it, false, ghBase, platformId));
          });
        });
        if (mwItems.length) {
          buckets.push({
            id: 'gh-dir-more-work',
            title: 'Embedded, Automotive & Software',
            navLabel: 'Embedded & Software',
            desc: stripTags(data.more_work.intro || ''),
            items: mwItems
          });
        }
      }

      if (!buckets.length) return null;

      var totalItems = buckets.reduce(function (n, b) { return n + b.items.length; }, 0);
      var totalFeatured = buckets.reduce(function (n, b) {
        return n + b.items.filter(function (x) { return x.isFeatured; }).length;
      }, 0);
      var dirChildren = buckets.map(function (b) { return { id: b.id, label: b.navLabel + ' (' + b.items.length + ')' }; });
      var kicker = ctx.section.kicker || 'Engineering Codebase';
      var title = ctx.section.title || 'GitHub Projects & Robotics Index';
      var intro = ctx.section.intro || 'Click any project below to open its full demos, architecture, and metrics on GitHub Pages.';

      var h = '<section class="part gh-dir-part" id="github-directory">';
      h += P.cards.partHead(ctx.num, kicker, title, 'github-directory', esc(intro), dirChildren);

      h += '<div class="card gh-dir-banner reveal">';
      h += '<div class="gh-dir-stats">';
      h += '<div class="metric"><b>' + esc(totalItems) + '</b><span>Indexed Projects</span></div>';
      h += '<div class="metric"><b>' + esc(buckets.length) + '</b><span>Domains</span></div>';
      h += '<div class="metric"><b>' + esc(totalFeatured) + '</b><span>Flagships</span></div>';
      h += '</div>';
      h += '<div class="gh-dir-banner-actions">';
      h += '<a class="btn primary" href="' + esc(ghBase) + '" target="_blank" rel="noopener">' + (P.ICON ? P.ICON.page : '') + 'Open Full Engineering Portfolio ↗</a>';
      h += '<a class="btn" href="' + esc(ghProfile + '?tab=repositories') + '" target="_blank" rel="noopener">' + (P.ICON ? P.ICON.github : '') + 'All Repositories ↗</a>';
      h += '</div></div>';

      h += '<div class="gh-dir-buckets">';
      buckets.forEach(function (b) {
        h += '<div class="card gh-dir-bucket reveal" id="' + esc(b.id) + '">';
        h += '<div class="gh-dir-bucket-head"><div><h3>' + esc(b.title) + '</h3>';
        if (b.desc) h += '<p>' + esc(b.desc) + '</p>';
        h += '</div><span class="rc-pill">' + esc(b.items.length) + ' projects</span></div>';
        h += '<div class="gh-dir-grid">';
        b.items.forEach(function (it) {
          h += '<a class="gh-dir-item' + (it.isFeatured ? ' is-featured' : '') + '" href="' + esc(it.href) + '" target="_blank" rel="noopener" title="' + esc(it.title + ' — open full details on GitHub Pages') + '">';
          h += '<div class="gh-dir-item-top">';
          h += '<span class="gh-dir-name">' + esc(it.title) + '</span>';
          h += '<span class="gh-dir-ext" aria-hidden="true">↗</span>';
          h += '</div>';
          if (it.summary) h += '<p class="gh-dir-desc">' + esc(it.summary) + '</p>';
          h += '<div class="gh-dir-meta">';
          if (it.isFeatured) h += '<span class="gh-dir-pill is-flag">Featured</span>';
          if (it.meta) h += '<span class="gh-dir-pill' + (it.isPrivate ? ' is-priv' : '') + '">' + esc(it.meta) + '</span>';
          if (it.demoCount > 0) h += '<span class="gh-dir-pill">' + esc(it.demoCount + (it.demoCount === 1 ? ' demo' : ' demos')) + '</span>';
          h += '</div></a>';
        });
        h += '</div></div>';
      });
      h += '</div></section>';

      return {
        html: h,
        navLabel: ctx.section.navLabel || 'GitHub Projects',
        outlineLabel: ctx.section.outlineLabel || 'GitHub Projects Index',
        children: dirChildren
      };
    }
  });
})(window);
