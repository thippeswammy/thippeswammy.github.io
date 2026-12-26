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
})(window);
