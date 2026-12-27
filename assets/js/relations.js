/* Bidirectional Publication <-> Project Relation Index & Navigation Resolver.
   Pure data-driven helpers attaching Portfolio.relations without hardcoding project URLs. */
(function (global) {
  'use strict';

  var P = global.Portfolio = global.Portfolio || {};

  var _cachedData = null;
  var _cachedIndex = null;

  function slugFn(s) {
    if (P.slug) return P.slug(s);
    return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }

  function normalizeId(id) {
    return String(id || '').replace(/^#/, '').trim();
  }

  function normalizeUrlKey(url) {
    var s = String(url || '').trim();
    if (!s) return '';
    if (/^https?:\/\//i.test(s)) return s.replace(/\/+$/, '');
    return s;
  }

  function isGithubPage(url) {
    if (P.isGithubPageUrl) return P.isGithubPageUrl(url);
    return /^https?:\/\/[a-z0-9-]+\.github\.io\/.+/i.test(String(url || ''));
  }

  function isGithubRepo(url) {
    if (P.isGithubRepoUrl) return P.isGithubRepoUrl(url);
    return /^https?:\/\/github\.com\/.+/i.test(String(url || ''));
  }

  function isHfUrl(url) {
    return /^https?:\/\/(?:[^/]*\.)?(?:huggingface\.co|hf\.space)\//i.test(String(url || ''));
  }

  function shortTitleOf(t) {
    return String(t || '').split(':')[0].trim();
  }

  function collectHfLinks(links) {
    var out = [];
    var seen = Object.create(null);
    (links || []).forEach(function (l) {
      if (!l || !l.url || !isHfUrl(l.url)) return;
      var k = normalizeUrlKey(l.url);
      if (seen[k]) return;
      seen[k] = true;
      out.push({ label: l.label || 'Hugging Face', url: l.url });
    });
    return out;
  }

  function indexFeatured(f) {
    if (!f || !f.id) return null;
    var links = Array.isArray(f.links) ? f.links.slice() : [];
    var pageMatch = links.find(function (l) { return l && isGithubPage(l.url); });
    var repoMatch = links.find(function (l) { return l && isGithubRepo(l.url); });
    return {
      id: f.id,
      kind: 'featured',
      title: f.title || f.id,
      shortTitle: shortTitleOf(f.title || f.id),
      detailId: 'detail-feat-' + slugFn(f.id),
      anchor: f.id,
      pageUrl: f.page || (pageMatch && pageMatch.url) || '',
      repoUrl: (repoMatch && repoMatch.url) || '',
      hfUrls: collectHfLinks(links),
      metrics: Array.isArray(f.metrics) ? f.metrics.slice() : [],
      links: links,
      raw: f
    };
  }

  function indexRepoItem(it) {
    if (!it || !it.name) return null;
    var s = slugFn(it.name);
    var id = 'repo-' + s;
    var extra = Array.isArray(it.extraLinks) ? it.extraLinks : [];
    var links = [];
    if (it.page) links.push({ label: 'Project Page', url: it.page, kind: 'page' });
    if (it.url) links.push({ label: it.name, url: it.url, kind: 'repo' });
    extra.forEach(function (xl) {
      if (xl && xl.url) links.push({ label: xl.label || xl.url, url: xl.url, kind: 'ext' });
    });
    return {
      id: id,
      kind: 'repo',
      title: it.name,
      shortTitle: it.name,
      detailId: 'detail-repo-' + s,
      anchor: id,
      pageUrl: it.page || '',
      repoUrl: (it.url && isGithubRepo(it.url)) ? it.url : '',
      hfUrls: collectHfLinks(links),
      metrics: (it.stats || []).map(function (st) {
        return { value: st.value, label: st.label };
      }),
      links: links,
      raw: it
    };
  }

  function normalizePublication(pub, idx) {
    if (!pub) return null;
    var id = normalizeId(pub.id || slugFn(pub.title || ('publication-' + (idx + 1))));
    var related = Array.isArray(pub.relatedProjectIds)
      ? pub.relatedProjectIds.map(normalizeId).filter(Boolean)
      : [];
    var extraLinks = Array.isArray(pub.extraLinks)
      ? pub.extraLinks.slice()
      : (Array.isArray(pub.links) ? pub.links.slice() : []);
    return {
      id: id,
      anchor: 'pub-' + id,
      title: pub.title || '',
      authors: pub.authors || '',
      venue: pub.venue || '',
      year: pub.year || null,
      kind: pub.kind || '',
      abstract: pub.abstract || '',
      paperUrl: pub.paperUrl || pub.url || '',
      primaryProjectId: normalizeId(pub.primaryProjectId),
      relatedProjectIds: related,
      extraLinks: extraLinks,
      raw: pub
    };
  }

  function buildIndex(data) {
    var byId = Object.create(null);
    var list = [];
    var publications = [];
    var pubById = Object.create(null);
    var byProjectPubs = Object.create(null);

    function registerProject(rec) {
      if (!rec || !rec.id || byId[rec.id]) return;
      byId[rec.id] = rec;
      list.push(rec);
    }

    function scanGroups(groups) {
      (groups || []).forEach(function (g) {
        (g.items || []).forEach(function (it) {
          registerProject(indexRepoItem(it));
        });
      });
    }

    if (data) {
      (data.parts || []).forEach(function (part) {
        (part.featured || []).forEach(function (f) {
          registerProject(indexFeatured(f));
        });
        scanGroups(part.groups);
      });
      if (data.more_work && data.more_work.groups) {
        scanGroups(data.more_work.groups);
      }

      var rawPubs = Array.isArray(data.publications)
        ? data.publications
        : (data.publication ? [data.publication] : []);

      rawPubs.forEach(function (rawPub, idx) {
        var np = normalizePublication(rawPub, idx);
        if (!np) return;
        publications.push(np);
        pubById[np.id] = np;

        var linkedIds = [];
        if (np.primaryProjectId) linkedIds.push(np.primaryProjectId);
        np.relatedProjectIds.forEach(function (rid) {
          if (linkedIds.indexOf(rid) === -1) linkedIds.push(rid);
        });
        linkedIds.forEach(function (pid) {
          if (!byProjectPubs[pid]) byProjectPubs[pid] = [];
          byProjectPubs[pid].push(np);
        });
      });
    }

    var index = {
      byId: byId,
      list: list,
      publications: publications,
      pubById: pubById,
      byProjectPubs: byProjectPubs
    };

    if (data) {
      _cachedData = data;
      _cachedIndex = index;
      if (P.state) {
        P.state.portfolioData = data;
        P.state.relationsIndex = index;
      }
    }

    return index;
  }

  function ensureIndex(data) {
    var target = data || _cachedData || (P.state && P.state.portfolioData) || null;
    if (!target) {
      return {
        byId: Object.create(null),
        list: [],
        publications: [],
        pubById: Object.create(null),
        byProjectPubs: Object.create(null)
      };
    }
    if (target === _cachedData && _cachedIndex) return _cachedIndex;
    return buildIndex(target);
  }

  function checkAnchorVisible(anchor, visibleAnchors, data) {
    var clean = normalizeId(anchor);
    if (!clean) return false;
    var map = visibleAnchors || (P.state && P.state.visibleAnchors) || null;
    if (!map && data && P.visibility && P.visibility.collectVisibleAnchors) {
      var pid = (P.state && P.state.resolvedLayout && P.state.resolvedLayout.platformId) || null;
      map = P.visibility.collectVisibleAnchors(data, pid);
    }
    if (P.visibility && P.visibility.isAnchorVisible) {
      return P.visibility.isAnchorVisible(clean, map);
    }
    return !!(map && map[clean]);
  }

  function paperLinkLabel(url) {
    var s = String(url || '');
    if (/ieeexplore\.ieee\.org/i.test(s)) return 'IEEE Xplore';
    if (/arxiv\.org/i.test(s)) return 'arXiv';
    if (/dl\.acm\.org/i.test(s)) return 'ACM DL';
    return 'Read Paper';
  }

  function isDatasetProject(proj) {
    if (!proj) return false;
    if ((proj.hfUrls || []).some(function (h) { return /\/datasets\//i.test(h.url); })) return true;
    var desc = (proj.raw && proj.raw.desc) || '';
    return /\bdataset\b/i.test(desc) || /\bdataset\b/i.test(proj.title || '');
  }

  function getPublicationNav(pub, data, visibleAnchors) {
    var targetData = data || _cachedData || (P.state && P.state.portfolioData) || null;
    var index = ensureIndex(targetData);
    var nPub = normalizePublication(pub, 0);
    if (!nPub) {
      return { items: [], primaryProject: null, relatedProjects: [], metrics: [] };
    }
    if (index.pubById[nPub.id]) {
      nPub = index.pubById[nPub.id];
    }

    var primaryProject = nPub.primaryProjectId ? (index.byId[nPub.primaryProjectId] || null) : null;
    var primaryVisible = primaryProject ? checkAnchorVisible(primaryProject.anchor, visibleAnchors, targetData) : false;

    var items = [];
    var seenUrls = Object.create(null);
    function addLink(kind, label, url) {
      var key = normalizeUrlKey(url);
      if (!key || seenUrls[key]) return;
      seenUrls[key] = true;
      items.push({ type: 'link', kind: kind, label: label, url: String(url).trim() });
    }

    // 1. Primary project's Project Page (GitHub Pages demo showcase) — first CTA
    if (primaryProject && primaryProject.pageUrl) {
      addLink('page', 'Project Page', primaryProject.pageUrl);
    }

    // 2. Primary project's Detailed Demo button metadata (only if visible in visibleAnchors)
    if (primaryProject && primaryVisible) {
      items.push({
        type: 'detail',
        kind: 'detail',
        label: 'Demos & Details',
        detailId: primaryProject.detailId,
        anchor: primaryProject.anchor
      });
    }

    // 3. Paper (pub.paperUrl)
    if (nPub.paperUrl) {
      addLink('paper', paperLinkLabel(nPub.paperUrl), nPub.paperUrl);
    }

    // 4. Primary project's Codebase (GitHub repo)
    if (primaryProject && primaryProject.repoUrl) {
      addLink('repo', 'Paper Codebase', primaryProject.repoUrl);
    }

    // 5. Portfolio Card jump (#<primaryProjectId>, if visible) + Related Projects (gated by isAnchorVisible)
    if (primaryProject && primaryVisible) {
      addLink('card', 'Results & Demos', '#' + primaryProject.anchor);
    }

    var relatedProjects = [];
    (nPub.relatedProjectIds || []).forEach(function (relId) {
      var rel = index.byId[relId];
      if (!rel || !checkAnchorVisible(rel.anchor, visibleAnchors, targetData)) return;
      relatedProjects.push(rel);
      var relLabel = isDatasetProject(rel) ? ('Dataset (' + rel.shortTitle + ')') : rel.shortTitle;
      addLink('related-card', relLabel, '#' + rel.anchor);
      (rel.hfUrls || []).forEach(function (hf) {
        addLink('hf', hf.label || ('HF Dataset (' + rel.shortTitle + ')'), hf.url);
      });
    });

    // 6. Any pub.extraLinks
    (nPub.extraLinks || []).forEach(function (xl) {
      if (xl && xl.url) addLink('ext', xl.label || xl.url, xl.url);
    });

    return {
      items: items,
      primaryProject: primaryProject,
      relatedProjects: relatedProjects,
      metrics: primaryProject ? primaryProject.metrics.slice(0, 4) : []
    };
  }

  function getProjectPublications(projectId, data) {
    var targetData = data || _cachedData || (P.state && P.state.portfolioData) || null;
    var index = ensureIndex(targetData);
    var pid = normalizeId(projectId);
    if (!pid || !index.byProjectPubs[pid]) return [];
    return index.byProjectPubs[pid].slice();
  }

  function getRelatedProjects(projectId, data, visibleAnchors) {
    var targetData = data || _cachedData || (P.state && P.state.portfolioData) || null;
    var index = ensureIndex(targetData);
    var pid = normalizeId(projectId);
    if (!pid) return [];

    var pubs = getProjectPublications(pid, targetData);
    var out = [];
    var seen = Object.create(null);

    pubs.forEach(function (pub) {
      var ids = [];
      if (pub.primaryProjectId) ids.push(pub.primaryProjectId);
      (pub.relatedProjectIds || []).forEach(function (rid) { ids.push(rid); });

      ids.forEach(function (otherId) {
        if (!otherId || otherId === pid || seen[otherId]) return;
        var proj = index.byId[otherId];
        if (!proj || !checkAnchorVisible(proj.anchor, visibleAnchors, targetData)) return;
        seen[otherId] = true;
        out.push(Object.assign({}, proj, {
          viaPublicationId: pub.id,
          relationRole: otherId === pub.primaryProjectId ? 'primary' : 'related'
        }));
      });
    });

    return out;
  }

  P.relations = {
    buildIndex: buildIndex,
    init: buildIndex,
    getPublicationNav: getPublicationNav,
    getProjectPublications: getProjectPublications,
    getRelatedProjects: getRelatedProjects
  };
})(window);
