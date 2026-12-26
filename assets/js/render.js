/* Modular section and project card templates (reads data/portfolio.json + data/github_live.json). */
(function (global) {
  'use strict';

  var P = global.Portfolio;
  var S = P.state;
  var ICON = P.ICON;
  var esc = P.esc;
  var slug = P.slug;
  var ext = P.ext;
  var copyBtn = P.copyBtn;
  var tags = P.tags;
  var repoFromUrl = P.repoFromUrl;
  var isPrivateEntry = P.isPrivateEntry;
  var isProjectVisible = P.isProjectVisible;
  var isMediaAllowed = P.isMediaAllowed;
  var isGithubPageUrl = P.isGithubPageUrl;
  var renderActionLink = P.renderActionLink;
  var buildDiagramSlides = P.buildDiagramSlides;
  var parseTechTags = P.parseTechTags;
  var renderFeatureTechLine = P.renderFeatureTechLine;
  var getLiveRepo = P.getLiveRepo;
  var collectDemos = P.collectDemos;
  var collectRunners = P.collectRunners;
  var renderMetaStrip = P.renderMetaStrip;

  function buildHeroReelDemos() {
    var picks = ['AutoSegmentor', 'ADAS-for-Indian-Road-Vehicle', 'DROID_slam', 'LaneLinesDetection', 'LaneMappingTool', 'MBD-dSPACE'];
    var out = [];
    picks.forEach(function (name) {
      var r = getLiveRepo(name);
      if (!r || r.private || !r.demos || !r.demos.length) return;
      var firstVid = r.demos.find(function (d) { return d.type === 'video'; }) || r.demos[0];
      if (firstVid) {
        out.push(Object.assign({}, firstVid, { title: name + ' — ' + firstVid.title }));
      }
    });
    return out;
  }

  /* ---------- render ---------- */
  function renderFeature(p, idx) {
    var priv = isPrivateEntry(p);
    var allowMedia = isMediaAllowed(p, priv);
    var allowPriv = priv && allowMedia;
    var repoList = [];
    if (p.repo) repoList.push(p.repo);
    if (p.repos) repoList = repoList.concat(p.repos);
    if (p.mediaRepos) repoList = repoList.concat(p.mediaRepos);

    var demos = allowMedia ? collectDemos(repoList, allowPriv) : [];
    // Fallback to static portfolio.json media only when media is allowed and no synced demos exist
    if (allowMedia && !demos.length && p.media) {
      demos = [{ type: 'image', src: p.media.src, title: p.media.caption || p.media.alt || p.title, fit: 'contain' }];
    }
    // Include architecture/pipeline diagram slide(s) ONLY when media/demos are enabled (never when showDemo is false)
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

    var hasVideoDemo = demos.some(function (d) { return d.type === 'video'; });
    var shareBase = (window.location && /^https?:$/.test(window.location.protocol))
      ? (window.location.origin + window.location.pathname.replace(/index\.html$/, '').replace(/\/?$/, '/'))
      : 'https://thippeswammy.github.io/';
    var detailCfg = {
      id: stageId,
      anchor: p.id,
      shareUrl: 'https://thippeswammy.github.io/p/' + p.id + '.html',
      showreelUrl: hasVideoDemo ? ('showreel.html#' + p.id) : '',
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
        links: p.links || [],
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
    var featPages = (p.links || []).filter(function (l) { return isGithubPageUrl(l.url); });
    var featOthers = (p.links || []).filter(function (l) { return !isGithubPageUrl(l.url); });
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

  function prepareRepoCard(it) {
    var priv = isPrivateEntry(it);
    var allowMedia = isMediaAllowed(it, priv);
    var allowPriv = priv && allowMedia;
    var visibleAlso = (it.also || []).filter(isProjectVisible);
    var mainRepo = repoFromUrl(it.url) || it.repo || (it.name && it.name.indexOf(' ') === -1 ? it.name : null);
    var mediaRepos = [];
    if (mainRepo) mediaRepos.push(mainRepo);
    visibleAlso.forEach(function (a) {
      var ar = repoFromUrl(a.url) || a.repo || (a.name && a.name.indexOf(' ') === -1 ? a.name : null);
      if (ar && !isPrivateEntry(a)) mediaRepos.push(ar);
    });
    if (it.mediaRepos) mediaRepos = mediaRepos.concat(it.mediaRepos);

    var demos = allowMedia ? collectDemos(mediaRepos, allowPriv) : [];
    // Include diagram slide(s) ONLY when media/demos are enabled (strictly disabled when showDemo is false)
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
    // Optional standalone project pages (GitHub Pages) for the main repo and paired repos
    var pageLinks = [];
    if (it.page) pageLinks.push({ label: it.name, url: it.page });
    visibleAlso.forEach(function (a) {
      if (a.page) pageLinks.push({ label: a.name, url: a.page });
    });

    var badgeText = priv
      ? (allowPriv ? 'Private · Demo Enabled' : 'Private')
      : (isDiagramOnly ? 'Public · Architecture' : (live && live.language ? 'Public · ' + live.language : 'Public'));

    var hasVideoDemo = demos.some(function (d) { return d.type === 'video'; });
    var repoAnchor = 'repo-' + slug(it.name);
    var detailCfg = {
      id: stageId,
      anchor: repoAnchor,
      shareUrl: 'https://thippeswammy.github.io/p/' + repoAnchor + '.html',
      showreelUrl: hasVideoDemo ? ('showreel.html#' + repoAnchor) : '',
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
        links: pageLinks.map(function (pl) { return { label: pl.label, url: pl.url, kind: 'page' }; })
          .concat(repoLinks.map(function (rl) { return { label: rl.label, url: rl.url, kind: 'repo' }; }))
          .concat((it.extraLinks || []).map(function (xl) { return { label: xl.label, url: xl.url, kind: 'ext' }; })),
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
    // For 1:1 horizontal spotlight cards, show top-aligned bullet points & KPIs that auto-fit to stage height (+N more if overflowing)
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
      // Standard 2x2 catalog cards: consistent single-row compact KPI bar + clickable "+N highlights" chip matching 1:1 split cards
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
    h += '</div>';
    if (ctx.runners.length > 1) {
      h += '<div class="runner-drawer" id="' + esc(drawerId) + '">' + ctx.runners.map(function (rn) {
        return '<a class="runner-chip" href="' + esc(rn.url) + '" target="_blank" rel="noopener" title="' + esc(rn.repo) + '">' + esc(rn.name) + ' ↓</a>';
      }).join('') + '</div>';
    }
    h += '</div>';

    return h + '</div></article>';
  }

  function renderGroup(g, open) {
    var visibleItems = (g.items || []).filter(isProjectVisible);
    if (!visibleItems.length) return '';
    var count = visibleItems.reduce(function (n, it) {
      var visAlso = (it.also || []).filter(isProjectVisible);
      return n + 1 + visAlso.length;
    }, 0);
    var previewNames = [];
    visibleItems.forEach(function (it) {
      previewNames.push(it.name);
      (it.also || []).filter(isProjectVisible).forEach(function (a) { previewNames.push(a.name); });
    });
    var prepared = visibleItems.map(prepareRepoCard);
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

  function renderGroupsBlock(groups) {
    if (!groups || !groups.length) return '';
    var defaultOpen = window.innerWidth > 768;
    return '<div class="groups">' + groups.map(function (g) { return renderGroup(g, defaultOpen); }).join('') + '</div>';
  }

  function partHead(num, kicker, title, id, intro, jumps) {
    var h = '<div class="part-head reveal"><div class="part-num">' + esc(num) + '</div><div>';
    h += '<div class="part-kicker">' + esc(kicker) + '</div>';
    h += '<h2 class="part-title">' + esc(title) + copyBtn(id, title) + '</h2>';
    if (intro) h += '<p class="part-intro">' + intro + '</p>';
    if (jumps && jumps.length) h += '<div class="jump">' + jumps.map(function (j) { return '<a href="#' + esc(j.id) + '">' + esc(j.label) + '</a>'; }).join('') + '</div>';
    return h + '</div></div>';
  }

  function shortTitle(t) { return t.split(':')[0]; }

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
      if (c.portfolioAnchor) h += renderActionLink('View Project', c.portfolioAnchor, 'rc-btn');
      h += '</div></article>';
    });
    h += '</div></div></div></div>';
    return h;
  }

  function render(d) {
    S.stageRegistry = {};
    S.detailRegistry = {};
    var prof = d.profile, h = '';
    var n = 0;
    function next() { n += 1; return (n < 10 ? '0' : '') + n; }

    // Single source of truth for BOTH Top Nav (#nav) AND Page Outline (#outline-wrap)
    // so sections, Showreel, Hugging Face Hub, and Certifications can never drift out of sync.
    var pageSections = [];
    function registerSection(sec) { pageSections.push(sec); }

    // Hero (widescreen 2-column with avatar + live featured showreel)
    var reelDemos = buildHeroReelDemos();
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

    h += '<section class="hero" id="top"><div class="hero-left">';
    h += '<div class="eyebrow h-anim">' + esc(prof.eyebrow) + '</div>';
    h += '<h1 class="h-anim">' + esc(prof.headline) + '</h1>';
    h += '<p class="lead h-anim">' + prof.summary + '</p>';
    h += '<div class="btns h-anim">';
    h += '<a class="btn primary" href="' + esc(prof.resume) + '" target="_blank" rel="noopener">' + ICON.resume + 'Resume (PDF)</a>';
    h += '<a class="btn" href="' + esc(prof.github) + '" target="_blank" rel="noopener">' + ICON.github + 'GitHub</a>';
    if (prof.huggingface) h += '<a class="btn" href="' + esc(prof.huggingface) + '" target="_blank" rel="noopener">' + ICON.huggingface + 'Hugging Face</a>';
    h += '<a class="btn" href="' + esc(prof.linkedin) + '" target="_blank" rel="noopener">' + ICON.linkedin + 'LinkedIn</a>';
    h += '<a class="btn" href="mailto:' + esc(prof.email) + '">' + ICON.mail + 'Email</a>';
    h += '</div>';
    h += '<div class="facts h-anim">' + d.facts.map(function (f) {
      var tag = f.href ? 'a' : 'div';
      return '<' + tag + ' class="fact"' + (f.href ? ' href="' + esc(f.href) + '"' : '') + '><b>' + esc(f.title) + '</b><span>' + esc(f.text) + '</span></' + tag + '>';
    }).join('') + '</div>';
    h += '<div class="scroll-hint h-anim"><i></i>scroll to explore</div></div>';

    h += '<div class="hero-right">';
    if (hasHeroReel) {
      h += '<div class="hero-reel h-anim">' + window.MediaStage.renderMarkup(S.stageRegistry['stage-hero-reel']) + '</div>';
    }
    h += '</div></section>';

    // GitHub Activity & Contributions (top dashboard right below Hero)
    var hasActivity = !!(P.activityStore ? P.activityStore.hasAnyData() : (S.liveContribs && S.liveContribs.lastYear));
    if (hasActivity) {
      h += P.activity.renderSection();
      registerSection({ id: 'activity', navLabel: 'Activity', outlineLabel: 'GitHub Activity', children: [] });
    }

    // Experience
    h += '<section class="part" id="experience">' + partHead(next(), 'Career', 'Experience', 'experience');
    registerSection({ id: 'experience', navLabel: 'Experience', outlineLabel: 'Experience', children: [] });
    h += '<div class="timeline">' + d.experience.map(function (j) {
      var orgHtml = (j.orgUrl && window.PortfolioLinks) ? window.PortfolioLinks.renderOrgInline(j.org, j.orgUrl) : esc(j.org);
      var s = '<div class="card job reveal"><span class="dot"></span><div class="j-head"><div><div class="j-role">' + esc(j.role) + '</div><div class="j-org">' + orgHtml + '</div></div><div class="j-when">' + esc(j.when) + '</div></div>';
      s += '<ul>' + j.points.map(function (p) { return '<li>' + p + '</li>'; }).join('') + '</ul>';
      if (j.note) s += '<p class="j-note">' + esc(j.note) + '</p>';
      return s + '</div>';
    }).join('') + '</div></section>';

    // Project parts
    d.parts.forEach(function (part) {
      var visibleFeatured = (part.featured || []).filter(isProjectVisible);
      var visibleGroups = (part.groups || []).filter(function (g) {
        return (g.items || []).some(isProjectVisible);
      });
      var partChildren = visibleFeatured.map(function (f) { return { id: f.id, label: shortTitle(f.title) }; })
        .concat(visibleGroups.map(function (g) { return { id: g.id, label: g.title }; }));
      h += '<section class="part" id="' + esc(part.id) + '">';
      h += partHead(next(), 'Projects', part.title, part.id, part.intro, partChildren);
      var stageCount = 0;
      visibleFeatured.forEach(function (f) {
        h += renderFeature(f, stageCount);
        if (S.stageRegistry['stage-feat-' + slug(f.id)]) stageCount += 1;
      });
      if (visibleGroups.length) {
        h += renderGroupsBlock(visibleGroups);
      }
      h += '</section>';
      registerSection({ id: part.id, navLabel: part.nav, outlineLabel: part.nav || part.title, children: partChildren });
    });

    // Hugging Face Open Models, Datasets & Collections Matrix (live synced via HF API)
    var hasHfHub = !!(P.hfHub && S.hfData && S.hfData.repos && S.hfData.repos.length);
    if (hasHfHub) {
      h += P.hfHub.renderSection(S.hfData, partHead, next(), prof);
      var hfKids = [{ id: 'hf-matrix', label: 'Models & Datasets (' + S.hfData.repos.length + ')' }];
      if (S.hfData.collections && S.hfData.collections.length) {
        hfKids.push({ id: 'hf-collections', label: 'Collections (' + S.hfData.collections.length + ')' });
      }
      registerSection({ id: 'huggingface', navLabel: 'Hugging Face', outlineLabel: 'Hugging Face Hub', children: hfKids });
    }

    // Publication
    var pub = d.publication;
    h += '<section class="part" id="publication">' + partHead(next(), 'Research', 'Publication', 'publication');
    registerSection({ id: 'publication', navLabel: 'Publication', outlineLabel: 'Publication', children: [] });
    h += '<article class="card pub reveal"><span class="badge paper">' + esc(pub.venue) + '</span>';
    h += '<h3 class="p-title">' + (pub.url ? '<a href="' + esc(pub.url) + '" target="_blank" rel="noopener">' + esc(pub.title) + '</a>' : esc(pub.title)) + '</h3>';
    h += '<div class="p-venue">' + pub.authors + '</div><p class="p-abs">' + esc(pub.abstract) + '</p>';
    if (pub.links && pub.links.length) {
      var pubPages = pub.links.filter(function (l) { return isGithubPageUrl(l.url); });
      var pubOthers = pub.links.filter(function (l) { return !isGithubPageUrl(l.url); });
      h += '<div class="f-links">' + pubPages.concat(pubOthers).map(function (l) {
        return renderActionLink(l.label, l.url, '');
      }).join('') + '</div>';
    }
    h += '</article></section>';

    // Skills
    h += '<section class="part" id="skills">' + partHead(next(), 'Toolbox', 'Skills', 'skills');
    registerSection({ id: 'skills', navLabel: 'Skills', outlineLabel: 'Skills', children: [] });
    h += '<div class="skills">' + d.skills.map(function (s) { return '<div class="card skill reveal"><h4>' + esc(s.title) + '</h4>' + tags(s.items) + '</div>'; }).join('') + '</div></section>';

    // Education & Certifications
    var hasCerts = d.certifications && d.certifications.length > 0;
    var eduChildren = hasCerts ? [{ id: 'certifications', label: 'Licenses & Certifications (' + d.certifications.length + ')' }] : [];
    h += '<section class="part" id="education">' + partHead(next(), 'Background', hasCerts ? 'Education & Certifications' : 'Education', 'education', '', eduChildren);
    h += '<div class="edu">' + d.education.map(function (e) {
      var placeHtml = (e.url && window.PortfolioLinks) ? window.PortfolioLinks.renderOrgInline(e.place, e.url) : esc(e.place);
      return '<div class="card reveal"><div><b>' + esc(e.title) + '</b><br><span>' + placeHtml + '</span></div><span>' + esc(e.when) + '</span></div>';
    }).join('') + '</div>';
    if (hasCerts) h += renderCertifications(d.certifications);
    h += '</section>';
    registerSection({ id: 'education', navLabel: 'Education', outlineLabel: hasCerts ? 'Education & Certifications' : 'Education', children: eduChildren });

    // More work (default open first group + prominent category tabs so visitors never miss Software & Apps)
    var mw = d.more_work;
    var mwChildren = (mw.groups || []).map(function (g) { return { id: g.id, label: g.title }; });
    h += '<section class="part" id="more-work">' + partHead(next(), 'Beyond the focus', 'More work', 'more-work', esc(mw.intro), mwChildren);
    h += renderGroupsBlock(mw.groups) + '</section>';
    registerSection({ id: 'more-work', navLabel: 'More work', outlineLabel: 'More work', children: mwChildren });

    // Standalone Showreel page (registered in unified structure so Nav & Page Outline stay 100% synced)
    registerSection({ id: 'showreel', href: 'showreel.html', navLabel: 'Showreel', outlineLabel: 'Interactive Showreel ▶', isExternal: true, children: [] });

    // Contact
    registerSection({ id: 'contact', navLabel: 'Contact', outlineLabel: 'Contact', isCta: true, children: [] });
    var emailReq = !!prof.contact_email_required;
    h += '<section class="part" id="contact"><div class="card contact reveal"><div class="c-side"><h2>Let\'s talk</h2><p>I\'m looking for ' + esc(prof.looking_for) + '. Send a message directly from this page' + (emailReq ? '' : ' (no email required)') + ', or use Gmail / your mail app.</p><div class="c-links">';
    h += '<a class="btn" href="mailto:' + esc(prof.email) + '">' + ICON.mail + esc(prof.email) + '</a>';
    h += '<a class="btn" href="' + esc(prof.linkedin) + '" target="_blank" rel="noopener">' + ICON.linkedin + 'LinkedIn</a>';
    h += '<a class="btn" href="' + esc(prof.github) + '" target="_blank" rel="noopener">' + ICON.github + 'GitHub</a>';
    if (prof.huggingface) h += '<a class="btn" href="' + esc(prof.huggingface) + '" target="_blank" rel="noopener">' + ICON.huggingface + 'Hugging Face</a>';
    h += '<a class="btn" href="' + esc(prof.resume) + '" target="_blank" rel="noopener">' + ICON.resume + 'Resume</a></div></div>';
    h += '<form class="cform" id="contact-form" data-to="' + esc(prof.email) + '" data-email-required="' + (emailReq ? '1' : '0') + '" novalidate>';
    h += '<label>Your name (optional)<input name="name" autocomplete="name" placeholder="Jane Doe"></label>';
    h += '<label>Your email ' + (emailReq ? '(required)' : '(optional — if you\'d like a reply)') + '<input name="email" type="email" autocomplete="email"' + (emailReq ? ' required' : '') + ' placeholder="jane@company.com"></label>';
    h += '<label>Message<textarea name="message" required placeholder="Hi Thippeswamy, I\'d love to connect about a project, collaboration, or idea..."></textarea></label>';
    h += '<div class="btns"><button type="submit" class="btn primary" data-send="direct">' + ICON.mail + 'Send message</button>';
    h += '<button type="button" class="btn" data-send="gmail">Gmail</button><button type="button" class="btn" data-send="mailto">Mail app</button><button type="button" class="btn" data-send="copy">Copy email</button></div>';
    h += '<p class="hint" id="contact-status" role="status" aria-live="polite">Sends directly to my inbox from thippeswammy.github.io — no mail app required.</p></form></div></section>';

    document.getElementById('app').innerHTML = h;

    // Top Nav & Collapsible Page Outline — BOTH generated from the exact same `pageSections` registry
    document.getElementById('nav').innerHTML = pageSections.map(function (sec) {
      var href = sec.href || ('#' + sec.id);
      var cls = sec.isCta ? ' class="cta-nav"' : '';
      var attr = sec.isExternal ? (' data-nav-ext="' + esc(sec.id) + '"') : (' data-nav="' + esc(sec.id) + '"');
      return '<a href="' + esc(href) + '"' + cls + attr + '>' + esc(sec.navLabel) + '</a>';
    }).join('');

    document.getElementById('footer').innerHTML = '© ' + new Date().getFullYear() + ' ' + esc(prof.name) +
      ' · <a href="showreel.html">Interactive Showreel</a>' +
      (hasActivity ? ' · <a href="#activity">GitHub activity</a>' : '') +
      (prof.huggingface ? ' · <a href="' + esc(prof.huggingface) + '" target="_blank" rel="noopener">Hugging Face</a>' : '') +
      ' · <a href="' + esc(prof.github) + '?tab=repositories" target="_blank" rel="noopener">Browse all repositories on GitHub →</a>';

    var oldOl = document.getElementById('outline-wrap');
    if (oldOl) oldOl.remove();
    var olHtml = '<button type="button" class="outline-toggle" data-outline-toggle aria-expanded="false" aria-label="Toggle page outline">☰ Outline</button>' +
      '<div class="outline-panel" role="navigation" aria-label="Page outline" data-lenis-prevent>' +
      '<div class="outline-head"><span>Page Outline</span><button type="button" class="outline-min" data-outline-toggle aria-label="Minimize outline">−</button></div>' +
      '<div class="outline-list">' +
      pageSections.map(function (sec) {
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

    if (hasActivity) {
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


  P.render = {
    renderAll: render
  };
})(window);
