/* Visual effects layer. Dependency-free, progressive: the site works without it.
   - 3D point-cloud background (a nod to SLAM / LiDAR maps), reacts to mouse and scroll
   - cursor glow, magnetic buttons, card tilt, rotating role line, accent themes, contact form */
(function () {
  'use strict';
  var REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var COARSE = window.matchMedia('(pointer: coarse)').matches;
  var root = document.documentElement;

  /* ---------- accent themes & background appearance (site defaults + visitor overrides) ---------- */
  var THEMES = {
    amber:   ['#f59e0b', '#fb7185', '#f97316', '245,158,11', '251,113,133'],
    rose:    ['#f43f5e', '#a78bfa', '#fb923c', '244,63,94',  '167,139,250'],
    emerald: ['#10b981', '#22d3ee', '#84cc16', '16,185,129', '34,211,238'],
    indigo:  ['#6366f1', '#06b6d4', '#a855f7', '99,102,241', '6,182,212']
  };
  var SITE_DEFAULTS = {
    defaultTheme: 'amber',
    defaultBgScene: 'highway',
    bgAutoCycle: true,
    bgCycleSeconds: 14,
    bgEnabled: true
  };
  var activePlatformId = null;

  function getPrefsKey() {
    var pid = activePlatformId || root.getAttribute('data-platform') || 'github';
    return 'portfolio_prefs_v4:' + pid;
  }

  function loadUserPrefs() {
    try {
      var raw = localStorage.getItem(getPrefsKey());
      return raw ? JSON.parse(raw) : {};
    } catch (e) { return {}; }
  }
  function saveUserPrefs(patch) {
    try {
      var cur = loadUserPrefs();
      Object.keys(patch).forEach(function (k) { cur[k] = patch[k]; });
      localStorage.setItem(getPrefsKey(), JSON.stringify(cur));
    } catch (e) {}
  }
  function clearUserPrefs() {
    try { localStorage.removeItem(getPrefsKey()); } catch (e) {}
  }
  function getEffectivePrefs() {
    var u = loadUserPrefs();
    return {
      theme: THEMES[u.theme] ? u.theme : (THEMES[SITE_DEFAULTS.defaultTheme] ? SITE_DEFAULTS.defaultTheme : 'amber'),
      scene: u.scene || SITE_DEFAULTS.defaultBgScene || 'highway',
      autoCycle: typeof u.autoCycle === 'boolean' ? u.autoCycle : !!SITE_DEFAULTS.bgAutoCycle,
      cycleSeconds: Math.max(5, Number(SITE_DEFAULTS.bgCycleSeconds) || 14),
      bgEnabled: typeof u.bgEnabled === 'boolean' ? u.bgEnabled : (SITE_DEFAULTS.bgEnabled !== false)
    };
  }

  var accentRGB = [245, 158, 11], accent2RGB = [251, 113, 133];
  function hex2rgb(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }

  function applyTheme(name, persist) {
    var key = THEMES[name] ? name : SITE_DEFAULTS.defaultTheme;
    var t = THEMES[key] || THEMES.amber;
    root.style.setProperty('--indigo', t[0]);
    root.style.setProperty('--cyan', t[1]);
    root.style.setProperty('--purple', t[2]);
    root.style.setProperty('--accent-rgb', t[3]);
    root.style.setProperty('--accent2-rgb', t[4]);
    root.style.setProperty('--grad', 'linear-gradient(90deg,' + t[0] + ',' + t[1] + ')');
    accentRGB = hex2rgb(t[0]); accent2RGB = hex2rgb(t[1]);
    if (persist) saveUserPrefs({ theme: key });
    document.querySelectorAll('.swatch').forEach(function (s) {
      s.setAttribute('aria-pressed', String(s.dataset.theme === key));
    });
  }

  var bgController = null;

  function syncBgPanelUI() {
    var pop = document.getElementById('bg-popover');
    if (!pop || !bgController) return;
    var st = bgController.getState();
    pop.querySelectorAll('[data-bg-scene]').forEach(function (btn) {
      var act = btn.getAttribute('data-bg-scene') === st.activeSceneId;
      btn.classList.toggle('active', act);
      btn.setAttribute('aria-pressed', String(act));
    });
    var autoBtn = pop.querySelector('[data-bg-toggle="auto"]');
    if (autoBtn) {
      autoBtn.classList.toggle('on', st.autoCycle);
      autoBtn.setAttribute('aria-pressed', String(st.autoCycle));
      autoBtn.querySelector('em').textContent = st.autoCycle ? 'On' : 'Off';
    }
    var enBtn = pop.querySelector('[data-bg-toggle="enabled"]');
    if (enBtn) {
      enBtn.classList.toggle('on', st.bgEnabled);
      enBtn.setAttribute('aria-pressed', String(st.bgEnabled));
      enBtn.querySelector('em').textContent = st.bgEnabled ? 'On' : 'Off';
    }
    var trig = document.getElementById('bg-cycle-btn');
    if (trig) {
      trig.title = st.bgEnabled
        ? ('3D Scene: ' + st.activeLabel + ' · Click to customize')
        : '3D Background disabled · Click to customize';
      trig.classList.toggle('is-off', !st.bgEnabled);
    }
  }

  function buildThemePicker() {
    var dock = document.createElement('div');
    dock.className = 'themes-dock';
    dock.id = 'themes-dock';

    var box = document.createElement('div');
    box.className = 'themes';
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', 'Accent colour and 3D background settings');

    Object.keys(THEMES).forEach(function (k) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'swatch';
      b.dataset.theme = k;
      b.title = k + ' theme';
      b.setAttribute('aria-label', k + ' theme');
      b.style.background = 'linear-gradient(135deg,' + THEMES[k][0] + ',' + THEMES[k][1] + ')';
      b.addEventListener('click', function () { applyTheme(k, true); });
      box.appendChild(b);
    });

    var scenes = (window.PortfolioBgScenes && window.PortfolioBgScenes.SCENES) || [];
    if (scenes.length) {
      var sep = document.createElement('span');
      sep.className = 'themes-sep';
      sep.setAttribute('aria-hidden', 'true');
      box.appendChild(sep);

      var bgBtn = document.createElement('button');
      bgBtn.type = 'button';
      bgBtn.className = 'bg-cycle-btn';
      bgBtn.id = 'bg-cycle-btn';
      bgBtn.textContent = '✦';
      bgBtn.title = 'Customize 3D background scenes';
      bgBtn.setAttribute('aria-label', 'Customize 3D background scenes');
      bgBtn.setAttribute('aria-expanded', 'false');
      box.appendChild(bgBtn);

      var pop = document.createElement('div');
      pop.className = 'bg-popover';
      pop.id = 'bg-popover';
      pop.setAttribute('role', 'dialog');
      pop.setAttribute('aria-label', '3D Background settings');
      pop.innerHTML =
        '<div class="bgp-head"><span>3D Background</span><button type="button" class="bgp-reset" data-bg-reset>Reset</button></div>' +
        '<div class="bgp-scenes">' +
        scenes.map(function (sc) {
          return '<button type="button" class="bgp-scene" data-bg-scene="' + sc.id + '" title="' + sc.desc + '">' + sc.label + '</button>';
        }).join('') +
        '</div>' +
        '<div class="bgp-toggles">' +
          '<button type="button" class="bgp-tog" data-bg-toggle="auto"><span>Auto-shift</span><em>On</em></button>' +
          '<button type="button" class="bgp-tog" data-bg-toggle="enabled"><span>3D Canvas</span><em>On</em></button>' +
        '</div>';

      bgBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        var open = dock.classList.toggle('pop-open');
        bgBtn.setAttribute('aria-expanded', String(open));
        if (open) syncBgPanelUI();
      });

      pop.addEventListener('click', function (e) {
        var scBtn = e.target.closest('[data-bg-scene]');
        if (scBtn && bgController) {
          var sid = scBtn.getAttribute('data-bg-scene');
          saveUserPrefs({ scene: sid, bgEnabled: true });
          bgController.setEnabled(true);
          bgController.selectScene(sid);
          syncBgPanelUI();
          return;
        }
        var tog = e.target.closest('[data-bg-toggle]');
        if (tog && bgController) {
          var kind = tog.getAttribute('data-bg-toggle');
          var st = bgController.getState();
          if (kind === 'auto') {
            var nextAuto = !st.autoCycle;
            saveUserPrefs({ autoCycle: nextAuto });
            bgController.setAutoCycle(nextAuto);
          } else if (kind === 'enabled') {
            var nextEn = !st.bgEnabled;
            saveUserPrefs({ bgEnabled: nextEn });
            bgController.setEnabled(nextEn);
          }
          syncBgPanelUI();
          return;
        }
        if (e.target.closest('[data-bg-reset]')) {
          clearUserPrefs();
          var eff = getEffectivePrefs();
          applyTheme(eff.theme, false);
          if (bgController) {
            bgController.setEnabled(eff.bgEnabled);
            bgController.setAutoCycle(eff.autoCycle);
            bgController.selectScene(eff.scene);
          }
          syncBgPanelUI();
        }
      });

      document.addEventListener('click', function (e) {
        if (dock.classList.contains('pop-open') && !e.target.closest('#themes-dock')) {
          dock.classList.remove('pop-open');
          bgBtn.setAttribute('aria-expanded', 'false');
        }
      });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && dock.classList.contains('pop-open')) {
          dock.classList.remove('pop-open');
          bgBtn.setAttribute('aria-expanded', 'false');
        }
      });

      dock.appendChild(pop);
    }

    dock.appendChild(box);
    document.body.appendChild(dock);
  }

  /* ---------- Domain-themed 3D point-cloud & wireframe background ---------- */
  var mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  function startCloud() {
    var cv = document.getElementById('cloud');
    if (!cv || !cv.getContext || !window.PortfolioBgScenes) return;
    var ctx = cv.getContext('2d', { alpha: true });
    var SCENES = window.PortfolioBgScenes.SCENES;
    var sceneIds = SCENES.map(function (s) { return s.id; });
    var eff = getEffectivePrefs();

    var W, H, DPR, N, sceneMap = {}, visible = true;
    var yaw = 0, scrollY = 0, scrollSm = 0;
    var FOV = 640;

    var curIdx = Math.max(0, sceneIds.indexOf(eff.scene));
    var nextIdx = curIdx;
    var autoCycle = eff.autoCycle;
    var bgEnabled = eff.bgEnabled;
    var holdMs = eff.cycleSeconds * 1000;
    var MORPH_MS = 2800;
    var morphStart = 0;
    var lastSwitch = 0;
    var rafId = 0;

    function clearCanvas() {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, cv.width, cv.height);
    }

    function size() {
      DPR = Math.min(window.devicePixelRatio || 1, 1.5);
      W = window.innerWidth; H = window.innerHeight;
      cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
      cv.style.width = W + 'px'; cv.style.height = H + 'px';
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    }

    function make() {
      N = W < 700 ? 150 : (W < 1200 ? 220 : 280);
      sceneMap = window.PortfolioBgScenes.buildAll(N);
    }

    size(); make();
    var proj = new Array(N);
    var rt;
    window.addEventListener('resize', function () {
      clearTimeout(rt);
      rt = setTimeout(function () {
        if (COARSE && Math.abs(window.innerWidth - W) < 2) return;
        size(); make(); proj = new Array(N);
        if (!bgEnabled) clearCanvas();
        else if (REDUCED || LOW_POWER) frame(performance.now());
      }, 150);
    });
    cv.addEventListener('contextrestored', function () {
      size();
      if (!bgEnabled) clearCanvas();
      else if (REDUCED || LOW_POWER) frame(performance.now());
    });
    window.addEventListener('mousemove', function (e) { mouse.tx = e.clientX / W - .5; mouse.ty = e.clientY / H - .5; }, { passive: true });
    window.addEventListener('scroll', function () { scrollY = window.scrollY; }, { passive: true });
    document.addEventListener('visibilitychange', function () {
      visible = !document.hidden;
      if (visible && bgEnabled) {
        var curDpr = Math.min(window.devicePixelRatio || 1, 1.5);
        if (curDpr !== DPR || (!COARSE && (window.innerWidth !== W || window.innerHeight !== H))) {
          size(); make(); proj = new Array(N);
        }
        if (REDUCED || LOW_POWER) frame(performance.now());
        else startLoop();
      }
    });

    function drawEdgeSet(edges, alphaScale, a, b) {
      if (!edges || !edges.length || alphaScale <= 0.02) return;
      var lineA = [], lineB = [];
      for (var e = 0; e < edges.length; e++) {
        var ed = edges[e];
        var A = proj[ed[0]], B = proj[ed[1]];
        if (!A || !B) continue;
        if (ed[2]) lineB.push(A.x, A.y, B.x, B.y);
        else lineA.push(A.x, A.y, B.x, B.y);
      }
      ctx.lineWidth = 1.05;
      if (lineA.length) {
        ctx.strokeStyle = 'rgba(' + a[0] + ',' + a[1] + ',' + a[2] + ',' + (0.2 * alphaScale).toFixed(3) + ')';
        ctx.beginPath();
        for (var i = 0; i < lineA.length; i += 4) { ctx.moveTo(lineA[i], lineA[i + 1]); ctx.lineTo(lineA[i + 2], lineA[i + 3]); }
        ctx.stroke();
      }
      if (lineB.length) {
        ctx.strokeStyle = 'rgba(' + b[0] + ',' + b[1] + ',' + b[2] + ',' + (0.24 * alphaScale).toFixed(3) + ')';
        ctx.beginPath();
        for (var j = 0; j < lineB.length; j += 4) { ctx.moveTo(lineB[j], lineB[j + 1]); ctx.lineTo(lineB[j + 2], lineB[j + 3]); }
        ctx.stroke();
      }
    }

    function frame(t) {
      if (!bgEnabled) { clearCanvas(); return; }
      var curDpr = Math.min(window.devicePixelRatio || 1, 1.5);
      if (curDpr !== DPR || cv.width !== Math.round(W * DPR) || cv.height !== Math.round(H * DPR)) {
        size();
      }
      var c0 = performance.now();
      if (!lastSwitch) lastSwitch = c0;
      if (autoCycle && curIdx === nextIdx && c0 - lastSwitch >= holdMs) {
        nextIdx = (curIdx + 1) % sceneIds.length;
        morphStart = c0;
        lastSwitch = c0;
        syncBgPanelUI();
      }
      var morphAlpha = 1;
      if (curIdx !== nextIdx) {
        var rawP = Math.min(1, (c0 - morphStart) / MORPH_MS);
        morphAlpha = rawP < .5 ? 4 * rawP * rawP * rawP : 1 - Math.pow(-2 * rawP + 2, 3) / 2;
        if (rawP >= 1) { curIdx = nextIdx; morphAlpha = 1; syncBgPanelUI(); }
      }

      var fromScene = sceneMap[sceneIds[curIdx]];
      var toScene = sceneMap[sceneIds[nextIdx]];
      if (!fromScene || !toScene) return;
      var fromPts = fromScene.pts, toPts = toScene.pts;
      var activeId = sceneIds[nextIdx];

      mouse.x += (mouse.tx - mouse.x) * .05; mouse.y += (mouse.ty - mouse.y) * .05;
      scrollSm += (scrollY - scrollSm) * .06;
      yaw = t * 0.00005 + scrollSm * 0.00055 + mouse.x * .45;
      var pitch = -.16 + mouse.y * .22 + Math.sin(scrollSm * 0.0007 + t * 0.00016) * .05;
      var cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
      clearCanvas();
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

      var cx = W * .5, cyy = H * .5, i, x, y, z, k;
      var pulseT = t * 0.0016;
      for (i = 0; i < N; i++) {
        var f = fromPts[i], g = toPts[i];
        var bx = f.x + (g.x - f.x) * morphAlpha;
        var by = f.y + (g.y - f.y) * morphAlpha;
        var bz = f.z + (g.z - f.z) * morphAlpha;
        if (activeId === 'neural' && g.tag === 'layer') {
          by += Math.sin(pulseT + (g.layerIdx || 0) * 1.1) * 16;
        }
        x = bx * cy - bz * sy; z = bx * sy + bz * cy;
        y = by * cp - z * sp; z = by * sp + z * cp + 1180;
        if (z < 90) { proj[i] = null; continue; }
        k = FOV / z;
        proj[i] = { x: cx + x * k, y: cyy + y * k, k: k, h: (morphAlpha > 0.5 ? g.hue : f.hue) };
      }

      var a = accentRGB, b = accent2RGB;
      if (curIdx === nextIdx) {
        drawEdgeSet(fromScene.edges, 1, a, b);
      } else {
        drawEdgeSet(fromScene.edges, 1 - morphAlpha, a, b);
        drawEdgeSet(toScene.edges, morphAlpha, a, b);
      }

      for (i = 0; i < N; i++) {
        var P = proj[i]; if (!P) continue;
        var c = P.h ? b : a, o = Math.min(.88, P.k * 1.05);
        ctx.fillStyle = 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + o.toFixed(2) + ')';
        ctx.beginPath(); ctx.arc(P.x, P.y, Math.max(1.1, P.k * 2.2), 0, 6.283); ctx.fill();
      }
    }

    var LOW_POWER = COARSE || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);
    var lastDrawT = 0;
    function startLoop() {
      if (rafId || !visible || !bgEnabled || REDUCED || LOW_POWER) return;
      function tick(t) {
        rafId = 0;
        if (!visible || !bgEnabled || REDUCED || LOW_POWER) return;
        var isMorphing = curIdx !== nextIdx;
        var minGap = isMorphing ? 0 : 32; // ~30fps when idle, full 60fps during scene morphs
        if (!document.body.classList.contains('lb-open') && (t - lastDrawT >= minGap)) {
          lastDrawT = t;
          frame(t);
        }
        rafId = requestAnimationFrame(tick);
      }
      rafId = requestAnimationFrame(tick);
    }

    bgController = {
      getState: function () {
        var sc = SCENES[nextIdx] || SCENES[0];
        return {
          activeSceneId: sc.id,
          activeLabel: sc.label,
          autoCycle: autoCycle,
          bgEnabled: bgEnabled
        };
      },
      selectScene: function (id) {
        var idx = sceneIds.indexOf(id);
        if (idx < 0) return;
        var now = performance.now();
        curIdx = nextIdx;
        nextIdx = idx;
        morphStart = now;
        lastSwitch = now;
        if (REDUCED || LOW_POWER) { curIdx = idx; frame(now); }
      },
      setAutoCycle: function (on) {
        autoCycle = !!on;
        lastSwitch = performance.now();
      },
      setEnabled: function (on) {
        bgEnabled = !!on;
        cv.style.display = bgEnabled ? '' : 'none';
        if (!bgEnabled) {
          if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
          clearCanvas();
        } else if (REDUCED || LOW_POWER) {
          frame(performance.now());
        } else {
          startLoop();
        }
      },
      applySiteDefaults: function (cfg) {
        if (!cfg || typeof cfg !== 'object') return;
        Object.keys(cfg).forEach(function (k) {
          if (k !== 'platformId') SITE_DEFAULTS[k] = cfg[k];
        });
        var fresh = getEffectivePrefs();
        holdMs = fresh.cycleSeconds * 1000;
        applyTheme(fresh.theme, false);
        this.setAutoCycle(fresh.autoCycle);
        this.setEnabled(fresh.bgEnabled);
        var idx = sceneIds.indexOf(fresh.scene);
        if (idx >= 0 && idx !== nextIdx) { curIdx = idx; nextIdx = idx; }
        if (bgEnabled && (REDUCED || LOW_POWER)) frame(performance.now());
        syncBgPanelUI();
      }
    };

    cv.style.display = bgEnabled ? '' : 'none';
    if (bgEnabled) {
      if (REDUCED || LOW_POWER) frame(0);
      else startLoop();
    }
    syncBgPanelUI();
  }

  /* ---------- cursor glow ---------- */
  function startCursor() {
    if (COARSE || REDUCED) return;
    var g = document.createElement('div'); g.className = 'cursor-glow'; document.body.appendChild(g);
    var x = 0, y = 0, tx = 0, ty = 0, on = false, raf = 0;
    function tick() {
      raf = 0;
      if (!on) return;
      x += (tx - x) * .18; y += (ty - y) * .18;
      g.style.transform = 'translate3d(' + (x - 200) + 'px,' + (y - 200) + 'px,0)';
      if (Math.abs(tx - x) > 0.5 || Math.abs(ty - y) > 0.5) raf = requestAnimationFrame(tick);
    }
    window.addEventListener('mousemove', function (e) {
      tx = e.clientX; ty = e.clientY;
      if (!on) { on = true; g.style.opacity = 1; x = tx; y = ty; }
      if (!raf) raf = requestAnimationFrame(tick);
    }, { passive: true });
    document.addEventListener('mouseleave', function () { g.style.opacity = 0; on = false; });
  }

  /* ---------- magnetic buttons + card tilt (rAF-throttled event delegation) ---------- */
  function startInteractions() {
    if (COARSE || REDUCED) return;
    var mag = null, tilt = null, fxRaf = 0, lastE = null;
    document.addEventListener('mousemove', function (e) {
      lastE = e;
      if (fxRaf) return;
      fxRaf = requestAnimationFrame(function () {
        fxRaf = 0;
        var ev = lastE;
        if (!ev || !ev.target || !ev.target.closest) return;
        var b = ev.target.closest('.btn, .swatch, .to-top');
        if (mag && mag !== b) { mag.style.transform = ''; mag = null; }
        if (b) {
          var r = b.getBoundingClientRect();
          b.style.transform = 'translate(' + ((ev.clientX - r.left - r.width / 2) * .22).toFixed(1) + 'px,' + ((ev.clientY - r.top - r.height / 2) * .3).toFixed(1) + 'px)';
          mag = b;
        }
        var overMedia = ev.target.closest('.stage, .cinema-lb');
        var c = overMedia ? null : ev.target.closest('.feature, .pub, .skill, .job');
        if (tilt && tilt !== c) { tilt.style.transform = ''; tilt = null; }
        if (c) {
          var q = c.getBoundingClientRect(), px = (ev.clientX - q.left) / q.width - .5, py = (ev.clientY - q.top) / q.height - .5;
          c.style.transform = 'perspective(1100px) rotateX(' + (-py * 1.6).toFixed(2) + 'deg) rotateY(' + (px * 2.0).toFixed(2) + 'deg) translateZ(0)';
          tilt = c;
        }
      });
    }, { passive: true });
    document.addEventListener('mouseleave', function () { if (mag) mag.style.transform = ''; if (tilt) tilt.style.transform = ''; });
  }

  /* ---------- rotating role line in the hero ---------- */
  var roleTimer = null;
  var activeRoleTick = null;
  var roleVisBound = false;

  function startRoles() {
    var el = document.querySelector('.eyebrow');
    if (!el || REDUCED) return;
    if (roleTimer) { clearTimeout(roleTimer); roleTimer = null; }
    var roles = el.textContent.split('·').map(function (s) { return s.trim(); }).filter(Boolean);
    if (roles.length < 2) return;
    el.setAttribute('aria-label', el.textContent);
    var i = 0, ch = 0, del = false;
    el.textContent = '';
    var span = document.createElement('span'), cur = document.createElement('i');
    cur.className = 'caret'; el.appendChild(span); el.appendChild(cur);
    function type() {
      roleTimer = null;
      if (document.hidden) return;
      var w = roles[i % roles.length];
      ch += del ? -1 : 1;
      span.textContent = w.slice(0, ch);
      var d = del ? 28 : 62;
      if (!del && ch === w.length) { del = true; d = 1500; }
      else if (del && ch === 0) { del = false; i++; d = 260; }
      roleTimer = setTimeout(type, d);
    }
    activeRoleTick = type;
    if (!roleVisBound) {
      roleVisBound = true;
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden && !roleTimer && activeRoleTick) roleTimer = setTimeout(activeRoleTick, 120);
      });
    }
    type();
  }

  /* ---------- contact form: direct in-page send (FormSubmit) + Gmail / mailto fallbacks ---------- */
  function startContact() {
    var form = document.getElementById('contact-form');
    if (!form) return;
    var to = form.dataset.to;
    var statusEl = document.getElementById('contact-status');
    var sendBtn = form.querySelector('[data-send="direct"]');
    var sending = false;

    function setStatus(msg, color) {
      if (!statusEl) return;
      statusEl.textContent = msg;
      statusEl.style.color = color || '';
    }
    function compose() {
      var f = new FormData(form);
      var name = (f.get('name') || '').toString().trim(), from = (f.get('email') || '').toString().trim(), msg = (f.get('message') || '').toString().trim();
      var origin = 'https://thippeswammy.github.io/';
      var pageUrl = (location.origin && location.origin.indexOf('http') === 0) ? location.href : origin;
      var subject = 'Portfolio message' + (name ? ' from ' + name : '') + ' · thippeswammy.github.io';
      var footer = '\n\n---\nSent from: ' + pageUrl + (name || from ? '\nSender: ' + [name, from].filter(Boolean).join(' · ') : '\nSender: Anonymous visitor');
      return { name: name, from: from, msg: msg, pageUrl: pageUrl, subject: subject, body: msg + footer };
    }
    function valid() {
      var emailReq = form.dataset.emailRequired === '1';
      var em = form.elements.email;
      if (emailReq && (!em.value.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em.value.trim()))) {
        em.focus(); em.classList.add('err'); setTimeout(function () { em.classList.remove('err'); }, 900);
        setStatus('Please enter a valid email address.', '#f87171');
        return false;
      }
      var m = form.elements.message;
      if (!m.value.trim()) {
        m.focus(); m.classList.add('err'); setTimeout(function () { m.classList.remove('err'); }, 900);
        setStatus('Please enter a message before sending.', '#f87171');
        return false;
      }
      return true;
    }
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (sending || !valid()) return;
      if (!navigator.onLine) {
        setStatus('You appear to be offline. Use Mail app or Copy email below.', '#f87171');
        return;
      }
      var c = compose();
      sending = true;
      var origHtml = sendBtn ? sendBtn.innerHTML : '';
      if (sendBtn) { sendBtn.disabled = true; sendBtn.textContent = 'Sending…'; }
      setStatus('Sending message to ' + to + '…', '#93c5fd');

      var payload = {
        _subject: c.subject,
        _template: 'table',
        name: c.name || 'Anonymous visitor',
        source: c.pageUrl,
        message: c.body
      };
      if (c.from) payload.email = c.from;

      var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      var abortTimer = ctrl ? setTimeout(function () { ctrl.abort(); }, 15000) : null;

      fetch('https://formsubmit.co/ajax/' + encodeURIComponent(to), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify(payload),
        signal: ctrl ? ctrl.signal : undefined
      })
        .then(function (r) {
          return r.text().then(function (txt) {
            var d = null;
            try { d = JSON.parse(txt); } catch (parseErr) {}
            if (!d) throw new Error('Service returned HTTP ' + r.status);
            return { ok: r.ok, data: d };
          });
        })
        .then(function (res) {
          if (res.ok && (res.data.success === 'true' || res.data.success === true)) {
            form.reset();
            setStatus('Message sent directly! Thanks for reaching out.', '#34d399');
            var t = document.getElementById('toast');
            if (t) { t.textContent = 'Message sent!'; t.classList.add('show'); setTimeout(function () { t.classList.remove('show'); }, 2200); }
          } else {
            throw new Error((res.data && res.data.message) || 'Send failed');
          }
        })
        .catch(function (err) {
          var reason = (err && err.name === 'AbortError') ? 'Request timed out' : ((err && err.message) || 'Network error');
          setStatus('Could not send directly (' + reason + '). Use Gmail or Mail app below.', '#f87171');
        })
        .finally(function () {
          if (abortTimer) clearTimeout(abortTimer);
          sending = false;
          if (sendBtn) { sendBtn.disabled = false; sendBtn.innerHTML = origHtml; }
        });
    });
    form.querySelector('[data-send="gmail"]').addEventListener('click', function () {
      if (!valid()) return; var c = compose();
      window.open('https://mail.google.com/mail/?view=cm&fs=1&to=' + encodeURIComponent(to) + '&su=' + encodeURIComponent(c.subject) + '&body=' + encodeURIComponent(c.body), '_blank', 'noopener,noreferrer');
    });
    form.querySelector('[data-send="mailto"]').addEventListener('click', function () {
      if (!valid()) return; var c = compose();
      var mailUrl = 'mailto:' + to + '?subject=' + encodeURIComponent(c.subject) + '&body=' + encodeURIComponent(c.body);
      try { window.open(mailUrl, '_top'); } catch (e) { window.location.href = mailUrl; }
    });
    form.querySelector('[data-send="copy"]').addEventListener('click', function () {
      var t = document.getElementById('toast');
      function say(m) { if (!t) return; t.textContent = m; t.classList.add('show'); setTimeout(function () { t.classList.remove('show'); }, 1800); }
      if (window.Portfolio && typeof window.Portfolio.copyText === 'function') {
        window.Portfolio.copyText(to).then(function (ok) { say(ok ? ('Email copied: ' + to) : to); });
      } else {
        say(to);
      }
    });
  }

  /* called by app.js / showreel.js once layout & portfolio.json are loaded */
  window.__fxApplyConfig = function (appearance) {
    if (!appearance || typeof appearance !== 'object') return;
    if (appearance.platformId) activePlatformId = String(appearance.platformId);
    Object.keys(appearance).forEach(function (k) {
      if (k !== 'platformId') SITE_DEFAULTS[k] = appearance[k];
    });
    if (bgController) bgController.applySiteDefaults(appearance);
    else applyTheme(getEffectivePrefs().theme, false);
  };
  var interactionsBound = false;
  window.__fxAfterRender = function () {
    startRoles();
    startContact();
    if (!interactionsBound) { interactionsBound = true; startInteractions(); }
  };

  buildThemePicker();
  applyTheme(getEffectivePrefs().theme, false);
  startCloud();
  startCursor();
})();
