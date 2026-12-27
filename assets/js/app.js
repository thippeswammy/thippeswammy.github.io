/* Portfolio interaction controller: split-card auto-fit, navigation, motion, and boot lifecycle. */
(function (global) {
  'use strict';

  var P = global.Portfolio;
  var S = P.state;
  var REDUCED = P.REDUCED;
  var HAS_GSAP = P.HAS_GSAP;
  var HEADER_OFFSET = P.HEADER_OFFSET;
  var esc = P.esc;

  /* ---------- Batched Stage-Height Fitting (1 Reset -> 1 Read -> 1 Write = 1 reflow total) ---------- */
  function fitAllSplitCards() {
    var cards = Array.prototype.slice.call(document.querySelectorAll('.feature.has-stage, .repo-card.span-wide'));
    if (!cards.length) return;

    // Pass 1: Collect elements & reset all styles in one write batch
    var items = [];
    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      var isFeat = card.classList.contains('feature');
      var stage = card.querySelector(isFeat ? '.f-stage' : '.rc-media');
      var copy = card.querySelector(isFeat ? '.f-copy' : '.rc-body');
      if (!stage || !copy) continue;
      var bulletsList = copy.querySelector('[data-fit-list="points"]');
      var bulletsMore = copy.querySelector('[data-fit-more="points"]');
      var metricsList = copy.querySelector('[data-fit-list="metrics"]');
      var metricsMore = copy.querySelector('[data-fit-more="metrics"]');
      var bulletItems = bulletsList ? Array.prototype.slice.call(bulletsList.children) : [];
      var metricItems = metricsList ? Array.prototype.slice.call(metricsList.children) : [];

      copy.style.minHeight = '';
      for (var bi = 0; bi < bulletItems.length; bi++) bulletItems[bi].style.display = '';
      for (var mi = 0; mi < metricItems.length; mi++) metricItems[mi].style.display = '';
      if (bulletsList) bulletsList.style.display = '';
      if (metricsList) metricsList.style.display = '';
      if (bulletsMore) bulletsMore.style.display = 'none';
      if (metricsMore) metricsMore.style.display = 'none';

      items.push({
        stage: stage, copy: copy,
        bulletsList: bulletsList, bulletsMore: bulletsMore, bulletItems: bulletItems,
        metricsList: metricsList, metricsMore: metricsMore, metricItems: metricItems
      });
    }

    // Pass 2: Read all geometry & compute fits mathematically with ZERO DOM writes
    var plans = [];
    for (var j = 0; j < items.length; j++) {
      var it = items[j];
      var stageRect = it.stage.getBoundingClientRect();
      var copyRect = it.copy.getBoundingClientRect();
      if (stageRect.height < 60) continue; // hidden inside collapsed group

      var sideBySide = Math.abs(stageRect.left - copyRect.left) > 120;
      if (!sideBySide) {
        plans.push({
          it: it,
          sideBySide: false,
          budget: 0,
          keepBullets: Math.min(2, it.bulletItems.length),
          keepMetrics: it.metricItems.length
        });
        continue;
      }

      var budget = Math.floor(stageRect.height);
      var excess = Math.ceil(copyRect.height) - (budget + 4);
      var keepBullets = it.bulletItems.length;
      var keepMetrics = it.metricItems.length;

      if (excess > 0 && keepBullets > 0) {
        var bGap = 8;
        var chipCost = 34; // approximate height of revealed "+N more" chip
        var saved = -chipCost;
        for (var b = keepBullets - 1; b >= 0 && (excess - saved) > 0; b--) {
          saved += (it.bulletItems[b].offsetHeight || 22) + bGap;
          keepBullets--;
        }
        excess -= Math.max(0, saved);
      }

      if (excess > 0 && keepMetrics > 0) {
        var mRect = it.metricsList ? it.metricsList.getBoundingClientRect() : null;
        var mCost = mRect ? mRect.height : 56;
        // Hide trailing metrics if copy still exceeds budget
        if (excess > 0) {
          var rowCols = 2;
          var perMetric = mCost / Math.max(1, Math.ceil(keepMetrics / rowCols));
          while (keepMetrics > 0 && excess > 0) {
            keepMetrics--;
            if (keepMetrics % rowCols === 0 || keepMetrics === 0) excess -= perMetric;
          }
        }
      }

      plans.push({
        it: it,
        sideBySide: true,
        budget: budget,
        keepBullets: keepBullets,
        keepMetrics: keepMetrics
      });
    }

    // Pass 3: Apply all DOM writes in one batch
    for (var k = 0; k < plans.length; k++) {
      var pl = plans[k];
      var ref = pl.it;
      var hiddenB = ref.bulletItems.length - pl.keepBullets;
      if (hiddenB > 0) {
        for (var hb = pl.keepBullets; hb < ref.bulletItems.length; hb++) {
          ref.bulletItems[hb].style.display = 'none';
        }
        if (ref.bulletsList && pl.keepBullets === 0) ref.bulletsList.style.display = 'none';
        if (ref.bulletsMore) {
          ref.bulletsMore.textContent = pl.keepBullets === 0
            ? ('+' + hiddenB + ' highlights · Read full details →')
            : ('+' + hiddenB + ' more ' + (hiddenB === 1 ? 'point' : 'points') + ' →');
          ref.bulletsMore.style.display = 'inline-flex';
        }
      }
      var hiddenM = ref.metricItems.length - pl.keepMetrics;
      if (pl.sideBySide && hiddenM > 0) {
        for (var hm = pl.keepMetrics; hm < ref.metricItems.length; hm++) {
          ref.metricItems[hm].style.display = 'none';
        }
        if (ref.metricsList && pl.keepMetrics === 0) ref.metricsList.style.display = 'none';
        if (ref.metricsMore) {
          ref.metricsMore.textContent = '+' + hiddenM + ' more ' + (hiddenM === 1 ? 'metric' : 'metrics');
          ref.metricsMore.style.display = 'inline-flex';
        }
      }
      if (pl.sideBySide) {
        ref.copy.style.minHeight = pl.budget + 'px';
      }
    }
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

  function openAncestorGroup(el, instant) {
    var g = el.closest('.group');
    if (g && !g.classList.contains('open')) {
      if (instant) {
        g.classList.add('no-anim');
        toggleGroup(g, true);
        void g.offsetHeight;
        requestAnimationFrame(function () { g.classList.remove('no-anim'); });
      } else {
        toggleGroup(g, true);
      }
    }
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

  var hashTimers = [];
  function clearHashTimers() {
    while (hashTimers.length) clearTimeout(hashTimers.pop());
  }

  function goToHash(hash, opts) {
    opts = opts || {};
    clearHashTimers();
    var id = decodeURIComponent((hash || '').replace(/^#/, ''));
    if (!id) return;
    if (id === 'top') { if (S.lenis) S.lenis.scrollTo(0); else window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    var el = document.getElementById(id);
    if (!el) return;
    var inGroup = !!el.closest('.group');
    var instantGroup = inGroup && (opts.instant || opts.openDetail);
    openAncestorGroup(el, instantGroup);
    var delay = (inGroup && !instantGroup) ? 320 : 0;
    hashTimers.push(setTimeout(function () {
      if (S.lenis) S.lenis.resize();
      scrollToEl(el, opts.instant);
      if (opts.openDetail) {
        hashTimers.push(setTimeout(function () { openCardDetail(el); }, opts.instant ? 60 : 340));
      } else if (!el.matches('section.part')) {
        hashTimers.push(setTimeout(function () { flash(el); }, opts.instant ? 50 : 650));
      }
    }, delay));
  }

  var groupMidTimer = null;
  var groupEndTimer = null;
  function toggleGroup(g, force) {
    var open = typeof force === 'boolean' ? force : !g.classList.contains('open');
    g.classList.toggle('open', open);
    g.querySelector('.g-head').setAttribute('aria-expanded', String(open));
    var lbl = g.querySelector('.g-toggle-lbl');
    if (lbl) lbl.textContent = open ? 'Hide' : 'Explore';
    if (g.hasAttribute('data-hf-group') && P.hfHub && typeof P.hfHub.onGroupToggle === 'function') {
      P.hfHub.onGroupToggle(g, open);
    }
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
    var isProjectAnchor = false;
    var el = document.getElementById(id);
    if (el && el.hasAttribute('data-card-detail')) isProjectAnchor = true;
    var siteBase = 'https://thippeswammy.github.io/';
    var url = (isProjectAnchor && P.projectShareUrl)
      ? P.projectShareUrl(id)
      : (siteBase + '#' + encodeURIComponent(id));
    try {
      var u = new URL(location.href);
      u.searchParams.delete('open');
      u.hash = '#' + id;
      history.replaceState(null, '', u.pathname + u.search + u.hash);
    } catch (e) {}
    if (P.copyText) {
      P.copyText(url).then(function (ok) {
        toast(ok ? (isProjectAnchor ? 'Share link copied (with thumbnail preview)' : ('Link copied: #' + id)) : url);
      });
    } else {
      toast(url);
    }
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
      var c = e.target.closest('[data-copy]');
      if (c) { e.preventDefault(); copyLink(c.getAttribute('data-copy')); return; }
      var ct = e.target.closest('[data-copy-text]');
      if (ct) {
        e.preventDefault();
        var txt = ct.getAttribute('data-copy-text') || '';
        if (P.copyText) {
          P.copyText(txt).then(function (ok) { toast(ok ? 'Copied command' : txt); });
        } else {
          toast(txt);
        }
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
        var targetId = decodeURIComponent(hash.replace(/^#/, ''));
        if (!document.getElementById(targetId) && P.platform && P.platform.resolveAnchorHref) {
          var cross = P.platform.resolveAnchorHref(hash);
          if (cross && cross.external && cross.href) {
            window.open(cross.href, '_blank', 'noopener');
            return;
          }
        }
        try {
          var navU = new URL(location.href);
          navU.searchParams.delete('open');
          navU.hash = hash;
          history.pushState(null, '', navU.pathname + navU.search + navU.hash);
        } catch (err) {
          history.pushState(null, '', hash);
        }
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

    // mouse glow + contribution heatmap hover tooltip + streak highlight (rAF-throttled card rect reads)
    var hoverRaf = 0;
    var lastHoverEvt = null;
    document.addEventListener('mousemove', function (e) {
      lastHoverEvt = e;
      if (hoverRaf) return;
      hoverRaf = requestAnimationFrame(function () {
        hoverRaf = 0;
        var ev = lastHoverEvt;
        if (!ev || !ev.target || !ev.target.closest) return;
        var ghDay = ev.target.closest('.gh-day:not(.is-pad)');
        if (ghDay) P.activity.showTooltip(ghDay);
        else P.activity.hideTooltip();
        var ghCard = document.getElementById('gh-card');
        if (ghCard) {
          var focusEl = ev.target.closest('[data-gh-focus]');
          var fMode = focusEl ? focusEl.getAttribute('data-gh-focus') : '';
          ghCard.classList.toggle('focus-streak', fMode === 'best');
          ghCard.classList.toggle('focus-current', fMode === 'current');
        }
        var card = ev.target.closest('.card');
        if (!card) return;
        var r = card.getBoundingClientRect();
        card.style.setProperty('--mx', (ev.clientX - r.left) + 'px');
        card.style.setProperty('--my', (ev.clientY - r.top) + 'px');
      });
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
    top.addEventListener('click', function () {
      try {
        var topU = new URL(location.href);
        topU.searchParams.delete('open');
        topU.hash = '';
        history.replaceState(null, '', topU.pathname + topU.search);
      } catch (e) {
        history.replaceState(null, '', location.pathname);
      }
      if (S.lenis) S.lenis.scrollTo(0, { duration: 1.6 });
      else window.scrollTo({ top: 0, behavior: 'smooth' });
    });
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

    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (!en.isIntersecting) return;
          document.querySelectorAll('[data-nav]').forEach(function (l) { l.classList.toggle('active', l.getAttribute('data-nav') === en.target.id && !l.classList.contains('cta-nav')); });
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
      onEnter: function (els) {
        els.forEach(function (el) { el.classList.add('revealed'); });
        gsap.to(els, { opacity: 1, y: 0, duration: 0.75, ease: 'power3.out', stagger: 0.06, overwrite: true });
      },
      onEnterBack: function (els) {
        els.forEach(function (el) { el.classList.add('revealed'); });
        gsap.to(els, { opacity: 1, y: 0, duration: 0.45, ease: 'power2.out', overwrite: true });
      }
    });
    gsap.utils.toArray('.part-num').forEach(function (el) {
      gsap.fromTo(el, { yPercent: 22 }, { yPercent: -14, ease: 'none', scrollTrigger: { trigger: el, start: 'top bottom', end: 'bottom top', scrub: true } });
    });
    revealAboveViewport();
    window.addEventListener('load', function () { ScrollTrigger.refresh(); revealAboveViewport(); });
  }

  var allRevealedDone = false;
  function revealAboveViewport() {
    if (!HAS_GSAP || REDUCED || allRevealedDone) return;
    var pending = document.querySelectorAll('.reveal:not(.revealed)');
    if (!pending.length) { allRevealedDone = true; return; }
    var limit = window.scrollY + window.innerHeight + 160;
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
    document.querySelectorAll('.reveal:not(.revealed)').forEach(function (r) {
      if (r.getBoundingClientRect().top + window.scrollY <= y + window.innerHeight) {
        r.classList.add('revealed');
        gsap.set(r, { opacity: 1, y: 0 });
      }
    });
  }

  var booted = false;
  var eventsBound = false;

  function fetchJsonTimed(url, prePromise, timeoutMs, required) {
    var ctrl = (!prePromise && typeof AbortController !== 'undefined') ? new AbortController() : null;
    var timer = null;
    var p = prePromise || fetch(url, ctrl ? { signal: ctrl.signal } : undefined);
    var timeoutP = new Promise(function (_, reject) {
      timer = setTimeout(function () {
        if (ctrl) { try { ctrl.abort(); } catch (e) {} }
        reject(new Error('Timeout fetching ' + url));
      }, timeoutMs || 8000);
    });
    return Promise.race([p, timeoutP])
      .then(function (r) {
        clearTimeout(timer);
        if (!r || !r.ok) {
          if (required) throw new Error('HTTP ' + (r ? r.status : 'error'));
          return null;
        }
        return r.json();
      })
      .catch(function (err) {
        clearTimeout(timer);
        if (required) throw err;
        return null;
      });
  }

  function fetchBundle(key, url, prePromise, timeoutMs, required, validateFn) {
    if (P.dataClient && typeof P.dataClient.fetchJson === 'function') {
      return P.dataClient.fetchJson(key, url, {
        prePromise: prePromise,
        timeoutMs: timeoutMs || 8000,
        required: !!required,
        retries: required ? 2 : 1,
        validate: validateFn
      });
    }
    return fetchJsonTimed(url, prePromise, timeoutMs, required);
  }

  function hydrateRichActivity(ghUrl) {
    fetchBundle('github_activity', 'data/github_activity.json', null, 12000, false, function (d) {
      return !!(d && d.periods);
    })
      .then(function (actData) {
        if (!actData || !actData.periods) return;
        S.activityData = actData;
        var existing = document.getElementById('activity');
        if (existing && P.activity) {
          P.activity.mountPeriod(P.activity.getActiveYear() || 'last', { animate: false });
          if (S.lenis) setTimeout(function () { S.lenis.resize(); }, 60);
          if (HAS_GSAP && window.ScrollTrigger) ScrollTrigger.refresh();
        }
      })
      .finally(function () {
        if (ghUrl && P.activity) P.activity.fetchLiveContributions(ghUrl);
      });
  }

  function hydrateLiveHf(data) {
    if (!P.dataClient || typeof P.dataClient.refreshHfLive !== 'function' || !S.hfData) return;
    P.dataClient.refreshHfLive(S.hfData, function (freshHf) {
      if (!freshHf) return;
      S.hfData = freshHf;
      var secEl = document.getElementById('huggingface');
      var rl = S.resolvedLayout;
      if (!secEl || !rl || !P.sections) return;
      var hfCfg = rl.sections && rl.sections.find(function (s) { return s.id === 'huggingface'; });
      var mod = P.sections.get('huggingface');
      if (!hfCfg || !mod) return;
      var numEl = secEl.querySelector('.part-num');
      var res = mod.render({
        data: data,
        section: hfCfg,
        profile: rl.profile,
        platformId: rl.platformId,
        explicitQuery: rl.explicitQuery,
        visibleAnchors: S.visibleAnchors,
        allProjectAnchors: S.allProjectAnchors,
        crossHost: (rl.raw && rl.raw.crossHost) || null,
        num: numEl ? numEl.textContent : ''
      });
      if (res && res.html) {
        var tmp = document.createElement('div');
        tmp.innerHTML = res.html;
        var nextSec = tmp.firstElementChild;
        if (nextSec) {
          nextSec.querySelectorAll('.reveal').forEach(function (el) {
            el.classList.add('revealed');
            if (HAS_GSAP && !REDUCED) gsap.set(el, { opacity: 1, y: 0 });
          });
          secEl.replaceWith(nextSec);
          if (P.hfHub && typeof P.hfHub.applyFilters === 'function') {
            P.hfHub.applyFilters({ preserveManualOpen: true });
          }
          if (S.lenis) setTimeout(function () { S.lenis.resize(); }, 60);
          if (HAS_GSAP && window.ScrollTrigger) ScrollTrigger.refresh();
        }
      }
    });
  }

  function bootPortfolio() {
    if (booted) return;
    var pre = window.__BOOT_FETCH;
    window.__BOOT_FETCH = null;
    var manifestReady = (P.dataClient && typeof P.dataClient.fetchManifest === 'function')
      ? P.dataClient.fetchManifest().catch(function () { return null; })
      : Promise.resolve(null);

    manifestReady.then(function () {
      return Promise.all([
        fetchBundle('portfolio', 'data/portfolio.json', pre && pre[0], 8000, true, function (d) { return !!(d && d.profile && d.parts); }),
        fetchBundle('github_live', 'data/github_live.json', pre && pre[1], 8000, false, function (d) { return !!(d && d.repos); }),
        fetchBundle('hf_live', 'data/hf_live.json', pre && pre[2], 8000, false, function (d) { return !!(d && Array.isArray(d.repos)); }),
        fetchBundle('layout', 'data/layout.json', pre && pre[3], 8000, false, function (d) { return !!(d && d.profiles); })
      ]);
    })
      .then(function (results) {
        booted = true;
        allRevealedDone = false;
        var data = results[0];
        var ghUrl = data && data.profile && data.profile.github;
        window.__portfolioGhUrl = ghUrl || '';
        S.liveRepos = (results[1] && results[1].repos) || {};
        S.activityData = null;
        S.hfData = results[2] || null;
        S.layoutData = results[3] || null;
        var resolvedBeforeFx = (P.platform && P.platform.resolveLayout) ? P.platform.resolveLayout(S.layoutData) : null;
        var mergedAppearance = Object.assign(
          {},
          (data && data.appearance) || {},
          (resolvedBeforeFx && resolvedBeforeFx.profile && resolvedBeforeFx.profile.appearance) || {},
          resolvedBeforeFx ? { platformId: resolvedBeforeFx.platformId } : {}
        );
        if (window.__fxApplyConfig) window.__fxApplyConfig(mergedAppearance);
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
        if (location.hash) {
          var qs = new URLSearchParams(location.search || '');
          var wantsDetail = qs.get('open') === 'details' || qs.get('open') === '1';
          revealAllNow();
          requestAnimationFrame(function () { goToHash(location.hash, { instant: true, openDetail: wantsDetail }); });
        }
        // Hydrate rich activity hub & optional live HF SWR after first paint
        if (typeof window.requestIdleCallback === 'function') {
          window.requestIdleCallback(function () {
            hydrateRichActivity(ghUrl);
            hydrateLiveHf(data);
          }, { timeout: 900 });
        } else {
          setTimeout(function () {
            hydrateRichActivity(ghUrl);
            hydrateLiveHf(data);
          }, 120);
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
