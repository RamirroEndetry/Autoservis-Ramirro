/* Aurora přihlášení – polární záře nad zasněženými horami a její odraz na hladině.
   Karta se složí ze světla záře, každý stisk klávesy vyšle puls do nebe,
   chybné přihlášení rozpoutá rudou bouři a správné heslo zaplaví oblohu.
   Kreslí se jen, dokud je přihlašovací obrazovka vidět. */
const AuroraLogin = (() => {
  const gate = document.getElementById('auth-gate');
  if (!gate) return null;
  const card = gate.querySelector('.auth-card');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');

  const canvas = document.createElement('canvas');
  canvas.id = 'aurora-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  gate.prepend(canvas);
  const ctx = canvas.getContext('2d');
  gate.classList.add('aurora');

  const welcome = document.createElement('div');
  welcome.className = 'aurora-welcome';
  welcome.setAttribute('aria-hidden', 'true');
  welcome.innerHTML = '<h2>Vítejte zpět</h2><p>Obloha je dnes vaše. Otevírám garáž…</p>';
  gate.append(welcome);

  const make = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w | 0); c.height = Math.max(1, h | 0); return c; };
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const mix = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));
  const rgba = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
  const easeInOut = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

  // Deterministický šum – hory i záře vypadají při každém otevření stejně.
  let seed = 0;
  const rand = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  seed = 20261214;
  const table = Float32Array.from({ length: 1024 }, rand);
  const noise = x => { const i = Math.floor(x), f = x - i, a = table[i & 1023], b = table[(i + 1) & 1023]; return a + (b - a) * f * f * (3 - 2 * f); };
  const fbm = x => noise(x) * 0.55 + noise(x * 2.13 + 17.3) * 0.3 + noise(x * 4.37 + 41.1) * 0.15;

  // Barvy záře po vrstvách: [spodní okraj, střed, vrchol].
  const PALETTES = {
    calm:  [[[80, 255, 170], [40, 225, 205], [130, 95, 255]], [[70, 235, 215], [120, 135, 255], [225, 95, 225]], [[160, 255, 130], [60, 230, 170], [90, 130, 255]]],
    storm: [[[255, 140, 60], [255, 70, 70], [210, 40, 80]], [[255, 90, 60], [240, 50, 90], [170, 30, 90]], [[255, 180, 80], [255, 100, 60], [220, 50, 70]]],
    flood: [[[120, 255, 200], [90, 230, 255], [190, 140, 255]], [[110, 250, 230], [150, 170, 255], [245, 140, 240]], [[180, 255, 160], [110, 245, 210], [150, 180, 255]]]
  };
  const LAYERS = [
    { seed: 1.3, base: 0.80, fold: 1.4, speed: 1.0, alpha: 1.0 },
    { seed: 7.9, base: 0.58, fold: 2.1, speed: 1.3, alpha: 0.8 },
    { seed: 13.7, base: 0.92, fold: 1.1, speed: 0.8, alpha: 0.60 }
  ];

  const st = {
    running: false, raf: 0, last: 0, t: 0, started: 0,
    W: 0, H: 0, k: 1, hz: 0,
    energy: 0.9, storm: 0, stormTarget: 0, stormUntil: 0, flood: 0, floodTarget: 0, flash: 0,
    pulses: [], sparks: [], intro: [], snow: [], flooding: null, glowAt: 0
  };
  let scene, sctx, aur, actx, mask, mctx, bloom, bctx, tint, tctx, stars, mountains, mountainMask, ray;
  const sprites = new Map();

  function glow(c) {
    const key = c.map(v => v | 0).join();
    if (sprites.has(key)) return sprites.get(key);
    const s = make(64, 64), g = s.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.18, rgba(c, 0.9));
    r.addColorStop(0.45, rgba(c, 0.25));
    r.addColorStop(1, rgba(c, 0));
    g.fillStyle = r; g.fillRect(0, 0, 64, 64);
    sprites.set(key, s);
    return s;
  }

  function bakeRay() {
    ray = make(1, 128);
    const g = ray.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 128);
    gr.addColorStop(0, 'rgba(255,255,255,0)');
    gr.addColorStop(0.5, 'rgba(255,255,255,0.16)');
    gr.addColorStop(0.84, 'rgba(255,255,255,0.7)');
    gr.addColorStop(0.93, 'rgba(255,255,255,1)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 1, 128);
  }

  function bakeStars() {
    stars = make(st.W, st.hz);
    const g = stars.getContext('2d');
    seed = 4242;
    const count = Math.round(st.W * st.hz / 2600);
    for (let i = 0; i < count; i++) {
      const x = rand() * st.W, y = rand() * st.hz, a = Math.pow(rand(), 2.2), r = (0.35 + rand() * 0.9) * st.k;
      g.fillStyle = `rgba(${200 + rand() * 55 | 0},${215 + rand() * 40 | 0},255,${a * (1 - y / st.hz * 0.6)})`;
      g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    }
  }

  function ridge(n, rough) { // n musí být mocnina dvou
    const a = new Float32Array(n + 1);
    a[0] = rand() * 0.3; a[n] = rand() * 0.3;
    for (let step = n, amp = 1; step > 1; step /= 2, amp *= rough) {
      const half = step / 2;
      for (let i = half; i < n; i += step) a[i] = (a[i - half] + a[i + half]) / 2 + (rand() - 0.5) * amp;
    }
    let min = Infinity, max = -Infinity;
    for (const v of a) { min = Math.min(min, v); max = Math.max(max, v); }
    for (let i = 0; i <= n; i++) a[i] = (a[i] - min) / (max - min || 1);
    return a;
  }

  // Jedno pohoří: obrys, sněhový přechod a stínované plošky podle sklonu svahů.
  function range(n, rough, maxH, envelope, top, mid, foot, shade) {
    const { W, hz } = st, c = make(W, hz), g = c.getContext('2d'), a = ridge(n, rough);
    const ys = Array.from(a, (v, i) => hz - maxH * v * envelope(i / n) - 2 * st.k);
    g.beginPath(); g.moveTo(0, hz);
    ys.forEach((y, i) => g.lineTo(i / n * W, y));
    g.lineTo(W, hz); g.closePath();
    const gr = g.createLinearGradient(0, hz - maxH, 0, hz);
    gr.addColorStop(0, top); gr.addColorStop(0.45, mid); gr.addColorStop(1, foot);
    g.fillStyle = gr; g.fill();
    g.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < n; i++) {
      const slope = (ys[i + 1] - ys[i]) / (W / n);
      const x0 = i / n * W, x1 = (i + 1) / n * W;
      // Ploška sahá jen kus pod hřeben a vytrácí se, aby svahy nevypadaly jako čárový kód.
      const yTop = Math.min(ys[i], ys[i + 1]), reach = maxH * 0.55, fg = g.createLinearGradient(0, yTop, 0, yTop + reach);
      const col = slope > 0 ? `2,4,12,${clamp(slope * shade, 0, 0.55)}` : `235,242,255,${clamp(-slope * shade * 0.4, 0, 0.2)}`;
      fg.addColorStop(0, `rgba(${col})`); fg.addColorStop(1, `rgba(${col.replace(/,[^,]+$/, ',0')})`);
      g.fillStyle = fg;
      g.beginPath(); g.moveTo(x0, ys[i]); g.lineTo(x1, ys[i + 1]); g.lineTo(x1 + (x1 - x0) * 1.5, yTop + reach); g.lineTo(x0 + (x1 - x0) * 1.5, yTop + reach); g.closePath(); g.fill();
    }
    return c;
  }

  function bakeMountains() {
    const { W, hz } = st;
    seed = 777;
    const far = range(128, 0.6, hz * 0.46, u => 0.4 + 0.6 * Math.pow(Math.sin(Math.PI * (0.05 + 0.9 * u)), 1.5), '#cfd7ec', '#5f6987', '#141a2d', 0.9);
    const near = range(64, 0.55, hz * 0.2, u => 0.4 + 0.6 * Math.abs(Math.cos(Math.PI * u)), '#8a94b1', '#2a324c', '#0b0f1d', 1.1);
    mountains = make(W, hz);
    const g = mountains.getContext('2d');
    g.drawImage(far, 0, 0);
    g.drawImage(near, 0, 0);
    mountainMask = make(W / 4, hz / 4);
    mountainMask.getContext('2d').drawImage(mountains, 0, 0, mountainMask.width, mountainMask.height);
    tint = make(mountainMask.width, mountainMask.height); tctx = tint.getContext('2d');
  }

  function resize() {
    const k = Math.min(window.devicePixelRatio || 1, 1.5);
    const W = Math.round(innerWidth * k), H = Math.round(innerHeight * k);
    if (W === st.W && H === st.H) return;
    Object.assign(st, { W, H, k, hz: Math.round(H * 0.63) });
    canvas.width = W; canvas.height = H;
    scene = make(W, st.hz); sctx = scene.getContext('2d');
    aur = make(Math.ceil(W / 3), Math.ceil(st.hz / 3)); actx = aur.getContext('2d');
    mask = make(aur.width, aur.height); mctx = mask.getContext('2d');
    bloom = make(Math.ceil(aur.width / 4), Math.ceil(aur.height / 4)); bctx = bloom.getContext('2d');
    bakeStars(); bakeMountains();
    seed = 99;
    st.snow = Array.from({ length: 70 }, () => ({ x: rand() * W, y: rand() * H, v: 6 + rand() * 14, s: (0.6 + rand() * 1.2) * k, a: 0.15 + rand() * 0.45, p: rand() * 6 }));
  }

  function palette() {
    return PALETTES.calm.map((layer, li) => layer.map((c, ci) => mix(mix(c, PALETTES.storm[li][ci], st.storm), PALETTES.flood[li][ci], st.flood)));
  }

  function drawAurora(pal) {
    const aw = aur.width, ah = aur.height, t = st.t, flood = st.flood;
    actx.globalCompositeOperation = 'source-over';
    actx.clearRect(0, 0, aw, ah);
    LAYERS.forEach((L, li) => {
      mctx.globalCompositeOperation = 'source-over';
      mctx.clearRect(0, 0, aw, ah);
      for (let x = 0; x < aw; x++) {
        const u = x / aw;
        let inten = Math.pow(noise(u * 7 + t * 0.22 * L.speed + L.seed * 3), 1.6) * (0.35 + 0.65 * noise(u * 38 + t * 0.9 * L.speed + L.seed * 5));
        for (const p of st.pulses) { const d = (u - p.u) / 0.04; inten += Math.exp(-d * d) * (1 - p.age) * 1.3; }
        inten = inten * st.energy + flood * 0.45;
        if (inten < 0.02) continue;
        const bottom = ah * (L.base + 0.32 * (fbm(u * 1.6 * L.fold + t * 0.04 * L.speed + L.seed) - 0.5) + flood * 0.12);
        const height = ah * (0.32 + 0.5 * noise(u * 3.3 + t * 0.07 + L.seed * 9)) * (1 + flood * 1.2);
        mctx.globalAlpha = clamp(inten * L.alpha);
        mctx.drawImage(ray, x, bottom - height, 1.25, height + ah * 0.05);
      }
      mctx.globalAlpha = 1;
      mctx.globalCompositeOperation = 'source-in';
      const [b, m, top] = pal[li], g = mctx.createLinearGradient(0, 0, 0, ah);
      g.addColorStop(0, rgba(top, 0.2)); g.addColorStop(0.35, rgba(top)); g.addColorStop(0.68, rgba(m)); g.addColorStop(1, rgba(b));
      mctx.fillStyle = g; mctx.fillRect(0, 0, aw, ah);
      actx.globalCompositeOperation = 'lighter';
      actx.drawImage(mask, 0, 0);
    });
  }

  function draw() {
    const { W, H, hz, t, k } = st, pal = palette(), base = pal[0][0], cardRect = card.getBoundingClientRect();
    // Obloha, hvězdy, záře a světelné pulzy.
    sctx.globalCompositeOperation = 'source-over'; sctx.globalAlpha = 1;
    const sky = sctx.createLinearGradient(0, 0, 0, hz);
    sky.addColorStop(0, '#02030b');
    sky.addColorStop(0.55, rgba(mix([6, 10, 28], base, 0.04 + st.flood * 0.12)));
    sky.addColorStop(1, rgba(mix([10, 18, 40], base, 0.16 + st.flood * 0.3)));
    sctx.fillStyle = sky; sctx.fillRect(0, 0, W, hz);
    sctx.globalAlpha = 0.9 - st.flood * 0.5; sctx.drawImage(stars, 0, 0);
    drawAurora(pal);
    sctx.globalCompositeOperation = 'lighter';
    sctx.globalAlpha = 1; sctx.drawImage(aur, 0, 0, W, hz);
    bctx.clearRect(0, 0, bloom.width, bloom.height); bctx.drawImage(aur, 0, 0, bloom.width, bloom.height);
    sctx.globalAlpha = 0.55 + st.flood * 0.3; sctx.drawImage(bloom, 0, 0, W, hz);
    for (const p of st.pulses) {
      const head = lerp(p.y0, -hz * 0.35, 1 - Math.pow(1 - p.age, 2.2)), trail = hz * 0.3, w = W * 0.012;
      sctx.globalAlpha = (1 - p.age) * 0.8;
      sctx.drawImage(glow(base), p.x - w, head, w * 2, trail); // protažená záře = měkký paprsek
      const s = W * 0.04; sctx.globalAlpha = 1 - p.age; sctx.drawImage(glow(base), p.x - s / 2, head - s / 2, s, s);
    }
    if (st.flash > 0) {
      sctx.globalAlpha = 1;
      sctx.fillStyle = rgba(st.storm > 0.3 ? [255, 120, 140] : [200, 235, 255], st.flash * 0.22);
      sctx.fillRect(0, 0, W, hz);
    }
    // Hory, na sněhu se odráží barva záře.
    sctx.globalCompositeOperation = 'source-over'; sctx.globalAlpha = 1;
    sctx.drawImage(mountains, 0, 0);
    tctx.globalCompositeOperation = 'source-over'; tctx.clearRect(0, 0, tint.width, tint.height);
    tctx.drawImage(mountainMask, 0, 0);
    tctx.globalCompositeOperation = 'source-in';
    const tg = tctx.createLinearGradient(0, tint.height * 0.6, 0, tint.height);
    tg.addColorStop(0, rgba(pal[1][1], 0.55)); tg.addColorStop(1, rgba(base, 0));
    tctx.fillStyle = tg; tctx.fillRect(0, 0, tint.width, tint.height);
    sctx.globalCompositeOperation = 'lighter'; sctx.globalAlpha = 0.45 + st.energy * 0.12 + st.flood * 0.4;
    sctx.drawImage(tint, 0, 0, W, hz);

    // Hlavní plátno: scéna a pod ní zvlněný odraz na hladině.
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.drawImage(scene, 0, 0);
    const depth = H - hz, step = Math.max(2, Math.round(2 * k));
    ctx.fillStyle = '#03060f'; ctx.fillRect(0, hz, W, depth);
    for (let y = 0; y < depth; y += step) {
      const d = y / depth, sy = hz - step - y * 0.9;
      if (sy < 0) break;
      const amp = (1.2 + d * 13) * k;
      const dx = Math.sin(y / k * 0.11 + t * 1.7) * amp + Math.sin(y / k * 0.031 - t * 0.9) * amp * 0.6;
      ctx.drawImage(scene, 0, sy, W, step, dx - 10 * k, hz + y, W + 20 * k, step);
    }
    const water = ctx.createLinearGradient(0, hz, 0, H);
    water.addColorStop(0, 'rgba(4,8,20,0.28)'); water.addColorStop(1, 'rgba(2,4,10,0.86)');
    ctx.fillStyle = water; ctx.fillRect(0, hz, W, depth);
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 7; i++) {
      const y = hz + depth * ((i * 0.137 + t * 0.012 * (1 + i * 0.2)) % 1), x = W * noise(i * 3.1 + t * 0.05);
      ctx.globalAlpha = 0.07 * (1 - (y - hz) / depth);
      ctx.fillStyle = rgba(pal[i % 3][0]);
      ctx.fillRect(x - W * 0.25, y, W * 0.5, k);
    }
    ctx.globalAlpha = 0.5; ctx.fillStyle = rgba(base, 0.5); ctx.fillRect(0, hz, W, k);

    // Sníh, jiskry a částice, ze kterých se skládá karta.
    ctx.globalAlpha = 1;
    for (const f of st.snow) {
      ctx.fillStyle = `rgba(225,235,255,${f.a})`;
      ctx.fillRect(f.x + Math.sin(t * 0.7 + f.p) * 6 * k, f.y, f.s, f.s);
    }
    for (const s of st.sparks) {
      const a = clamp(s.life / s.max), size = s.size * (0.6 + a * 0.6);
      ctx.globalAlpha = a; ctx.drawImage(glow(s.c), s.x - size / 2, s.y - size / 2, size, size);
    }
    if (st.intro.length) {
      const elapsed = t - st.started;
      const tx = cardRect.left * k, ty = cardRect.top * k, tw = cardRect.width * k, th = cardRect.height * k;
      for (const p of st.intro) {
        const q = clamp((elapsed - p.delay) / p.dur);
        if (q <= 0 || q >= 1) continue;
        const e = easeInOut(q), x1 = tx + p.ex * tw, y1 = ty + p.ey * th;
        const x = lerp(p.x, x1, e) + Math.sin(q * Math.PI) * p.bend * W * 0.08, y = lerp(p.y, y1, e);
        const size = p.size * k;
        ctx.globalAlpha = Math.sin(q * Math.PI) * 0.9;
        ctx.drawImage(glow(pal[p.layer][1]), x - size / 2, y - size / 2, size, size);
      }
      if (elapsed > 2.2) st.intro = [];
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';

    if (t - st.glowAt > 0.12 || reduce.matches) {
      st.glowAt = t;
      const c = mix(pal[0][1], pal[1][1], 0.35);
      gate.style.setProperty('--aurora', `${c[0] | 0}, ${c[1] | 0}, ${c[2] | 0}`);
    }
  }

  function update(dt) {
    const now = performance.now();
    st.energy += (0.9 - st.energy) * Math.min(1, dt * 1.6);
    if (st.stormTarget && now > st.stormUntil) st.stormTarget = 0;
    st.storm += (st.stormTarget - st.storm) * Math.min(1, dt * (st.stormTarget ? 6 : 1.4));
    st.flood += (st.floodTarget - st.flood) * Math.min(1, dt * 1.8);
    st.flash = Math.max(0, st.flash - dt * 3.2);
    if (st.stormTarget && Math.random() < dt * 2.4) st.flash = Math.max(st.flash, 0.45 + Math.random() * 0.55);
    for (const p of st.pulses) p.age += dt / 1.1;
    st.pulses = st.pulses.filter(p => p.age < 1);
    for (const s of st.sparks) { s.life -= dt; s.x += s.vx * dt; s.y += s.vy * dt; s.vy += s.g * dt; s.vx *= 1 - dt * 0.9; }
    st.sparks = st.sparks.filter(s => s.life > 0);
    for (const f of st.snow) { f.y += f.v * st.k * dt; if (f.y > st.H) { f.y = -4; f.x = Math.random() * st.W; } }
  }

  function frame(now) {
    if (!st.running) return;
    st.raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - (st.last || now)) / 1000);
    st.last = now; st.t += dt;
    update(dt); draw();
  }

  // Ohleduplný režim: jeden statický snímek, stavy se jen přebarví.
  function still() {
    st.storm = st.stormTarget; st.flood = st.floodTarget;
    draw();
  }

  function burst(x, y, n, colors, opts = {}) {
    const k = st.k;
    for (let i = 0; i < n; i++) {
      const ang = opts.up ? -Math.PI / 2 + (Math.random() - 0.5) * (opts.spread || 1.2) : Math.random() * Math.PI * 2;
      const speed = (opts.speed || 120) * (0.4 + Math.random()) * k;
      const max = (opts.life || 1) * (0.5 + Math.random() * 0.7);
      st.sparks.push({
        x: (x + (Math.random() - 0.5) * (opts.w || 0)) * k, y: (y + (Math.random() - 0.5) * (opts.h || 0)) * k,
        vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed, g: (opts.g ?? 30) * k,
        life: max, max, size: (opts.size || 14) * (0.6 + Math.random() * 0.8) * k,
        c: colors[i % colors.length]
      });
    }
    if (st.sparks.length > 600) st.sparks.splice(0, st.sparks.length - 600);
  }

  function pulse(input) {
    if (!st.running || reduce.matches) return;
    const r = input.getBoundingClientRect(), c = card.getBoundingClientRect();
    const x = Math.min(r.right - 14, r.left + 16 + input.value.length * 8.5);
    st.pulses.push({ u: x / innerWidth, x: x * st.k, y0: c.top * st.k, age: 0 });
    if (st.pulses.length > 10) st.pulses.shift();
    st.energy = Math.min(1.7, st.energy + 0.14);
    const pal = palette();
    burst(x, r.top + r.height / 2, 5, [pal[0][0], pal[1][1]], { up: true, speed: 140, life: 0.8, g: -20, size: 12 });
  }

  function storm() {
    st.flooding = null; st.floodTarget = 0;
    gate.classList.remove('flooding', 'aurora-out');
    gate.classList.add('storm');
    st.stormTarget = 1; st.stormUntil = performance.now() + 2600; st.flash = 1;
    clearTimeout(st.stormTimer);
    st.stormTimer = setTimeout(() => { gate.classList.remove('storm'); if (reduce.matches && st.running) { st.stormTarget = 0; still(); } }, 2600);
    if (reduce.matches) { if (st.running) still(); return; }
    card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake');
    const c = card.getBoundingClientRect();
    burst(c.left + c.width / 2, c.top + c.height / 2, 70, [[255, 90, 80], [255, 150, 70], [230, 60, 140]], { w: c.width, h: c.height, speed: 220, life: 1.1, g: 120, size: 16 });
  }

  function flood() {
    clearTimeout(st.stormTimer);
    gate.classList.remove('storm');
    gate.classList.add('flooding');
    st.stormTarget = 0; st.floodTarget = 1; st.energy = 1.8;
    if (reduce.matches) { if (st.running) still(); }
    else {
      const c = card.getBoundingClientRect(), pal = palette();
      burst(c.left + c.width / 2, c.top + c.height / 2, 160, [pal[0][0], pal[1][1], pal[1][2], pal[2][0]], { w: c.width, h: c.height, up: true, spread: 2.2, speed: 200, life: 1.8, g: -40, size: 18 });
    }
    st.flooding = new Promise(resolve => setTimeout(resolve, reduce.matches ? 400 : 2300));
    return st.flooding;
  }

  // Volá se těsně před skrytím přihlášení: nechá doběhnout záplavu a obrazovku rozplyne.
  async function settle() {
    const pending = st.flooding;
    if (!pending) return;
    await pending;
    if (st.flooding !== pending) return;
    if (!gate.hidden && !reduce.matches) {
      gate.classList.add('aurora-out');
      await new Promise(resolve => setTimeout(resolve, 750));
    }
    st.flooding = null;
  }

  function start() {
    if (st.running) return;
    st.running = true;
    resize();
    card.classList.remove('formed', 'shake');
    if (reduce.matches) { still(); return; }
    st.last = 0; st.started = st.t;
    const W = st.W, H = st.H;
    st.intro = Array.from({ length: 150 }, (_, i) => {
      const side = i % 4, along = Math.random();
      return {
        x: Math.random() * W, y: H * (0.12 + Math.random() * 0.4),
        ex: side === 0 || side === 2 ? along : side === 1 ? 1 : 0,
        ey: side === 1 || side === 3 ? along : side === 2 ? 1 : 0,
        delay: Math.random() * 0.45, dur: 0.9 + Math.random() * 0.5,
        bend: (Math.random() - 0.5), size: 10 + Math.random() * 14, layer: i % 3
      };
    });
    st.raf = requestAnimationFrame(frame);
  }

  function stop() {
    st.running = false;
    cancelAnimationFrame(st.raf);
    clearTimeout(st.stormTimer);
    Object.assign(st, { flooding: null, floodTarget: 0, flood: 0, stormTarget: 0, storm: 0, pulses: [], sparks: [], intro: [] });
    gate.classList.remove('flooding', 'aurora-out', 'storm');
    card.classList.remove('shake');
  }

  bakeRay();
  card.addEventListener('animationend', e => {
    if (e.animationName === 'auroraForm') card.classList.add('formed');
    if (e.animationName === 'auroraShake') card.classList.remove('shake');
  });
  for (const id of ['login-email', 'login-password']) {
    const input = document.getElementById(id);
    if (input) input.addEventListener('input', () => pulse(input));
  }
  addEventListener('resize', () => { if (!st.running) return; resize(); if (reduce.matches) still(); });
  const sync = () => (gate.hidden ? stop() : start());
  new MutationObserver(sync).observe(gate, { attributes: true, attributeFilter: ['hidden'] });
  sync();

  return { pulse, storm, flood, settle };
})();
