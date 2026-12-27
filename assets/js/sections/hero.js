/* Hero section renderer — platform-aware CTA ordering, context badge, and live Showreel preview. */
(function (global) {
  'use strict';

  var P = global.Portfolio = global.Portfolio || {};
  var S = P.state;
  var ICON = P.ICON;
  var esc = P.esc;
  var getLiveRepo = P.getLiveRepo;

  var DEFAULT_REEL_REPOS = ['AutoSegmentor', 'ADAS-for-Indian-Road-Vehicle', 'DROID_slam', 'LaneLinesDetection', 'LaneMappingTool', 'MBD-dSPACE'];

  function buildHeroReelDemos(data, platformId, reelRepos) {
    var picks = Array.isArray(reelRepos) && reelRepos.length ? reelRepos : DEFAULT_REEL_REPOS;
    var allowedByRepo = Object.create(null);
    var isVis = function (o) {
      return (P.visibility && P.visibility.isProjectVisible) ? P.visibility.isProjectVisible(o, platformId) : P.isProjectVisible(o);
    };
    var isMed = function (o, priv) {
      return (P.visibility && P.visibility.isMediaAllowed) ? P.visibility.isMediaAllowed(o, priv, platformId) : P.isMediaAllowed(o, priv);
    };
    function registerEntry(entry) {
      if (!entry) return;
      var priv = P.isPrivateEntry(entry);
      if (!isVis(entry) || !isMed(entry, priv)) return;
      var keys = [];
      if (entry.repo) keys.push(entry.repo);
      if (entry.url && P.repoFromUrl) {
        var r = P.repoFromUrl(entry.url);
        if (r) keys.push(r);
      }
      if (entry.repos) keys = keys.concat(entry.repos);
      if (entry.mediaRepos) keys = keys.concat(entry.mediaRepos);
      keys.forEach(function (k) { if (k) allowedByRepo[k] = { allowPrivate: priv }; });
    }
    ((data && data.parts) || []).forEach(function (part) {
      (part.featured || []).forEach(registerEntry);
      (part.groups || []).forEach(function (g) { (g.items || []).forEach(registerEntry); });
    });
    if (data && data.more_work && data.more_work.groups) {
      data.more_work.groups.forEach(function (g) { (g.items || []).forEach(registerEntry); });
    }

    var out = [];
    picks.forEach(function (name) {
      var gate = allowedByRepo[name];
      if (!gate) return;
      var r = getLiveRepo(name);
      if (!r || !r.demos || !r.demos.length) return;
      if (r.private && !gate.allowPrivate) return;
      var firstVid = r.demos.find(function (d) { return d.type === 'video'; }) || r.demos[0];
      if (firstVid) {
        out.push(Object.assign({}, firstVid, { title: name + ' — ' + firstVid.title }));
      }
    });
    return out;
  }

  function renderCta(key, prof, isPrimary, explicitQuery) {
    var cls = isPrimary ? 'btn primary' : 'btn';
    var srHref = (P.platform && P.platform.appendViewQuery)
      ? P.platform.appendViewQuery('showreel.html', explicitQuery)
      : 'showreel.html';
    switch (key) {
      case 'resume':
        return prof.resume ? '<a class="' + cls + '" href="' + esc(prof.resume) + '" target="_blank" rel="noopener">' + ICON.resume + 'Resume (PDF)</a>' : '';
      case 'github':
        return prof.github ? '<a class="' + cls + '" href="' + esc(prof.github) + '" target="_blank" rel="noopener">' + ICON.github + 'GitHub</a>' : '';
      case 'huggingface':
        return prof.huggingface ? '<a class="' + cls + '" href="' + esc(prof.huggingface) + '" target="_blank" rel="noopener">' + ICON.huggingface + 'Hugging Face</a>' : '';
      case 'showreel':
        return '<a class="' + cls + '" href="' + esc(srHref) + '">' + (ICON.play || '') + 'Showreel</a>';
      case 'linkedin':
        return prof.linkedin ? '<a class="' + cls + '" href="' + esc(prof.linkedin) + '" target="_blank" rel="noopener">' + ICON.linkedin + 'LinkedIn</a>' : '';
      case 'email':
        return prof.email ? '<a class="' + cls + '" href="mailto:' + esc(prof.email) + '" target="_top">' + ICON.mail + 'Email</a>' : '';
      default:
        return '';
    }
  }

  P.sections.register('hero', {
    render: function (ctx) {
      var d = ctx.data;
      var prof = d.profile || {};
      var heroCfg = (ctx.profile && ctx.profile.hero) || {};
      var ctaOrder = Array.isArray(heroCfg.ctaOrder) && heroCfg.ctaOrder.length
        ? heroCfg.ctaOrder
        : ['resume', 'github', 'showreel', 'huggingface', 'linkedin', 'email'];
      var primaryCta = heroCfg.primaryCta || ctaOrder[0];
      var pill = heroCfg.contextPill || null;

      var reelDemos = buildHeroReelDemos(d, ctx.platformId, heroCfg.reelRepos);
      var hasHeroReel = reelDemos.length > 0 && window.MediaStage;
      if (hasHeroReel) {
        S.stageRegistry['stage-hero-reel'] = {
          id: 'stage-hero-reel',
          title: 'Featured Engineering Showreel',
          badge: 'Live Demos',
          kicker: 'LIVE REEL',
          items: reelDemos,
          ratio: '16/9',
          compact: true
        };
      }

      var h = '<section class="hero" id="top"><div class="hero-left">';
      if (pill && pill.label) {
        if (pill.url) {
          h += '<a class="hero-context-pill h-anim" href="' + esc(pill.url) + '" target="_blank" rel="noopener">' +
            (ICON.huggingface || '') + '<span>' + esc(pill.label) + '</span><span aria-hidden="true">↗</span></a>';
        } else {
          h += '<div class="hero-context-pill h-anim">' + (ICON.huggingface || '') + '<span>' + esc(pill.label) + '</span></div>';
        }
      }
      var eyebrowText = heroCfg.eyebrow || prof.eyebrow;
      h += '<div class="eyebrow h-anim">' + esc(eyebrowText) + '</div>';
      h += '<h1 class="h-anim">' + esc(prof.headline) + '</h1>';
      h += '<p class="lead h-anim">' + prof.summary + '</p>';
      h += '<div class="btns h-anim">';
      ctaOrder.forEach(function (k) {
        h += renderCta(k, prof, k === primaryCta, ctx.explicitQuery);
      });
      h += '</div>';
      h += '<div class="facts h-anim">' + (d.facts || []).map(function (f) {
        var tag = f.href ? 'a' : 'div';
        return '<' + tag + ' class="fact"' + (f.href ? ' href="' + esc(f.href) + '"' : '') + '><b>' + esc(f.title) + '</b><span>' + esc(f.text) + '</span></' + tag + '>';
      }).join('') + '</div>';
      h += '<div class="scroll-hint h-anim"><i></i>scroll to explore</div></div>';

      h += '<div class="hero-right">';
      if (hasHeroReel) {
        h += '<div class="hero-reel h-anim">' + window.MediaStage.renderMarkup(S.stageRegistry['stage-hero-reel']) + '</div>';
      }
      h += '</div></section>';

      return { html: h, children: [] };
    }
  });
})(window);
