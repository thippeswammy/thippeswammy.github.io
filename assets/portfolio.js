/* Renders data/portfolio.json + data/github_live.json with widescreen cycling media stages,
   responsive bento catalog grids, Lenis smooth scrolling, and GSAP ScrollTrigger reveals.
   Project narrative copy lives strictly in data/portfolio.json and is never altered here. */
(function () {
  'use strict';

  var REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var HAS_GSAP = typeof window.gsap !== 'undefined' && typeof window.ScrollTrigger !== 'undefined';
  var HEADER_OFFSET = -96;
  var lenis = null;
  var stageRegistry = {};
  var liveRepos = {};

  var ICON = {
    link: '<svg viewBox="0 0 24 24"><path d="M10 13a5 5 0 007.5.5l3-3a5 5 0 00-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 00-7.5-.5l-3 3a5 5 0 007 7l1.7-1.7"/></svg>',
    chev: '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 9l6 6 6-6"/></svg>',
    resume: '<svg viewBox="0 0 24 24"><path d="M12 16l-5-5h3V4h4v7h3l-5 5zm-7 2h14v2H5v-2z"/></svg>',
    github: '<svg viewBox="0 0 24 24"><path d="M12 .5a12 12 0 00-3.8 23.4c.6.1.8-.3.8-.6v-2c-3.3.7-4-1.6-4-1.6-.6-1.4-1.4-1.8-1.4-1.8-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1.1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-6 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 016 0C17.3 4.6 18.3 5 18.3 5c.7 1.7.2 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0012 .5z"/></svg>',
    linkedin: '<svg viewBox="0 0 24 24"><path d="M20.4 20.5h-3.6v-5.6c0-1.3 0-3-1.8-3s-2.1 1.4-2.1 2.9v5.7H9.3V9h3.4v1.6c.5-.9 1.6-1.8 3.4-1.8 3.6 0 4.3 2.4 4.3 5.5v6.2zM5.3 7.4a2.1 2.1 0 110-4.2 2.1 2.1 0 010 4.2zM7.1 20.5H3.5V9h3.6v11.5zM22.2 0H1.8C.8 0 0 .8 0 1.7v20.6c0 .9.8 1.7 1.8 1.7h20.4c1 0 1.8-.8 1.8-1.7V1.7C24 .8 23.2 0 22.2 0z"/></svg>',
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
    if (obj.private) return true;
    if (obj.status && obj.status.kind === 'private') return true;
    return false;
  }

  function collectDemos(repoNames, allowPrivate) {
    var out = [];
    (repoNames || []).forEach(function (name) {
      var r = liveRepos[name];
      if (!r || !r.demos || !r.demos.length) return;
      if (r.private && !allowPrivate) return;
      r.demos.forEach(function (d) { out.push(d); });
    });
    return out;
  }

  function collectRunners(repoNames) {
    var out = [];
    (repoNames || []).forEach(function (name) {
      var r = liveRepos[name];
      if (!r || r.private || !r.runners || !r.runners.length) return;
      r.runners.forEach(function (a) {
        out.push({ repo: name, name: a.name, url: a.url, ext: a.ext, size: a.size });
      });
    });
    return out;
  }

  function renderMetaStrip(repoName) {
    var r = repoName && liveRepos[repoName];
    if (!r) return '';
    var bits = [];
    if (r.stars > 0) bits.push('<span class="star">★ ' + r.stars + '</span>');
    if (r.language) bits.push(esc(r.language));
    if (r.pushedAt) bits.push('Updated ' + esc(formatMonth(r.pushedAt)));
    if (!bits.length) return '';
    return '<span class="gh-meta-strip">' + bits.join(' · ') + '</span>';
  }

  function buildHeroReelDemos() {
    var picks = ['AutoSegmentor', 'ADAS-for-Indian-Road-Vehicle', 'DROID_slam', 'LaneLinesDetection', 'LaneMappingTool', 'MBD-dSPACE'];
    var out = [];
    picks.forEach(function (name) {
      var r = liveRepos[name];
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
    var allowPriv = p.showDemo === true;
    var repoList = [];
    if (p.repo) repoList.push(p.repo);
    if (p.repos) repoList = repoList.concat(p.repos);
    if (p.mediaRepos) repoList = repoList.concat(p.mediaRepos);

    var demos = (priv && !allowPriv) ? [] : collectDemos(repoList, allowPriv);
    // Fallback to static portfolio.json media only if not private-disabled and no synced demos exist
    if (!demos.length && p.media && (!priv || allowPriv)) {
      demos = [{ type: 'image', src: p.media.src, title: p.media.caption || p.media.alt || p.title, fit: 'contain' }];
    }

    var hasStage = demos.length > 0 && window.MediaStage;
    var stageId = 'stage-feat-' + slug(p.id);
    var primaryRepo = p.repo || (p.repos && p.repos[0]) || null;
    var primaryUrl = (p.links && p.links.find(function (l) { return /github\.com/.test(l.url); }) || {}).url || '';

    if (hasStage) {
      stageRegistry[stageId] = {
        id: stageId,
        title: p.title,
        badge: p.status ? p.status.label : '',
        repoUrl: primaryUrl,
        items: demos,
        ratio: '16/10',
        compact: false
      };
    }

    var h = '<article class="card feature reveal' + (hasStage ? ' has-stage' + (idx % 2 === 1 ? ' alt' : '') : '') + '" id="' + esc(p.id) + '">';
    h += '<div class="f-copy">';
    h += '<div class="f-top"><h3 class="f-title">' + esc(p.title) + '</h3><div class="f-actions">';
    if (p.status) h += '<span class="badge ' + esc(p.status.kind) + '">' + esc(p.status.label) + '</span>';
    h += renderMetaStrip(primaryRepo);
    h += copyBtn(p.id, p.title) + '</div></div>';
    h += '<p class="tagline">' + p.tagline + '</p>';
    if (p.pipeline && p.pipeline.length) {
      h += '<ol class="pipe" aria-label="Pipeline stages">' + p.pipeline.map(function (st, i) { return '<li style="--i:' + i + '"><span>' + (i + 1) + '</span>' + esc(st) + '</li>'; }).join('') + '</ol>';
    }
    h += '<ul>' + p.bullets.map(function (b) { return '<li>' + b + '</li>'; }).join('') + '</ul>';
    if (p.metrics && p.metrics.length) {
      h += '<div class="metrics">' + p.metrics.map(function (m) { return '<div class="metric"><b>' + esc(m.value) + '</b>' + esc(m.label) + '</div>'; }).join('') + '</div>';
    }
    h += tags(p.tags);
    if ((p.links && p.links.length) || hasStage) {
      h += '<div class="f-links">';
      (p.links || []).forEach(function (l) { h += '<a href="' + esc(l.url) + '"' + ext(l.url) + '>' + esc(l.label) + '</a>'; });
      if (hasStage) h += '<button type="button" class="link-btn" data-open-stage="' + esc(stageId) + '">Watch Demos (' + demos.length + ')</button>';
      h += '</div>';
    }
    h += '</div>';

    if (hasStage) {
      h += '<div class="f-stage">' + window.MediaStage.renderMarkup(stageRegistry[stageId]) + '</div>';
    }
    return h + '</article>';
  }

  function repoName(it) {
    var n = it.url ? '<a href="' + esc(it.url) + '"' + ext(it.url) + '>' + esc(it.name) + '</a>' : '<span>' + esc(it.name) + '</span>';
    if (it.private) n += '<span class="badge private sm">Private</span>';
    return n;
  }

  function renderRepoCard(it) {
    var priv = !!it.private;
    var allowPriv = it.showDemo === true;
    var mainRepo = repoFromUrl(it.url) || it.repo || (it.name && it.name.indexOf(' ') === -1 ? it.name : null);
    var mediaRepos = [];
    if (mainRepo) mediaRepos.push(mainRepo);
    (it.also || []).forEach(function (a) {
      var ar = repoFromUrl(a.url) || a.repo || (a.name && a.name.indexOf(' ') === -1 ? a.name : null);
      if (ar && !a.private) mediaRepos.push(ar);
    });
    if (it.mediaRepos) mediaRepos = mediaRepos.concat(it.mediaRepos);

    var demos = (priv && !allowPriv) ? [] : collectDemos(mediaRepos, allowPriv);
    var runnerSources = (it.runnerRepos || []).slice();
    if (mainRepo && runnerSources.indexOf(mainRepo) === -1) runnerSources.unshift(mainRepo);
    var runners = collectRunners(runnerSources);

    var stageId = 'stage-repo-' + slug(it.name);
    var hasStage = demos.length > 0 && window.MediaStage;
    var live = mainRepo && liveRepos[mainRepo];

    if (hasStage) {
      stageRegistry[stageId] = {
        id: stageId,
        title: it.name,
        badge: live && live.language ? 'Public · ' + live.language : 'Public',
        repoUrl: it.url || '',
        items: demos,
        ratio: '16/9',
        compact: true
      };
    }

    var h = '<article class="repo-card" id="repo-' + slug(it.name) + '">';
    if (hasStage) {
      h += '<div class="rc-media">' + window.MediaStage.renderMarkup(stageRegistry[stageId]) + '</div>';
    }
    h += '<div class="rc-body">';
    h += '<div class="rc-head"><div class="i-name">' + repoName(it);
    (it.also || []).forEach(function (a) { h += '<span class="sep">·</span>' + repoName(a); });
    h += '</div><div class="rc-pills">';
    if (live && !live.private && live.language) h += '<span class="rc-pill">' + esc(live.language) + '</span>';
    if (live && live.stars > 0) h += '<span class="rc-pill">★ ' + live.stars + '</span>';
    if (live && live.archived) h += '<span class="rc-pill">Archived</span>';
    if (priv && !allowPriv) h += '<span class="rc-pill priv-note">Demo hidden by default</span>';
    h += '</div></div>';

    h += '<div class="i-desc">' + it.desc + '</div>';
    if (it.tech) h += '<span class="i-tech">' + esc(it.tech) + '</span>';

    if (it.url || hasStage || runners.length) {
      var drawerId = 'runners-' + slug(it.name);
      h += '<div class="rc-actions">';
      if (it.url) h += '<a class="rc-btn" href="' + esc(it.url) + '"' + ext(it.url) + '>GitHub →</a>';
      if (hasStage) h += '<button type="button" class="rc-btn" data-open-stage="' + esc(stageId) + '">Watch Demos (' + demos.length + ')</button>';
      if (runners.length === 1) {
        h += '<a class="rc-btn runner" href="' + esc(runners[0].url) + '" target="_blank" rel="noopener">Download .' + esc(runners[0].ext) + ' ↓</a>';
      } else if (runners.length > 1) {
        h += '<button type="button" class="rc-btn runner" data-toggle-runners="' + esc(drawerId) + '">Download Runners (' + runners.length + ') ↓</button>';
      }
      h += '</div>';
      if (runners.length > 1) {
        h += '<div class="runner-drawer" id="' + esc(drawerId) + '">' + runners.map(function (rn) {
          return '<a class="runner-chip" href="' + esc(rn.url) + '" target="_blank" rel="noopener" title="' + esc(rn.repo) + '">' + esc(rn.name) + ' ↓</a>';
        }).join('') + '</div>';
      }
    }

    return h + '</div></article>';
  }

  function renderGroup(g, open) {
    var count = g.items.reduce(function (n, it) { return n + 1 + (it.also ? it.also.length : 0); }, 0);
    var h = '<div class="card group reveal' + (open ? ' open' : '') + '" id="' + esc(g.id) + '">';
    h += '<button class="g-head" aria-expanded="' + (open ? 'true' : 'false') + '"><div><div class="g-title">' + esc(g.title) + '</div><div class="g-desc">' + esc(g.desc) + '</div></div>';
    h += '<div class="g-meta"><span class="g-count">' + count + ' repos</span><span class="chev">' + ICON.chev + '</span></div></button>';
    h += '<div class="g-body"><div class="g-inner"><div class="items">';
    g.items.forEach(function (it) { h += renderRepoCard(it); });
    return h + '</div></div></div></div>';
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

  function render(d) {
    stageRegistry = {};
    var P = d.profile, h = '';
    var n = 0;
    function next() { n += 1; return (n < 10 ? '0' : '') + n; }

    // Hero (widescreen 2-column with avatar + live featured showreel)
    var reelDemos = buildHeroReelDemos();
    var hasHeroReel = reelDemos.length > 0 && window.MediaStage;
    if (hasHeroReel) {
      stageRegistry['stage-hero-reel'] = {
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
    h += '<div class="eyebrow h-anim">' + esc(P.eyebrow) + '</div>';
    h += '<h1 class="h-anim">' + esc(P.headline) + '</h1>';
    h += '<p class="lead h-anim">' + P.summary + '</p>';
    h += '<div class="btns h-anim">';
    h += '<a class="btn primary" href="' + esc(P.resume) + '" target="_blank" rel="noopener">' + ICON.resume + 'Resume (PDF)</a>';
    h += '<a class="btn" href="' + esc(P.github) + '" target="_blank" rel="noopener">' + ICON.github + 'GitHub</a>';
    h += '<a class="btn" href="' + esc(P.linkedin) + '" target="_blank" rel="noopener">' + ICON.linkedin + 'LinkedIn</a>';
    h += '<a class="btn" href="mailto:' + esc(P.email) + '">' + ICON.mail + 'Email</a>';
    h += '</div>';
    h += '<div class="facts h-anim">' + d.facts.map(function (f) {
      var tag = f.href ? 'a' : 'div';
      return '<' + tag + ' class="fact"' + (f.href ? ' href="' + esc(f.href) + '"' : '') + '><b>' + esc(f.title) + '</b><span>' + esc(f.text) + '</span></' + tag + '>';
    }).join('') + '</div>';
    h += '<div class="scroll-hint h-anim"><i></i>scroll to explore</div></div>';

    h += '<div class="hero-right">';
    h += '<div class="hero-top-right h-anim"><div class="avatar-ring"><img src="' + esc(P.avatar) + '" alt="' + esc(P.name) + '"></div></div>';
    if (hasHeroReel) {
      h += '<div class="hero-reel h-anim">' + window.MediaStage.renderMarkup(stageRegistry['stage-hero-reel']) + '</div>';
    }
    h += '</div></section>';

    // Experience
    h += '<section class="part" id="experience">' + partHead(next(), 'Career', 'Experience', 'experience');
    h += '<div class="timeline">' + d.experience.map(function (j) {
      var s = '<div class="card job reveal"><span class="dot"></span><div class="j-head"><div><div class="j-role">' + esc(j.role) + '</div><div class="j-org">' + esc(j.org) + '</div></div><div class="j-when">' + esc(j.when) + '</div></div>';
      s += '<ul>' + j.points.map(function (p) { return '<li>' + p + '</li>'; }).join('') + '</ul>';
      if (j.note) s += '<p class="j-note">' + esc(j.note) + '</p>';
      return s + '</div>';
    }).join('') + '</div></section>';

    // Project parts
    d.parts.forEach(function (part) {
      h += '<section class="part" id="' + esc(part.id) + '">';
      h += partHead(next(), 'Projects', part.title, part.id, part.intro,
        part.featured.map(function (f) { return { id: f.id, label: shortTitle(f.title) }; })
          .concat(part.groups.map(function (g) { return { id: g.id, label: g.title }; })));
      var stageCount = 0;
      part.featured.forEach(function (f) {
        h += renderFeature(f, stageCount);
        if (stageRegistry['stage-feat-' + slug(f.id)]) stageCount += 1;
      });
      if (part.groups.length) {
        h += '<div class="groups">' + part.groups.map(function (g, i) { return renderGroup(g, i === 0); }).join('') + '</div>';
      }
      h += '</section>';
    });

    // Publication
    var pub = d.publication;
    h += '<section class="part" id="publication">' + partHead(next(), 'Research', 'Publication', 'publication');
    h += '<article class="card pub reveal"><span class="badge paper">' + esc(pub.venue) + '</span>';
    h += '<h3 class="p-title">' + (pub.url ? '<a href="' + esc(pub.url) + '" target="_blank" rel="noopener">' + esc(pub.title) + '</a>' : esc(pub.title)) + '</h3>';
    h += '<div class="p-venue">' + pub.authors + '</div><p class="p-abs">' + esc(pub.abstract) + '</p></article></section>';

    // Skills
    h += '<section class="part" id="skills">' + partHead(next(), 'Toolbox', 'Skills', 'skills');
    h += '<div class="skills">' + d.skills.map(function (s) { return '<div class="card skill reveal"><h4>' + esc(s.title) + '</h4>' + tags(s.items) + '</div>'; }).join('') + '</div></section>';

    // Education
    h += '<section class="part" id="education">' + partHead(next(), 'Background', 'Education', 'education');
    h += '<div class="edu">' + d.education.map(function (e) { return '<div class="card reveal"><div><b>' + esc(e.title) + '</b><br><span>' + esc(e.place) + '</span></div><span>' + esc(e.when) + '</span></div>'; }).join('') + '</div></section>';

    // More work (default open first group so visitors immediately see embedded & software demos)
    var mw = d.more_work;
    h += '<section class="part" id="more-work">' + partHead(next(), 'Beyond the focus', 'More work', 'more-work', esc(mw.intro), mw.groups.map(function (g) { return { id: g.id, label: g.title }; }));
    h += '<div class="groups">' + mw.groups.map(function (g, idx) { return renderGroup(g, idx === 0); }).join('') + '</div></section>';

    // Contact
    h += '<section class="part" id="contact"><div class="card contact reveal"><div class="c-side"><h2>Let\'s talk</h2><p>I\'m looking for ' + esc(P.looking_for) + '. Write a message and it opens ready to send in Gmail, or in your mail app.</p><div class="c-links">';
    h += '<a class="btn" href="mailto:' + esc(P.email) + '">' + ICON.mail + esc(P.email) + '</a>';
    h += '<a class="btn" href="' + esc(P.linkedin) + '" target="_blank" rel="noopener">' + ICON.linkedin + 'LinkedIn</a>';
    h += '<a class="btn" href="' + esc(P.github) + '" target="_blank" rel="noopener">' + ICON.github + 'GitHub</a>';
    h += '<a class="btn" href="' + esc(P.resume) + '" target="_blank" rel="noopener">' + ICON.resume + 'Resume</a></div></div>';
    h += '<form class="cform" id="contact-form" data-to="' + esc(P.email) + '" novalidate>';
    h += '<label>Your name<input name="name" autocomplete="name" placeholder="Jane Doe"></label>';
    h += '<label>Your email (so I can reply)<input name="email" type="email" autocomplete="email" placeholder="jane@company.com"></label>';
    h += '<label>Message<textarea name="message" required placeholder="Hi Thippeswamy, I\'d love to connect about a project, collaboration, or idea..."></textarea></label>';
    h += '<div class="btns"><button type="button" class="btn primary" data-send="gmail">' + ICON.mail + 'Open in Gmail</button>';
    h += '<button type="button" class="btn" data-send="mailto">Mail app</button><button type="button" class="btn" data-send="copy">Copy email</button></div>';
    h += '<p class="hint">Nothing is sent from this page; your mail client opens with the message filled in.</p></form></div></section>';

    document.getElementById('app').innerHTML = h;

    // Nav
    var nav = [{ id: 'experience', label: 'Experience' }]
      .concat(d.parts.map(function (p) { return { id: p.id, label: p.nav }; }))
      .concat([{ id: 'publication', label: 'Publication' }, { id: 'skills', label: 'Skills' },
        { id: 'education', label: 'Education' }, { id: 'more-work', label: 'More work' }]);
    document.getElementById('nav').innerHTML = nav.map(function (l) { return '<a href="#' + l.id + '" data-nav="' + l.id + '">' + esc(l.label) + '</a>'; }).join('') +
      '<a href="#contact" class="cta-nav" data-nav="contact">Contact</a>';

    document.getElementById('footer').innerHTML = '© ' + new Date().getFullYear() + ' ' + esc(P.name) +
      ' · <a href="explorer.html">Browse every repository and GitHub activity →</a>';

    if (window.MediaStage) {
      window.MediaStage.mountAll(stageRegistry);
    }
  }

  /* ---------- behaviour ---------- */
  function scrollToEl(el, instant) {
    if (!el) return;
    if (lenis && !instant) lenis.scrollTo(el, { offset: HEADER_OFFSET, duration: 1.4 });
    else window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY + HEADER_OFFSET, behavior: instant || REDUCED ? 'auto' : 'smooth' });
  }

  function openAncestorGroup(el) {
    var g = el.closest('.group');
    if (g && !g.classList.contains('open')) toggleGroup(g, true);
  }

  function flash(el) {
    var target = el.classList.contains('repo-card') || el.classList.contains('card') ? el : el.querySelector('.card');
    if (!target) return;
    target.classList.remove('flash'); void target.offsetWidth; target.classList.add('flash');
  }

  function goToHash(hash, opts) {
    opts = opts || {};
    var id = decodeURIComponent((hash || '').replace(/^#/, ''));
    if (!id) return;
    if (id === 'top') { if (lenis) lenis.scrollTo(0); else window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    var el = document.getElementById(id);
    if (!el) return;
    openAncestorGroup(el);
    setTimeout(function () {
      if (lenis) lenis.resize();
      scrollToEl(el, opts.instant);
      if (!el.matches('section.part')) setTimeout(function () { flash(el); }, opts.instant ? 50 : 700);
    }, el.closest('.group') ? 320 : 0);
  }

  function toggleGroup(g, force) {
    var open = typeof force === 'boolean' ? force : !g.classList.contains('open');
    g.classList.toggle('open', open);
    g.querySelector('.g-head').setAttribute('aria-expanded', String(open));
    setTimeout(function () { if (lenis) lenis.resize(); if (HAS_GSAP) ScrollTrigger.refresh(); }, 600);
  }

  var toastTimer;
  function toast(msg) {
    var t = document.getElementById('toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.classList.remove('show'); }, 1800);
  }

  function copyLink(id) {
    var url = location.origin + location.pathname + '#' + id;
    history.replaceState(null, '', '#' + id);
    var done = function () { toast('Link copied: #' + id); };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(url).then(done, function () { toast(url); });
    else { var ta = document.createElement('textarea'); ta.value = url; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); done(); } catch (e) { toast(url); } ta.remove(); }
  }

  function bindEvents() {
    document.addEventListener('click', function (e) {
      var os = e.target.closest('[data-open-stage]');
      if (os && window.MediaStage) {
        e.preventDefault();
        var sid = os.getAttribute('data-open-stage');
        if (stageRegistry[sid]) window.MediaStage.openLightbox(stageRegistry[sid], 0);
        return;
      }
      var tr = e.target.closest('[data-toggle-runners]');
      if (tr) {
        e.preventDefault();
        var drawer = document.getElementById(tr.getAttribute('data-toggle-runners'));
        if (drawer) {
          drawer.classList.toggle('open');
          if (lenis) setTimeout(function () { lenis.resize(); }, 50);
        }
        return;
      }
      var c = e.target.closest('[data-copy]');
      if (c) { e.preventDefault(); copyLink(c.getAttribute('data-copy')); return; }
      var gh = e.target.closest('.g-head');
      if (gh) { toggleGroup(gh.closest('.group')); return; }
      var a = e.target.closest('a[href^="#"]');
      if (a) {
        var hash = a.getAttribute('href');
        if (hash.length < 2) return;
        e.preventDefault();
        history.pushState(null, '', hash);
        goToHash(hash);
      }
    });
    window.addEventListener('popstate', function () { goToHash(location.hash); });

    // mouse glow
    document.addEventListener('mousemove', function (e) {
      var card = e.target.closest && e.target.closest('.card');
      if (!card) return;
      var r = card.getBoundingClientRect();
      card.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      card.style.setProperty('--my', (e.clientY - r.top) + 'px');
    }, { passive: true });

    // header hide / progress / back-to-top / active nav
    var header = document.getElementById('header'), bar = document.getElementById('progress'), top = document.getElementById('to-top');
    var last = window.scrollY, ticking = false;
    top.addEventListener('click', function () { history.replaceState(null, '', location.pathname); if (lenis) lenis.scrollTo(0, { duration: 1.6 }); else window.scrollTo({ top: 0, behavior: 'smooth' }); });
    function onScroll() {
      var y = window.scrollY, max = document.documentElement.scrollHeight - window.innerHeight;
      bar.style.width = (max > 0 ? (y / max) * 100 : 0) + '%';
      if (y <= 30) header.classList.remove('hidden');
      else if (Math.abs(y - last) > 6) header.classList.toggle('hidden', y > last && y > 140);
      header.classList.toggle('scrolled', y > 50);
      top.classList.toggle('show', y > 900);
      last = y; ticking = false;
    }
    window.addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });

    var navLinks = document.querySelectorAll('[data-nav]');
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (!en.isIntersecting) return;
          navLinks.forEach(function (l) { l.classList.toggle('active', l.getAttribute('data-nav') === en.target.id && !l.classList.contains('cta-nav')); });
          var act = document.querySelector('[data-nav].active');
          if (act && act.scrollIntoView && window.innerWidth < 920) act.parentNode.scrollTo({ left: act.offsetLeft - 40, behavior: 'smooth' });
        });
      }, { rootMargin: '-45% 0px -50% 0px' });
      document.querySelectorAll('section.part').forEach(function (s) { io.observe(s); });
    }
  }

  function initMotion() {
    if (REDUCED || !HAS_GSAP) return;
    gsap.registerPlugin(ScrollTrigger);
    if (typeof window.Lenis !== 'undefined') {
      lenis = new Lenis({ duration: 1.15, easing: function (t) { return Math.min(1, 1.001 - Math.pow(2, -10 * t)); }, smoothWheel: true });
      window.lenis = lenis;
      lenis.on('scroll', ScrollTrigger.update);
      gsap.ticker.add(function (time) { lenis.raf(time * 1000); });
      gsap.ticker.lagSmoothing(0);
    }
    gsap.from('.h-anim', { opacity: 0, y: 26, duration: 1.0, ease: 'power3.out', stagger: 0.1, delay: 0.08 });
    gsap.set('.reveal', { opacity: 0, y: 36 });
    ScrollTrigger.batch('.reveal', {
      start: 'top 92%', once: true,
      onEnter: function (els) { gsap.to(els, { opacity: 1, y: 0, duration: 0.85, ease: 'power3.out', stagger: 0.08, overwrite: true }); }
    });
    gsap.utils.toArray('.part-num').forEach(function (el) {
      gsap.fromTo(el, { yPercent: 22 }, { yPercent: -14, ease: 'none', scrollTrigger: { trigger: el, start: 'top bottom', end: 'bottom top', scrub: true } });
    });
    window.addEventListener('load', function () { ScrollTrigger.refresh(); });
  }

  function revealAllNow() {
    if (!HAS_GSAP || REDUCED) return;
    var id = decodeURIComponent(location.hash.replace(/^#/, ''));
    var el = id && document.getElementById(id);
    if (!el) return;
    var y = el.getBoundingClientRect().top + window.scrollY;
    document.querySelectorAll('.reveal').forEach(function (r) {
      if (r.getBoundingClientRect().top + window.scrollY <= y + window.innerHeight) gsap.set(r, { opacity: 1, y: 0 });
    });
  }

  Promise.all([
    fetch('data/portfolio.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }),
    fetch('data/github_live.json', { cache: 'no-cache' }).then(function (r) { return r.ok ? r.json() : { repos: {} }; }).catch(function () { return { repos: {} }; })
  ])
    .then(function (results) {
      var data = results[0];
      liveRepos = (results[1] && results[1].repos) || {};
      render(data);
      bindEvents();
      initMotion();
      if (window.__fxAfterRender) window.__fxAfterRender();
      if (location.hash) {
        revealAllNow();
        requestAnimationFrame(function () { goToHash(location.hash, { instant: true }); });
      }
    })
    .catch(function (err) {
      document.getElementById('app').innerHTML = '<div class="loading">Could not load data/portfolio.json (' + esc(err.message) + '). See <a href="https://github.com/thippeswammy">github.com/thippeswammy</a>.</div>';
    });
})();
