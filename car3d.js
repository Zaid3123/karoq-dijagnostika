// 3D prikaz: karoserija se gradi iz profila auta, a stakla, svjetla i linije se crtaju u teksturu. Osi: x prema nazad, y gore, z bočno (metri).
(function (root) {
  'use strict';
  const CARS = {
    golf5: {
      L: 4.204, W: 0.88, paint: '#16263f', wx: [0.90, 3.46], R: 0.318, arch: 0.365, track: 0.76, spokes: 9, rim: '#c9ced4', mirror: [1.5, 1.02],
      top: [[0, .77], [.12, .83], [.5, .915], [.9, .965], [1.17, .995], [1.5, 1.2], [1.85, 1.375], [2.2, 1.458], [2.6, 1.485], [3.1, 1.47], [3.55, 1.43], [3.84, 1.39], [3.9, 1.35], [4.03, 1.06], [4.1, .99], [4.204, .93]],
      belt: [[0, .70], [.6, .84], [1.2, .93], [2.4, .965], [3.4, 1.0], [4.0, .96], [4.204, .88]],
      bot: [[0, .23], [.6, .19], [2, .19], [3.6, .2], [4.204, .3]],
      roof: [[0, .70], [1.1, .72], [1.5, .66], [1.95, .60], [2.6, .59], [3.4, .575], [3.88, .56], [4.05, .66], [4.204, .70]],
      nose: [[0, .10], [.3, .03], [.5, 0], [.62, .03], [.78, .10], [1, .2]], tail: [[0, .12], [.35, .03], [.6, 0], [.8, .04], [.95, .06], [1.5, .06]], corner: [.36, .27],
      dots: { motor: [.55, .8, .1], kocnice: [.9, .55, .7], klima: [1.35, .9, 0], elektrika: [1.45, .72, .45], airbag: [1.65, .95, -.35], tabla: [1.5, 1.0, .35], gateway: [1.5, .62, .15], servo: [1.05, .5, .1], mjenjac: [.95, .55, -.25], stub: [1.7, .92, .35], imobilajzer: [1.62, .8, .35], vrata1: [1.95, .72, .84], vrata2: [1.95, .72, -.84], vrata3: [2.75, .72, .84], vrata4: [2.75, .72, -.84], svjetla: [.3, .74, .6], telefon: [1.75, .7, 0], komfor: [2.3, .75, .5], radio: [1.55, .82, 0], parking: [4.1, .55, .2] }
    },
    karoq: {
      L: 4.382, W: 0.92, paint: '#dfe5ec', wx: [0.90, 3.54], R: 0.345, arch: 0.395, track: 0.79, spokes: 5, rim: '#b9bfc7', mirror: [1.52, 1.17], suv: true,
      top: [[0, .91], [.12, .98], [.5, 1.05], [.95, 1.1], [1.18, 1.13], [1.52, 1.335], [1.88, 1.5], [2.25, 1.575], [2.7, 1.6], [3.3, 1.58], [3.8, 1.53], [4.06, 1.485], [4.12, 1.44], [4.24, 1.18], [4.3, 1.11], [4.382, 1.05]],
      belt: [[0, .82], [.6, .97], [1.2, 1.06], [2.4, 1.09], [3.5, 1.13], [4.1, 1.09], [4.382, 1.0]],
      bot: [[0, .3], [.6, .25], [2, .25], [3.7, .26], [4.382, .36]],
      roof: [[0, .73], [1.1, .75], [1.5, .69], [1.95, .64], [2.6, .63], [3.5, .62], [4.08, .60], [4.25, .69], [4.382, .73]],
      nose: [[0, .14], [.35, .04], [.55, 0], [.85, .02], [.95, .09], [1.2, .2]], tail: [[0, .14], [.4, .03], [.65, 0], [.9, .04], [1.1, .06], [1.6, .06]], corner: [.32, .25],
      dots: { motor: [.55, .95, .1], mjenjac: [.95, .62, -.2], kocnice: [.9, .6, .72], klima: [1.35, 1.0, 0], elektrika: [1.45, .82, .5], parking: [4.28, .62, .25], acc: [.05, .6, 0], airbag: [1.65, 1.05, -.38], stub: [1.72, 1.05, .38], tabla: [1.5, 1.12, .38], gateway: [1.5, .7, .15], vrata1: [2.0, .85, .86], servo: [1.05, .55, .1], vrata2: [2.0, .85, -.86], media: [1.55, .98, 0], kamera: [1.72, 1.4, 0] }
    }
  };
  // Monotona interpolacija, bez talasa između tačaka.
  function pchip(P) {
    const n = P.length, h = [], d = [], m = [];
    for (let i = 0; i < n - 1; i++) { h[i] = P[i + 1][0] - P[i][0]; d[i] = (P[i + 1][1] - P[i][1]) / h[i]; }
    m[0] = d[0]; m[n - 1] = d[n - 2];
    for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : 3 * (h[i - 1] + h[i]) / ((2 * h[i] + h[i - 1]) / d[i - 1] + (h[i] + 2 * h[i - 1]) / d[i]);
    return x => {
      if (x <= P[0][0]) return P[0][1]; if (x >= P[n - 1][0]) return P[n - 1][1];
      let i = 0; while (x > P[i + 1][0]) i++;
      const t = (x - P[i][0]) / h[i], a = t * t * (3 - 2 * t), b = t * (1 - t) * (1 - t), c = t * t * (t - 1);
      return P[i][1] * (1 - a) + P[i + 1][1] * a + h[i] * (m[i] * b + m[i + 1] * c);
    };
  }
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

  function body(c) {
    const f = {}; for (const k of ['top', 'belt', 'bot', 'roof', 'nose', 'tail']) f[k] = pchip(c[k]);
    const NX = 150, SEG = 6, W = c.W;
    const half = x => {
      const t = f.top(x), b = f.bot(x), B = Math.min(f.belt(x), t - .055), g = f.roof(x), cab = smooth(.08, .3, t - B);
      const P = [[0, b], [.7 * W, b], [.94 * W, b + .035], [.985 * W, b + .13], [W, b + (B - b) * .52], [.985 * W, B - .1], [.945 * W, B], [(.945 * W + g) / 2 + .025 * cab, B + (t - B) * .5], [g, t - .045 - .025 * cab], [g * .82, t - .014 - .008 * cab], [g * .4, t - .002], [0, t]];
      const curve = new THREE.CatmullRomCurve3(P.map(p => new THREE.Vector3(p[0], p[1], 0)), false, 'centripetal'), out = [];
      for (let i = 0; i <= (P.length - 1) * SEG; i++) out.push(curve.getPoint(i / ((P.length - 1) * SEG)));
      return out;
    };
    const warp = (x, y, z) => { const a = Math.min(1, Math.abs(z) / W);
      return x + (f.nose(y) + c.corner[0] * a ** 3.6) * (1 - smooth(0, .95, x)) - (f.tail(y) + c.corner[1] * a ** 4) * smooth(c.L - .8, c.L, x); };
    const pos = [], idx = []; let M;
    const ring = (x, k, cy) => { const h = half(x); M = h.length * 2 - 2; for (let j = 0; j < M; j++) { const r = j < h.length, p = h[r ? j : M - j], z = (r ? 1 : -1) * p.x * k, y = cy + (p.y - cy) * k; pos.push(warp(x, y, z), y, z); } };
    const mid = x => (f.top(x) + f.bot(x)) / 2, caps = [.02, .15, .3, .45, .6, .72, .82, .9, .96];
    caps.forEach(k => ring(0, k, mid(0)));
    for (let i = 0; i <= NX; i++) ring(i / NX * c.L, 1, 0);
    caps.slice().reverse().forEach(k => ring(c.L, k, mid(c.L)));
    const rows = pos.length / 3 / M;
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < M; j++) { const a = i * M + j, b = i * M + (j + 1) % M, d = a + M, e = b + M; idx.push(a, d, b, b, d, e); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
  }

  // Jedan atlas: bok, krov/hauba (pola), prednja strana (pola) i zadnja strana (cijela).
  const A = 2048, S = 465, F = 600, Y0 = .15, TOP = 760, FR = 1190, HW = .925;
  function atlas(id, c) {
    const mk = () => { const e = document.createElement('canvas'); e.width = e.height = A; return e.getContext('2d'); }, C = mk(), M = mk();
    // boja, hrapavost, metal, svjetlo
    const mat = { paint: [c.paint, .32, .45, 0], glass: ['#0a0f15', .05, 0, 0], black: ['#0c0d0f', .6, 0, 0], clad: ['#1b1d20', .7, 0, 0], chrome: ['#e4e8ec', .14, 1, 0], lamp: ['#87929c', .1, .6, 0], bulb: ['#f6f9ff', .08, .2, 1], red: ['#b3101b', .1, .05, .35], red2: ['#e2545a', .1, .1, .35], line: ['#05070a', .8, 0, 0], plate: ['#17191c', .5, 0, 0], orange: ['#d98a2b', .15, 0, 0] };
    const both = fn => { fn(C, 0); fn(M, 1); };
    const col = (m, k) => k ? `rgb(${mat[m][1] * 255 | 0},${mat[m][2] * 255 | 0},${mat[m][3] * 255 | 0})` : mat[m][0];
    const area = (r, fn) => both((x, k) => { x.save(); x.setTransform(1, 0, 0, 1, 0, 0); x.beginPath(); x.rect(...r.box); x.clip(); x.setTransform(...r.t); x.lineJoin = x.lineCap = 'round'; fn({
      poly(m, p, round) { x.fillStyle = col(m, k); x.beginPath(); p.forEach((q, i) => i ? x.lineTo(...q) : x.moveTo(...q)); x.closePath(); x.fill(); if (round) { x.strokeStyle = x.fillStyle; x.lineWidth = round; x.stroke(); } },
      line(m, p, w = .006) { x.strokeStyle = col(m, k); x.lineWidth = w; x.beginPath(); x.moveTo(...p[0]); for (let i = 1; i < p.length; i++) if (i < p.length - 1) { const a = p[i], b = p[i + 1]; x.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); } else x.lineTo(...p[i]); x.stroke(); },
      rect(m, a, b, d, e, r = .01) { x.fillStyle = col(m, k); x.beginPath(); x.roundRect(Math.min(a, d), Math.min(b, e), Math.abs(d - a), Math.abs(e - b), r); x.fill(); },
      disc(m, a, b, r) { x.fillStyle = col(m, k); x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); },
      ring(m, a, b, r, w) { x.strokeStyle = col(m, k); x.lineWidth = w; x.beginPath(); x.arc(a, b, r, 0, 7); x.stroke(); },
      text(m, s, a, b, h) { x.save(); x.translate(a, b); x.scale(h / 40, -h / 40); x.fillStyle = col(m, k); x.font = '800 40px Arial, sans-serif'; x.fillText(s, 0, 0); x.restore(); }
    }); x.restore(); });
    both((x, k) => { x.fillStyle = col('paint', k); x.fillRect(0, 0, A, A); });
    const side = { box: [0, 0, A, TOP], t: [S, 0, 0, -S, 0, TOP] }, top = { box: [0, TOP + 2, A, FR - TOP - 2], t: [S, 0, 0, S, 0, TOP + 8] };
    const front = { box: [0, FR, 555, A - FR], t: [F, 0, 0, -F, 0, A + Y0 * F] }, rear = { box: [556, FR, 1110, A - FR], t: [F, 0, 0, -F, 556 + HW * F, A + Y0 * F] }; // zadnja: x = -z

    if (id === 'golf5') {
      area(side, d => {
        d.poly('black', [[1.37, .975], [1.62, 1.135], [1.92, 1.3], [2.2, 1.375], [2.6, 1.395], [3.02, 1.38], [3.26, 1.33], [3.41, 1.1], [3.4, 1.03], [2.4, .99]], .03);
        d.poly('glass', [[1.47, .995], [1.68, 1.14], [1.95, 1.287], [2.27, 1.355], [2.27, 1.0]], .02);
        d.poly('glass', [[2.38, 1.005], [2.38, 1.368], [2.7, 1.372], [3.0, 1.358], [3.06, 1.028]], .02);
        d.poly('glass', [[3.12, 1.032], [3.07, 1.345], [3.24, 1.305], [3.37, 1.1], [3.36, 1.045]], .02);
        d.line('line', [[1.33, .93], [1.31, .7], [1.3, .3], [1.38, .27], [2.9, .27]]); d.line('line', [[2.33, 1.38], [2.33, .8], [2.33, .27]]);
        d.line('line', [[3.42, 1.03], [3.36, .86], [3.1, .7], [2.98, .4], [2.88, .27]]); d.line('line', [[.42, .84], [.85, .925], [1.25, .965]]);
        d.line('line', [[.12, .565], [.56, .565]]); d.line('line', [[3.84, .585], [4.2, .585]]);
        d.rect('paint', 1.36, .6, 2.31, .645); for (const a of [[1.36, 2.31], [2.35, 3.0]]) { d.line('line', [[a[0], .6], [a[1], .6]], .005); d.line('chrome', [[a[0], .646], [a[1], .646]], .002); }
        for (const x of [2.13, 3.0]) { d.poly('black', [[x - .02, .865], [x + .14, .865], [x + .12, .835], [x, .835]], .03); d.rect('paint', x - .05, .858, x + .19, .884, .012); d.line('chrome', [[x - .03, .884], [x + .17, .884]], .004); }
        d.ring('line', 3.62, .9, .085, .005);
        d.poly('lamp', [[.05, .635], [.05, .83], [.28, .835], [.5, .8], [.44, .7], [.3, .645]], .02); d.disc('chrome', .3, .74, .06); d.disc('bulb', .3, .74, .035); d.poly('orange', [[.41, .73], [.47, .77], [.46, .79], [.4, .78]], .01);
        d.poly('red', [[3.83, .83], [3.78, .99], [4.21, 1.03], [4.21, .8]], .02); d.poly('red2', [[3.85, .845], [3.84, .875], [4.21, .87], [4.21, .83]], .005);
      });
      area(top, d => {
        d.poly('black', [[1.15, -.015], [1.17, .5], [1.26, .73], [1.36, .735], [2.0, .575], [1.95, .3], [1.93, -.015]], .01); d.poly('glass', [[1.21, -.015], [1.23, .5], [1.31, .675], [1.95, .53], [1.91, .3], [1.89, -.015]], .01);
        d.line('line', [[.05, .42], [.3, .62], [1.0, .74], [1.2, .75]]); d.line('line', [[2.0, .5], [3.8, .5]], .008); d.line('clad', [[1.2, .12], [1.29, .6]], .018);
        d.poly('red', [[3.83, 0], [3.83, .12], [3.875, .12], [3.875, 0]], .01);
      });
      area(front, d => {
        d.poly('black', [[0, .665], [.36, .665], [.43, .79], [0, .79]], .015); for (const y of [.70, .745]) { d.line('paint', [[.07, y], [.4, y]], .02); d.line('chrome', [[.07, y + .01], [.4, y + .01]], .003); }
        d.disc('chrome', 0, .73, .068); d.disc('black', 0, .73, .056); d.poly('chrome', [[0, .72], [.018, .69], [.026, .69], [.045, .76], [.034, .765], [.024, .72], [.006, .75], [0, .75]]);
        d.poly('lamp', [[.4, .64], [.47, .825], [.9, .84], [.9, .635]], .02); for (const [z, r] of [[.555, .062], [.72, .078]]) { d.ring('line', z, .735, r + .006, .006); d.disc('chrome', z, .735, r); d.disc('bulb', z, .735, r * .55); }
        d.line('line', [[0, .625], [.4, .625]]); d.line('line', [[.3, .565], [.92, .565]]);
        d.poly('black', [[0, .27], [.43, .27], [.4, .43], [0, .43]], .015); for (const y of [.31, .35, .39]) d.line('clad', [[0, y], [.4, y]], .01);
        d.poly('black', [[.5, .29], [.78, .31], [.8, .41], [.5, .42]], .02); d.ring('chrome', .6, .355, .046, .012); d.disc('bulb', .6, .355, .038); for (const y of [.33, .36, .39]) d.line('clad', [[.67, y], [.78, y]], .008);
        d.rect('plate', 0, .46, .26, .57); d.rect('clad', 0, .475, .24, .555);
      });
      area(rear, d => {
        d.poly('black', [[-.66, 1.045], [-.545, 1.345], [.545, 1.345], [.66, 1.045]], .03); d.poly('glass', [[-.63, 1.06], [-.525, 1.33], [.525, 1.33], [.63, 1.06]], .02); d.line('black', [[.02, 1.05], [.36, 1.075]], .022);
        d.rect('red', -.14, 1.37, .14, 1.4);
        for (const s of [-1, 1]) { d.poly('red', [[s * .5, .83], [s * .47, .9], [s * .5, .99], [s * .92, 1.03], [s * .92, .8]], .02); d.line('line', [[s * .635, .8], [s * .635, 1.02]], .006); for (const z of [.565, .73]) { d.disc('red2', s * z, .905, .058); d.disc('lamp', s * z, .905, .03); }
          d.line('line', [[s * .66, 1.04], [s * .635, .8], [s * .6, .68], [s * .3, .66], [0, .66]]); for (const z of [.22, .6]) d.ring('line', s * z, .63, .012, .003); }
        d.disc('chrome', 0, .92, .068); d.disc('black', 0, .92, .056); for (const s of [-1, 1]) d.poly('chrome', [[0, .91], [s * .018, .88], [s * .026, .88], [s * .045, .95], [s * .034, .955], [s * .024, .91], [s * .006, .94], [0, .94]]);
        d.text('chrome', 'GOLF', -.5, .755, .045); d.text('chrome', 'TDI', .43, .755, .04);
        d.line('line', [[-.9, .585], [.9, .585]]); d.rect('plate', -.27, .5, .27, .63);
      });
    } else {
      area(side, d => {
        d.poly('clad', [[0, .2], [0, .4], [.3, .42], [1.3, .4], [1.34, .43], [3.06, .43], [3.15, .4], [4.4, .46], [4.4, .2]]); for (const x of c.wx) d.disc('clad', x, c.R, c.arch + .055);
        d.poly('black', [[1.38, 1.115], [1.62, 1.27], [1.95, 1.425], [2.3, 1.485], [2.8, 1.505], [3.35, 1.48], [3.68, 1.425], [3.82, 1.22], [3.7, 1.155], [2.4, 1.125]], .03);
        d.poly('glass', [[1.48, 1.13], [1.7, 1.275], [1.98, 1.405], [2.34, 1.46], [2.34, 1.14]], .02); d.poly('glass', [[2.44, 1.143], [2.44, 1.475], [2.85, 1.482], [3.22, 1.462], [3.24, 1.16]], .02); d.poly('glass', [[3.3, 1.165], [3.29, 1.455], [3.62, 1.405], [3.76, 1.23], [3.66, 1.175]], .02);
        d.line('chrome', [[1.38, 1.1], [2.4, 1.108], [3.7, 1.14], [3.84, 1.22]], .01);
        d.line('line', [[1.35, 1.08], [1.33, .8], [1.33, .43]]); d.line('line', [[2.39, 1.49], [2.39, .9], [2.39, .43]]); d.line('line', [[3.42, 1.13], [3.4, .95], [3.15, .75], [3.06, .43]]);
        d.line('line', [[.45, .98], [.9, 1.05], [1.28, 1.095]]); d.line('line', [[.6, .9], [2, .94], [3.9, .98]], .004); d.line('line', [[1.4, .6], [3.0, .64]], .004);
        for (const x of [2.17, 3.16]) { d.poly('black', [[x - .02, .985], [x + .13, .985], [x + .11, .955], [x, .955]], .03); d.rect('paint', x - .05, .978, x + .18, 1.004, .012); d.line('line', [[x - .04, .977], [x + .17, .977]], .004); }
        d.poly('lamp', [[.05, .8], [.05, .925], [.3, .945], [.52, .935], [.4, .85], [.25, .81]], .02); d.disc('bulb', .28, .875, .03); d.poly('red', [[4.0, 1.0], [3.94, 1.1], [4.39, 1.13], [4.39, .97]], .02); d.poly('red2', [[4.03, 1.02], [4.02, 1.045], [4.39, 1.045], [4.39, 1.01]], .005);
        d.rect('chrome', 1.18, .84, 1.27, .87, .005);
      });
      area(top, d => {
        d.poly('black', [[1.16, -.015], [1.18, .5], [1.27, .765], [1.38, .765], [2.05, .61], [1.98, .3], [1.96, -.015]], .01); d.poly('glass', [[1.22, -.015], [1.24, .5], [1.33, .705], [1.99, .565], [1.94, .3], [1.92, -.015]], .01); d.line('clad', [[1.21, .12], [1.3, .63]], .018);
        d.line('line', [[.06, .4], [.3, .66], [1.0, .775], [1.22, .785]]); d.line('line', [[.12, .2], [.6, .34], [1.15, .42]], .004); d.line('line', [[2.05, .53], [4.0, .53]], .008);
      });
      area(front, d => {
        d.poly('clad', [[0, .2], [.93, .2], [.93, .47], [.6, .5], [.5, .46], [0, .46]]);
        d.poly('chrome', [[0, .665], [.33, .665], [.41, .8], [.4, .885], [0, .905]], .025); d.poly('black', [[0, .675], [.325, .675], [.395, .8], [.385, .875], [0, .892]], .005); for (let z = .025; z < .38; z += .038) d.line('chrome', [[z, .685 + Math.max(0, z - .32)], [z, .87]], .006);
        d.poly('lamp', [[.43, .82], [.44, .895], [.93, .94], [.93, .8], [.7, .79]], .015); for (const z of [.54, .68]) d.disc('bulb', z, .855, .032); d.line('bulb', [[.46, .888], [.9, .92]], .01);
        d.poly('black', [[.45, .65], [.48, .72], [.84, .74], [.84, .66]], .02); d.disc('bulb', .58, .69, .028); d.disc('lamp', .68, .695, .024);
        d.poly('black', [[0, .32], [.55, .32], [.5, .45], [0, .45]], .01); for (const y of [.35, .385, .42]) d.line('clad', [[0, y], [.5, y]], .009); d.rect('plate', 0, .52, .26, .63); d.disc('chrome', 0, .925, .04); d.disc('black', 0, .925, .03);
      });
      area(rear, d => {
        d.rect('clad', -.95, .1, .95, .5, 0); d.poly('black', [[-.7, 1.17], [-.585, 1.44], [.585, 1.44], [.7, 1.17]], .03); d.poly('glass', [[-.67, 1.185], [-.565, 1.425], [.565, 1.425], [.67, 1.185]], .02); d.line('black', [[.02, 1.175], [.36, 1.2]], .022); d.rect('red', -.16, 1.47, .16, 1.495);
        for (const s of [-1, 1]) { d.poly('red', [[s * .46, 1.0], [s * .5, 1.12], [s * .95, 1.14], [s * .95, .95], [s * .72, .93], [s * .7, .99]], .015); d.poly('red2', [[s * .53, 1.03], [s * .55, 1.085], [s * .9, 1.095], [s * .9, 1.03]], .005); d.line('line', [[s * .7, 1.16], [s * .69, .9], [s * .62, .68], [s * .3, .665], [0, .665]]); d.rect('red', s * .55, .53, s * .78, .56); }
        d.text('black', 'ŠKODA', -.21, .985, .07); d.rect('plate', -.27, .76, .27, .88); d.line('line', [[-.9, .65], [.9, .65]]); d.poly('lamp', [[-.3, .3], [.3, .3], [.34, .38], [-.34, .38]], .01);
      });
    }
    const tex = (x, srgb) => { const t = new THREE.CanvasTexture(x.canvas); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
    return [tex(C, true), tex(M, false)];
  }

  function paintMaterial(id, c, lit) {
    const [map, mr] = atlas(id, c), m = new THREE.MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: .04, envMapIntensity: 1.1, side: THREE.FrontSide });
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, { uC: { value: map }, uM: { value: mr }, uLit: lit, uW: { value: new THREE.Vector4(c.wx[0], c.wx[1], c.R, c.arch) }, uL: { value: c.L }, uTop: { value: new THREE.Vector2(c.suv ? 1.02 : .9, c.suv ? 1.3 : 1.2) } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 oP; varying vec3 oN;').replace('#include <begin_vertex>', '#include <begin_vertex>\noP = position; oN = normal;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 oP; varying vec3 oN; uniform sampler2D uC, uM; uniform vec4 uW; uniform float uL, uLit; uniform vec2 uTop; vec3 cM;`)
        .replace('#include <map_fragment>', `
if (abs(oP.z) > .5 && min(distance(oP.xy, uW.xz), distance(oP.xy, uW.yz)) < uW.w) discard;
vec3 n0 = normalize(oN); vec2 px; float az = abs(oP.z);
bool ends = (oP.x < .42 && oP.y < uTop.x) || (oP.x > uL - .55 && oP.y < uTop.y);
if (n0.y > .66 && !ends) px = vec2(oP.x * ${S}., ${TOP + 8}. + az * ${S}.);
else if (abs(n0.z) > abs(n0.x)) px = vec2(oP.x * ${S}., ${TOP}. - oP.y * ${S}.);
else if (oP.x < uL * .5) px = vec2(az * ${F}., ${A}. - (oP.y - ${Y0}) * ${F}.);
else px = vec2(556. + (${HW} - oP.z) * ${F}., ${A}. - (oP.y - ${Y0}) * ${F}.);
vec2 q = vec2(px.x, ${A}. - px.y) / ${A}.; float g = clamp(max(length(dFdx(oP)), length(dFdy(oP))) * .25, 0., .004);
diffuseColor.rgb = textureGrad(uC, q, vec2(g, 0.), vec2(0., g)).rgb; cM = textureGrad(uM, q, vec2(g, 0.), vec2(0., g)).rgb;
if (n0.y < -.6) { diffuseColor.rgb = vec3(.01); cM = vec3(.9, 0., 0.); }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = max(cM.r, .04);').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = cM.g;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * cM.b * uLit;')
        ;
      s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= 1. - smoothstep(.45, .6, cM.r);');
    };
    return m;
  }

  function wheel(c) {
    const g = new THREE.Group(), R = c.R, r = R * .735, w = .1;
    const rubber = new THREE.MeshStandardMaterial({ color: '#15171a', roughness: .85 }), alu = new THREE.MeshStandardMaterial({ color: c.rim, metalness: .85, roughness: .28 }), dark = new THREE.MeshStandardMaterial({ color: '#0a0b0d', roughness: .8 }), disc = new THREE.MeshStandardMaterial({ color: '#6e747b', metalness: .8, roughness: .45 });
    const lathe = (p, m, n = 56) => { const o = new THREE.Mesh(new THREE.LatheGeometry(p.map(q => new THREE.Vector2(q[0], q[1])), n), m); o.rotation.x = Math.PI / 2; g.add(o); return o; };
    lathe([[r, -w], [R * .93, -w], [R * .985, -w * .8], [R, -w * .55], [R, w * .55], [R * .985, w * .8], [R * .93, w], [r * 1.12, w * 1.02], [r * 1.02, w * .92]], rubber);
    lathe([[r * .9, -w], [r * .9, w * .55], [r * .95, w * .8], [r * 1.04, w * .95], [r * 1.05, w * .85]], alu); lathe([[0, w * .1], [r * .93, w * .1]], dark); lathe([[0, w * .16], [r * .66, w * .16]], disc);
    const s = new THREE.Shape(), twin = c.spokes === 5, a = twin ? .02 : .026, b = twin ? .03 : .034; s.moveTo(-a, R * .1); s.lineTo(-b, r * .96); s.lineTo(b, r * .96); s.lineTo(a, R * .1);
    const geo = new THREE.ExtrudeGeometry(s, { depth: .022, bevelEnabled: true, bevelSize: .005, bevelThickness: .006, bevelSegments: 2 });
    for (let i = 0; i < c.spokes; i++) for (const t of twin ? [-.17, .17] : [0]) { const m = new THREE.Mesh(geo, alu); m.rotation.z = i / c.spokes * Math.PI * 2 + t; m.position.z = w * .5; g.add(m); }
    lathe([[0, w * .95], [R * .1, w * .95], [R * .2, w * .82], [R * .23, w * .5]], alu); lathe([[0, w], [R * .085, w], [R * .095, w * .94]], dark);
    return g;
  }

  function build(id, lit) {
    const c = CARS[id], g = new THREE.Group(), paint = paintMaterial(id, c, lit); g.add(new THREE.Mesh(body(c), paint));
    const flat = new THREE.MeshPhysicalMaterial({ color: c.paint, metalness: .45, roughness: .32, clearcoat: 1, clearcoatRoughness: .04 }), dark = new THREE.MeshStandardMaterial({ color: '#08090b', roughness: .95, side: THREE.DoubleSide }), black = new THREE.MeshStandardMaterial({ color: '#111316', roughness: .5 });
    for (const x of c.wx) for (const s of [1, -1]) {
      const w = wheel(c); w.position.set(x, c.R, s * c.track); if (s < 0) w.rotation.y = Math.PI; g.add(w);
      const l = new THREE.Mesh(new THREE.CylinderGeometry(c.arch + .004, c.arch + .004, .4, 48, 1, true), dark); l.rotation.x = Math.PI / 2; l.position.set(x, c.R, s * (c.W - .215)); l.scale.set(1, 1, 1); g.add(l);
      const d = new THREE.Mesh(new THREE.CircleGeometry(c.arch + .01, 40), dark); d.position.set(x, c.R, s * (c.W - .41)); g.add(d);
    }
    for (const s of [1, -1]) {
      const [x, y] = c.mirror, o = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 20), flat); o.scale.set(.075, .07, .115); o.position.set(x, y, s * (c.W + .075)); g.add(o);
      const b = new THREE.Mesh(new THREE.BoxGeometry(.05, .03, .16), black); b.position.set(x + .01, y - .055, s * (c.W - .02)); g.add(b);
      const m = new THREE.Mesh(new THREE.CircleGeometry(1, 24), new THREE.MeshStandardMaterial({ color: '#aeb8c2', metalness: 1, roughness: .05 })); m.scale.set(.095, .055, 1); m.rotation.y = Math.PI / 2; m.position.set(x + .068, y, s * (c.W + .08)); g.add(m);
      if (c.suv) { const t = pchip(c.top), P = []; for (let i = 0; i <= 12; i++) { const X = 2.05 + i * .155; P.push(new THREE.Vector3(X, t(X) - (i === 0 || i === 12 ? .12 : .03), s * .575)); } g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P), 40, .013, 8), new THREE.MeshStandardMaterial({ color: '#c8cdd3', metalness: .9, roughness: .3 }))); }
    }
    const fin = new THREE.Mesh(new THREE.ConeGeometry(.035, .1, 16), black); fin.scale.z = .5; fin.rotation.z = -.7; fin.position.set(c.L - .62, pchip(c.top)(c.L - .62) + .03, 0); g.add(fin);
    g.userData = c; return g;
  }

  function environment(r) {
    const s = new THREE.Scene(), box = (col, k, p, d) => { const m = new THREE.Mesh(new THREE.BoxGeometry(...d), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(k) })); m.position.set(...p); s.add(m); };
    s.add(new THREE.Mesh(new THREE.SphereGeometry(30, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 p; void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 p; void main(){vec3 c=p.y>0.?mix(vec3(.62,.72,.9),vec3(.16,.24,.45),smoothstep(0.,.8,p.y)):mix(vec3(.3,.34,.42),vec3(.05,.06,.08),smoothstep(0.,.35,-p.y));gl_FragColor=vec4(c,1.);}' })));
    box('#fff', 7, [0, 12, 0], [14, .2, 3]); box('#fff', 4, [0, 6, 14], [16, 2.2, .2]); box('#fff', 4, [0, 6, -14], [16, 2.2, .2]); box('#fff', 3, [-15, 4, 0], [.2, 2.5, 8]); box('#fff', 3, [15, 4, 0], [.2, 2.5, 8]);
    const p = new THREE.PMREMGenerator(r), t = p.fromScene(s, .01).texture; p.dispose(); return t;
  }

  function create(canvas, onPick) {
    let r; try { r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); } catch (e) { return null; }
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.15;
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 2, .1, 60), lit = { value: 0 }, cars = {}; scene.environment = environment(r);
    const sun = new THREE.DirectionalLight('#fff', 1.6); sun.position.set(-4, 7, 5); scene.add(sun);
    const sc = document.createElement('canvas'); sc.width = sc.height = 256; const x = sc.getContext('2d'), gr = x.createRadialGradient(128, 128, 30, 128, 128, 128); gr.addColorStop(0, 'rgba(3,10,35,.85)'); gr.addColorStop(.6, 'rgba(3,10,35,.5)'); gr.addColorStop(1, 'rgba(3,10,35,0)'); x.fillStyle = gr; x.fillRect(0, 0, 256, 256);
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(5.3, 2.7), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false })); sh.rotation.x = -Math.PI / 2; scene.add(sh);
    const dotTex = col => { const e = document.createElement('canvas'); e.width = e.height = 64; const q = e.getContext('2d'); q.beginPath(); q.arc(32, 32, 25, 0, 7); q.fillStyle = col; q.fill(); q.lineWidth = 8; q.strokeStyle = '#fff'; q.stroke(); const t = new THREE.CanvasTexture(e); t.colorSpace = THREE.SRGBColorSpace; return t; };
    const looks = { bad: ['#e5202a', .05], ok: ['#1746d1', .032] }; for (const k in looks) looks[k] = [new THREE.SpriteMaterial({ map: dotTex(looks[k][0]), depthTest: false, sizeAttenuation: false, toneMapped: false }), looks[k][1]];
    let car = null, dots = [], yaw = .62, pitch = .2, queued = false;
    function draw() { queued = false; if (!car) return; const c = car.userData, d = Math.max(6.6, 12.2 / cam.aspect); cam.position.set(-Math.cos(yaw) * Math.cos(pitch) * d, .68 + Math.sin(pitch) * d, Math.sin(yaw) * Math.cos(pitch) * d); cam.lookAt(0, c.suv ? .72 : .66, 0); r.render(scene, cam); }
    const ask = () => { if (!queued) { queued = true; requestAnimationFrame(draw); } };
    const size = () => { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; r.setPixelRatio(Math.min(2, devicePixelRatio || 1)); r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); ask(); };
    new ResizeObserver(size).observe(canvas); canvas.addEventListener('webglcontextrestored', () => { scene.environment = environment(r); ask(); });
    let grab = null;
    canvas.addEventListener('pointerdown', e => { grab = { x: e.clientX, y: e.clientY, yaw, pitch, far: 0 }; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => { if (!grab) return; const dx = e.clientX - grab.x, dy = e.clientY - grab.y; grab.far = Math.max(grab.far, Math.hypot(dx, dy)); yaw = grab.yaw + dx * .011; if (e.pointerType === 'mouse') pitch = Math.min(1.2, Math.max(.02, grab.pitch + dy * .006)); ask(); });
    canvas.addEventListener('pointercancel', () => { grab = null; });
    canvas.addEventListener('pointerup', e => {
      const g = grab; grab = null; if (!g || g.far > 8) return; const b = canvas.getBoundingClientRect(); let best = 26, id = null;
      for (const s of dots) { const v = s.position.clone().add(car.position).project(cam), q = Math.hypot((v.x + 1) / 2 * b.width + b.left - e.clientX, (1 - v.y) / 2 * b.height + b.top - e.clientY); if (q < best) { best = q; id = s.name; } } if (id) onPick(id);
    });
    canvas.addEventListener('keydown', e => { const k = { ArrowLeft: -.25, ArrowRight: .25 }[e.key]; if (k) { yaw += k; e.preventDefault(); ask(); } });
    size();
    return {
      setCar(id) { if (car) scene.remove(car); car = cars[id] ||= build(id, lit); car.position.x = -car.userData.L / 2; scene.add(car); dots = []; size(); },
      setDots(state) { dots.forEach(s => car.remove(s)); dots = []; for (const id in state) { const p = car.userData.dots[id]; if (!p) continue; const s = new THREE.Sprite(looks[state[id]][0]); s.scale.setScalar(looks[state[id]][1]); s.position.set(...p); s.name = id; s.renderOrder = state[id] === 'bad' ? 9 : 8; car.add(s); dots.push(s); } ask(); },
      setLit(on) { lit.value = on ? 2.2 : 0; ask(); },
      setView(a, b) { yaw = a; if (b != null) pitch = b; ask(); }
    };
  }
  root.Car3D = { create };
})(window);
