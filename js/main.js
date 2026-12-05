(() => {
  const cv = document.getElementById('c');
  const ctx = cv.getContext('2d');
  const gv = document.getElementById('glow'), gctx = gv.getContext('2d');   // bagliore: copia piccola e sfocata
  const GS = 5;
  const msg = document.getElementById('msg');
  const subEl = document.getElementById('sub');

  const params = new URLSearchParams(location.search);
  const DBG = params.has('dbg');
  const FREEZE = params.has('t') ? parseFloat(params.get('t')) : null;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  const FONT = 'ui-monospace, "DejaVu Sans Mono", Menlo, Consolas, monospace';
  let W, H, dpr, cw, ch, fs, cx, cy, U, cols, rows;
  let rotAng = 0, pitch = 0;                    // rotazione e inclinazione della rosa (auto o col dito)
  let ZB, PID, V, UU, SS, TC, TR;                       // z-buffer e attributi per cella

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = innerWidth; H = innerHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    gv.width = Math.ceil(W / GS); gv.height = Math.ceil(H / GS);
    U = Math.min(W * 0.36, H * 0.235);            // raggio della rosa in pixel
    cw = Math.max(3.4, (U * 2) / 100);           // la rosa è larga ~100 caratteri
    ch = cw * 1.8; fs = cw / 0.6;
    cx = W / 2; cy = H * (H > W ? 0.37 : 0.31);   // su telefono (verticale) più in basso
    cols = Math.ceil(W / cw); rows = Math.ceil(H / ch);
    const n = cols * rows;
    ZB = new Float32Array(n); PID = new Int16Array(n); V = new Float32Array(n);
    UU = new Float32Array(n); SS = new Float32Array(n);
    TC = new Int16Array(n); TR = new Int16Array(n);        // coordinate di superficie per il testo
    atlas = new Map(); gW = Math.ceil((cw + 2) * dpr); gH = Math.ceil((ch + 2) * dpr);
  }
  /* cache dei caratteri già disegnati (molto più veloce di fillText per ogni cella) */
  let atlas = new Map(), gW = 0, gH = 0;
  function glyph(chr, hue, sat, light) {
    const key = chr + '|' + hue + '|' + sat + '|' + light;
    let g = atlas.get(key);
    if (!g) {
      g = document.createElement('canvas'); g.width = gW; g.height = gH;
      const x = g.getContext('2d');
      x.font = `bold ${fs * dpr}px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillStyle = `hsl(${hue},${sat}%,${light}%)`;
      x.fillText(chr, gW / 2, gH / 2);
      atlas.set(key, g);
    }
    return g;
  }
  addEventListener('resize', resize);
  resize();

  /* ───── utilità ───── */
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const ease = x => { x = clamp(x); return x * x * (3 - 2 * x); };
  const lerp = (a, b, t) => a + (b - a) * t;
  const hash = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };

  /* ───── timeline (10 s, come il video) ───── */
  function timeline(t) {
    let scale = 0, b = 0, intro = 0, typed = 0, showMsg = false;
    const loop = CONFIG.loop;
    const SHIFT = 1.6;                                     // tempo extra per leggere la scritta iniziale
    const Traw = loop ? t % (10 + SHIFT) : t;
    typed = clamp(Math.floor(Traw / 0.09) + 1, 0, CONFIG.intro.length);
    const T = Traw - SHIFT;                                // da qui la timeline originale
    if (T < 1.0)       { intro = 1; }
    else if (T < 1.5)  { intro = 1 - ease((T - 1.0) / 0.5); scale = 0.02 + 0.43 * ease((T - 1.0) / 1.8); }
    else if (T < 2.8)  { scale = 0.02 + 0.43 * ease((T - 1.0) / 1.8); }
    else if (T < 3.3)  { scale = 0.45 + 0.01 * Math.sin((T - 2.8) * 12); }
    else if (T < 6.4)  { const k = (T - 3.3) / 3.1; b = k; scale = 0.45 + 0.55 * ease(k); }
    else if (!loop || T < 8.0) { b = 1; scale = 1 + 0.01 * Math.sin(T * 1.6); showMsg = T > 5.4; }
    else if (T < 9.1)  { const k = ease((T - 8.0) / 1.1); b = 1 - k; scale = 1 - 0.55 * k; }
    else if (T < 9.6)  { scale = 0.45 * (1 - ease((T - 9.1) / 0.5)); }
    else               { intro = 1; typed = CONFIG.intro.length; }
    return { scale, b, intro, typed, showMsg, T };
  }

  /* ───── la rosa: petali singoli disposti a spirale (angolo aureo) ───── */
  const P = 14, GOLD = 2.399963;
  const petals = Array.from({ length: P }, (_, i) => {
    const s = i / (P - 1);                                   // 0 = petalo più interno, 1 = più esterno
    return {
      i, s,
      phi: i * GOLD,
      L:  0.50 + 0.50 * s,                                   // lunghezza
      Wd: 0.55 + 0.45 * s,                                   // semi-larghezza
      r0: 0.05 + 0.10 * s,                                   // distanza dall'asse alla base
      z0: 0.30 * (1 - s),                                    // i petali interni partono più in alto
      aC: 0.16 + 0.55 * s,  cC: -0.55 - 1.30 * s,            // chiuso: leggero spanciamento + ripiegamento verso l'interno
      aO: 0.25 + 0.85 * Math.pow(s, 1.1), cO: 0.18 + 0.40 * s,// aperto: svasato, con punta rivolta in fuori
    };
  });

  const MAXN = 220;
  const GX = new Float32Array((MAXN + 1) * (MAXN + 1));
  const GY = new Float32Array((MAXN + 1) * (MAXN + 1));
  const GZ = new Float32Array((MAXN + 1) * (MAXN + 1));
  const RHO = new Float32Array(MAXN + 1), ZZ = new Float32Array(MAXN + 1);
  const LX = -0.55, LY = -0.45, LZ = 0.70;                  // luce da alto-sinistra-davanti
  const LN = Math.hypot(LX, LY, LZ);

  function renderField(time, s, b) {
    ZB.fill(-1e9); PID.fill(-1);
    const Up = U * s;
    const e = clamp(lerp(0.40, 0.88, Math.pow(b, 1.6)) + pitch, 0.12, 1.40);                     // camera: di lato sul bocciolo, dall'alto sul fiore
    const ce = Math.cos(e), se = Math.sin(e);
    const zc = lerp(0.45, 0.14, Math.pow(b, 1.3));                    // per tenere il centro a schermo
    const rot = rotAng;
    let minC = 1e9, maxC = -1e9, minR = 1e9, maxR = -1e9;

    for (let pi = 0; pi < P; pi++) {
      const pt = petals[pi];
      const p = Math.pow(ease((b - (1 - pt.s) * 0.40) / 0.60), 1.4);        // i petali esterni si aprono per primi
      const alpha = lerp(pt.aC, pt.aO, p), curl = lerp(pt.cC, pt.cO, p);
      const nu = clamp(Math.ceil(pt.L * Up / (cw * 0.62)), 5, MAXN);
      const wc = pt.Wd * lerp(0.62, 1, p);                      // chiusi: più stretti, così si vede la spirale
      const nv = clamp(Math.ceil(2 * wc * Up / (cw * 0.62)), 5, MAXN);
      // profilo del petalo (raggio, altezza) lungo la lunghezza
      let rho = pt.r0, z = pt.z0, du = pt.L / nu;
      RHO[0] = rho; ZZ[0] = z;
      for (let iu = 1; iu <= nu; iu++) {
        const u = (iu - 0.5) / nu;
        const th = alpha + curl * Math.pow(u, 1.25);
        rho += Math.sin(th) * du; z += Math.cos(th) * du;
        RHO[iu] = rho; ZZ[iu] = z;
      }
      const stride = nv + 1;
      for (let iu = 0; iu <= nu; iu++) {
        const u = iu / nu;
        const q = 2 * Math.pow(u, 0.8) - 1;
        const f = Math.pow(Math.max(0, 1 - q * q), 0.5);      // sagoma arrotondata: stretta alla base, punta tonda
        const w = wc * (0.18 + 0.82 * f);
        const r = Math.max(RHO[iu], 0.02);
        for (let iv = 0; iv <= nv; iv++) {
          const v = -1 + 2 * iv / nv;
          const az = pt.phi + rot + v * w / Math.max(r, 0.12);   // il petalo avvolge l'asse
          const ruf = (p > 0.02 && u > 0.5) ? 0.05 * pt.s * p * u * u * Math.sin(6 * v + pt.i * 1.3) : 0;  // bordo ondulato
          const rr = r + 0.10 * pt.Wd * v * v * u * (0.3 + p);   // bordi leggermente rialzati (petalo a coppa)
          const k = iu * stride + iv;
          GX[k] = rr * Math.cos(az); GY[k] = rr * Math.sin(az); GZ[k] = ZZ[iu] + ruf;
        }
      }
      // normali, luce e proiezione
      for (let iu = 0; iu <= nu; iu++) {
        const ua = iu < nu ? iu : iu - 1, ub = ua + 1, u = iu / nu;
        for (let iv = 0; iv <= nv; iv++) {
          const va = iv < nv ? iv : iv - 1, vb = va + 1, k = iu * stride + iv;
          const k00 = ua * stride + va, k10 = ub * stride + va, k01 = ua * stride + vb;
          const ax = GX[k10] - GX[k00], ay = GY[k10] - GY[k00], az2 = GZ[k10] - GZ[k00];
          const bx = GX[k01] - GX[k00], by = GY[k01] - GY[k00], bz = GZ[k01] - GZ[k00];
          let nx = ay * bz - az2 * by, ny = az2 * bx - ax * bz, nz = ax * by - ay * bx;
          const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= nl; ny /= nl; nz /= nl;
          const X = GX[k], Y = GY[k], Z = GZ[k];
          const d = -Y * ce + Z * se;                          // profondità verso la camera
          if (nx * 0 + ny * (-ce) + nz * se < 0) { nx = -nx; ny = -ny; nz = -nz; }
          const col = Math.floor((cx + X * Up) / cw);
          const row = Math.floor((cy - (Z * ce + Y * se - zc) * Up) / ch);
          if (col < 1 || col >= cols - 1 || row < 1 || row >= rows - 1) continue;
          const idx = row * cols + col;
          if (d <= ZB[idx]) continue;
          const dif = Math.max(0, (nx * LX + ny * LY + nz * LZ) / LN);
          let v = 0.20 + 0.80 * Math.sqrt(dif);
          v *= 0.40 + 0.60 * ease(u / 0.5);                    // base del petalo in ombra
          v *= lerp(0.72, 1, Math.sqrt(pt.s));                  // il cuore è più scuro
          if (u > 0.86) v += 0.18 * ease((u - 0.86) / 0.1);     // bordo del petalo illuminato
          ZB[idx] = d; PID[idx] = pi; V[idx] = clamp(v); UU[idx] = u; SS[idx] = pt.s;
          TC[idx] = (iv * 0.62) | 0; TR[idx] = (iu * 0.34) | 0;
          if (col < minC) minC = col; if (col > maxC) maxC = col;
          if (row < minR) minR = row; if (row > maxR) maxR = row;
        }
      }
    }

    /* ───── stelo e foglie ───── */
    const STEM_LEN = 2.9;
    const stemX = z => 0.10 * Math.sin(-z * 1.6);             // leggera curva
    const cr = Math.cos(rot), sr = Math.sin(rot);
    function plotGrid(nu, nv, pid, shade) {
      const stride = nv + 1;
      for (let k = 0, n = (nu + 1) * stride; k < n; k++) {     // stelo e foglie ruotano insieme al fiore
        const x0 = GX[k], y0 = GY[k];
        GX[k] = x0 * cr - y0 * sr; GY[k] = x0 * sr + y0 * cr;
      }
      for (let iu = 0; iu <= nu; iu++) {
        const ua = iu < nu ? iu : iu - 1, ub = ua + 1, u = iu / nu;
        for (let iv = 0; iv <= nv; iv++) {
          const va = iv < nv ? iv : iv - 1, vb = va + 1, k = iu * stride + iv;
          const k00 = ua * stride + va, k10 = ub * stride + va, k01 = ua * stride + vb;
          const ax = GX[k10] - GX[k00], ay = GY[k10] - GY[k00], az2 = GZ[k10] - GZ[k00];
          const bx = GX[k01] - GX[k00], by = GY[k01] - GY[k00], bz = GZ[k01] - GZ[k00];
          let nx = ay * bz - az2 * by, ny = az2 * bx - ax * bz, nz = ax * by - ay * bx;
          const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= nl; ny /= nl; nz /= nl;
          const X = GX[k], Y = GY[k], Z = GZ[k];
          const d = -Y * ce + Z * se;
          if (ny * (-ce) + nz * se < 0) { nx = -nx; ny = -ny; nz = -nz; }
          const col = Math.floor((cx + X * Up) / cw);
          const row = Math.floor((cy - (Z * ce + Y * se - zc) * Up) / ch);
          if (col < 1 || col >= cols - 1 || row < 1 || row >= rows - 1) continue;
          const idx = row * cols + col;
          if (d <= ZB[idx]) continue;
          const dif = Math.max(0, (nx * LX + ny * LY + nz * LZ) / LN);
          ZB[idx] = d; PID[idx] = pid; V[idx] = clamp(shade(u, iv / nv, dif)); UU[idx] = u; SS[idx] = 2;
          TC[idx] = (iv * 0.62) | 0; TR[idx] = (iu * 0.34) | 0;
          if (col < minC) minC = col; if (col > maxC) maxC = col;
          if (row < minR) minR = row; if (row > maxR) maxR = row;
        }
      }
    }
    {   // stelo: tubo con rigonfiamento (calice) sotto il fiore
      const nu = clamp(Math.ceil(STEM_LEN * Up / (cw * 0.62)), 6, MAXN), nv = 20, stride = nv + 1;
      for (let iu = 0; iu <= nu; iu++) {
        const u = iu / nu, z = 0.05 - (STEM_LEN + 0.05) * u, zd = Math.max(0, -z);
        const r = 0.085 + 0.11 * Math.exp(-zd * 9);
        for (let iv = 0; iv <= nv; iv++) {
          const a = 2 * Math.PI * iv / nv, k = iu * stride + iv;
          GX[k] = stemX(z) + r * Math.cos(a); GY[k] = r * Math.sin(a); GZ[k] = z;
        }
      }
      plotGrid(nu, nv, P, (u, vp, dif) => 0.18 + 0.82 * dif);
    }
    const LPX = new Float32Array(MAXN + 1), LPY = new Float32Array(MAXN + 1), LPZ = new Float32Array(MAXN + 1);
    function leaf(zr, phi, len, wid, tilt0, droop, pid) {
      const nu = clamp(Math.ceil(len * Up / (cw * 0.62)), 6, MAXN);
      const nv = clamp(Math.ceil(2 * wid * Up / (cw * 0.62)), 6, MAXN), stride = nv + 1;
      let px = stemX(zr), py = 0, pz = zr; const ds = len / nu;
      LPX[0] = px; LPY[0] = py; LPZ[0] = pz;
      for (let iu = 1; iu <= nu; iu++) {
        const t = tilt0 - droop * Math.pow((iu - 0.5) / nu, 1.1);
        px += Math.cos(phi) * Math.cos(t) * ds; py += Math.sin(phi) * Math.cos(t) * ds; pz += Math.sin(t) * ds;
        LPX[iu] = px; LPY[iu] = py; LPZ[iu] = pz;
      }
      for (let iu = 0; iu <= nu; iu++) {
        const a = iu / nu, w = wid * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(a, 0.7))), 0.85);
        for (let iv = 0; iv <= nv; iv++) {
          const v = -1 + 2 * iv / nv, lat = v * w, k = iu * stride + iv;
          GX[k] = LPX[iu] - Math.sin(phi) * lat; GY[k] = LPY[iu] + Math.cos(phi) * lat;
          GZ[k] = LPZ[iu] - 0.55 * Math.abs(v) * w;                 // foglia piegata lungo la nervatura
        }
      }
      plotGrid(nu, nv, pid, (u, vp, dif) => (Math.abs(vp - 0.5) < 0.035 ? 0.2 : 0) + 0.16 + 0.84 * dif);
    }
    leaf(-0.95, -0.35, 1.00, 0.29, 0.55, 1.05, P + 1);
    leaf(-1.60, -0.35 + Math.PI, 1.00, 0.29, 0.55, 1.05, P + 2);   // opposta alla prima: si muovono in simmetria

    return { c0: Math.max(1, minC), c1: Math.min(cols - 2, maxC), r0: Math.max(1, minR), r1: Math.min(rows - 2, maxR) };
  }

  const ramp1 = '.:-', ramp3 = 'XX%xX';
  const AO = [[-3, 0], [3, 0], [0, -2], [0, 2], [-2, -1], [2, -1], [-2, 1], [2, 1]];
  const NB = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];

  function draw(time, st) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

    if (st.intro > 0.01) {
      ctx.font = `bold ${Math.max(14, fs * 2)}px ${FONT}`;
      ctx.fillStyle = `rgba(255,205,215,${st.intro})`;
      const blink = Math.floor(time * 2.5) % 2 === 0 || st.typed < CONFIG.intro.length;
      ctx.fillText(CONFIG.intro.slice(0, st.typed) + (blink ? '_' : ' '), cx, cy);
    }
    if (st.scale < 0.015) return;

    const bb = renderField(time, st.scale, st.b);
    const ph = CONFIG.phrase, pl = ph.length;
    ctx.font = `bold ${fs}px ${FONT}`;
    if (DBG) {                                                  // vista di debug: celle piene
      for (let r = bb.r0; r <= bb.r1; r++) for (let c = bb.c0; c <= bb.c1; c++) {
        const i = r * cols + c; if (PID[i] < 0) continue;
        ctx.fillStyle = `hsl(${(PID[i] * 47) % 360},60%,${15 + 60 * V[i]}%)`;
        ctx.fillRect(c * cw, r * ch, cw + 0.5, ch + 0.5);
      }
      return;
    }
    for (let r = bb.r0; r <= bb.r1; r++) {
      for (let c = bb.c0; c <= bb.c1; c++) {
        const i = r * cols + c;
        if (PID[i] < 0) continue;
        const tc = TC[i] + PID[i] * 5, tr = TR[i] + PID[i] * 3;       // il testo segue il petalo mentre ruota
        const h = hash(tc, tr);
        let chr, light, sat, hue = 332;

        // bordo: cella adiacente vuota, oppure appartenente a un petalo più lontano
        let ex = 0, ey = 0, hit = 0, sil = 0;
        for (let n = 0; n < 8; n++) {
          const j = i + NB[n][1] * cols + NB[n][0];
          if (PID[j] < 0) { ex += NB[n][0]; ey += NB[n][1] * 1.8; hit++; sil = 1; }
          else if (PID[j] !== PID[i] && ZB[i] - ZB[j] > 0.035) { ex += NB[n][0]; ey += NB[n][1] * 1.8; hit++; }
        }
        if (hit > 0 && (hit >= 2 || sil || (ZB[i] - ZB[i + (ex > 0 ? 1 : -1)] > 0.09))) {
          const ax = Math.abs(ex), ay = Math.abs(ey);
          if (ay > ax * 2.2) chr = ey > 0 ? '_' : '-';
          else if (ax > ay * 2.2) chr = '|';
          else chr = ex * ey < 0 ? '/' : '\\';
          light = sil ? 68 : 60 + 10 * V[i]; sat = 92; hue = 356;
          if (PID[i] >= P) { hue = 126; sat = 62; light = sil ? 52 : 46 + 10 * V[i]; }   // stelo e foglie: verde   // contorni rosso vivo, più chiari della superficie
        } else {
          // occlusione ambientale: più scuro dove petali più vicini incombono
          let occ = 0;
          if (c > 3 && c < cols - 4 && r > 2 && r < rows - 3) {
            for (let n = 0; n < 8; n++) {
              const j = i + AO[n][1] * cols + AO[n][0];
              if (PID[j] >= 0) occ += clamp((ZB[j] - ZB[i]) / 0.10);
            }
          }
          const v0 = clamp(V[i] * (1 - 0.85 * occ / 4), 0.16, 1);
          const v = clamp((v0 - 0.4) * 1.55 + 0.5, 0.12, 1);   // curva a S: luci più luminose, ombre più profonde   // minimo: le fessure restano rosa scuro, mai vuote
          if (v < 0.15)      chr = h < 0.55 ? ' ' : '.';
          else if (v < 0.30) chr = ramp1[Math.floor(h * 3)];
          else if (v < 0.55) chr = h < 0.3 ? 'o' : (h < 0.45 ? '-' : ph[(tc + tr * 5) % pl]);
          else if (v < 0.78) chr = h < 0.2 ? 'x' : ph[(tc + tr * 5) % pl];
          else               chr = ramp3[Math.floor(h * 5)];
          if (chr === ' ') continue;
          const tone = (PID[i] % 2 ? 6 : -5) + (PID[i] * 7 % 5 - 2);                         // ogni petalo ha un tono leggermente diverso dai vicini
          light = clamp(6 + 56 * v + (UU[i] > 0.82 ? 16 * clamp((UU[i] - 0.82) / 0.1) : 0) + tone, 6, 74);   // rosso intenso, bordo del petalo più chiaro
          sat = lerp(45 + 35 * ((r - bb.r0) / Math.max(1, bb.r1 - bb.r0)), 90, st.b);   // bocciolo: grigio in alto, rosa in basso → rosa pieno
          hue = 357 - 4 * SS[i] + (PID[i] % 3);
          if (PID[i] >= P) { hue = 126 + (PID[i] % 2) * 6; sat = 60; light = clamp(8 + 50 * v, 8, 58); }   // stelo e foglie
        }
        const g = glyph(chr, Math.round(hue / 2) * 2, Math.round(sat / 6) * 6, Math.round(light / 3) * 3);
        ctx.drawImage(g, c * cw - 1, r * ch - 1, gW / dpr, gH / dpr);
      }
    }
  }

  /* ───── conto alla rovescia opzionale ───── */
  const unlockTs = CONFIG.unlockAt ? new Date(CONFIG.unlockAt).getTime() : null;
  let locked = unlockTs && Date.now() < unlockTs;
  function countdown() {
    const d = unlockTs - Date.now();
    const s = Math.floor(d / 1000);
    const dd = Math.floor(s / 86400), hh = Math.floor(s % 86400 / 3600), mm = Math.floor(s % 3600 / 60), ss = s % 60;
    return `${dd}g ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  }

  /* ───── loop ───── */
  let t0 = performance.now();
  let last = 0, lastUpd = performance.now();

  /* ───── interazione: trascina per far girare / inclinare la rosa ───── */
  const IDLE_MS = 18000;                  // dopo 18 s senza tocchi riparte la rotazione automatica
  const AUTO_SPEED = reduced ? 0 : 0.14;  // rad/s
  let dragging = false, lastX = 0, lastY = 0, lastMove = 0, vel = 0, lastTouch = -1e9, autoGain = 1;
  if (FREEZE != null) { rotAng = FREEZE * 0.14; autoGain = 0; }
  else if (reduced) rotAng = 6.5 * 0.14;
  cv.style.touchAction = 'none'; document.body.style.touchAction = 'none';
  addEventListener('pointerdown', e => {
    dragging = true; lastX = e.clientX; lastY = e.clientY; lastMove = performance.now();
    lastTouch = lastMove; autoGain = 0; vel = 0;
    try { e.target.setPointerCapture(e.pointerId); } catch (_) {}
  });
  addEventListener('pointermove', e => {
    if (!dragging) return;
    const now = performance.now(), dx = e.clientX - lastX, dy = e.clientY - lastY;
    rotAng += dx * 0.011;                                   // ~1 giro ogni 570 px
    pitch = clamp(pitch + dy * 0.006, -0.45, 0.40);
    const dtm = Math.max(0.008, (now - lastMove) / 1000);
    vel = vel * 0.6 + (dx * 0.011 / dtm) * 0.4;             // per l'inerzia al rilascio
    lastX = e.clientX; lastY = e.clientY; lastMove = now; lastTouch = now;
  });
  const endDrag = () => { if (!dragging) return; dragging = false; lastTouch = performance.now(); vel = clamp(vel, -4, 4); if (performance.now() - lastMove > 90) vel = 0; };
  addEventListener('pointerup', endDrag);
  addEventListener('pointercancel', endDrag);
  addEventListener('dblclick', () => { if (!locked && FREEZE == null) { t0 = performance.now(); } });   // doppio tocco: rivedi l'animazione

  window.__state = () => ({ rotAng, pitch, autoGain, dragging });   // solo per i test
  function updateRotation(now) {
    const dt = Math.min(0.1, (now - lastUpd) / 1000); lastUpd = now;
    if (FREEZE != null || dragging) return;
    if (Math.abs(vel) > 0.01) { rotAng += vel * dt; vel *= Math.exp(-dt * 4.5); } else vel = 0;   // inerzia
    if (now - lastTouch > IDLE_MS) {                                                                 // inattività → riparte da sola
      autoGain = Math.min(1, autoGain + dt / 2);                                                     // con una piccola rampa
      pitch *= Math.exp(-dt * 0.8);                                                                  // e l'inclinazione torna normale
    }
    rotAng += AUTO_SPEED * autoGain * dt;
  }

  function frame(now) {
    if (now - last > 30) {                                  // ~33 fps bastano e risparmiano batteria
      last = now;
      updateRotation(now);
      let t = FREEZE != null ? FREEZE : reduced ? 6.5 : (now - t0) / 1000;
      if (locked) {
        t = Math.min(t, 2.9);
        if (Date.now() >= unlockTs) { locked = false; t0 = now - 2900; subEl.textContent = ''; msg.classList.remove('on'); }
        else { subEl.textContent = countdown(); msg.classList.add('on'); }
      }
      const st = timeline(t);
      draw(t, st);
      gctx.clearRect(0, 0, gv.width, gv.height);
      gctx.filter = 'blur(2px) brightness(1.3)';
      gctx.drawImage(cv, 0, 0, gv.width, gv.height);
      gctx.filter = 'none';
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

})();
