/* Portfolio interaction controller: split-card auto-fit, navigation, motion, and boot lifecycle. */
(function (global) {
  'use strict';

  var P = global.Portfolio;
  var S = P.state;
  var REDUCED = P.REDUCED;
  var HAS_GSAP = P.HAS_GSAP;
  var HEADER_OFFSET = P.HEADER_OFFSET;
  var esc = P.esc;

  /* ---------- Dynamic Stage-Height Fitting (+N more folding on 1:1 split cards) ---------- */
  function fitOneSplitCard(card) {
    var isFeat = card.classList.contains('feature');
    var stage = card.querySelector(isFeat ? '.f-stage' : '.rc-media');
    var copy = card.querySelector(isFeat ? '.f-copy' : '.rc-body');
    if (!stage || !copy) return;

    var bulletsList = copy.querySelector('[data-fit-list="points"]');
    var bulletsMore = copy.querySelector('[data-fit-more="points"]');
    var metricsList = copy.querySelector('[data-fit-list="metrics"]');
    var metricsMore = copy.querySelector('[data-fit-more="metrics"]');

    var bulletItems = bulletsList ? Array.prototype.slice.call(bulletsList.children) : [];
    var metricItems = metricsList ? Array.prototype.slice.call(metricsList.children) : [];

    // Reset to natural full content before measuring
    copy.style.minHeight = '';
    bulletItems.forEach(function (el) { el.style.display = ''; });
    metricItems.forEach(function (el) { el.style.display = ''; });
    if (bulletsList) bulletsList.style.display = '';
    if (metricsList) metricsList.style.display = '';
    if (bulletsMore) bulletsMore.style.display = 'none';
    if (metricsMore) metricsMore.style.display = 'none';

    var stageRect = stage.getBoundingClientRect();
    var copyRect = copy.getBoundingClientRect();
    if (stageRect.height < 60) return; // hidden inside collapsed group

    var sideBySide = Math.abs(stageRect.left - copyRect.left) > 120;
    if (!sideBySide) {
      // Stacked mobile/tablet mode: show up to 2 concise points + "+N more" chip
      if (bulletItems.length > 2) {
        var hiddenMob = 0;
        for (var mi = 2; mi < bulletItems.length; mi++) {
          bulletItems[mi].style.display = 'none';
          hiddenMob++;
        }
        if (bulletsMore && hiddenMob > 0) {
          bulletsMore.textContent = '+' + hiddenMob + ' more ' + (hiddenMob === 1 ? 'point' : 'points') + ' →';
          bulletsMore.style.display = 'inline-flex';
        }
      }
      return;
    }

    // Side-by-side 1:1 mode: fit text cleanly from the TOP within the media stage height
    var budget = Math.floor(stageRect.height);
    var hiddenBullets = 0;
    var hiddenMetrics = 0;

    function overflows() {
      return Math.ceil(copy.getBoundingClientRect().height) > budget + 4;
    }

    // Phase 1: Fold trailing bullet points cleanly into "+N more"
    for (var bi = bulletItems.length - 1; bi >= 0 && overflows(); bi--) {
      bulletItems[bi].style.display = 'none';
      hiddenBullets++;
      if (bulletsList && hiddenBullets === bulletItems.length) {
        bulletsList.style.display = 'none';
      }
      if (bulletsMore) {
        bulletsMore.textContent = hiddenBullets === bulletItems.length
          ? ('+' + hiddenBullets + ' highlights · Read full details →')
          : ('+' + hiddenBullets + ' more ' + (hiddenBullets === 1 ? 'point' : 'points') + ' →');
        bulletsMore.style.display = 'inline-flex';
      }
    }

    // Phase 2: If still taller than stage (e.g. narrow laptop viewport), fold trailing metric cells cleanly
    if (overflows() && metricItems.length > 0) {
      for (var ki = metricItems.length - 1; ki >= 0 && overflows(); ki--) {
        metricItems[ki].style.display = 'none';
        hiddenMetrics++;
        if (metricsList && hiddenMetrics === metricItems.length) {
          metricsList.style.display = 'none';
        }
        if (metricsMore) {
          metricsMore.textContent = '+' + hiddenMetrics + ' more ' + (hiddenMetrics === 1 ? 'metric' : 'metrics');
          metricsMore.style.display = 'inline-flex';
        }
      }
    }

    // Lock column min-height to stage height so action buttons align flush with stage bottom while header stays anchored at TOP
    copy.style.minHeight = budget + 'px';
  }

  function fitAllSplitCards() {
    var cards = document.querySelectorAll('.feature.has-stage, .repo-card.span-wide');
    Array.prototype.forEach.call(cards, fitOneSplitCard);
  }

  var splitResizeObserver = null;
  var splitResizeListenerBound = false;
  var fitRaf = null;
  function scheduleFitSplitCards() {
    if (fitRaf) cancelAnimationFrame(fitRaf);
    fitRaf = requestAnimationFrame(function () {
      fitRaf = null;
      fitAllSplitCards();
    });
  }

  function observeSplitCardStages() {
    if (splitResizeObserver) splitResizeObserver.disconnect();
    if ('ResizeObserver' in window) {
      splitResizeObserver = new ResizeObserver(scheduleFitSplitCards);
      document.querySelectorAll('.feature.has-stage .f-stage, .repo-card.span-wide .rc-media').forEach(function (el) {
        splitResizeObserver.observe(el);
      });
    }
    if (!splitResizeListenerBound) {
      splitResizeListenerBound = true;
      window.addEventListener('resize', scheduleFitSplitCards, { passive: true });
    }
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(scheduleFitSplitCards);
    }
  }

  /* ---------- behaviour ---------- */
  function scrollToEl(el, instant) {
    if (!el) return;
    if (S.lenis && !instant) S.lenis.scrollTo(el, { offset: HEADER_OFFSET, duration: 1.4 });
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

  function openCardDetail(el) {
    if (!el || !window.MediaStage) return false;
    var did = el.getAttribute('data-card-detail');
    if (did && S.detailRegistry[did]) {
      window.MediaStage.openLightbox(S.detailRegistry[did], 0);
      return true;
    }
    return false;
  }

  function goToHash(hash, opts) {
    opts = opts || {};
    var id = decodeURIComponent((hash || '').replace(/^#/, ''));
    if (!id) return;
    if (id === 'top') { if (S.lenis) S.lenis.scrollTo(0); else window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    var el = document.getElementById(id);
    if (!el) return;
    openAncestorGroup(el);
    setTimeout(function () {
      if (S.lenis) S.lenis.resize();
      scrollToEl(el, opts.instant);
      if (opts.openDetail) {
        setTimeout(function () { openCardDetail(el); }, opts.instant ? 80 : 380);
      } else if (!el.matches('section.part')) {
        setTimeout(function () { flash(el); }, opts.instant ? 50 : 700);
      }
    }, el.closest('.group') ? 320 : 0);
  }

  function syncGroupTabs(groupEl) {
    var sec = groupEl && groupEl.closest('section.part');
    if (!sec) return;
    var tabBar = sec.querySelector('.group-tabs');
    if (!tabBar) return;
    var allGroups = Array.prototype.slice.call(sec.querySelectorAll('.group'));
    var allOpen = allGroups.length > 0 && allGroups.every(function (x) { return x.classList.contains('open'); });
    tabBar.querySelectorAll('[data-group-tab]').forEach(function (btn) {
      var target = document.getElementById(btn.getAttribute('data-group-tab'));
      var isOpen = !!(target && target.classList.contains('open'));
      btn.classList.toggle('active', isOpen);
      btn.setAttribute('aria-pressed', String(isOpen));
    });
    var allBtn = tabBar.querySelector('[data-group-expand-all]');
    if (allBtn) {
      allBtn.textContent = allOpen ? 'Collapse all' : 'Show all';
      allBtn.classList.toggle('active', allOpen);
    }
  }

  var groupMidTimer = null;
  var groupEndTimer = null;
  function toggleGroup(g, force) {
    var open = typeof force === 'boolean' ? force : !g.classList.contains('open');
    g.classList.toggle('open', open);
    g.querySelector('.g-head').setAttribute('aria-expanded', String(open));
    var lbl = g.querySelector('.g-toggle-lbl');
    if (lbl) lbl.textContent = open ? 'Hide' : 'Explore';
    syncGroupTabs(g);
    if (open) {
      scheduleFitSplitCards();
      clearTimeout(groupMidTimer);
      groupMidTimer = setTimeout(fitAllSplitCards, 260);
    }
    clearTimeout(groupEndTimer);
    groupEndTimer = setTimeout(function () {
      fitAllSplitCards();
      if (S.lenis) S.lenis.resize();
      if (HAS_GSAP) ScrollTrigger.refresh();
    }, 600);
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
      var ghy = e.target.closest('[data-gh-year]');
      if (ghy) {
        e.preventDefault();
        P.activity.mountPeriod(ghy.getAttribute('data-gh-year'), { animate: true });
        return;
      }
      var ghFocus = e.target.closest('[data-gh-focus]');
      if (ghFocus) {
        e.preventDefault();
        var ghCard = document.getElementById('gh-card');
        if (ghCard) {
          var mode = ghFocus.getAttribute('data-gh-focus');
          var clsName = mode === 'current' ? 'focus-current' : 'focus-streak';
          var otherCls = mode === 'current' ? 'focus-streak' : 'focus-current';
          ghCard.classList.remove(otherCls);
          ghCard.classList.toggle(clsName);
        }
        return;
      }
      var mmGh = e.target.closest('[data-mob-more-gh]');
      if (mmGh) {
        e.preventDefault();
        var ghCardEl = document.getElementById('gh-card');
        if (ghCardEl) {
          var isOpenGh = ghCardEl.classList.toggle('mob-open');
          mmGh.setAttribute('aria-expanded', String(isOpenGh));
          var ghSpan = mmGh.querySelector('span');
          if (ghSpan) ghSpan.textContent = isOpenGh ? '− Hide stats' : '+ More stats (By Day)';
          if (S.lenis) setTimeout(function () { S.lenis.resize(); }, 60);
        }
        return;
      }
      var od = e.target.closest('[data-open-detail]');
      if (od && window.MediaStage) {
        e.preventDefault();
        var did = od.getAttribute('data-open-detail');
        if (S.detailRegistry[did]) window.MediaStage.openLightbox(S.detailRegistry[did], 0);
        return;
      }
      var os = e.target.closest('[data-open-stage]');
      if (os && window.MediaStage) {
        e.preventDefault();
        var sid = os.getAttribute('data-open-stage');
        if (S.stageRegistry[sid]) window.MediaStage.openLightbox(S.stageRegistry[sid], 0);
        return;
      }
      var tr = e.target.closest('[data-toggle-runners]');
      if (tr) {
        e.preventDefault();
        var drawer = document.getElementById(tr.getAttribute('data-toggle-runners'));
        if (drawer) {
          drawer.classList.toggle('open');
          if (S.lenis) setTimeout(function () { S.lenis.resize(); }, 50);
        }
        return;
      }
      var gtab = e.target.closest('[data-group-tab]');
      if (gtab) {
        e.preventDefault();
        var targetId = gtab.getAttribute('data-group-tab');
        var sec = gtab.closest('section.part');
        var targetGroup = document.getElementById(targetId);
        if (sec && targetGroup) {
          // Focus clicked tab's group (open it, collapse sibling groups so switching feels instant like real tabs)
          sec.querySelectorAll('.group').forEach(function (gr) {
            toggleGroup(gr, gr === targetGroup);
          });
          setTimeout(function () { scrollToEl(targetGroup); }, 60);
        }
        return;
      }
      var gall = e.target.closest('[data-group-expand-all]');
      if (gall) {
        e.preventDefault();
        var secAll = gall.closest('section.part');
        if (secAll) {
          var groups = Array.prototype.slice.call(secAll.querySelectorAll('.group'));
          var allOpen = groups.every(function (gr) { return gr.classList.contains('open'); });
          groups.forEach(function (gr, idx) {
            toggleGroup(gr, allOpen ? (idx === 0) : true);
          });
        }
        return;
      }
      var c = e.target.closest('[data-copy]');
      if (c) { e.preventDefault(); copyLink(c.getAttribute('data-copy')); return; }
      var ct = e.target.closest('[data-copy-text]');
      if (ct) {
        e.preventDefault();
        var txt = ct.getAttribute('data-copy-text') || '';
        var doneCopy = function () { toast('Copied command'); };
        if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(txt).then(doneCopy, function () { toast(txt); });
        else { var ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select(); try { document.execCommand('copy'); doneCopy(); } catch (err) {} ta.remove(); }
        return;
      }
      var hft = e.target.closest('[data-hf-filter]');
      if (hft) {
        e.preventDefault();
        var kind = hft.getAttribute('data-hf-filter');
        document.querySelectorAll('[data-hf-filter]').forEach(function (b) {
          var active = b === hft;
          b.classList.toggle('active', active);
          b.setAttribute('aria-selected', String(active));
        });
        document.querySelectorAll('#hf-grid .hf-card').forEach(function (card) {
          card.style.display = (kind === 'all' || card.getAttribute('data-hf-kind') === kind) ? '' : 'none';
        });
        if (S.lenis) S.lenis.resize();
        if (HAS_GSAP) ScrollTrigger.refresh();
        return;
      }
      var gh = e.target.closest('.g-head');
      if (gh) { toggleGroup(gh.closest('.group')); return; }
      var ow = document.getElementById('outline-wrap');
      var olt = e.target.closest('[data-outline-toggle]');
      if (olt) {
        e.preventDefault();
        if (ow) {
          var isOpen = ow.classList.toggle('open');
          var tBtn = ow.querySelector('.outline-toggle');
          if (tBtn) tBtn.setAttribute('aria-expanded', String(isOpen));
        }
        return;
      }
      // Click anywhere outside the outline panel automatically minimizes it
      if (ow && ow.classList.contains('open') && !e.target.closest('#outline-wrap')) {
        ow.classList.remove('open');
        var tBtnOut = ow.querySelector('.outline-toggle');
        if (tBtnOut) tBtnOut.setAttribute('aria-expanded', 'false');
      }
      var a = e.target.closest('a[href^="#"]');
      if (a) {
        var hash = a.getAttribute('href');
        if (hash.length < 2) return;
        e.preventDefault();
        if (ow && a.closest('#outline-wrap')) {
          ow.classList.remove('open');
          var tBtnIn = ow.querySelector('.outline-toggle');
          if (tBtnIn) tBtnIn.setAttribute('aria-expanded', 'false');
        }
        history.pushState(null, '', hash);
        goToHash(hash);
        return;
      }
      // Clicking the non-interactive surface of a compact project card expands its full details/demos modal
      if (!e.target.closest('a, button, .stage, .runner-drawer, input, textarea') && window.MediaStage) {
        var card = e.target.closest('[data-card-detail]');
        if (card) {
          var sel = window.getSelection && window.getSelection().toString();
          if (!sel) {
            var cid = card.getAttribute('data-card-detail');
            if (S.detailRegistry[cid]) window.MediaStage.openLightbox(S.detailRegistry[cid], 0);
          }
        }
      }
    });
    window.addEventListener('popstate', function () { goToHash(location.hash); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        var ow = document.getElementById('outline-wrap');
        if (ow && ow.classList.contains('open')) {
          ow.classList.remove('open');
          var tBtn = ow.querySelector('.outline-toggle');
          if (tBtn) tBtn.setAttribute('aria-expanded', 'false');
        }
      }
    });

    // mouse glow + contribution heatmap hover tooltip + streak highlight
    document.addEventListener('mousemove', function (e) {
      var ghDay = e.target.closest && e.target.closest('.gh-day:not(.is-pad)');
      if (ghDay) P.activity.showTooltip(ghDay);
      else P.activity.hideTooltip();
      var ghCard = document.getElementById('gh-card');
      if (ghCard) {
        var focusEl = e.target.closest && e.target.closest('[data-gh-focus]');
        var fMode = focusEl ? focusEl.getAttribute('data-gh-focus') : '';
        ghCard.classList.toggle('focus-streak', fMode === 'best');
        ghCard.classList.toggle('focus-current', fMode === 'current');
      }
      var card = e.target.closest && e.target.closest('.card');
      if (!card) return;
      var r = card.getBoundingClientRect();
      card.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      card.style.setProperty('--my', (e.clientY - r.top) + 'px');
    }, { passive: true });
    document.addEventListener('touchstart', function (e) {
      var ghDay = e.target.closest && e.target.closest('.gh-day:not(.is-pad)');
      if (ghDay) P.activity.showTooltip(ghDay);
      else P.activity.hideTooltip();
    }, { passive: true });

    // header hide / progress / back-to-top / active nav
    var header = document.getElementById('header'), bar = document.getElementById('progress'), top = document.getElementById('to-top');
    var last = window.scrollY, ticking = false;
    function syncOutlineOffset() {
      var owSync = document.getElementById('outline-wrap');
      if (!owSync || !header) return;
      var hr = header.getBoundingClientRect();
      var vw = document.documentElement.clientWidth;
      var rightSpace = vw - hr.right;
      var btnW = 108;
      if (rightSpace >= btnW + 24) {
        // Wide screen: place outside header.top, directly to the right of Contact, vertically centered with header
        owSync.style.right = Math.round(rightSpace - btnW - 12) + 'px';
        owSync.style.setProperty('--ol-y', Math.max(0, Math.round((header.offsetHeight - 34) / 2)) + 'px');
      } else {
        // Normal / mobile screen: align flush with header.top right edge, just below header
        owSync.style.right = Math.max(10, Math.round(rightSpace)) + 'px';
        owSync.style.setProperty('--ol-y', (header.offsetHeight + 10) + 'px');
      }
      owSync.classList.toggle('header-hidden', header.classList.contains('hidden'));
    }
    var wasMobileCal = window.innerWidth <= 860;
    syncOutlineOffset();
    window.addEventListener('resize', function () {
      syncOutlineOffset();
      var nowMobileCal = window.innerWidth <= 860;
      if (nowMobileCal && !wasMobileCal) {
        var sc = document.getElementById('gh-cal-scroll');
        if (sc && (P.activity.getActiveYear() === 'last' || P.activity.getActiveYear() === String(new Date().getFullYear()))) {
          sc.scrollLeft = sc.scrollWidth;
        }
      }
      wasMobileCal = nowMobileCal;
    }, { passive: true });
    top.addEventListener('click', function () { history.replaceState(null, '', location.pathname); if (S.lenis) S.lenis.scrollTo(0, { duration: 1.6 }); else window.scrollTo({ top: 0, behavior: 'smooth' }); });
    function onScroll() {
      P.activity.hideTooltip();
      var y = window.scrollY, max = document.documentElement.scrollHeight - window.innerHeight;
      bar.style.width = (max > 0 ? (y / max) * 100 : 0) + '%';
      if (y <= 30) header.classList.remove('hidden');
      else if (Math.abs(y - last) > 6) header.classList.toggle('hidden', y > last && y > 140);
      syncOutlineOffset();
      revealAboveViewport();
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
          document.querySelectorAll('[data-ol-sec]').forEach(function (l) { l.classList.toggle('active', l.getAttribute('data-ol-sec') === en.target.id); });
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
      S.lenis = new Lenis({ duration: 1.15, easing: function (t) { return Math.min(1, 1.001 - Math.pow(2, -10 * t)); }, smoothWheel: true });
      window.lenis = S.lenis;
      S.lenis.on('scroll', ScrollTrigger.update);
      gsap.ticker.add(function (time) { S.lenis.raf(time * 1000); });
      gsap.ticker.lagSmoothing(0);
    }
    gsap.from('.h-anim', { opacity: 0, y: 26, duration: 1.0, ease: 'power3.out', stagger: 0.1, delay: 0.08 });
    gsap.set('.reveal', { opacity: 0, y: 36 });
    ScrollTrigger.batch('.reveal', {
      start: 'top 92%', once: true,
      onEnter: function (els) { gsap.to(els, { opacity: 1, y: 0, duration: 0.75, ease: 'power3.out', stagger: 0.06, overwrite: true }); },
      onEnterBack: function (els) { gsap.to(els, { opacity: 1, y: 0, duration: 0.45, ease: 'power2.out', overwrite: true }); }
    });
    gsap.utils.toArray('.part-num').forEach(function (el) {
      gsap.fromTo(el, { yPercent: 22 }, { yPercent: -14, ease: 'none', scrollTrigger: { trigger: el, start: 'top bottom', end: 'bottom top', scrub: true } });
    });
    revealAboveViewport();
    window.addEventListener('load', function () { ScrollTrigger.refresh(); revealAboveViewport(); });
  }

  function revealAboveViewport() {
    if (!HAS_GSAP || REDUCED) return;
    var limit = window.scrollY + window.innerHeight + 160;
    var pending = document.querySelectorAll('.reveal:not(.revealed)');
    for (var i = 0; i < pending.length; i++) {
      var r = pending[i];
      if (r.getBoundingClientRect().top + window.scrollY <= limit) {
        r.classList.add('revealed');
        gsap.to(r, { opacity: 1, y: 0, duration: 0.45, ease: 'power2.out', overwrite: true });
      }
    }
  }

  function revealAllNow() {
    if (!HAS_GSAP || REDUCED) return;
    var id = decodeURIComponent(location.hash.replace(/^#/, ''));
    var el = id && document.getElementById(id);
    if (!el) { revealAboveViewport(); return; }
    var y = el.getBoundingClientRect().top + window.scrollY;
    document.querySelectorAll('.reveal').forEach(function (r) {
      if (r.getBoundingClientRect().top + window.scrollY <= y + window.innerHeight) gsap.set(r, { opacity: 1, y: 0 });
    });
  }

  var booted = false;
  var eventsBound = false;

  function bootPortfolio() {
    if (booted) return;
    var pre = window.__BOOT_FETCH;
    window.__BOOT_FETCH = null;
    var pPortfolio = (pre && pre[0]) ? pre[0] : fetch('data/portfolio.json');
    var pLive = (pre && pre[1]) ? pre[1] : fetch('data/github_live.json');
    var pActivity = (pre && pre[2]) ? pre[2] : fetch('data/github_activity.json');
    var pHf = (pre && pre[3]) ? pre[3] : fetch('data/hf_live.json');
    var pLayout = (pre && pre[4]) ? pre[4] : fetch('data/layout.json');
    Promise.all([
      pPortfolio.then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }),
      pLive.then(function (r) { return r.ok ? r.json() : { repos: {} }; }).catch(function () { return { repos: {} }; }),
      pActivity.then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
      pHf.then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }),
      pLayout.then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; })
    ])
      .then(function (results) {
        booted = true;
        var data = results[0];
        if (window.__fxApplyConfig && data && data.appearance) window.__fxApplyConfig(data.appearance);
        var ghUrl = data && data.profile && data.profile.github;
        window.__portfolioGhUrl = ghUrl || '';
        S.liveRepos = (results[1] && results[1].repos) || {};
        S.activityData = results[2] || null;
        S.hfData = results[3] || null;
        S.layoutData = results[4] || null;
        var cachedLive = P.activity.loadCachedLiveContribs(P.activity.extractGhUsername(ghUrl));
        var bundledLive = (results[1] && results[1].contributions) || null;
        S.liveContribs = cachedLive || bundledLive;
        (P.composer || P.render).renderAll(data, S.layoutData);
        if (!eventsBound) {
          eventsBound = true;
          bindEvents();
        }
        initMotion();
        if (window.__fxAfterRender) window.__fxAfterRender();
        // Always refresh live contribution data dynamically on every page open
        P.activity.fetchLiveContributions(ghUrl);
        if (location.hash) {
          var qs = new URLSearchParams(location.search || '');
          var wantsDetail = qs.get('open') === 'details' || qs.get('open') === '1';
          revealAllNow();
          requestAnimationFrame(function () { goToHash(location.hash, { instant: true, openDetail: wantsDetail }); });
        }
      })
      .catch(function (err) {
        var appEl = document.getElementById('app');
        if (!appEl) return;
        appEl.innerHTML = '<div class="loading"><div class="loading-card"><div class="loading-title">Unable to load portfolio</div><div class="loading-sub">' +
          (!navigator.onLine ? 'No internet connection — will load automatically once online' : ('Connection issue (' + esc(err && err.message ? err.message : 'failed') + ')')) +
          '</div><button type="button" class="btn primary" id="retry-boot-btn">Retry Now</button></div></div>';
        var retryBtn = document.getElementById('retry-boot-btn');
        if (retryBtn) {
          retryBtn.addEventListener('click', function () {
            appEl.innerHTML = '<div class="loading" role="status" aria-live="polite"><div class="loading-card"><span class="spin-ring" aria-hidden="true"></span><div class="loading-title">Reconnecting…</div></div></div>';
            bootPortfolio();
          });
        }
      });
  }

  window.addEventListener('online', function () {
    if (!booted) bootPortfolio();
    else if (window.__portfolioGhUrl) P.activity.fetchLiveContributions(window.__portfolioGhUrl);
    var brandImg = document.querySelector('.brand img.img-err');
    if (brandImg) {
      brandImg.classList.remove('img-err');
      brandImg.src = brandImg.getAttribute('src');
    }
  });

  P.layout = {
    fitAllSplitCards: fitAllSplitCards,
    observeSplitCardStages: observeSplitCardStages
  };

  bootPortfolio();
})(window);
