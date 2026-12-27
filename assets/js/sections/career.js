/* Career, research, credentials, and contact section renderers:
   experience, publication, skills, education (+ certifications drawer), and contact. */
(function (global) {
  'use strict';

  var P = global.Portfolio = global.Portfolio || {};
  var ICON = P.ICON;
  var esc = P.esc;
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
      var pub = ctx.data && ctx.data.publication;
      if (!pub) return null;
      var h = '<section class="part" id="publication">' + P.cards.partHead(ctx.num, ctx.section.kicker || 'Research', ctx.section.title || 'Publication', 'publication');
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
      return { html: h, children: [] };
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
