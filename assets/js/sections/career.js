/* Career, research, credentials, and contact section renderers:
   experience, publication, skills, education (+ certifications drawer), and contact. */
(function (global) {
  'use strict';

  var P = global.Portfolio = global.Portfolio || {};
  var ICON = P.ICON;
  var esc = P.esc;
  var slug = P.slug;
  var copyBtn = P.copyBtn;
  var tags = P.tags;
  var isGithubPageUrl = P.isGithubPageUrl;
  var renderActionLink = P.renderActionLink;

  P.sections.register('experience', {
    render: function (ctx) {
      var list = (ctx.data && ctx.data.experience) || [];
      if (!list.length) return null;
      var h = '<section class="part" id="experience">' + P.cards.partHead(ctx.num, ctx.section.kicker || 'Career', ctx.section.title || 'Experience', 'experience');
      h += '<div class="timeline">' + list.map(function (j) {
        var orgHtml = (j.orgUrl && window.PortfolioLinks) ? window.PortfolioLinks.renderOrgInline(j.org, j.orgUrl) : esc(j.org);
        var s = '<div class="card job reveal"><span class="dot"></span><div class="j-head"><div><div class="j-role">' + esc(j.role) + '</div><div class="j-org">' + orgHtml + '</div></div><div class="j-when">' + esc(j.when) + '</div></div>';
        s += '<ul>' + j.points.map(function (p) { return '<li>' + p + '</li>'; }).join('') + '</ul>';
        if (j.note) s += '<p class="j-note">' + esc(j.note) + '</p>';
        return s + '</div>';
      }).join('') + '</div></section>';
      return { html: h, children: [] };
    }
  });

  P.sections.register('publication', {
    render: function (ctx) {
      var d = ctx.data || {};
      var pubs = Array.isArray(d.publications)
        ? d.publications
        : (d.publication ? [d.publication] : []);
      if (!pubs.length) return null;

      var isMulti = pubs.length > 1;
      var secTitle = isMulti ? 'Publications' : (ctx.section.title || 'Publication');
      var navLabel = isMulti ? 'Publications' : (ctx.section.navLabel || 'Publication');
      var outlineLabel = isMulti ? 'Publications' : (ctx.section.outlineLabel || 'Publication');
      var pubChildren = isMulti
        ? pubs.map(function (pub, idx) {
            var pid = pub.id || slug(pub.title || ('publication-' + (idx + 1)));
            var lbl = (P.cards && P.cards.shortTitle) ? P.cards.shortTitle(pub.title || pub.venue || ('Publication ' + (idx + 1))) : (pub.title || 'Publication');
            return { id: 'pub-' + pid, label: lbl };
          })
        : [];

      var h = '<section class="part" id="publication">' + P.cards.partHead(ctx.num, ctx.section.kicker || 'Research', secTitle, 'publication', '', pubChildren);
      h += '<div class="pub-list">';

      pubs.forEach(function (pub, idx) {
        var pubId = pub.id || slug(pub.title || ('publication-' + (idx + 1)));
        var paperUrl = pub.paperUrl || pub.url || '';
        var nav = (P.relations && P.relations.getPublicationNav)
          ? P.relations.getPublicationNav(pub, d, ctx.visibleAnchors)
          : null;
        var primaryProj = nav && nav.primaryProject;
        var detailItem = nav && nav.items && nav.items.find(function (it) { return it.type === 'detail' && it.detailId; });
        var detailId = detailItem ? detailItem.detailId : '';

        // Pull crisp visual preview from linked primary project's live demos (fallback to project OG thumb)
        var previewSrc = '';
        var previewAlt = pub.title || 'Publication preview';
        if (primaryProj) {
          var pRepo = primaryProj.raw && (primaryProj.raw.repo || (primaryProj.raw.repos && primaryProj.raw.repos[0]));
          var pDemos = (pRepo && P.collectDemos) ? P.collectDemos([pRepo], false) : [];
          if (pDemos.length) {
            previewSrc = pDemos[0].poster || pDemos[0].src || '';
            previewAlt = pDemos[0].title || previewAlt;
          } else if (primaryProj.id) {
            previewSrc = 'assets/p-thumbs/' + primaryProj.id + '.jpg';
          }
        }

        // Focused 3-link action bar: Project Page (primary) -> Read Paper (IEEE) -> Portfolio Project (local or cross-host GitHub Pages)
        var focusedLinks = [];
        var pageItem = nav && nav.items && nav.items.find(function (it) { return it.kind === 'page' && it.url; });
        if (pageItem) focusedLinks.push({ label: pageItem.label || 'Project Page', url: pageItem.url });
        if (paperUrl) focusedLinks.push({ label: (nav && nav.items && (nav.items.find(function (it) { return it.kind === 'paper'; }) || {}).label) || 'Read Paper', url: paperUrl });
        var resolvedProj = null;
        if (primaryProj && primaryProj.id) {
          if (P.platform && P.platform.resolveAnchorHref) {
            resolvedProj = P.platform.resolveAnchorHref('#' + primaryProj.id, {
              visibleAnchors: ctx.visibleAnchors,
              allProjectAnchors: ctx.allProjectAnchors
            });
          } else if (!P.visibility || !P.visibility.isAnchorVisible || P.visibility.isAnchorVisible('#' + primaryProj.id, ctx.visibleAnchors)) {
            resolvedProj = { href: '#' + primaryProj.id, external: false, anchor: primaryProj.id };
          }
        }
        if (resolvedProj) {
          focusedLinks.push({
            label: resolvedProj.external ? 'Project Details (GitHub Pages)' : 'Portfolio Project',
            url: resolvedProj.href
          });
        }

        var localDetailActive = !!(detailId && (!resolvedProj || !resolvedProj.external));
        var cardAttrs = 'class="card pub pub-catalog reveal' + (previewSrc ? ' has-thumb' : '') + '" id="pub-' + esc(pubId) + '"' +
          (localDetailActive ? ' data-card-detail="' + esc(detailId) + '"' : '');

        h += '<article ' + cardAttrs + '>';
        h += '<div class="pub-body">';
        h += '<div class="pub-head"><div class="pub-meta">';
        if (pub.venue) h += '<span class="badge paper">' + esc(pub.venue) + '</span>';
        if (pub.year) h += '<span class="rc-pill pub-year">' + esc(pub.year) + '</span>';
        if (pub.kind) h += '<span class="rc-pill pub-kind">' + esc(pub.kind) + '</span>';
        h += '</div>' + copyBtn('pub-' + pubId, pub.title || 'Publication') + '</div>';

        var titleHref = (pageItem && pageItem.url) || paperUrl;
        h += '<h3 class="p-title">' + (titleHref ? '<a href="' + esc(titleHref) + '" target="_blank" rel="noopener">' + esc(pub.title) + '</a>' : esc(pub.title)) + '</h3>';
        if (pub.authors) h += '<div class="p-venue">' + pub.authors + '</div>';
        if (pub.abstract) h += '<p class="p-abs">' + esc(pub.abstract) + '</p>';

        if (nav && nav.metrics && nav.metrics.length) {
          var pubMetrics = nav.metrics.slice(0, 4);
          h += '<div class="pub-metrics" data-count="' + pubMetrics.length + '">' + pubMetrics.map(function (m) {
            return '<div class="pub-metric-chip" title="' + esc(m.value + ' — ' + m.label) + '"><b>' + esc(m.value) + '</b><span>' + esc(m.label) + '</span></div>';
          }).join('') + '</div>';
        }

        if (focusedLinks.length) {
          h += '<div class="f-links pub-links">' + focusedLinks.map(function (l) {
            return renderActionLink(l.label, l.url, '');
          }).join('') + '</div>';
        }
        h += '</div>';

        if (previewSrc) {
          var mediaExtHref = (resolvedProj && resolvedProj.external) ? resolvedProj.href : paperUrl;
          if (localDetailActive) {
            h += '<div class="pub-media" role="button" tabindex="0" aria-label="Open full publication demos and details">';
            h += '<img src="' + esc(previewSrc) + '" alt="' + esc(previewAlt) + '" loading="lazy" decoding="async">';
            h += '<span class="pub-media-hint">Click for full demos &amp; details</span>';
            h += '</div>';
          } else if (mediaExtHref) {
            h += '<a class="pub-media" href="' + esc(mediaExtHref) + '" target="_blank" rel="noopener" aria-label="Open full publication demos and details">';
            h += '<img src="' + esc(previewSrc) + '" alt="' + esc(previewAlt) + '" loading="lazy" decoding="async">';
            h += '<span class="pub-media-hint">' + ((resolvedProj && resolvedProj.external) ? 'Open full demos on GitHub Pages ↗' : 'Read paper ↗') + '</span>';
            h += '</a>';
          } else {
            h += '<div class="pub-media">';
            h += '<img src="' + esc(previewSrc) + '" alt="' + esc(previewAlt) + '" loading="lazy" decoding="async">';
            h += '</div>';
          }
        }

        h += '</article>';
      });

      h += '</div></section>';
      return {
        html: h,
        navLabel: navLabel,
        outlineLabel: outlineLabel,
        children: pubChildren
      };
    }
  });

  P.sections.register('skills', {
    render: function (ctx) {
      var list = (ctx.data && ctx.data.skills) || [];
      if (!list.length) return null;
      var h = '<section class="part" id="skills">' + P.cards.partHead(ctx.num, ctx.section.kicker || 'Toolbox', ctx.section.title || 'Skills', 'skills');
      h += '<div class="skills">' + list.map(function (s) {
        return '<div class="card skill reveal"><h4>' + esc(s.title) + '</h4>' + tags(s.items) + '</div>';
      }).join('') + '</div></section>';
      return { html: h, children: [] };
    }
  });

  P.sections.register('education', {
    render: function (ctx) {
      var d = ctx.data || {};
      var edu = d.education || [];
      var certs = d.certifications || [];
      if (!edu.length && !certs.length) return null;
      var hasCerts = certs.length > 0;
      var eduChildren = hasCerts ? [{ id: 'certifications', label: 'Licenses & Certifications (' + certs.length + ')' }] : [];
      var title = hasCerts ? 'Education & Certifications' : 'Education';
      var h = '<section class="part" id="education">' + P.cards.partHead(ctx.num, ctx.section.kicker || 'Background', title, 'education', '', eduChildren);
      h += '<div class="edu">' + edu.map(function (e) {
        var placeHtml = (e.url && window.PortfolioLinks) ? window.PortfolioLinks.renderOrgInline(e.place, e.url) : esc(e.place);
        return '<div class="card reveal"><div><b>' + esc(e.title) + '</b><br><span>' + placeHtml + '</span></div><span>' + esc(e.when) + '</span></div>';
      }).join('') + '</div>';
      if (hasCerts) h += P.cards.renderCertifications(certs);
      h += '</section>';
      return {
        html: h,
        navLabel: ctx.section.navLabel || 'Education',
        outlineLabel: title,
        children: eduChildren
      };
    }
  });

  P.sections.register('contact', {
    render: function (ctx) {
      var prof = (ctx.data && ctx.data.profile) || {};
      var emailReq = !!prof.contact_email_required;
      var h = '<section class="part" id="contact"><div class="card contact reveal"><div class="c-side"><h2>Let\'s talk</h2><p>I\'m looking for ' + esc(prof.looking_for) + '. Send a message directly from this page' + (emailReq ? '' : ' (no email required)') + ', or use Gmail / your mail app.</p><div class="c-links">';
      h += '<a class="btn" href="mailto:' + esc(prof.email) + '" target="_top">' + ICON.mail + esc(prof.email) + '</a>';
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
      var contactHint = ctx.platformId === 'huggingface'
        ? 'Sends directly to my inbox — or use Gmail / Copy email below.'
        : 'Sends directly to my inbox from thippeswammy.github.io — no mail app required.';
      h += '<p class="hint" id="contact-status" role="status" aria-live="polite">' + esc(contactHint) + '</p></form></div></section>';
      return { html: h, children: [] };
    }
  });
})(window);
