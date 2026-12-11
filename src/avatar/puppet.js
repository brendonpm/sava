// "Boneco" da Sava, no espírito do Live2D, sem arte nova: o quadro já montado (expressão + piscar + boca +
// overlays) é redesenhado a cada quadro por um campo de deformação, como os deformadores do Live2D:
//   a cabeça inclina e vira em volta do pescoço (o centro do rosto anda mais que o contorno, dando volume),
//   ombros e cabeça sobem e descem com a respiração, e as pontas do cabelo balançam e ficam para trás
//   quando a cabeça se mexe. Os parâmetros andam com molas: chegam suaves e passam um pouco do ponto.
(() => {
  const CA = (globalThis.ChatAvatar = globalThis.ChatAvatar || {});

  const smooth = (a, b, x) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  // saturação suave e barata (parecida com tanh): ~u perto de 0, chega em ±1 com derivada 0 em |u| = 1.5
  const soft = (u) => (u >= 1.5 ? 1 : u <= -1.5 ? -1 : u - (4 / 27) * u * u * u);

  class Puppet {
    constructor(size = 256) {
      this.S = size;
      const spring = (k, c) => ({ x: 0, v: 0, target: 0, k, c });
      this.p = {
        angleX: spring(70, 11), // virar para os lados (-1 a 1)
        angleY: spring(70, 11), // olhar para cima/baixo (-1 a 1)
        angleZ: spring(70, 11), // inclinar (graus)
        bodyY: spring(120, 9), // pulinhos (px)
        hairLag: spring(30, 4), // o cabelo segue a cabeça com atraso
      };
      this.pose = { x: 0, y: 0, z: 0, body: 0 }; // postura da expressão atual (ex.: triste = cabeça baixa)
      this.look = { x: 0, y: 0 };
      this.nextLook = 0;
      this.breath = 0;
      this.shiverUntil = 0;
    }

    /** Postura que dura enquanto a expressão durar + o "tranco" de entrada (o antigo movimento em CSS). */
    enter(motion, a = 1) {
      const p = this.p;
      this.pose = { x: 0, y: 0, z: 0, body: 0 };
      switch (motion) {
        case 'pop': p.bodyY.v -= 90; break;
        case 'hop': p.bodyY.v -= 150 + 70 * a; break;
        case 'jump': p.bodyY.v -= 220 + 110 * a; break;
        case 'nod': this.nod(); break;
        case 'shake': this.shake(a); break;
        case 'shiver': this.shiverUntil = performance.now() + 700; break;
        case 'shrink': this.pose = { x: 0, y: 0.35 + 0.1 * a, z: 0, body: 2 * a }; break;
        case 'sink': this.pose = { x: 0, y: 0.45 + 0.1 * a, z: 0, body: 2 + a }; break;
        case 'tilt': this.pose = { x: 0.15, y: 0, z: 2.5 + a, body: 0 }; p.angleZ.v += 30; break;
        case 'tiltLeft': this.pose = { x: -0.15, y: 0, z: -(2.5 + a), body: 0 }; p.angleZ.v -= 30; break;
        case 'puff': this.pose = { x: 0, y: -0.3, z: 0, body: -1 - a }; p.bodyY.v -= 80; break;
      }
    }

    nod() { [0, 260, 520].forEach((t) => setTimeout(() => (this.p.angleY.v += 11), t)); }
    shake(a = 1) { [0, 170, 340, 510].forEach((t, i) => setTimeout(() => (this.p.angleX.v += (i % 2 ? -1 : 1) * (9 + 3 * a)), t)); }
    nudge() { this.p.bodyY.v -= 70; }

    /**
     * Avança a física. s: { mouse: {x, y} | null (-1 a 1, relativo à personagem), idle, talking, thinking, sleeping }
     */
    update(dt, now, s) {
      const p = this.p;
      let lx, ly;
      if (s.sleeping) { lx = 0; ly = 0.75; }
      else if (s.thinking) { lx = 0.45; ly = -0.55; }
      else if (s.mouse) { lx = s.mouse.x; ly = s.mouse.y; }
      else {
        // olhar em volta de vez em quando
        if (now > this.nextLook) {
          this.look = Math.random() < 0.4 ? { x: 0, y: 0 } : { x: Math.random() * 1.2 - 0.6, y: Math.random() * 0.7 - 0.3 };
          this.nextLook = now + 1800 + Math.random() * 3500;
        }
        lx = this.look.x; ly = this.look.y;
      }
      const pose = this.pose;
      p.angleX.target = clamp(lx + pose.x, -1, 1);
      p.angleY.target = clamp(ly + pose.y + (s.talking ? Math.sin(now / 160) * 0.12 : 0), -1, 1);
      p.angleZ.target = clamp(-lx * ly * 3.5 + pose.z + (s.sleeping ? 4 : Math.sin(now / 2300) * 1.2), -6, 6);
      p.bodyY.target = pose.body;
      p.hairLag.target = p.angleX.x * 9;
      if (now < this.shiverUntil) p.angleX.x += (Math.random() - 0.5) * 0.06;
      for (const k in p) {
        const q = p[k];
        q.v += ((q.target - q.x) * q.k - q.v * q.c) * dt;
        q.x += q.v * dt;
      }
      // respiração: mais lenta dormindo, um pouco mais rápida falando
      const period = s.sleeping ? 1300 : s.talking ? 520 : 700;
      this.breath = (Math.sin(now / period) + 1) / 2;
      this.now = now;
    }

    /** Deforma `src` (ImageData do quadro montado) em `dst` (ImageData do mesmo tamanho). */
    warp(src, dst) {
      const S = this.S, p = this.p;
      const s32 = new Uint32Array(src.data.buffer), o32 = new Uint32Array(dst.data.buffer);
      const ax = p.angleX.x, ay = p.angleY.x, az = (p.angleZ.x * Math.PI) / 180;
      const body = p.bodyY.x, br = this.breath, t = this.now / 1000;
      const hx = ax * 3, hy = ay * 2 + body * 0.5;
      const lag = p.hairLag.x - ax * 9; // quanto o cabelo ficou para trás
      const PX = S / 2, PY = S * 0.906; // pescoço
      const k = S / 256;
      // A moldura é uma janela: a arte inteira anda atrás dela (nada fica pregado na borda). Para isso a vista
      // mostra a arte com um leve zoom, sobrando uma margem M de arte escondida em volta. Perto da borda o
      // deslocamento é limitado com suavidade (L cresce devagar para dentro), então nunca se lê fora da arte
      // e não aparece a faixa esticada de quando as bordas ficavam presas.
      const M = 12 * k, Z = S / (S - 2 * M), C = (S - 1) / 2;
      for (let Y = 0; Y < S; Y++) {
        const y = C + (Y - C) / Z;
        const wh = 1 - smooth(192 * k, 240 * k, y); // peso da cabeça (some no pescoço)
        const ty = -br * (1.2 + 0.8 * (1 - wh)) * k + body * (0.5 + 0.5 * wh) * 0.6;
        const cos = Math.cos(-az * wh), sin = Math.sin(-az * wh);
        const hairV = smooth(96 * k, 250 * k, y);
        const wave = Math.sin(t * 2.1 - y * 0.03 / k) * 1.4 * k;
        const bumpY = Math.max(0, 1 - ((y - 120 * k) / (130 * k)) ** 2);
        const dy = Math.min(Y, S - 1 - Y);
        for (let X = 0; X < S; X++) {
          const x = C + (X - C) / Z;
          // desfaz, na ordem inversa: corpo, giro da cabeça, virada, cabelo
          const qx = x - PX - hx * wh * k, qy = y - ty - PY - hy * wh * k;
          let sx = cos * qx - sin * qy + PX, sy = sin * qx + cos * qy + PY;
          sx -= ax * 6 * k * Math.max(0, 1 - ((sx - PX) / (140 * k)) ** 2) * wh;
          sy -= ay * 5 * k * bumpY * wh;
          const side = Math.max(1 - smooth(40 * k, 84 * k, sx), smooth(172 * k, 216 * k, sx));
          sx -= (wave + lag * 0.6 * k) * side * hairV;
          // limite suave do deslocamento: M na borda, crescendo devagar para dentro
          const L = M + 0.45 * Math.min(X, S - 1 - X, dy);
          sx = x + L * soft((sx - x) / L);
          sy = y + L * soft((sy - y) / L);
          const ix = sx < 0 ? 0 : sx > S - 1 ? S - 1 : (sx + 0.5) | 0;
          const iy = sy < 0 ? 0 : sy > S - 1 ? S - 1 : (sy + 0.5) | 0;
          o32[Y * S + X] = s32[iy * S + ix];
        }
      }
    }
  }

  CA.Puppet = Puppet;
})();
