/* Reusable portfolio card, group accordion, section header, and certification drawer primitives.
   Zero section-ordering logic lives here—ordering is owned exclusively by data/layout.json + composer.js. */
(function (global) {
  'use strict';

  var P = global.Portfolio = global.Portfolio || {};
  var S = P.state;
  var ICON = P.ICON;
  var esc = P.esc;
  var slug = P.slug;
  var ext = P.ext;
  var copyBtn = P.copyBtn;
  var repoFromUrl = P.repoFromUrl;
  var isPrivateEntry = P.isPrivateEntry;
  var isGithubPageUrl = P.isGithubPageUrl;
  var renderActionLink = P.renderActionLink;
  var buildDiagramSlides = P.buildDiagramSlides;
  var parseTechTags = P.parseTechTags;
  var renderFeatureTechLine = P.renderFeatureTechLine;
  var getLiveRepo = P.getLiveRepo;
  var collectDemos = P.collectDemos;
  var collectRunners = P.collectRunners;
  var renderMetaStrip = P.renderMetaStrip;

  function isVisible(obj, platformId) {
    if (P.visibility && P.visibility.isProjectVisible) {
      return P.visibility.isProjectVisible(obj, platformId);
    }
    return P.isProjectVisible(obj);
  }

  function isMediaEnabled(obj, priv, platformId) {
    if (P.visibility && P.visibility.isMediaAllowed) {
      return P.visibility.isMediaAllowed(obj, priv, platformId);
    }
    return P.isMediaAllowed(obj, priv);
  }

  function withViewQuery(url, explicitQuery) {
    if (P.platform && P.platform.appendViewQuery) {
      return P.platform.appendViewQuery(url, explicitQuery);
    }
    return url;
  }

  function partHead(num, kicker, title, id, intro, jumps) {
    var h = '<div class="part-head reveal"><div class="part-num">' + esc(num) + '</div><div>';
    h += '<div class="part-kicker">' + esc(kicker) + '</div>';
    h += '<h2 class="part-title">' + esc(title) + copyBtn(id, title) + '</h2>';
    if (intro) h += '<p class="part-intro">' + intro + '</p>';
    if (jumps && jumps.length) h += '<div class="jump">' + jumps.map(function (j) { return '<a href="#' + esc(j.id) + '">' + esc(j.label) + '</a>'; }).join('') + '</div>';
    return h + '</div></div>';
  }

  function shortTitle(t) { return String(t || '').split(':')[0]; }

  function normalizeLinkUrl(url) {
    var s = String(url || '').trim();
    if (!s) return '';
    return /^https?:\/\//i.test(s) ? s.replace(/\/+$/, '') : s;
  }

  function paperActionLabel(url) {
    var s = String(url || '');
    if (/ieeexplore\.ieee\.org/i.test(s)) return 'Paper (IEEE Xplore)';
    if (/arxiv\.org/i.test(s)) return 'Paper (arXiv)';
    if (/dl\.acm\.org/i.test(s)) return 'Paper (ACM DL)';
    return 'Paper';
  }

  function isDatasetRelated(rel) {
    if (!rel) return false;
    if ((rel.hfUrls || []).some(function (h) { return /\/datasets\//i.test(h.url); })) return true;
    var desc = (rel.raw && rel.raw.desc) || '';
    return /\bdataset\b/i.test(desc) || /\bdataset\b/i.test(rel.title || '');
  }

  function pushUniqueLink(list, seen, link) {
    if (!link || !link.url) return;
    var key = normalizeLinkUrl(link.url);
    if (!key || seen[key]) return;
    seen[key] = true;
    list.push(link);
  }

  function renderFeature(p, idx, opts) {
    opts = opts || {};
    var platformId = opts.platformId || null;
    var explicitQuery = opts.explicitQuery || null;
    var priv = isPrivateEntry(p);
    var allowMedia = isMediaEnabled(p, priv, platformId);
    var allowPriv = priv && allowMedia;
    var repoList = [];
    if (p.repo) repoList.push(p.repo);
    if (p.repos) repoList = repoList.concat(p.repos);
    if (p.mediaRepos) repoList = repoList.concat(p.mediaRepos);

    var demos = allowMedia ? collectDemos(repoList, allowPriv) : [];
    if (allowMedia && !demos.length && p.media) {
      demos = [{ type: 'image', src: p.media.src, title: p.media.caption || p.media.alt || p.title, fit: 'contain' }];
    }
    if (allowMedia && p.diagram) {
      demos = demos.concat(buildDiagramSlides(p.diagram, p.title));
    }
    var isDiagramOnly = demos.length > 0 && demos.every(function (d) { return !!d.badge; });

    var hasStage = demos.length > 0 && window.MediaStage;
    var stageId = 'stage-feat-' + slug(p.id);
    var detailId = 'detail-feat-' + slug(p.id);
    var primaryRepo = p.repo || (p.repos && p.repos[0]) || null;
    var primaryUrl = (p.links && p.links.find(function (l) { return /github\.com/.test(l.url); }) || {}).url || '';
    var primaryPageUrl = p.page || (p.links && p.links.find(function (l) { return isGithubPageUrl(l.url); }) || {}).url || '';
    var featRunnerSources = (p.runnerRepos || []).slice();
    if (primaryRepo && featRunnerSources.indexOf(primaryRepo) === -1) featRunnerSources.unshift(primaryRepo);
    var featRunners = collectRunners(featRunnerSources);

    var linkedPubs = (P.relations && P.relations.getProjectPublications)
      ? P.relations.getProjectPublications(p.id, S.portfolioData)
      : [];
    var relatedProjs = (P.relations && P.relations.getRelatedProjects)
      ? P.relations.getRelatedProjects(p.id, S.portfolioData, S.visibleAnchors)
      : [];

    var mergedLinks = [];
    var seenLinkUrls = Object.create(null);
    (p.links || []).forEach(function (l) { pushUniqueLink(mergedLinks, seenLinkUrls, l); });
    linkedPubs.forEach(function (pub) {
      if (pub.paperUrl) {
        pushUniqueLink(mergedLinks, seenLinkUrls, { label: paperActionLabel(pub.paperUrl), url: pub.paperUrl });
      }
      if (pub.id) {
        pushUniqueLink(mergedLinks, seenLinkUrls, { label: 'Publication', url: '#pub-' + pub.id });
      }
    });
    relatedProjs.forEach(function (rel) {
      if (rel.anchor) {
        var relLbl = isDatasetRelated(rel) ? ('Dataset (' + rel.shortTitle + ')') : rel.shortTitle;
        pushUniqueLink(mergedLinks, seenLinkUrls, { label: relLbl, url: '#' + rel.anchor });
      }
      (rel.hfUrls || []).forEach(function (hf) {
        pushUniqueLink(mergedLinks, seenLinkUrls, { label: hf.label || ('HF Dataset (' + rel.shortTitle + ')'), url: hf.url });
      });
    });

    var hasShowreelDemo = demos.length > 0;
    var detailCfg = {
      id: stageId,
      anchor: p.id,
      shareUrl: P.projectShareUrl ? P.projectShareUrl(p.id) : ('https://thippeswammy.github.io/p/' + p.id + '.html'),
      showreelUrl: hasShowreelDemo ? withViewQuery('showreel.html#' + p.id, explicitQuery) : '',
      title: p.title,
      badge: p.status ? p.status.label : '',
      repoUrl: primaryUrl,
      pageUrl: primaryPageUrl,
      items: demos,
      ratio: '16/10',
      compact: false,
      details: {
        summary: p.tagline || p.short || '',
        pipeline: p.pipeline || [],
        bullets: p.bullets || [],
        metrics: p.metrics || [],
        tags: p.tags || [],
        links: mergedLinks,
        runners: featRunners,
        meta: primaryRepo ? renderMetaStrip(primaryRepo) : ''
      }
    };
    S.detailRegistry[detailId] = detailCfg;
    if (hasStage) {
      S.stageRegistry[stageId] = detailCfg;
    }

    var hasBullets = p.bullets && p.bullets.length > 0;
    var bulletsHtml = hasBullets
      ? '<ul class="f-bullets" data-fit-list="points">' + p.bullets.map(function (b) {
          return '<li>' + b + '</li>';
        }).join('') + '</ul><button type="button" class="fit-more-chip" data-fit-more="points" data-open-detail="' + esc(detailId) + '" style="display:none"></button>'
      : '';

    var hasMetrics = p.metrics && p.metrics.length > 0;
    var metricsHtml = hasMetrics
      ? '<div class="metrics" data-count="' + Math.min(p.metrics.length, 4) + '" data-fit-list="metrics">' + p.metrics.slice(0, 4).map(function (m) {
          return '<div class="metric" title="' + esc(m.value + ' — ' + m.label) + '"><b>' + esc(m.value) + '</b><span>' + esc(m.label) + '</span></div>';
        }).join('') + '</div><button type="button" class="fit-more-chip" data-fit-more="metrics" data-open-detail="' + esc(detailId) + '" style="display:none"></button>'
      : '';

    var noStageSplit = !hasStage && hasMetrics;
    var h = '<article class="card feature reveal' +
      (hasStage ? ' has-stage' + (idx % 2 === 1 ? ' alt' : '') : (' no-stage' + (noStageSplit ? ' no-stage-split' : ''))) +
      '" id="' + esc(p.id) + '" data-card-detail="' + esc(detailId) + '">';
    h += '<div class="f-copy">';
    h += '<div class="f-top"><h3 class="f-title">' + esc(p.title) + '</h3><div class="f-actions">';
    if (p.status) h += '<span class="badge ' + esc(p.status.kind) + '">' + esc(p.status.label) + '</span>';
    h += renderMetaStrip(primaryRepo);
    h += copyBtn(p.id, p.title) + '</div></div>';
    var detailLbl = hasStage
      ? (isDiagramOnly ? (demos.length > 1 ? 'Architecture & Details (' + demos.length + ')' : 'Architecture & Details') : ('Demos & Details (' + demos.length + ')'))
      : 'Read Full Details';
    var mobDetailLbl = hasStage
      ? (isDiagramOnly ? 'Architecture & Full Details →' : ('Demos & Full Details (' + demos.length + ') →'))
      : 'View Full Details →';
    h += '<p class="tagline">' + (p.tagline || p.short || '') + '</p>';
    if (linkedPubs.length) {
      linkedPubs.forEach(function (pub) {
        var pubAnchor = '#pub-' + pub.id;
        var shortPaperLbl = /ieeexplore\.ieee\.org/i.test(pub.paperUrl) ? 'IEEE Xplore' : (/arxiv\.org/i.test(pub.paperUrl) ? 'arXiv' : 'Read Paper');
        h += '<div class="pub-callout">';
        h += '<span class="pub-callout-badge">' + esc(pub.kind || 'Paper') + '</span>';
        h += '<a class="pub-callout-link" href="' + esc(pubAnchor) + '">' + esc(pub.venue || pub.title) + ' →</a>';
        if (pub.paperUrl) {
          h += '<a class="pub-callout-ext" href="' + esc(pub.paperUrl) + '" target="_blank" rel="noopener">' + esc(shortPaperLbl) + ' ↗</a>';
        }
        h += '</div>';
      });
    }
    h += '<button type="button" class="mob-card-cta" data-open-detail="' + esc(detailId) + '">' + mobDetailLbl + '</button>';
    h += '<div class="mob-drawer">';
    if (hasStage && hasBullets) {
      h += bulletsHtml;
    }
    if (hasStage && hasMetrics) {
      h += metricsHtml;
    }
    h += renderFeatureTechLine(p.tags, 6);
    h += '<div class="f-links">';
    h += '<button type="button" class="link-btn primary-detail" data-open-detail="' + esc(detailId) + '">' + detailLbl + '</button>';
    var featPages = mergedLinks.filter(function (l) { return isGithubPageUrl(l.url); });
    var featOthers = mergedLinks.filter(function (l) { return !isGithubPageUrl(l.url); });
    featPages.forEach(function (l) { h += renderActionLink(l.label, l.url, ''); });
    featOthers.forEach(function (l) { h += renderActionLink(l.label, l.url, ''); });
    h += '</div>';
    h += '</div>';
    h += '</div>';

    if (hasStage) {
      h += '<div class="f-stage">' + window.MediaStage.renderMarkup(S.stageRegistry[stageId]) + '</div>';
    } else if (noStageSplit) {
      h += '<div class="f-kpi-col">' + metricsHtml + '</div>';
    }
    return h + '</article>';
  }

  function repoName(it) {
    var n = it.url ? '<a href="' + esc(it.url) + '"' + ext(it.url) + '>' + esc(it.name) + '</a>' : '<span>' + esc(it.name) + '</span>';
    if (it.private) n += '<span class="badge private sm">Private</span>';
    return n;
  }

  function prepareRepoCard(it, opts) {
    opts = opts || {};
    var platformId = opts.platformId || null;
    var explicitQuery = opts.explicitQuery || null;
    var priv = isPrivateEntry(it);
    var allowMedia = isMediaEnabled(it, priv, platformId);
    var allowPriv = priv && allowMedia;
    var visibleAlso = (it.also || []).filter(function (a) { return isVisible(a, platformId); });
    var mainRepo = repoFromUrl(it.url) || it.repo || (it.name && it.name.indexOf(' ') === -1 ? it.name : null);
    var mediaRepos = [];
    var alsoPrivAllowed = false;
    if (mainRepo) mediaRepos.push(mainRepo);
    visibleAlso.forEach(function (a) {
      var aPriv = isPrivateEntry(a);
      if (!isMediaEnabled(a, aPriv, platformId)) return;
      var ar = repoFromUrl(a.url) || a.repo || (a.name && a.name.indexOf(' ') === -1 ? a.name : null);
      if (ar) {
        mediaRepos.push(ar);
        if (aPriv) alsoPrivAllowed = true;
      }
    });
    if (it.mediaRepos) mediaRepos = mediaRepos.concat(it.mediaRepos);

    var demos = allowMedia ? collectDemos(mediaRepos, allowPriv || alsoPrivAllowed) : [];
    if (allowMedia && it.diagram) {
      demos = demos.concat(buildDiagramSlides(it.diagram, it.name));
    }
    var isDiagramOnly = demos.length > 0 && demos.every(function (d) { return !!d.badge; });

    var runnerSources = (it.runnerRepos || []).slice();
    if (mainRepo && runnerSources.indexOf(mainRepo) === -1) runnerSources.unshift(mainRepo);
    var runners = collectRunners(runnerSources);

    var stageId = 'stage-repo-' + slug(it.name);
    var detailId = 'detail-repo-' + slug(it.name);
    var hasStage = demos.length > 0 && window.MediaStage;
    var live = mainRepo && getLiveRepo(mainRepo);

    var repoLinks = [];
    if (it.url) repoLinks.push({ label: it.name, url: it.url });
    visibleAlso.forEach(function (a) {
      if (a.url) repoLinks.push({ label: a.name, url: a.url });
    });
    var pageLinks = [];
    if (it.page) pageLinks.push({ label: it.name, url: it.page });
    visibleAlso.forEach(function (a) {
      if (a.page) pageLinks.push({ label: a.name, url: a.page });
    });

    var badgeText = priv
      ? (allowPriv ? 'Private · Demo Enabled' : 'Private')
      : (isDiagramOnly ? 'Public · Architecture' : (live && live.language ? 'Public · ' + live.language : 'Public'));

    var hasShowreelDemo = demos.length > 0;
    var repoAnchor = 'repo-' + slug(it.name);

    var linkedPubs = (P.relations && P.relations.getProjectPublications)
      ? P.relations.getProjectPublications(repoAnchor, S.portfolioData)
      : [];
    var relatedProjs = (P.relations && P.relations.getRelatedProjects)
      ? P.relations.getRelatedProjects(repoAnchor, S.portfolioData, S.visibleAnchors)
      : [];

    var baseRepoLinks = [];
    var seenRepoUrls = Object.create(null);
    pageLinks.forEach(function (pl) { pushUniqueLink(baseRepoLinks, seenRepoUrls, { label: pl.label, url: pl.url, kind: 'page' }); });
    repoLinks.forEach(function (rl) { pushUniqueLink(baseRepoLinks, seenRepoUrls, { label: rl.label, url: rl.url, kind: 'repo' }); });
    (it.extraLinks || []).forEach(function (xl) { pushUniqueLink(baseRepoLinks, seenRepoUrls, { label: xl.label, url: xl.url, kind: 'ext' }); });

    var relationLinks = [];
    linkedPubs.forEach(function (pub) {
      if (pub.paperUrl) {
        pushUniqueLink(relationLinks, seenRepoUrls, { label: paperActionLabel(pub.paperUrl), url: pub.paperUrl, kind: 'ext' });
      }
      if (pub.id) {
        pushUniqueLink(relationLinks, seenRepoUrls, { label: 'Publication', url: '#pub-' + pub.id, kind: 'inpage' });
      }
    });
    relatedProjs.forEach(function (rel) {
      if (rel.anchor) {
        var relLabel = rel.relationRole === 'primary' ? ('Study: ' + rel.shortTitle) : rel.shortTitle;
        pushUniqueLink(relationLinks, seenRepoUrls, { label: relLabel, url: '#' + rel.anchor, kind: 'inpage' });
      }
    });

    var detailCfg = {
      id: stageId,
      anchor: repoAnchor,
      shareUrl: P.projectShareUrl ? P.projectShareUrl(repoAnchor) : ('https://thippeswammy.github.io/p/' + repoAnchor + '.html'),
      showreelUrl: hasShowreelDemo ? withViewQuery('showreel.html#' + repoAnchor, explicitQuery) : '',
      title: it.name + (visibleAlso.length ? ' · ' + visibleAlso.map(function (a) { return a.name; }).join(' · ') : ''),
      badge: badgeText,
      repoUrl: it.url || '',
      pageUrl: pageLinks.length ? pageLinks[0].url : '',
      items: demos,
      ratio: '16/9',
      compact: true,
      details: {
        summary: it.desc || '',
        pipeline: it.pipeline || [],
        repoSections: it.repoSections || [],
        bullets: it.bullets || [],
        metrics: (it.stats || []).map(function (s) { return { value: s.value, label: s.label }; }),
        tags: parseTechTags(it.tech),
        links: baseRepoLinks.concat(relationLinks),
        runners: runners
      }
    };
    S.detailRegistry[detailId] = detailCfg;
    if (hasStage) {
      S.stageRegistry[stageId] = detailCfg;
    }

    return {
      it: it,
      visibleAlso: visibleAlso,
      priv: priv,
      allowPriv: allowPriv,
      demos: demos,
      isDiagramOnly: isDiagramOnly,
      runners: runners,
      repoLinks: repoLinks,
      pageLinks: pageLinks,
      linkedPubs: linkedPubs,
      relationLinks: relationLinks,
      stageId: stageId,
      detailId: detailId,
      hasStage: hasStage,
      live: live
    };
  }

  function renderPreparedRepoCard(ctx, extraClass) {
    var it = ctx.it;
    var isWide = extraClass === 'span-wide';
    var hasRichDetails = (it.repoSections && it.repoSections.length) || (it.bullets && it.bullets.length) || (it.pipeline && it.pipeline.length) || (it.stats && it.stats.length) || (it.desc && it.desc.length > 140);

    var cls = 'repo-card ' + (ctx.hasStage ? 'has-media' : 'text-only') + (extraClass ? ' ' + extraClass : '');
    var h = '<article class="' + cls + '" id="repo-' + slug(it.name) + '" data-card-detail="' + esc(ctx.detailId) + '">';
    if (ctx.hasStage) {
      h += '<div class="rc-media">' + window.MediaStage.renderMarkup(S.stageRegistry[ctx.stageId]) + '</div>';
    }
    h += '<div class="rc-body">';
    h += '<div class="rc-head"><div class="i-name">' + repoName(it);
    (ctx.visibleAlso || []).forEach(function (a) { h += '<span class="sep">·</span>' + repoName(a); });
    h += '</div><div class="rc-pills">';
    if (it.repoSections && it.repoSections.length > 1) h += '<span class="rc-pill">' + it.repoSections.length + ' paired repos</span>';
    if (ctx.live && !ctx.live.private && ctx.live.language) h += '<span class="rc-pill">' + esc(ctx.live.language) + '</span>';
    if (ctx.live && ctx.live.stars > 0) h += '<span class="rc-pill">★ ' + ctx.live.stars + '</span>';
    if (ctx.live && ctx.live.archived) h += '<span class="rc-pill">Archived</span>';
    if (ctx.priv && !ctx.allowPriv) h += '<span class="rc-pill priv-note">Demo hidden</span>';
    (ctx.linkedPubs || []).forEach(function (pub) {
      h += '<a class="rc-pill pub-pill" href="#pub-' + esc(pub.id) + '" title="' + esc(pub.title) + '">' + esc(pub.venue || 'Published Paper') + '</a>';
    });
    h += '</div></div>';

    h += '<div class="i-desc' + (isWide ? '' : ' clamp-3') + '">' + it.desc + '</div>';

    var rcLbl = ctx.hasStage
      ? (ctx.isDiagramOnly ? (ctx.demos.length > 1 ? 'Architecture & Details (' + ctx.demos.length + ')' : 'Architecture & Details') : ('Demos & Details (' + ctx.demos.length + ')'))
      : (hasRichDetails ? 'Project Details' : 'View Overview');
    var mobRcLbl = ctx.hasStage
      ? (ctx.isDiagramOnly ? 'Architecture & Full Details →' : ('Demos & Full Details (' + ctx.demos.length + ') →'))
      : 'View Full Details →';
    h += '<button type="button" class="mob-card-cta" data-open-detail="' + esc(ctx.detailId) + '">' + mobRcLbl + '</button>';
    h += '<div class="mob-drawer">';
    if (isWide) {
      var wideBullets = [];
      if (it.bullets && it.bullets.length) {
        wideBullets = it.bullets.slice();
      } else if (it.repoSections && it.repoSections.length) {
        it.repoSections.forEach(function (sec) {
          (sec.bullets || []).forEach(function (b) {
            wideBullets.push('<span class="rc-sec-tag">' + esc(sec.name) + '</span> ' + b);
          });
        });
      }
      if (wideBullets.length) {
        h += '<ul class="rc-bullets" data-fit-list="points">' + wideBullets.map(function (b) {
          return '<li>' + b + '</li>';
        }).join('') + '</ul>';
        h += '<button type="button" class="fit-more-chip" data-fit-more="points" data-open-detail="' + esc(ctx.detailId) + '" style="display:none"></button>';
      }

      var wideStats = [];
      if (it.stats && it.stats.length) {
        wideStats = it.stats.slice(0, 4);
      } else if (it.repoSections && it.repoSections.length) {
        it.repoSections.forEach(function (sec) {
          (sec.stats || []).slice(0, 2).forEach(function (s) { wideStats.push(s); });
        });
      }
      if (wideStats.length) {
        h += '<div class="metrics rc-fit-metrics" data-count="' + Math.min(wideStats.length, 4) + '" data-fit-list="metrics">' + wideStats.slice(0, 4).map(function (s) {
          return '<div class="metric" title="' + esc(s.value + ' — ' + s.label) + '"><b>' + esc(s.value) + '</b><span>' + esc(s.label) + '</span></div>';
        }).join('') + '</div>';
        h += '<button type="button" class="fit-more-chip" data-fit-more="metrics" data-open-detail="' + esc(ctx.detailId) + '" style="display:none"></button>';
      }
    } else if (ctx.hasStage) {
      var cardBulletCount = (it.bullets && it.bullets.length) || 0;
      if (!cardBulletCount && it.repoSections && it.repoSections.length) {
        it.repoSections.forEach(function (sec) { cardBulletCount += (sec.bullets ? sec.bullets.length : 0); });
      }
      if (cardBulletCount > 0) {
        h += '<button type="button" class="fit-more-chip" data-open-detail="' + esc(ctx.detailId) + '">+' + cardBulletCount + ' ' + (cardBulletCount === 1 ? 'highlight' : 'highlights') + ' · Full details →</button>';
      }
      if (it.stats && it.stats.length) {
        var rowStats = it.stats.slice(0, 3);
        h += '<div class="rc-kpis" data-count="' + rowStats.length + '">' + rowStats.map(function (s) {
          return '<div class="metric" title="' + esc(s.value + ' — ' + s.label) + '"><b>' + esc(s.value) + '</b><span>' + esc(s.label) + '</span></div>';
        }).join('') + '</div>';
      }
    }

    if (it.tech) h += '<span class="i-tech">' + esc(it.tech) + '</span>';

    var drawerId = 'runners-' + slug(it.name);
    h += '<div class="rc-actions">';
    h += '<button type="button" class="rc-btn primary-detail" data-open-detail="' + esc(ctx.detailId) + '">' + rcLbl + '</button>';
    if (ctx.pageLinks.length === 1) {
      h += renderActionLink('Project Page', ctx.pageLinks[0].url, 'rc-btn');
    } else if (ctx.pageLinks.length > 1) {
      ctx.pageLinks.forEach(function (pl) {
        h += renderActionLink(pl.label, pl.url, 'rc-btn');
      });
    }
    if (ctx.repoLinks.length === 1) {
      h += renderActionLink('GitHub', ctx.repoLinks[0].url, 'rc-btn');
    } else if (ctx.repoLinks.length > 1) {
      ctx.repoLinks.forEach(function (rl) {
        h += renderActionLink(rl.label, rl.url, 'rc-btn');
      });
    }
    if (ctx.runners.length === 1) {
      h += '<a class="rc-btn runner" href="' + esc(ctx.runners[0].url) + '" target="_blank" rel="noopener">.' + esc(ctx.runners[0].ext) + ' ↓</a>';
    } else if (ctx.runners.length > 1) {
      h += '<button type="button" class="rc-btn runner" data-toggle-runners="' + esc(drawerId) + '">Runners (' + ctx.runners.length + ') ↓</button>';
    }
    (ctx.relationLinks || []).forEach(function (rl) {
      h += renderActionLink(rl.label, rl.url, 'rc-btn');
    });
    h += '</div>';
    if (ctx.runners.length > 1) {
      h += '<div class="runner-drawer" id="' + esc(drawerId) + '">' + ctx.runners.map(function (rn) {
        return '<a class="runner-chip" href="' + esc(rn.url) + '" target="_blank" rel="noopener" title="' + esc(rn.repo) + '">' + esc(rn.name) + ' ↓</a>';
      }).join('') + '</div>';
    }
    h += '</div>';

    return h + '</div></article>';
  }

  function resolveGroupOpen(mode) {
    if (mode === true || mode === 'open') return true;
    if (mode === false || mode === 'collapsed') return false;
    return window.innerWidth > 768;
  }

  function renderGroup(g, open, opts) {
    opts = opts || {};
    var platformId = opts.platformId || null;
    var visibleItems = (g.items || []).filter(function (it) { return isVisible(it, platformId); });
    if (!visibleItems.length) return '';
    var count = visibleItems.reduce(function (n, it) {
      var visAlso = (it.also || []).filter(function (a) { return isVisible(a, platformId); });
      return n + 1 + visAlso.length;
    }, 0);
    var previewNames = [];
    visibleItems.forEach(function (it) {
      previewNames.push(it.name);
      (it.also || []).filter(function (a) { return isVisible(a, platformId); }).forEach(function (a) { previewNames.push(a.name); });
    });
    var prepared = visibleItems.map(function (it) { return prepareRepoCard(it, opts); });
    var mediaCards = prepared.filter(function (c) { return c.hasStage; });
    var textOnlyCards = prepared.filter(function (c) { return !c.hasStage; });

    var h = '<div class="card group reveal' + (open ? ' open' : '') + '" id="' + esc(g.id) + '">';
    h += '<button class="g-head" aria-expanded="' + (open ? 'true' : 'false') + '">';
    h += '<div class="g-info"><div class="g-title">' + esc(g.title) + '</div><div class="g-desc">' + esc(g.desc) + '</div>';
    if (previewNames.length) {
      h += '<div class="g-preview">' + previewNames.map(function (nm) {
        return '<span class="g-prev-chip">' + esc(nm) + '</span>';
      }).join('') + '</div>';
    }
    h += '</div>';
    h += '<div class="g-meta"><span class="g-count">' + count + ' ' + (count === 1 ? 'repo' : 'repos') + '</span>';
    h += '<span class="g-toggle-pill"><span class="g-toggle-lbl">' + (open ? 'Hide' : 'Explore') + '</span><span class="chev">' + ICON.chev + '</span></span></div></button>';
    h += '<div class="g-body"><div class="g-inner"><div class="items">';
    var oddMedia = mediaCards.length % 2 === 1 && mediaCards.length >= 3;
    mediaCards.forEach(function (ctx, idx) {
      h += renderPreparedRepoCard(ctx, (oddMedia && idx === 0) ? 'span-wide' : '');
    });
    textOnlyCards.forEach(function (ctx) {
      h += renderPreparedRepoCard(ctx, 'text-only-strip');
    });
    return h + '</div></div></div></div>';
  }

  function renderGroupsBlock(groups, defaultOpenMode, opts) {
    if (!groups || !groups.length) return '';
    var defaultOpen = resolveGroupOpen(defaultOpenMode);
    var html = groups.map(function (g) {
      var groupOpen = typeof g.defaultOpen !== 'undefined' ? resolveGroupOpen(g.defaultOpen) : defaultOpen;
      return renderGroup(g, groupOpen, opts);
    }).join('');
    return html ? ('<div class="groups">' + html + '</div>') : '';
  }

  function renderCertifications(certs) {
    if (!certs || !certs.length) return '';
    var counts = {};
    var issuerOrder = [];
    certs.forEach(function (c) {
      var k = c.issuer || 'Credential';
      if (!counts[k]) { counts[k] = 0; issuerOrder.push(k); }
      counts[k] += 1;
    });
    var chips = issuerOrder.map(function (iss) {
      return '<span class="g-prev-chip">' + esc(iss) + (counts[iss] > 1 ? ' · ' + counts[iss] : '') + '</span>';
    }).join('');

    var h = '<div class="card group cert-group reveal" id="certifications">';
    h += '<button class="g-head" aria-expanded="false">';
    h += '<div class="g-info"><div class="g-title">Licenses &amp; Certifications</div>';
    h += '<div class="g-desc">Verified coursework &amp; technical credentials linked to open-source implementations.</div>';
    h += '<div class="g-preview">' + chips + '</div></div>';
    h += '<div class="g-meta"><span class="g-count">' + certs.length + ' verified</span>';
    h += '<span class="g-toggle-pill"><span class="g-toggle-lbl">Explore</span><span class="chev">' + ICON.chev + '</span></span></div></button>';
    h += '<div class="g-body"><div class="g-inner"><div class="cert-grid">';
    certs.forEach(function (c) {
      var orgHtml = (c.issuerUrl && window.PortfolioLinks)
        ? window.PortfolioLinks.renderOrgInline(c.issuer, c.issuerUrl)
        : esc(c.issuer || '');
      var metaParts = [];
      if (c.platform) metaParts.push(c.platform);
      if (c.issued) metaParts.push(c.issued);
      h += '<article class="cert-card">';
      h += '<div class="cert-top"><span class="cert-issuer">' + orgHtml + '</span>';
      if (metaParts.length) h += '<span class="rc-pill">' + esc(metaParts.join(' · ')) + '</span>';
      h += '</div>';
      h += '<h4 class="cert-title">' + esc(c.title) + '</h4>';
      h += '<div class="cert-actions">';
      if (c.verifyUrl) h += renderActionLink('Verify', c.verifyUrl, 'rc-btn');
      if (c.repoUrl) h += renderActionLink(c.repoLabel || 'Coursework Repo', c.repoUrl, 'rc-btn');
      if (c.portfolioAnchor) {
        var resolvedCertProj = (P.platform && P.platform.resolveAnchorHref)
          ? P.platform.resolveAnchorHref(c.portfolioAnchor)
          : ((!P.visibility || P.visibility.isAnchorVisible(c.portfolioAnchor)) ? { href: c.portfolioAnchor, external: false } : null);
        if (resolvedCertProj) {
          h += renderActionLink(resolvedCertProj.external ? 'View on GitHub Pages' : 'View Project', resolvedCertProj.href, 'rc-btn');
        }
      }
      h += '</div></article>';
    });
    h += '</div></div></div></div>';
    return h;
  }

  P.cards = {
    partHead: partHead,
    shortTitle: shortTitle,
    renderFeature: renderFeature,
    prepareRepoCard: prepareRepoCard,
    renderPreparedRepoCard: renderPreparedRepoCard,
    renderGroup: renderGroup,
    renderGroupsBlock: renderGroupsBlock,
    renderCertifications: renderCertifications
  };
})(window);
