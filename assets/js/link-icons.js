/* Dynamic URL-based brand & favicon link renderer.
   Automatically distinguishes:
   - GitHub Pages (*.github.io/*) -> dedicated sky-blue Pages unit (globe + PAGES tag + ↗)
   - GitHub Repositories (github.com/*) -> GitHub Octocat icon + ↗
   - Any external website (PyPI, IEEE Xplore, Hugging Face, company sites, docs) ->
     dynamically pulls the site's favicon/logo by hostname with offline SVG fallback + ↗
   - Internal page anchors (#...) -> clean in-page jump link */
(function (global) {
  'use strict';

  var SVG = {
    github: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M12 .5a12 12 0 00-3.8 23.4c.6.1.8-.3.8-.6v-2c-3.3.7-4-1.6-4-1.6-.6-1.4-1.4-1.8-1.4-1.8-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1.1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-6 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 016 0C17.3 4.6 18.3 5 18.3 5c.7 1.7.2 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0012 .5z"/></svg>',
    huggingface: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-3.25 7.25a1.5 1.5 0 110 3 1.5 1.5 0 010-3zm6.5 0a1.5 1.5 0 110 3 1.5 1.5 0 010-3zM12 18.2c-2.6 0-4.8-1.55-5.65-3.75h1.85c.7 1.35 2.1 2.2 3.8 2.2s3.1-.85 3.8-2.2h1.85c-.85 2.2-3.05 3.75-5.65 3.75z"/></svg>',
    page: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z"/></svg>',
    anchor: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14"/><path d="M19 12l-7 7-7-7"/></svg>',
    globeFallback: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>'
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function isGithubPageUrl(url) {
    var s = String(url || '');
    if (!/^https?:\/\/[a-z0-9-]+\.github\.io\/.+/i.test(s)) return false;
    return !/\.(mp4|webm|pdf|jpg|jpeg|png|webp|svg|zip|jar|exe|apk)(?:[?#].*)?$/i.test(s);
  }

  function isGithubRepoUrl(url) {
    return /^https?:\/\/github\.com\/.+/i.test(String(url || ''));
  }

  function extractHost(url) {
    try {
      var u = new URL(String(url || ''));
      return u.hostname.replace(/^www\./i, '');
    } catch (e) {
      return '';
    }
  }

  function faviconUrl(host) {
    return 'https://www.google.com/s2/favicons?domain=' + encodeURIComponent(host) + '&sz=32';
  }

  function faviconImgHtml(host) {
    return '<span class="act-ic act-ic-fav">' +
      '<img class="act-favicon" src="' + esc(faviconUrl(host)) + '" alt="" width="15" height="15" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.parentNode.classList.add(\'fav-err\');this.remove()">' +
      '<span class="act-fav-fb" aria-hidden="true">' + SVG.globeFallback + '</span>' +
      '</span>';
  }

  function renderActionLink(label, url, baseCls) {
    var cls = baseCls ? (baseCls + ' ') : '';
    var isExt = /^https?:/.test(String(url || ''));
    var extAttr = isExt ? ' target="_blank" rel="noopener"' : '';

    if (isGithubPageUrl(url)) {
      return '<a class="' + cls + 'gh-page-link" href="' + esc(url) + '"' + extAttr + ' title="Open hosted GitHub Pages site">' +
        '<span class="act-ic">' + SVG.page + '</span>' +
        '<span class="act-lbl">' + esc(label) + '</span>' +
        '<span class="gh-page-tag">Pages</span>' +
        '<span class="act-ext" aria-hidden="true">↗</span></a>';
    }

    if (isGithubRepoUrl(url)) {
      return '<a class="' + cls + 'gh-repo-link" href="' + esc(url) + '"' + extAttr + ' title="View source repository on GitHub">' +
        '<span class="act-ic act-ic-fill">' + SVG.github + '</span>' +
        '<span class="act-lbl">' + esc(label) + '</span>' +
        '<span class="act-ext" aria-hidden="true">↗</span></a>';
    }

    if (isExt) {
      var host = extractHost(url);
      if (host === 'huggingface.co' || /\.huggingface\.co$/i.test(host) || /\.hf\.space$/i.test(host)) {
        return '<a class="' + cls + 'ext-site-link" href="' + esc(url) + '"' + extAttr + ' title="Open on Hugging Face">' +
          '<span class="act-ic act-ic-fill">' + SVG.huggingface + '</span>' +
          '<span class="act-lbl">' + esc(label) + '</span>' +
          '<span class="act-ext" aria-hidden="true">↗</span></a>';
      }
      if (host) {
        return '<a class="' + cls + 'ext-site-link" href="' + esc(url) + '"' + extAttr + ' title="Open on ' + esc(host) + '">' +
          faviconImgHtml(host) +
          '<span class="act-lbl">' + esc(label) + '</span>' +
          '<span class="act-ext" aria-hidden="true">↗</span></a>';
      }
      return '<a class="' + cls + 'ext-link" href="' + esc(url) + '"' + extAttr + '>' + esc(label) + '</a>';
    }

    // Internal in-page section anchor (e.g. #publication, #vo-benchmark)
    return '<a class="' + cls + 'inpage-link" href="' + esc(url) + '">' +
      '<span class="act-ic">' + SVG.anchor + '</span>' +
      '<span class="act-lbl">' + esc(label) + '</span></a>';
  }

  function renderOrgInline(name, url) {
    if (!url) return esc(name);
    var ghOrg = String(url).match(/^https?:\/\/github\.com\/([^/?#]+)\/?$/i);
    if (ghOrg) {
      var avatarSrc = 'https://github.com/' + encodeURIComponent(ghOrg[1]) + '.png?size=40';
      return '<a class="org-link" href="' + esc(url) + '" target="_blank" rel="noopener" title="Visit ' + esc(name) + ' on GitHub">' +
        '<span class="act-ic act-ic-fav">' +
        '<img class="act-favicon" src="' + esc(avatarSrc) + '" alt="" width="16" height="16" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.parentNode.classList.add(\'fav-err\');this.remove()">' +
        '<span class="act-fav-fb" aria-hidden="true">' + SVG.github + '</span>' +
        '</span>' +
        '<span>' + esc(name) + '</span></a>';
    }
    var host = extractHost(url);
    return '<a class="org-link" href="' + esc(url) + '" target="_blank" rel="noopener" title="Visit ' + esc(host || name) + '">' +
      (host ? faviconImgHtml(host) : '') +
      '<span>' + esc(name) + '</span></a>';
  }

  global.PortfolioLinks = {
    SVG: SVG,
    isGithubPageUrl: isGithubPageUrl,
    isGithubRepoUrl: isGithubRepoUrl,
    extractHost: extractHost,
    faviconUrl: faviconUrl,
    renderActionLink: renderActionLink,
    renderOrgInline: renderOrgInline
  };
})(window);
