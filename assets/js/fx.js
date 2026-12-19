/* Visual effects layer. Dependency-free, progressive: the site works without it.
   - 3D point-cloud background (a nod to SLAM / LiDAR maps), reacts to mouse and scroll
   - cursor glow, magnetic buttons, card tilt, rotating role line, accent themes, contact form */
(function () {
  'use strict';
  var REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var COARSE = window.matchMedia('(pointer: coarse)').matches;
  var root = document.documentElement;

  /* ---------- accent themes (persisted, order: amber -> rose -> emerald -> indigo) ---------- */
  var THEMES = {
    amber: ['#f59e0b', '#fb7185', '#f97316', '245,158,11', '251,113,133'],
    rose: ['#f43f5e', '#a78bfa', '#fb923c', '244,63,94', '167,139,250'],
    emerald: ['#10b981', '#22d3ee', '#84cc16', '16,185,129', '34,211,238'],
    indigo: ['#6366f1', '#06b6d4', '#a855f7', '99,102,241', '6,182,212']
  };
  var DEFAULT_THEME = 'amber';
  var THEME_STORAGE_KEY = 'portfolio_theme_v2';
  var accentRGB = [245, 158, 11], accent2RGB = [251, 113, 133];
  function hex2rgb(h) { return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]; }
  function applyTheme(name) {
    var key = THEMES[name] ? name : DEFAULT_THEME;
    var t = THEMES[key];
    root.style.setProperty('--indigo', t[0]); root.style.setProperty('--cyan', t[1]); root.style.setProperty('--purple', t[2]);
    root.style.setProperty('--accent-rgb', t[3]);
    root.style.setProperty('--accent2-rgb', t[4]);
    root.style.setProperty('--grad', 'linear-gradient(90deg,' + t[0] + ',' + t[1] + ')');
    accentRGB = hex2rgb(t[0]); accent2RGB = hex2rgb(t[1]);
    try { localStorage.setItem(THEME_STORAGE_KEY, key); } catch (e) {}
    document.querySelectorAll('.swatch').forEach(function (s) { s.setAttribute('aria-pressed', String(s.dataset.theme === key)); });
  }
  var cycleBackgroundTemplate = null;
  function buildThemePicker() {
    var box = document.createElement('div');
    box.className = 'themes'; box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Accent colour and background pattern');
    Object.keys(THEMES).forEach(function (k) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'swatch'; b.dataset.theme = k; b.title = k + ' theme'; b.setAttribute('aria-label', k + ' theme');
      b.style.background = 'linear-gradient(135deg,' + THEMES[k][0] + ',' + THEMES[k][1] + ')';
      b.addEventListener('click', function () { applyTheme(k); });
      box.appendChild(b);
    });
    if (!REDUCED) {
      var sep = document.createElement('span');
      sep.className = 'themes-sep';
      sep.setAttribute('aria-hidden', 'true');
      box.appendChild(sep);
      var bgBtn = document.createElement('button');
      bgBtn.type = 'button';
      bgBtn.className = 'bg-cycle-btn';
      bgBtn.id = 'bg-cycle-btn';
      bgBtn.textContent = '✦';
      bgBtn.title = 'Switch 3D background formation (auto-morphs)';
      bgBtn.setAttribute('aria-label', 'Switch 3D background formation');
      bgBtn.addEventListener('click', function () {
        if (typeof cycleBackgroundTemplate === 'function') cycleBackgroundTemplate();
      });
      box.appendChild(bgBtn);
    }
    document.body.appendChild(box);
  }
  var saved = DEFAULT_THEME;
  try { saved = localStorage.getItem(THEME_STORAGE_KEY) || DEFAULT_THEME; } catch (e) {}

  /* ---------- 3D point-cloud background (multi-template smooth morphing) ---------- */
  var mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  function startCloud() {
    var cv = document.getElementById('cloud');
    if (!cv || !cv.getContext) return;
    var ctx = cv.getContext('2d', { alpha: true });
    var W, H, DPR, pts = [], N, visible = true;
    var yaw = 0, scrollY = 0, scrollSm = 0;
    var FOV = 640;

    var TEMPLATE_NAMES = ['SLAM Road Corridor', 'Orbital Sensor Dome', 'Wave Elevation Grid', 'Dual-Helix Trajectory', 'Urban Voxel Lattice'];
    var templates = [];
    var curTpl = 0;
    var nextTpl = 0;
    var morphStart = 0;
    var lastSwitch = 0;
    var HOLD_MS = 14000;
    var MORPH_MS = 3200;

    function size() {
      DPR = Math.min(window.devicePixelRatio || 1, 1.5);
      W = window.innerWidth; H = window.innerHeight;
      cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
      cv.style.width = W + 'px'; cv.style.height = H + 'px';
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    }

    function buildTemplates(count) {
      var road = new Array(count);
      var sphere = new Array(count);
      var wave = new Array(count);
      var helix = new Array(count);
      var lattice = new Array(count);

      var cols = Math.max(8, Math.round(Math.sqrt(count * 1.4)));
      var rows = Math.max(6, Math.ceil(count / cols));
      var golden = Math.PI * (3 - Math.sqrt(5));
      var side = Math.max(4, Math.round(Math.cbrt(count)));

      for (var i = 0; i < count; i++) {
        // 0: SLAM Road Corridor
        var layer = Math.random();
        road[i] = {
          x: (Math.random() - .5) * 2400,
          y: layer < .55 ? 260 + (Math.random() - .5) * 60 : (Math.random() - .5) * 900,
          z: (Math.random() - .5) * 2400
        };

        // 1: Orbital Sensor Dome (Fibonacci sphere + inner core)
        var t = (i + 0.5) / count;
        var phi = Math.acos(1 - 2 * t);
        var theta = golden * i;
        var rad = (i % 5 === 0) ? 380 + Math.random() * 140 : 760 + (Math.random() - .5) * 70;
        sphere[i] = {
          x: Math.sin(phi) * Math.cos(theta) * rad,
          y: Math.cos(phi) * rad * 0.72,
          z: Math.sin(phi) * Math.sin(theta) * rad
        };

        // 2: Wave Elevation Grid (3D terrain heightmap)
        var gx = i % cols;
        var gz = Math.floor(i / cols);
        var nx = (gx / Math.max(1, cols - 1) - .5) * 2100;
        var nz = (gz / Math.max(1, rows - 1) - .5) * 2100;
        wave[i] = {
          x: nx,
          y: 120 + Math.sin(nx * 0.0045) * 180 + Math.cos(nz * 0.0045) * 140,
          z: nz
        };

        // 3: Dual-Helix Spatial Trajectory + constellation
        var strand = i % 2 === 0 ? 1 : -1;
        var ht = (i / count) * Math.PI * 5.5;
        var hRad = (i % 7 === 0) ? 880 : 480;
        helix[i] = {
          x: Math.cos(ht) * hRad * strand + (Math.random() - .5) * 60,
          y: ((i / count) - .5) * 1150,
          z: Math.sin(ht) * hRad * strand + (Math.random() - .5) * 60
        };

        // 4: Urban Voxel Lattice (structured 3D SLAM landmarks)
        var lx = i % side;
        var ly = Math.floor(i / side) % side;
        var lz = Math.floor(i / (side * side)) % side;
        var step = 280;
        var off = (side - 1) * 0.5;
        lattice[i] = {
          x: (lx - off) * step + (Math.random() - .5) * 45,
          y: (ly - off) * (step * 0.75) + (Math.random() - .5) * 45,
          z: (lz - off) * step + (Math.random() - .5) * 45
        };
      }
      return [road, sphere, wave, helix, lattice];
    }

    function updateCycleBtnTitle() {
      var btn = document.getElementById('bg-cycle-btn');
      if (btn) btn.title = 'Background: ' + TEMPLATE_NAMES[nextTpl] + ' (click to switch)';
    }

    function make() {
      N = W < 700 ? 150 : (W < 1200 ? 230 : 300);
      templates = buildTemplates(N);
      pts = [];
      var base = templates[curTpl];
      for (var i = 0; i < N; i++) {
        pts.push({
          x: base[i].x,
          y: base[i].y,
          z: base[i].z,
          s: .6 + Math.random() * 1.4,
          hue: Math.random() < .28 ? 1 : 0
        });
      }
      updateCycleBtnTitle();
    }

    cycleBackgroundTemplate = function () {
      var now = performance.now();
      curTpl = nextTpl;
      nextTpl = (nextTpl + 1) % templates.length;
      morphStart = now;
      lastSwitch = now;
      updateCycleBtnTitle();
    };

    size(); make();
    var proj = new Array(N);
    var rt;
    window.addEventListener('resize', function () {
      clearTimeout(rt);
      rt = setTimeout(function () {
        if (COARSE && Math.abs(window.innerWidth - W) < 2) return;
        size(); make(); proj = new Array(N);
      }, 150);
    });
    window.addEventListener('mousemove', function (e) { mouse.tx = e.clientX / W - .5; mouse.ty = e.clientY / H - .5; }, { passive: true });
    window.addEventListener('scroll', function () { scrollY = window.scrollY; }, { passive: true });
    document.addEventListener('visibilitychange', function () { visible = !document.hidden; if (visible && !REDUCED) loop(); });

    var slow = 0;
    function frame(t) {
      var c0 = performance.now();
      if (!lastSwitch) lastSwitch = c0;
      if (curTpl === nextTpl && c0 - lastSwitch >= HOLD_MS) {
        nextTpl = (curTpl + 1) % templates.length;
        morphStart = c0;
        lastSwitch = c0;
        updateCycleBtnTitle();
      }
      var morphAlpha = 1;
      if (curTpl !== nextTpl) {
        var rawP = Math.min(1, (c0 - morphStart) / MORPH_MS);
        morphAlpha = rawP < .5 ? 4 * rawP * rawP * rawP : 1 - Math.pow(-2 * rawP + 2, 3) / 2;
        if (rawP >= 1) { curTpl = nextTpl; morphAlpha = 1; }
      }

      var fromT = templates[curTpl];
      var toT = templates[nextTpl];
      var waveTime = t * 0.0012;
      var activeWave = (curTpl === 2 || nextTpl === 2);

      mouse.x += (mouse.tx - mouse.x) * .05; mouse.y += (mouse.ty - mouse.y) * .05;
      scrollSm += (scrollY - scrollSm) * .06;
      yaw = t * 0.000045 + scrollSm * 0.0006 + mouse.x * .5;
      var pitch = -.18 + mouse.y * .25 + Math.sin(scrollSm * 0.0008 + t * 0.00018) * .07;
      var cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
      ctx.clearRect(0, 0, W, H);
      var cx = W * .5, cyy = H * .5, i, p, x, y, z, k;
      for (i = 0; i < pts.length; i++) {
        p = pts[i];
        var f = fromT[i], g = toT[i];
        var bx = f.x + (g.x - f.x) * morphAlpha;
        var by = f.y + (g.y - f.y) * morphAlpha;
        var bz = f.z + (g.z - f.z) * morphAlpha;
        if (activeWave) {
          var wWeight = (curTpl === 2 && nextTpl === 2) ? 1 : (nextTpl === 2 ? morphAlpha : (1 - morphAlpha));
          by += Math.sin(bx * 0.004 + waveTime) * 55 * wWeight;
        }
        x = bx * cy - bz * sy; z = bx * sy + bz * cy;
        y = by * cp - z * sp; z = by * sp + z * cp + 1100;
        if (z < 80) { proj[i] = null; continue; }
        k = FOV / z;
        proj[i] = { x: cx + x * k, y: cyy + y * k, k: k, z: z, s: p.s, h: p.hue };
      }
      // links between near neighbours, batched into 4 alpha buckets = 4 stroke() calls instead of thousands
      ctx.lineWidth = 1;
      var a = accentRGB, b = accent2RGB, B4 = [[], [], [], []], LIM = pts.length;
      for (i = 0; i < LIM; i += 1) {
        var A = proj[i]; if (!A) continue;
        for (var j = i + 1; j < Math.min(i + 14, LIM); j++) {
          var B = proj[j]; if (!B) continue;
          var dx = A.x - B.x, dy = A.y - B.y, d2 = dx * dx + dy * dy;
          if (d2 < 9000) {
            var al = (1 - d2 / 9000) * Math.min(A.k, B.k) * 1.6;
            B4[Math.min(3, (al * 6) | 0)].push(A.x, A.y, B.x, B.y);
          }
        }
      }
      for (k = 0; k < 4; k++) {
        var L = B4[k]; if (!L.length) continue;
        ctx.strokeStyle = 'rgba(' + a[0] + ',' + a[1] + ',' + a[2] + ',' + (0.03 + k * 0.04).toFixed(2) + ')';
        ctx.beginPath();
        for (var m = 0; m < L.length; m += 4) { ctx.moveTo(L[m], L[m + 1]); ctx.lineTo(L[m + 2], L[m + 3]); }
        ctx.stroke();
      }
      for (i = 0; i < pts.length; i++) {
        var P = proj[i]; if (!P) continue;
        var c = P.h ? b : a, o = Math.min(.9, P.k * .9);
        ctx.fillStyle = 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + o.toFixed(2) + ')';
        ctx.beginPath(); ctx.arc(P.x, P.y, P.s * P.k * 1.8, 0, 6.283); ctx.fill();
      }
      // adaptive quality: if drawing costs >7ms for a sustained stretch, drop 25% of the points
      var cost = performance.now() - c0;
      if (cost > 7) { if (++slow > 40 && pts.length > 70) { pts.length = Math.floor(pts.length * .75); slow = 0; } } else slow = Math.max(0, slow - 1);
    }
    var LOW_POWER = COARSE || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);
    function loop() {
      if (!visible || REDUCED || LOW_POWER) return;
      requestAnimationFrame(function (t) {
        if (!document.body.classList.contains('lb-open')) frame(t);
        loop();
      });
    }
    if (REDUCED || LOW_POWER) frame(0); else loop();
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

  /* ---------- magnetic buttons + card tilt (event delegation, no per-element listeners) ---------- */
  function startInteractions() {
    if (COARSE || REDUCED) return;
    var mag = null, tilt = null;
    document.addEventListener('mousemove', function (e) {
      var b = e.target.closest && e.target.closest('.btn, .swatch, .to-top');
      if (mag && mag !== b) { mag.style.transform = ''; mag = null; }
      if (b) {
        var r = b.getBoundingClientRect();
        b.style.transform = 'translate(' + ((e.clientX - r.left - r.width / 2) * .22).toFixed(1) + 'px,' + ((e.clientY - r.top - r.height / 2) * .3).toFixed(1) + 'px)';
        mag = b;
      }
      var overMedia = e.target.closest && e.target.closest('.stage, .cinema-lb');
      var c = overMedia ? null : (e.target.closest && e.target.closest('.feature, .pub, .skill, .job'));
      if (tilt && tilt !== c) { tilt.style.transform = ''; tilt = null; }
      if (c) {
        var q = c.getBoundingClientRect(), px = (e.clientX - q.left) / q.width - .5, py = (e.clientY - q.top) / q.height - .5;
        c.style.transform = 'perspective(1100px) rotateX(' + (-py * 1.6).toFixed(2) + 'deg) rotateY(' + (px * 2.0).toFixed(2) + 'deg) translateZ(0)';
        tilt = c;
      }
    }, { passive: true });
    document.addEventListener('mouseleave', function () { if (mag) mag.style.transform = ''; if (tilt) tilt.style.transform = ''; });
  }

  /* ---------- rotating role line in the hero ---------- */
  var roleTimer = null;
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
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && !roleTimer) roleTimer = setTimeout(type, 120);
    });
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
      window.location.href = 'mailto:' + to + '?subject=' + encodeURIComponent(c.subject) + '&body=' + encodeURIComponent(c.body);
    });
    form.querySelector('[data-send="copy"]').addEventListener('click', function () {
      var t = document.getElementById('toast');
      function say(m) { if (!t) return; t.textContent = m; t.classList.add('show'); setTimeout(function () { t.classList.remove('show'); }, 1800); }
      if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(to).then(function () { say('Email copied: ' + to); }, function () { say(to); });
      else say(to);
    });
  }

  /* called by portfolio.js once content is rendered */
  var interactionsBound = false;
  window.__fxAfterRender = function () {
    startRoles();
    startContact();
    if (!interactionsBound) { interactionsBound = true; startInteractions(); }
  };

  buildThemePicker();
  applyTheme(saved);
  startCloud();
  startCursor();
})();
