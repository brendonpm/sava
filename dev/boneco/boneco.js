// Protótipo de "boneco" da Sava, no espírito do Live2D, sem arte nova:
// cada expressão do sheet.png vira uma camada (personagem sem fundo + fundo reconstruído) e, a cada quadro,
// a personagem é redesenhada por um campo de deformação (como os deformadores do Live2D):
//   cabeça inclina e vira em volta do pescoço, ombros sobem e descem com a respiração,
//   as pontas do cabelo balançam e atrasam quando a cabeça se mexe (física simples com mola).
// Os parâmetros andam com molas, então tudo chega suave e passa um pouquinho do ponto.
(async () => {
  const S = 256; // resolução de trabalho (a arte é 64x64 com pixels de 4x4)
  const $ = (id) => document.getElementById(id);
  const load = (s) => new Promise((ok, err) => { const i = new Image(); i.onload = () => ok(i); i.onerror = err; i.src = s; });
  const base = '../../assets/sprites/default/';
  const pack = await (await fetch(base + 'pack.json')).json();
  const sheet = await load(base + pack.sheet);
  const ids = Object.keys(pack.frames).filter((id) => !pack.frames[id].sheet); // só as 9 do sheet.png por enquanto

  // ---------- camadas ----------
  const TEAL = [68, 164, 165], SLATE = [67, 82, 90];
  const dist = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
  const isBg = (c) => dist(c, TEAL) < 24 || dist(c, SLATE) < 38;

  function crop(id) {
    const f = pack.frames[id];
    const c = document.createElement('canvas'); c.width = S; c.height = S;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(sheet, f.x, f.y, S, S, 0, 0, S, S);
    return x.getImageData(0, 0, S, S);
  }
  // máscara do fundo na grade da arte (64x64): preenchimento a partir das bordas
  function bgMask(img) {
    const d = img.data, m = new Uint8Array(64 * 64), st = [];
    const col = (X, Y) => { const i = ((Y * 4 + 2) * S + X * 4 + 2) * 4; return [d[i], d[i + 1], d[i + 2]]; };
    const push = (X, Y) => { if (X < 0 || Y < 0 || X > 63 || Y > 63) return; const k = Y * 64 + X; if (m[k] || !isBg(col(X, Y))) return; m[k] = 1; st.push(k); };
    for (let i = 0; i < 64; i++) { push(i, 0); push(i, 63); push(0, i); push(63, i); }
    while (st.length) { const k = st.pop(), X = k % 64, Y = (k / 64) | 0; push(X + 1, Y); push(X - 1, Y); push(X, Y + 1); push(X, Y - 1); }
    return { m, col };
  }
  const frames = {};
  for (const id of ids) {
    const img = crop(id), { m } = bgMask(img);
    const px = new Uint32Array(img.data.buffer.slice(0));
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (m[(y >> 2) * 64 + (x >> 2)]) px[y * S + x] = 0;
    frames[id] = px;
  }
  // fundo: o da expressão neutra, com o lugar da personagem preenchido pela cor de fundo mais próxima na linha
  const plate = document.createElement('canvas'); plate.width = 64; plate.height = 64;
  {
    const { m, col } = bgMask(crop('neutro'));
    const pg = plate.getContext('2d'), id = pg.createImageData(64, 64);
    for (let Y = 0; Y < 64; Y++) for (let X = 0; X < 64; X++) {
      let c = SLATE;
      for (let r = 0; r < 64; r++) {
        if (X - r >= 0 && m[Y * 64 + X - r]) { c = col(X - r, Y); break; }
        if (X + r < 64 && m[Y * 64 + X + r]) { c = col(X + r, Y); break; }
      }
      id.data.set([...c, 255], (Y * 64 + X) * 4);
    }
    pg.putImageData(id, 0, 0);
  }

  // olhos fechados e boca aberta: os mesmos retalhos que a extensão já usa
  const BLINK_SKIP = new Set(pack.blink.skip), TALK_SKIP = new Set(pack.talk.skip);
  function patch(dst, src, [rx, ry, rw, rh]) {
    for (let y = ry; y < ry + rh; y++) for (let x = rx; x < rx + rw; x++) dst[y * S + x] = src[y * S + x];
  }
  const cache = new Map();
  function source(id, blink, mouth) {
    blink = blink && !BLINK_SKIP.has(id);
    const open = mouth && !TALK_SKIP.has(id);
    const key = id + blink + open;
    if (cache.has(key)) return cache.get(key);
    let px = frames[id];
    if (blink || open) {
      px = px.slice();
      if (blink) for (const r of pack.blink.rects) patch(px, frames[pack.blink.from], r);
      if (open) patch(px, frames[id === 'empolgada' ? 'neutro' : 'empolgada'], pack.talk.rect);
    }
    cache.set(key, px);
    return px;
  }

  // ---------- parâmetros com mola ----------
  const P = {};
  const param = (name, label, min, max, k = 70, c = 11) => (P[name] = { name, label, min, max, k, c, x: 0, v: 0, target: 0, manualUntil: 0 });
  param('angleX', 'virar (X)', -1, 1);
  param('angleY', 'olhar (Y)', -1, 1);
  param('angleZ', 'inclinar (Z)', -10, 10);
  param('bodyY', 'altura', -12, 12, 120, 9);
  param('hairLag', 'cabelo', -12, 12, 30, 4); // segue a cabeça com atraso (física)
  param('breath', 'respiração', 0, 1, 1e9, 0); // controlado direto pelo tempo
  param('sway', 'balanço', 0, 4, 1e9, 0);
  P.sway.x = 1.4;

  // painel de controles
  for (const p of Object.values(P)) {
    if (p.name === 'hairLag') continue;
    const l = document.createElement('label'); l.className = 's';
    const r = document.createElement('input'); r.type = 'range'; r.min = p.min; r.max = p.max; r.step = (p.max - p.min) / 200;
    const o = document.createElement('output');
    l.append(p.label, r, o); $('params').append(l);
    r.addEventListener('input', () => { p.target = +r.value; if (p.k > 1e8) p.x = +r.value; p.manualUntil = performance.now() + 4000; });
    p.ui = { r, o };
  }

  // ---------- estado ----------
  let expr = 'neutro', prevExpr = null, fadeStart = 0;
  let blinking = false, talking = false, mouthOpen = false;
  const FADE = 180;
  function setExpr(id) {
    if (id === expr) return;
    prevExpr = expr; expr = id; fadeStart = performance.now();
    const motion = pack.frames[id].motion;
    const kick = { hop: () => (P.bodyY.v -= 260), jump: () => (P.bodyY.v -= 420), shake: () => shake(), nod: () => nod(),
      tilt: () => (P.angleZ.v += 90), tiltLeft: () => (P.angleZ.v -= 90), sink: () => (P.angleY.v += 9), shrink: () => (P.angleY.v += 6),
      pop: () => (P.bodyY.v -= 120), freeze: () => {} }[motion];
    if (kick) kick();
  }
  function nod() { [0, 260, 520].forEach((t) => setTimeout(() => (P.angleY.v += 14), t)); }
  function shake() { [0, 180, 360, 540].forEach((t, i) => setTimeout(() => (P.angleX.v += i % 2 ? -16 : 16), t)); }

  for (const id of ids) {
    const b = document.createElement('button');
    b.textContent = pack.frames[id].label;
    b.onclick = () => { setExpr(id); for (const x of $('exprs').children) x.classList.toggle('on', x === b); };
    if (id === expr) b.classList.add('on');
    $('exprs').append(b);
  }
  $('nod').onclick = nod;
  $('shake').onclick = shake;
  $('hop').onclick = () => (P.bodyY.v -= 300);
  let talkTimer;
  $('talk').onclick = () => {
    talking = !talking; $('talk').classList.toggle('on', talking);
    clearTimeout(talkTimer);
    const flap = () => { if (!talking) { mouthOpen = false; return; } mouthOpen = !mouthOpen; talkTimer = setTimeout(flap, mouthOpen ? 90 + Math.random() * 90 : 70 + Math.random() * 120); };
    flap();
  };

  // piscar
  (function scheduleBlink() {
    setTimeout(() => {
      if ($('blink').checked) {
        blinking = true;
        setTimeout(() => { blinking = false; if (Math.random() < 0.2) setTimeout(() => { blinking = true; setTimeout(() => (blinking = false), 110); }, 160); }, 120);
      }
      scheduleBlink();
    }, 2200 + Math.random() * 3500);
  })();

  // olhar: mouse ou "olhar em volta"
  let mouse = null, mouseAt = 0, lookAt = { x: 0, y: 0 }, nextLook = 0;
  addEventListener('mousemove', (e) => { mouse = { x: e.clientX, y: e.clientY }; mouseAt = performance.now(); });

  // ---------- deformação ----------
  const big = $('big'), bg = big.getContext('2d');
  const work = document.createElement('canvas'); work.width = S; work.height = S;
  const wg = work.getContext('2d');
  const outFull = wg.createImageData(S, S), out64 = wg.createImageData(64, 64);
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const PIV = [128, 232]; // pescoço

  function render(now) {
    const pixel = $('pixel').checked;
    const N = pixel ? 64 : S, step = S / N, off = pixel ? 2 : 0;
    const out = pixel ? out64 : outFull, o32 = new Uint32Array(out.data.buffer);
    const src = source(expr, blinking, mouthOpen);
    const fadeT = prevExpr ? Math.min(1, (now - fadeStart) / FADE) : 1;
    const srcB = fadeT < 1 ? source(prevExpr, blinking, mouthOpen) : null;
    if (fadeT >= 1) prevExpr = null;

    const ax = P.angleX.x, ay = P.angleY.x, az = (P.angleZ.x * Math.PI) / 180;
    const br = P.breath.x, sw = P.sway.x, t = now / 1000;
    const hx = ax * 3, hy = ay * 2 + P.bodyY.x * 0.5;
    const lag = P.hairLag.x - (hx + ax * 6); // quanto o cabelo ficou para trás

    for (let Y = 0; Y < N; Y++) {
      const y = Y * step + off;
      const wh = 1 - smooth(192, 240, y); // peso da cabeça (some no pescoço)
      const ty = -br * (1.2 + 0.8 * (1 - wh)) + P.bodyY.x * (0.5 + 0.5 * wh) * 0.6; // respiração + pulinho
      const cos = Math.cos(-az * wh), sin = Math.sin(-az * wh);
      const hairV = smooth(96, 250, y);
      const wave = Math.sin(t * 2.1 - y * 0.03);
      const bumpY = Math.max(0, 1 - ((y - 120) / 130) ** 2);
      for (let X = 0; X < N; X++) {
        const x = X * step + off;
        // desfaz, na ordem inversa: corpo, giro da cabeça, virada, cabelo
        let qx = x, qy = y - ty;
        qx -= PIV[0] + hx * wh; qy -= PIV[1] + hy * wh;
        let sx = cos * qx - sin * qy + PIV[0], sy = sin * qx + cos * qy + PIV[1];
        const bumpX = Math.max(0, 1 - ((sx - 128) / 140) ** 2);
        sx -= ax * 6 * bumpX * wh;
        sy -= ay * 5 * bumpY * wh;
        // a arte é cortada pela moldura: perto das bordas a deformação some, senão a mecha cortada estica
        const ew = smooth(0, 36, x) * smooth(S, S - 36, x) * smooth(0, 28, y);
        sx = x + (sx - x) * ew; sy = y + (sy - y) * ew;
        const side = Math.max(1 - smooth(40, 84, sx), smooth(172, 216, sx));
        sx -= (sw * wave + lag * 0.6) * side * hairV;
        const ix = Math.min(S - 1, Math.max(0, Math.round(sx))), iy = Math.min(S - 1, Math.max(0, Math.round(sy)));
        const k = iy * S + ix;
        let v = src[k];
        if (srcB) {
          const w = srcB[k];
          if (w !== v) {
            const a = fadeT, b = 1 - a;
            v = (((v & 255) * a + (w & 255) * b) & 255) | ((((v >>> 8) & 255) * a + ((w >>> 8) & 255) * b) & 255) << 8 |
              ((((v >>> 16) & 255) * a + ((w >>> 16) & 255) * b) & 255) << 16 | (((v >>> 24) * a + (w >>> 24) * b) & 255) << 24;
          }
        }
        o32[Y * N + X] = v;
      }
    }
    wg.clearRect(0, 0, S, S);
    wg.putImageData(out, 0, 0);
    bg.imageSmoothingEnabled = false;
    bg.drawImage(plate, 0, 0, S, S);
    bg.drawImage(work, 0, 0, N, N, 0, 0, S, S);
  }

  // ---------- laço ----------
  const now2 = $('now').getContext('2d'), old = $('old').getContext('2d');
  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const idle = $('idle').checked;
    // alvos
    const auto = (p, v) => { if (now > p.manualUntil) p.target = v; };
    let lx = 0, ly = 0;
    if ($('follow').checked && mouse && now - mouseAt < 2500) {
      const r = big.getBoundingClientRect();
      lx = Math.max(-1, Math.min(1, (mouse.x - (r.left + r.width / 2)) / 420));
      ly = Math.max(-1, Math.min(1, (mouse.y - (r.top + r.height * 0.45)) / 320));
    } else if (idle) {
      if (now > nextLook) { lookAt = Math.random() < 0.35 ? { x: 0, y: 0 } : { x: Math.random() * 1.4 - 0.7, y: Math.random() * 0.8 - 0.3 }; nextLook = now + 1800 + Math.random() * 3200; }
      lx = lookAt.x; ly = lookAt.y;
    }
    auto(P.angleX, lx);
    auto(P.angleY, ly + (talking ? Math.sin(now / 160) * 0.12 : 0));
    auto(P.angleZ, -lx * ly * 6 + (idle ? Math.sin(now / 2300) * 1.5 : 0));
    auto(P.bodyY, 0);
    if (now > P.breath.manualUntil) P.breath.x = idle ? (Math.sin(now / 700) + 1) / 2 : 0;
    if (now > P.sway.manualUntil) P.sway.x = idle ? 1.4 : 0;
    P.hairLag.target = P.angleX.x * 3 + P.angleX.x * 6;
    // molas
    for (const p of Object.values(P)) {
      if (p.k > 1e8) continue;
      p.v += ((p.target - p.x) * p.k - p.v * p.c) * dt;
      p.x += p.v * dt;
    }
    render(now);
    now2.imageSmoothingEnabled = false; now2.drawImage(big, 0, 0);
    // "como é hoje": o quadro parado
    old.imageSmoothingEnabled = false; old.drawImage(plate, 0, 0, S, S);
    const f = pack.frames[expr]; old.drawImage(sheet, f.x, f.y, S, S, 0, 0, S, S);
    for (const p of Object.values(P)) if (p.ui && document.activeElement !== p.ui.r) { p.ui.r.value = p.x; p.ui.o.textContent = p.x.toFixed(1); }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  window.BONECO = { P, setExpr, frames };
})();
