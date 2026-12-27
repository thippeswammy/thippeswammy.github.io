/* Multi-demo cycling MediaStage + Standalone Cinema Lightbox.
   Features:
   - Auto-cycling across mixed MP4 videos & WebP images (Ken Burns motion on photos)
   - Adaptive mixed-resolution framing (auto `contain` over soft blurred ambient backdrop for 1:1, portrait & diagrams)
   - Synchronized per-slide dynamic caption bar & segmented progress bars
   - Full user controls: Back, Hold/Pause, Forward, Mute/Unmute, Expand Cinema Lightbox
   - Viewport-gated playback via IntersectionObserver (max 2 active decoders) */
(function () {
  'use strict';

  var REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var IMG_DURATION = 5500;       // ms per image slide
  var MAX_VIDEO_PREVIEW = 20000; // ms cap before cycling to next clip (when >1 demo & not held)
  var MAX_ACTIVE_STAGES = 2;

  var ICON = {
    prev: '<svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg>',
    next: '<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>',
    play: '<svg viewBox="0 0 24 24"><polygon points="7,5 19,12 7,19"/></svg>',
    muted: '<svg viewBox="0 0 24 24"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M22 9l-6 6M16 9l6 6"/></svg>',
    sound: '<svg viewBox="0 0 24 24"><path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 010 7M19 5a10 10 0 010 14"/></svg>',
    expand: '<svg viewBox="0 0 24 24"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>',
    close: '<svg viewBox="0 0 24 24"><path d="M18 6L6 18M6 6l12 12"/></svg>',
    page: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z"/></svg>',
    github: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M12 .5a12 12 0 00-3.8 23.4c.6.1.8-.3.8-.6v-2c-3.3.7-4-1.6-4-1.6-.6-1.4-1.4-1.8-1.4-1.8-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1.1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-6 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 016 0C17.3 4.6 18.3 5 18.3 5c.7 1.7.2 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0012 .5z"/></svg>'
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function formatDur(sec) {
    if (!sec || sec <= 0) return '';
    var s = Math.round(sec);
    var m = Math.floor(s / 60);
    var r = s % 60;
    return m > 0 ? (m + 'm ' + (r < 10 ? '0' : '') + r + 's') : (r + 's');
  }

  function stageBadgeText(item, idx, total) {
    if (item.badge) {
      return total > 1 ? (item.badge + ' · ' + pad2(idx + 1) + '/' + pad2(total)) : item.badge;
    }
    var base = item.type === 'video' ? 'VIDEO' : 'IMAGE';
    if (item.type === 'video' && item.speedFactor && item.speedFactor > 1) {
      base += ' · ' + item.speedFactor + '×';
    }
    return base + ' · ' + pad2(idx + 1) + '/' + pad2(total);
  }

  function shouldContain(item, stageRatio) {
    if (item.fit === 'contain') return true;
    if (item.fit === 'cover') return false;
    if (item.width && item.height) {
      var r = item.width / item.height;
      return Math.abs(r - stageRatio) / stageRatio > 0.12;
    }
    return false;
  }

  /* Registry of mounted stages for viewport decoder budgeting */
  var stages = [];
  var activeSet = new Set();
  var lightbox = null;

  function renderStageMarkup(opts) {
    var items = opts.items || [];
    if (!items.length) return '';
    var compact = !!opts.compact;
    var ratio = opts.ratio || (compact ? '16/9' : '16/10');
    var first = items[0];
    var poster = first.poster || (first.type === 'image' ? first.src : '');
    var multi = items.length > 1;
    var badgeLabel = stageBadgeText(first, 0, items.length);

    var segs = items.map(function (it, i) {
      return '<button type="button" class="st-seg' + (i === 0 ? ' active' : '') + '" data-seg="' + i + '" aria-label="Slide ' + (i + 1) + ': ' + esc(it.title || '') + '"><span></span></button>';
    }).join('');

    var isSingleDiagram = !multi && !!first.badge;
    var h = '<div class="stage' + (compact ? ' stage-compact' : '') + (isSingleDiagram ? ' stage-diagram' : '') + '" data-stage-id="' + esc(opts.id) + '" data-ratio="' + esc(ratio) + '">';
    h += '<div class="st-viewport">';
    h += '<div class="st-ambient" style="' + (poster ? 'background-image:url(\'' + esc(poster) + '\')' : '') + '" aria-hidden="true"></div>';
    h += '<div class="st-layer"></div>';
    h += '<div class="st-top">';
    h += '<span class="st-pill">' + esc(badgeLabel) + '</span>';
    if (opts.kicker) h += '<span class="st-kicker">' + esc(opts.kicker) + '</span>';
    h += '</div>';
    h += '<div class="st-held-badge" aria-hidden="true">HELD</div>';
    h += '</div>';

    h += '<div class="st-chrome">';
    if (multi) h += '<div class="st-segs" role="tablist" aria-label="Demo slides">' + segs + '</div>';
    h += '<div class="st-bar">';
    h += '<div class="st-meta"><span class="st-caption" title="' + esc(first.title || '') + '">' + esc(first.title || '') + '</span></div>';
    h += '<div class="st-ctrls">';
    if (multi) h += '<button type="button" class="st-btn" data-act="prev" title="Previous demo" aria-label="Previous demo">' + ICON.prev + '</button>';
    if (multi || first.type === 'video') h += '<button type="button" class="st-btn" data-act="hold" title="Hold / Pause" aria-label="Hold or pause demo">' + ICON.pause + '</button>';
    if (multi) h += '<button type="button" class="st-btn" data-act="next" title="Next demo" aria-label="Next demo">' + ICON.next + '</button>';
    h += '<button type="button" class="st-btn st-mute" data-act="mute" title="Unmute / Mute" aria-label="Toggle audio" style="display:none">' + ICON.muted + '</button>';
    h += '<button type="button" class="st-btn" data-act="expand" title="Open Cinema Lightbox" aria-label="Expand demo in Cinema Lightbox">' + ICON.expand + '</button>';
    h += '</div></div></div></div>';
    return h;
  }

  function createStage(el, opts) {
    var items = opts.items || [];
    if (!items.length) return null;

    var ratioParts = (opts.ratio || '16/10').split('/');
    var stageRatio = Number(ratioParts[0]) / Number(ratioParts[1] || 1);

    var state = {
      el: el,
      opts: opts,
      items: items,
      idx: 0,
      isVisible: false,
      isHeld: REDUCED,
      isMuted: true,
      hadError: false,
      timer: null,
      video: null,
      progressRaf: null,
      slideStart: 0
    };

    var layer = el.querySelector('.st-layer');
    var ambient = el.querySelector('.st-ambient');
    var pill = el.querySelector('.st-pill');
    var caption = el.querySelector('.st-caption');
    var holdBtn = el.querySelector('[data-act="hold"]');
    var muteBtn = el.querySelector('[data-act="mute"]');
    var segs = Array.prototype.slice.call(el.querySelectorAll('.st-seg'));

    function clearTimers() {
      if (state.timer) { clearTimeout(state.timer); state.timer = null; }
      if (state.progressRaf) { cancelAnimationFrame(state.progressRaf); state.progressRaf = null; }
    }

    function updateHoldUI() {
      el.classList.toggle('is-held', state.isHeld);
      if (holdBtn) {
        holdBtn.innerHTML = state.isHeld ? ICON.play : ICON.pause;
        holdBtn.setAttribute('aria-pressed', String(state.isHeld));
        holdBtn.title = state.isHeld ? 'Resume auto-play' : 'Hold / Pause';
      }
    }

    function setSegFill(index, pct) {
      segs.forEach(function (s, i) {
        var fill = s.querySelector('span');
        s.classList.toggle('active', i === index);
        if (i < index) fill.style.width = '100%';
        else if (i > index) fill.style.width = '0%';
        else fill.style.width = Math.max(0, Math.min(100, pct)) + '%';
      });
    }

    function tickProgress() {
      if (state.isHeld || !state.isVisible || lightbox) return;
      var item = items[state.idx];
      if (item.type === 'video' && state.video) {
        var dur = Math.min(state.video.duration || (item.duration || 10), items.length > 1 ? MAX_VIDEO_PREVIEW / 1000 : 9999);
        if (dur > 0) setSegFill(state.idx, (state.video.currentTime / dur) * 100);
      } else {
        var elapsed = performance.now() - state.slideStart;
        setSegFill(state.idx, (elapsed / IMG_DURATION) * 100);
      }
      state.progressRaf = requestAnimationFrame(tickProgress);
    }

    function scheduleAdvance(ms) {
      clearTimers();
      if (state.isHeld || !state.isVisible || items.length < 2 || lightbox) return;
      state.slideStart = performance.now();
      state.timer = setTimeout(function () { go(state.idx + 1, false); }, ms);
      if (segs.length) state.progressRaf = requestAnimationFrame(tickProgress);
    }

    function applyFit(mediaEl, item, naturalW, naturalH) {
      var temp = { fit: item.fit, width: naturalW || item.width, height: naturalH || item.height };
      var contain = shouldContain(temp, stageRatio);
      el.classList.toggle('fit-contain', contain);
      mediaEl.classList.toggle('is-contain', contain);
    }

    function renderStageOfflineFallback(titleText) {
      state.hadError = true;
      ambient.style.backgroundImage = '';
      el.classList.remove('fit-contain');
      layer.innerHTML = '<div class="st-offline-fallback"><b>' + esc(titleText || opts.title || 'Demo preview') + '</b><span>' +
        (!navigator.onLine ? 'Offline — media preview will resume when connected' : 'Preview temporarily unavailable') +
        '</span></div>';
    }

    function mountSlide(index) {
      clearTimers();
      state.hadError = false;
      if (state.video) {
        try { state.video.pause(); } catch (e) {}
        state.video.removeAttribute('src');
        state.video.load();
        state.video = null;
      }

      state.idx = (index + items.length) % items.length;
      var item = items[state.idx];
      var poster = item.poster || (item.type === 'image' ? item.src : '');

      ambient.style.backgroundImage = poster ? 'url("' + poster.replace(/"/g, '\\"') + '")' : '';
      pill.textContent = stageBadgeText(item, state.idx, items.length);
      caption.textContent = item.title || opts.title || '';
      caption.title = caption.textContent;
      setSegFill(state.idx, 0);

      if (muteBtn) {
        muteBtn.style.display = (item.type === 'video' && item.hasAudio) ? '' : 'none';
        muteBtn.innerHTML = state.isMuted ? ICON.muted : ICON.sound;
      }

      layer.innerHTML = '';

      if (item.type === 'video') {
        var v = document.createElement('video');
        v.muted = state.isMuted;
        v.playsInline = true;
        v.setAttribute('playsinline', '');
        v.setAttribute('muted', '');
        v.loop = items.length === 1;
        v.preload = 'none';
        if (poster) v.poster = poster;
        // Defer assigning v.src until stage enters viewport so off-screen cards hold zero decoder memory
        v.dataset.src = item.src;
        if (state.isVisible) {
          v.preload = 'metadata';
          v.src = item.src;
        }
        applyFit(v, item);

        v.addEventListener('loadedmetadata', function () {
          applyFit(v, item, v.videoWidth, v.videoHeight);
        });
        v.addEventListener('ended', function () {
          if (items.length > 1 && !state.isHeld && state.isVisible && !lightbox) {
            go(state.idx + 1, false);
          } else if (items.length === 1 && !state.isHeld) {
            v.currentTime = 0;
            v.play().catch(function () {});
          }
        });
        v.addEventListener('error', function () {
          state.hadError = true;
          state.video = null;
          if (poster) {
            var fbImg = document.createElement('img');
            fbImg.src = poster;
            fbImg.alt = item.title || '';
            fbImg.className = 'st-img is-contain';
            fbImg.addEventListener('error', function () { renderStageOfflineFallback(item.title); });
            layer.innerHTML = '';
            layer.appendChild(fbImg);
            el.classList.add('fit-contain');
          } else {
            renderStageOfflineFallback(item.title);
          }
          if (items.length > 1 && !state.isHeld && state.isVisible) {
            scheduleAdvance(IMG_DURATION);
          }
        });

        layer.appendChild(v);
        state.video = v;

        if (state.isVisible && !state.isHeld && !lightbox) {
          v.play().catch(function () {});
          if (items.length > 1) {
            var capMs = item.duration ? Math.min(item.duration * 1000 + 350, MAX_VIDEO_PREVIEW) : MAX_VIDEO_PREVIEW;
            scheduleAdvance(capMs);
          } else if (segs.length) {
            state.progressRaf = requestAnimationFrame(tickProgress);
          }
        }
      } else {
        var img = document.createElement('img');
        img.src = item.src;
        img.alt = item.title || opts.title || '';
        img.loading = 'lazy';
        img.decoding = 'async';
        var isDiagram = item.fit === 'contain';
        img.className = 'st-img' + (!isDiagram && !REDUCED ? ' kenburns' : '');
        applyFit(img, item);
        img.addEventListener('load', function () {
          applyFit(img, item, img.naturalWidth, img.naturalHeight);
        });
        img.addEventListener('error', function () {
          renderStageOfflineFallback(item.title);
          if (items.length > 1 && !state.isHeld && state.isVisible) scheduleAdvance(IMG_DURATION);
        });
        layer.appendChild(img);
        if (state.isVisible && !state.isHeld && !lightbox) {
          scheduleAdvance(IMG_DURATION);
        }
      }

      updateHoldUI();
    }

    function go(nextIdx, userInitiated) {
      mountSlide(nextIdx);
      if (userInitiated && state.isHeld && state.video) {
        // When held, show the first frame cleanly without autoplaying
        state.video.pause();
      }
    }

    function unloadVideo() {
      if (!state.video) return;
      try { state.video.pause(); } catch (e) {}
      if (state.video.getAttribute('src')) {
        state.video.removeAttribute('src');
        state.video.load(); // release GPU/RAM decoder buffers while retaining poster frame
      }
    }

    function play() {
      if (state.isHeld || lightbox) return;
      if (state.video) {
        if (!state.video.getAttribute('src')) {
          var targetSrc = state.video.dataset.src || (items[state.idx] && items[state.idx].src);
          if (targetSrc) {
            state.video.preload = 'metadata';
            state.video.src = targetSrc;
          }
        }
        state.video.play().catch(function () {});
        if (items.length > 1) {
          var item = items[state.idx];
          var capMs = item.duration ? Math.min(item.duration * 1000 + 350, MAX_VIDEO_PREVIEW) : MAX_VIDEO_PREVIEW;
          scheduleAdvance(capMs);
        } else if (segs.length) {
          state.progressRaf = requestAnimationFrame(tickProgress);
        }
      } else {
        scheduleAdvance(IMG_DURATION);
      }
    }

    function pause() {
      clearTimers();
      if (state.video) {
        try { state.video.pause(); } catch (e) {}
      }
    }

    function toggleHold() {
      state.isHeld = !state.isHeld;
      updateHoldUI();
      if (state.isHeld) pause();
      else play();
    }

    function toggleMute() {
      state.isMuted = !state.isMuted;
      if (state.video) state.video.muted = state.isMuted;
      if (muteBtn) muteBtn.innerHTML = state.isMuted ? ICON.muted : ICON.sound;
    }

    el.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-act]');
      if (btn) {
        e.preventDefault();
        e.stopPropagation();
        var act = btn.getAttribute('data-act');
        if (act === 'prev') go(state.idx - 1, true);
        else if (act === 'next') go(state.idx + 1, true);
        else if (act === 'hold') toggleHold();
        else if (act === 'mute') toggleMute();
        else if (act === 'expand') openLightbox(opts, state.idx);
        return;
      }
      var seg = e.target.closest('[data-seg]');
      if (seg) {
        e.preventDefault();
        e.stopPropagation();
        go(Number(seg.getAttribute('data-seg')), true);
        return;
      }
      if (e.target.closest('.st-viewport')) {
        openLightbox(opts, state.idx);
      }
    });

    // Hovering a compact card prioritizes its playback when in viewport, and releases on leave
    if (opts.compact) {
      el.addEventListener('mouseenter', function () {
        if (state.isHeld || lightbox || !api) return;
        var r = el.getBoundingClientRect();
        var inView = r.bottom > 0 && r.top < window.innerHeight;
        if (inView) api.setVisible(true);
      });
      el.addEventListener('mouseleave', function () {
        if (!api) return;
        var r = el.getBoundingClientRect();
        var visH = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0);
        if (r.height > 0 && (visH / r.height) < 0.3) api.setVisible(false);
      });
    }

    mountSlide(0);

    var api = {
      el: el,
      state: state,
      retryIfFailed: function () {
        if (state.hadError) {
          mountSlide(state.idx);
          if (state.isVisible && !state.isHeld && !lightbox) play();
        }
      },
      setVisible: function (vis) {
        state.isVisible = vis;
        if (vis) {
          if (activeSet.size >= MAX_ACTIVE_STAGES && !activeSet.has(api)) {
            var oldest = activeSet.values().next().value;
            if (oldest && oldest !== api) {
              oldest.pause();
              if (oldest.unload) oldest.unload();
              activeSet.delete(oldest);
            }
          }
          activeSet.add(api);
          play();
        } else {
          activeSet.delete(api);
          pause();
          unloadVideo();
        }
      },
      pause: pause,
      play: play,
      unload: unloadVideo
    };
    stages.push(api);
    return api;
  }

  /* ---------- Standalone Full-Viewport Cinema Lightbox + Project Details Panel ---------- */
  function buildDetailsMarkup(details) {
    if (!details) return '';
    var hasSections = details.repoSections && details.repoSections.length > 0;
    var hasAny = hasSections ||
      (details.summary && details.summary.length) ||
      (details.pipeline && details.pipeline.length) ||
      (details.bullets && details.bullets.length) ||
      (details.metrics && details.metrics.length) ||
      (details.tags && details.tags.length) ||
      (details.links && details.links.length) ||
      (details.runners && details.runners.length);
    if (!hasAny) return '';

    var h = '<aside class="clb-side" data-lenis-prevent>';
    if (details.summary) {
      h += '<p class="clb-summary">' + details.summary + '</p>';
    }
    if (details.pipeline && details.pipeline.length) {
      h += '<div class="clb-sec"><div class="clb-sec-lbl">Pipeline</div>';
      h += '<ol class="clb-pipe">' + details.pipeline.map(function (st, i) {
        return '<li><span>' + (i + 1) + '</span>' + esc(st) + '</li>';
      }).join('') + '</ol></div>';
    }
    if (hasSections) {
      details.repoSections.forEach(function (sec) {
        h += '<div class="clb-rsec">';
        h += '<div class="clb-rsec-head"><span class="clb-rsec-name">' + esc(sec.name || '') + '</span>';
        if (sec.url) {
          h += '<a class="clb-rsec-link" href="' + esc(sec.url) + '" target="_blank" rel="noopener">GitHub ↗</a>';
        }
        h += '</div>';
        if (sec.summary) h += '<p class="clb-rsec-sum">' + sec.summary + '</p>';
        if (sec.bullets && sec.bullets.length) {
          h += '<ul class="clb-bullets">' + sec.bullets.map(function (b) {
            return '<li>' + b + '</li>';
          }).join('') + '</ul>';
        }
        if (sec.stats && sec.stats.length) {
          h += '<div class="clb-metrics">' + sec.stats.map(function (m) {
            return '<div class="clb-metric"><b>' + esc(m.value) + '</b><span>' + esc(m.label) + '</span></div>';
          }).join('') + '</div>';
        }
        h += '</div>';
      });
    }
    if (details.bullets && details.bullets.length) {
      h += '<div class="clb-sec"><div class="clb-sec-lbl">Key Highlights</div>';
      h += '<ul class="clb-bullets">' + details.bullets.map(function (b) {
        return '<li>' + b + '</li>';
      }).join('') + '</ul></div>';
    }
    if (details.metrics && details.metrics.length) {
      h += '<div class="clb-sec"><div class="clb-sec-lbl">Metrics &amp; Scope</div>';
      h += '<div class="clb-metrics">' + details.metrics.map(function (m) {
        return '<div class="clb-metric"><b>' + esc(m.value) + '</b><span>' + esc(m.label) + '</span></div>';
      }).join('') + '</div></div>';
    }
    if (details.tags && details.tags.length) {
      h += '<div class="clb-sec"><div class="clb-sec-lbl">Stack &amp; Methods</div>';
      h += '<div class="clb-tags">' + details.tags.map(function (t) {
        return '<span class="clb-tag">' + esc(t) + '</span>';
      }).join('') + '</div></div>';
    }
    if ((details.links && details.links.length) || (details.runners && details.runners.length)) {
      h += '<div class="clb-sec"><div class="clb-sec-lbl">Links &amp; Downloads</div><div class="clb-links">';
      var isGhPage = function (u) { return window.PortfolioLinks ? window.PortfolioLinks.isGithubPageUrl(u) : /^https?:\/\/[a-z0-9-]+\.github\.io\/.+/i.test(String(u || '')); };
      var sortedLinks = (details.links || []).slice().sort(function (a, b) {
        return (isGhPage(b.url) ? 1 : 0) - (isGhPage(a.url) ? 1 : 0);
      });
      sortedLinks.forEach(function (l) {
        if (window.PortfolioLinks) {
          h += window.PortfolioLinks.renderActionLink(l.label, l.url, 'clb-link');
        } else {
          var extAttr = /^https?:/.test(l.url) ? ' target="_blank" rel="noopener"' : '';
          h += '<a class="clb-link" href="' + esc(l.url) + '"' + extAttr + '>' + esc(l.label) + ' →</a>';
        }
      });
      (details.runners || []).forEach(function (rn) {
        h += '<a class="clb-link runner" href="' + esc(rn.url) + '" target="_blank" rel="noopener">' + esc(rn.name) + ' ↓</a>';
      });
      h += '</div></div>';
    }
    h += '</aside>';
    return h;
  }

  function openLightbox(opts, startIdx) {
    var prevFocus = document.activeElement;
    closeLightbox();
    stages.forEach(function (s) { s.pause(); });

    var items = opts.items || [];
    var detailsHtml = buildDetailsMarkup(opts.details);
    var hasMedia = items.length > 0;
    var hasDetails = detailsHtml.length > 0;
    if (!hasMedia && !hasDetails) return;

    var idx = hasMedia ? ((startIdx || 0) % items.length) : 0;
    var held = false;
    var canPlayOrCycle = hasMedia && (items.length > 1 || items[0].type === 'video');

    var ov = document.createElement('div');
    ov.className = 'cinema-lb';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.setAttribute('aria-label', opts.title || 'Project Showcase');

    var pageLinkHtml = opts.pageUrl
      ? '<a class="clb-page gh-page-link" href="' + esc(opts.pageUrl) + '" target="_blank" rel="noopener" title="Open hosted GitHub Pages site">' +
        '<span class="act-ic">' + ICON.page + '</span><span class="act-lbl">Project Page</span><span class="gh-page-tag">Pages</span><span class="act-ext" aria-hidden="true">↗</span></a>'
      : '';
    var repoLinkHtml = opts.repoUrl
      ? '<a class="clb-repo" href="' + esc(opts.repoUrl) + '" target="_blank" rel="noopener">Open Repo ↗</a>'
      : '';
    var showreelLinkHtml = opts.showreelUrl
      ? '<a class="clb-repo clb-showreel" href="' + esc(opts.showreelUrl) + '" title="Watch in Interactive Showreel">Showreel ▶</a>'
      : '';
    var shareBtnHtml = opts.shareUrl
      ? '<button type="button" class="clb-repo clb-share" data-lb="copy-share" title="Copy direct share link (with thumbnail preview for LinkedIn &amp; chat)">Share Link</button>'
      : '';

    var stripHtml = items.length > 1
      ? '<div class="clb-strip" data-lenis-prevent>' + items.map(function (it, i) {
          var thumb = it.poster || (it.type === 'image' ? it.src : '');
          var tagLbl = it.type === 'video' ? '▶' : (it.badge ? String(it.badge).slice(0, 4) : 'IMG');
          return '<button type="button" class="clb-thumb' + (i === idx ? ' active' : '') + '" data-lb-idx="' + i + '">' +
            (thumb ? '<img src="' + esc(thumb) + '" alt="" loading="lazy" onerror="this.outerHTML=\'<div class=clb-thumb-ph></div>\'">' : '<div class="clb-thumb-ph"></div>') +
            '<span class="clb-thumb-tag">' + esc(tagLbl) + '</span>' +
            '<span class="clb-thumb-lbl">' + pad2(i + 1) + ' · ' + esc(it.title || '') + '</span></button>';
        }).join('') + '</div>'
      : '';

    var dialogCls = 'clb-dialog' +
      (hasMedia && hasDetails ? ' has-details' : '') +
      (!hasMedia && hasDetails ? ' clb-text-only' : '');

    var mainHtml = hasMedia
      ? '<div class="clb-main">' +
          '<div class="clb-stage"><div class="clb-ambient"></div><div class="clb-media"></div><div class="clb-loader" aria-hidden="true"><div class="clb-loader-pill"><span class="spin-ring"></span><span>Buffering video…</span></div></div></div>' +
          '<div class="clb-footer">' +
            '<div class="clb-info"><div class="clb-slide-title"></div><div class="clb-slide-sub"></div></div>' +
            '<div class="clb-nav">' +
              '<button type="button" class="clb-hd-btn" data-lb="toggle-hd" style="display:none" title="Toggle between fast timelapse and full 1× uncut HD stream"></button>' +
              (items.length > 1 ? '<button type="button" class="st-btn" data-lb="prev" title="Previous (←)" aria-label="Previous">' + ICON.prev + '</button>' : '') +
              (canPlayOrCycle ? '<button type="button" class="st-btn" data-lb="hold" title="Play / Pause (Space)" aria-label="Play or Pause">' + ICON.pause + '</button>' : '') +
              (items.length > 1 ? '<button type="button" class="st-btn" data-lb="next" title="Next (→)" aria-label="Next">' + ICON.next + '</button>' : '') +
            '</div>' +
          '</div>' +
          stripHtml +
        '</div>'
      : '';

    var hintText = hasMedia
      ? (items.length > 1 ? '← / → switch · Space play / pause · Esc close' : (canPlayOrCycle ? 'Space play / pause · Esc close' : 'Esc close'))
      : 'Esc close';

    ov.innerHTML =
      '<div class="' + dialogCls + '">' +
        '<div class="clb-head">' +
          '<div class="clb-head-l"><h3 class="clb-title">' + esc(opts.title || 'Project Showcase') + '</h3>' +
          (opts.badge ? '<span class="clb-badge">' + esc(opts.badge) + '</span>' : '') + '</div>' +
          '<div class="clb-head-r">' + (hasMedia ? '<span class="clb-counter"></span>' : '') + shareBtnHtml + showreelLinkHtml + pageLinkHtml + repoLinkHtml +
          '<button type="button" class="clb-close" data-lb="close" aria-label="Close lightbox">' + ICON.close + '</button></div>' +
        '</div>' +
        '<div class="clb-body" data-lenis-prevent>' + mainHtml + detailsHtml + '</div>' +
        '<div class="clb-hint">' + hintText + '</div>' +
      '</div>';

    document.body.appendChild(ov);
    document.body.classList.add('lb-open');
    if (window.lenis) window.lenis.stop();

    var prevUrl = window.location.pathname + window.location.search + window.location.hash;
    var pushedDetailUrl = false;
    if (opts.anchor && window.history && window.history.replaceState) {
      try {
        var detailU = new URL(window.location.href);
        detailU.searchParams.set('open', 'details');
        detailU.hash = '#' + opts.anchor;
        window.history.replaceState(null, '', detailU.pathname + detailU.search + detailU.hash);
        pushedDetailUrl = true;
      } catch (e) {}
    }

    var stageBox = ov.querySelector('.clb-stage');
    var mediaBox = ov.querySelector('.clb-media');
    var amb = ov.querySelector('.clb-ambient');
    var counter = ov.querySelector('.clb-counter');
    var sTitle = ov.querySelector('.clb-slide-title');
    var sSub = ov.querySelector('.clb-slide-sub');
    var holdBtn = ov.querySelector('[data-lb="hold"]');
    var hdBtn = ov.querySelector('[data-lb="toggle-hd"]');
    var thumbs = Array.prototype.slice.call(ov.querySelectorAll('.clb-thumb'));
    var curVideo = null;
    var usingFull = false;

    function updateMeta(item) {
      if (!sSub) return;
      var metaParts = [];
      if (item.type === 'video') {
        if (usingFull && item.fullUrl) {
          metaParts.push('Full 1× HD Stream');
        } else if (item.speedFactor && item.speedFactor > 1) {
          metaParts.push(item.speedFactor + '× Timelapse Preview');
        } else {
          metaParts.push('Video Demo');
        }
      } else if (item.badge) {
        metaParts.push(item.badge);
      } else {
        metaParts.push('Image Preview');
      }
      if (item.repo) metaParts.push('Repo: ' + item.repo);
      if (item.width && item.height) metaParts.push(item.width + '×' + item.height);
      var dur = (usingFull && item.fullDuration) ? item.fullDuration : item.duration;
      if (dur) metaParts.push(formatDur(dur));
      if (usingFull && item.fullSizeBytes) {
        metaParts.push((item.fullSizeBytes / 1048576).toFixed(1) + ' MB');
      }
      sSub.textContent = metaParts.join(' · ');

      if (hdBtn) {
        if (item.type === 'video' && item.fullUrl) {
          hdBtn.style.display = '';
          hdBtn.classList.toggle('active', usingFull);
          if (usingFull) {
            hdBtn.textContent = item.speedFactor ? ('⚡ Back to ' + item.speedFactor + '× Timelapse') : '⚡ Back to Preview';
          } else {
            var fullTag = item.fullDuration ? (' (' + formatDur(item.fullDuration) + ')') : '';
            hdBtn.textContent = '▶ Watch Full 1× HD' + fullTag;
          }
        } else {
          hdBtn.style.display = 'none';
          hdBtn.classList.remove('active');
        }
      }
    }

    function mountLightboxVideo(item, poster) {
      if (!mediaBox) return;
      if (curVideo) {
        try { curVideo.pause(); } catch (e) {}
        curVideo.removeAttribute('src');
        curVideo.load();
        curVideo = null;
      }
      mediaBox.innerHTML = '';
      if (stageBox) stageBox.classList.add('is-loading');
      var v = document.createElement('video');
      v.src = (usingFull && item.fullUrl) ? item.fullUrl : item.src;
      if (poster) v.poster = poster;
      v.controls = true;
      v.playsInline = true;
      v.autoplay = true;
      v.preload = 'auto';
      var hideLoader = function () { if (stageBox) stageBox.classList.remove('is-loading'); };
      v.addEventListener('waiting', function () { if (stageBox) stageBox.classList.add('is-loading'); });
      v.addEventListener('canplay', hideLoader);
      v.addEventListener('playing', hideLoader);
      v.addEventListener('loadeddata', hideLoader);
      v.addEventListener('play', function () { held = false; if (holdBtn) holdBtn.innerHTML = ICON.pause; });
      v.addEventListener('pause', function () { held = true; if (holdBtn) holdBtn.innerHTML = ICON.play; });
      v.addEventListener('ended', function () {
        if (items.length > 1 && !usingFull) show(idx + 1);
      });
      function lbFallbackCard(msg) {
        if (amb) amb.style.backgroundImage = '';
        mediaBox.innerHTML = '<div class="clb-offline-fallback"><b>' + esc(item.title || opts.title || 'Media unavailable') + '</b><span>' + msg + '</span></div>';
      }
      v.addEventListener('error', function () {
        hideLoader();
        if (usingFull && item.src) {
          usingFull = false;
          updateMeta(item);
          mountLightboxVideo(item, poster);
          return;
        }
        curVideo = null;
        var msg = !navigator.onLine ? 'No network connection — project details remain available' : 'Video stream temporarily unreachable';
        if (poster) {
          var fb = document.createElement('img');
          fb.src = poster;
          fb.alt = item.title || '';
          fb.addEventListener('error', function () { lbFallbackCard(msg); });
          mediaBox.innerHTML = '';
          mediaBox.appendChild(fb);
        } else {
          lbFallbackCard(msg);
        }
      });
      mediaBox.appendChild(v);
      curVideo = v;
      v.play().catch(function () {});
      held = false;
      if (holdBtn) holdBtn.innerHTML = ICON.pause;
    }

    function show(i) {
      if (!hasMedia) return;
      if (curVideo) {
        try { curVideo.pause(); } catch (e) {}
        curVideo.removeAttribute('src');
        curVideo.load();
        curVideo = null;
      }
      idx = (i + items.length) % items.length;
      usingFull = false;
      var item = items[idx];
      var poster = item.poster || (item.type === 'image' ? item.src : '');
      if (amb) amb.style.backgroundImage = poster ? 'url("' + poster.replace(/"/g, '\\"') + '")' : '';
      if (counter) counter.textContent = pad2(idx + 1) + ' / ' + pad2(items.length);
      if (sTitle) sTitle.textContent = item.title || opts.title || '';
      updateMeta(item);

      thumbs.forEach(function (t, ti) {
        t.classList.toggle('active', ti === idx);
        if (ti === idx && t.scrollIntoView) t.scrollIntoView({ behavior: 'smooth', inline: 'nearest', block: 'nearest' });
      });

      if (item.type === 'video') {
        mountLightboxVideo(item, poster);
      } else if (mediaBox) {
        if (stageBox) stageBox.classList.remove('is-loading');
        mediaBox.innerHTML = '';
        var img = document.createElement('img');
        img.src = item.src;
        img.alt = item.title || '';
        img.addEventListener('error', function () {
          if (amb) amb.style.backgroundImage = '';
          mediaBox.innerHTML = '<div class="clb-offline-fallback"><b>' + esc(item.title || opts.title || 'Image unavailable') + '</b><span>' +
            (!navigator.onLine ? 'No network connection — project details remain available' : 'Image preview temporarily unreachable') + '</span></div>';
        });
        mediaBox.appendChild(img);
        held = true;
        if (holdBtn) holdBtn.innerHTML = ICON.play;
      }
    }

    function togglePlay() {
      if (!hasMedia) return;
      if (curVideo) {
        if (curVideo.paused) curVideo.play().catch(function () {});
        else curVideo.pause();
      } else if (items.length > 1) {
        show(idx + 1);
      }
    }

    ov.addEventListener('click', function (e) {
      if (e.target === ov) { closeLightbox(); return; }
      var act = e.target.closest('[data-lb]');
      if (act) {
        if (act.blur) act.blur();
        var k = act.getAttribute('data-lb');
        if (k === 'close') closeLightbox();
        else if (k === 'copy-share' && opts.shareUrl) {
          var shareUrl = opts.shareUrl;
          var showCopyToast = function (msg) {
            var toastEl = document.getElementById('toast');
            if (toastEl) {
              toastEl.textContent = msg;
              toastEl.classList.add('show');
              setTimeout(function () { toastEl.classList.remove('show'); }, 2200);
            }
          };
          var onCopied = function (ok) {
            if (ok) {
              act.textContent = '✓ Copied';
              act.classList.add('copied');
              showCopyToast('Share link copied (with thumbnail preview)');
              setTimeout(function () { act.textContent = 'Share Link'; act.classList.remove('copied'); }, 1800);
            } else {
              showCopyToast(shareUrl);
            }
          };
          if (window.Portfolio && typeof window.Portfolio.copyText === 'function') {
            window.Portfolio.copyText(shareUrl).then(onCopied);
          } else {
            onCopied(false);
          }
        }
        else if (k === 'prev' && hasMedia) show(idx - 1);
        else if (k === 'next' && hasMedia) show(idx + 1);
        else if (k === 'hold' && hasMedia) togglePlay();
        else if (k === 'toggle-hd' && hasMedia) {
          var curItem = items[idx];
          if (curItem && curItem.fullUrl) {
            usingFull = !usingFull;
            updateMeta(curItem);
            mountLightboxVideo(curItem, curItem.poster || '');
          }
        }
        return;
      }
      var th = e.target.closest('[data-lb-idx]');
      if (th && hasMedia) {
        if (th.blur) th.blur();
        show(Number(th.getAttribute('data-lb-idx')));
      }
    });

    function onKey(e) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeLightbox();
      } else if (hasMedia && e.key === 'ArrowLeft' && items.length > 1) {
        e.preventDefault();
        e.stopPropagation();
        show(idx - 1);
      } else if (hasMedia && e.key === 'ArrowRight' && items.length > 1) {
        e.preventDefault();
        e.stopPropagation();
        show(idx + 1);
      } else if (hasMedia && (e.code === 'Space' || e.key === ' ')) {
        // Intercept in capture phase so native <video controls> or focused buttons never double-toggle
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) togglePlay();
      }
    }
    window.addEventListener('keydown', onKey, true);

    lightbox = {
      ov: ov,
      destroy: function () {
        window.removeEventListener('keydown', onKey, true);
        if (curVideo) {
          try { curVideo.pause(); } catch (e) {}
          curVideo.removeAttribute('src');
          curVideo.load();
        }
        ov.remove();
        document.body.classList.remove('lb-open');
        if (pushedDetailUrl && window.history && window.history.replaceState) {
          try {
            var restoreU = new URL(prevUrl, window.location.origin);
            if (restoreU.searchParams.has('open')) {
              restoreU.searchParams.delete('open');
              restoreU.hash = opts.anchor ? ('#' + opts.anchor) : '';
            }
            window.history.replaceState(null, '', restoreU.pathname + restoreU.search + restoreU.hash);
          } catch (e) {}
        }
        if (window.lenis) window.lenis.start();
        if (prevFocus && typeof prevFocus.focus === 'function' && document.contains(prevFocus)) {
          try { prevFocus.focus({ preventScroll: true }); } catch (e) {}
        }
      }
    };

    var closeBtn = ov.querySelector('.clb-close');
    if (closeBtn) { try { closeBtn.focus({ preventScroll: true }); } catch (e) {} }
    if (hasMedia) show(idx);
  }

  function closeLightbox() {
    if (!lightbox) return;
    var cur = lightbox;
    lightbox = null;
    cur.destroy();
    activeSet.forEach(function (s) { s.play(); });
  }

  /* Viewport observer across all mounted stages */
  var io = null;
  function observeStages() {
    if (io) io.disconnect();
    if (!('IntersectionObserver' in window)) {
      stages.slice(0, MAX_ACTIVE_STAGES).forEach(function (s) { s.setVisible(true); });
      return;
    }
    io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        var api = en.target.__mediaStage;
        if (api) api.setVisible(en.isIntersecting && en.intersectionRatio >= 0.3);
      });
    }, { threshold: [0, 0.3, 0.6] });

    stages.forEach(function (s) {
      s.el.__mediaStage = s;
      io.observe(s.el);
    });
  }

  window.addEventListener('online', function () {
    stages.forEach(function (s) { if (s.retryIfFailed) s.retryIfFailed(); });
  });

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      stages.forEach(function (s) { s.pause(); });
    } else if (!lightbox) {
      activeSet.forEach(function (s) { s.play(); });
    }
  });

  window.MediaStage = {
    renderMarkup: renderStageMarkup,
    mountAll: function (registry) {
      stages.forEach(function (s) { if (s && s.pause) s.pause(); });
      stages = [];
      activeSet.clear();
      Object.keys(registry).forEach(function (id) {
        var el = document.querySelector('[data-stage-id="' + id + '"]');
        if (el) createStage(el, registry[id]);
      });
      observeStages();
    },
    openLightbox: openLightbox,
    closeLightbox: closeLightbox
  };
})();
