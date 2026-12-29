// 3D prikaz: modeli su napravljeni alatom iz mape tools/ i učitavaju se iz mesh-*.js tek kad zatrebaju.
// Osi: x prema nazad, y gore, z bočno (metri). Čuva se jedna strana auta, druga se ovdje zrcali.
(function (root) {
  'use strict';
  const CARS = {
    golf5: { L: 4.204, R: .316, wx: [.880, 3.458], track: .772, paint: ['#1a2a45', .5, .30], look: .66,
      dots: { motor: [.55, .8, .1], kocnice: [.9, .55, .7], klima: [1.35, .9, 0], elektrika: [1.45, .72, .45], airbag: [1.65, .95, -.35], tabla: [1.5, 1.0, .35], gateway: [1.5, .62, .15], servo: [1.05, .5, .1], mjenjac: [.95, .55, -.25], stub: [1.7, .92, .35], imobilajzer: [1.62, .8, .35], vrata1: [1.95, .72, .84], vrata2: [1.95, .72, -.84], vrata3: [2.75, .72, .84], vrata4: [2.75, .72, -.84], svjetla: [.3, .74, .6], telefon: [1.75, .7, 0], komfor: [2.3, .75, .5], radio: [1.55, .82, 0], parking: [4.1, .55, .2] } },
    karoq: { L: 4.382, R: .345, wx: [.872, 3.510], track: .790, paint: ['#d9dfe6', .25, .28], look: .74,
      dots: { motor: [.55, .95, .1], mjenjac: [.95, .62, -.2], kocnice: [.9, .6, .72], klima: [1.35, 1.0, 0], elektrika: [1.45, .82, .5], parking: [4.28, .62, .25], acc: [.05, .6, 0], airbag: [1.65, 1.05, -.38], stub: [1.72, 1.05, .38], tabla: [1.5, 1.12, .38], gateway: [1.5, .7, .15], vrata1: [2.0, .85, .86], servo: [1.05, .55, .1], vrata2: [2.0, .85, -.86], media: [1.55, .98, 0], kamera: [1.72, 1.4, 0] } },
    superb: { L: 4.862, R: .334, wx: [.945, 3.781], track: .792, paint: ['#59626d', .55, .28], look: .66,
      dots: { motor: [.6, .85, .1], mjenjac: [1.05, .55, -.2], kocnice: [.95, .58, .73], klima: [1.55, .92, 0], elektrika: [1.65, .74, .5], parking: [4.76, .5, .25], acc: [.05, .33, 0], airbag: [1.9, .95, -.38], stub: [1.95, .95, .38], tabla: [1.72, 1.0, .38], gateway: [1.7, .6, .15], vrata1: [2.25, .75, .87], servo: [1.15, .48, .1], vrata2: [2.25, .75, -.87], media: [1.75, .88, 0], kamera: [1.98, 1.28, 0], epogon: [.8, .62, -.3], baterija: [3.35, .4, 0], punjac: [.35, .6, -.45] } }
  };

  function materials(c, lit) {
    const T = THREE, M = (color, roughness, metalness = 0, x = {}) => new T.MeshStandardMaterial({ color, roughness, metalness, ...x }), G = x => new T.MeshPhysicalMaterial(x);
    // Providno, ali odsjaj ostaje pun kao na pravom staklu
    const clear = m => { m.transparent = true; m.depthWrite = false; m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'vec3 sp = reflectedLight.directSpecular + reflectedLight.indirectSpecular; diffuseColor.a = clamp(diffuseColor.a + max(sp.r, max(sp.g, sp.b)), 0., 1.);\n#include <opaque_fragment>'); }; return m; };
    const m = {
      paint: G({ color: c.paint[0], metalness: c.paint[1], roughness: c.paint[2], clearcoat: 1, clearcoatRoughness: .03 }), glass: clear(G({ color: '#05090c', roughness: .03, opacity: .5, ior: 1.6 })), lens: clear(G({ color: '#dfe8ee', roughness: .04, opacity: .03, ior: 1.35 })), redlens: clear(G({ color: '#c4000e', roughness: .05, opacity: .5, ior: 1.45 })),
      black: G({ color: '#07080a', roughness: .18, clearcoat: .6, clearcoatRoughness: .1 }), plastic: M('#17191c', .72), clad: M('#1d2023', .78), gap: M('#020304', 1), well: M('#030405', 1), seat: M('#1b1e22', .95), rubber: M('#0f1113', .86),
      chrome: M('#eef1f4', .12, 1), alu: M('#c3c8ce', .27, .92), disc: M('#767c83', .42, .85), bowl: M('#7b858e', .42, .75), mirror: M('#aab7c4', .03, 1), plate: M('#24282d', .55), silver: M('#b4bac1', .4, .7), white: M('#e9edf1', .45),
      red: M('#7d0710', .3, .2), redc: M('#ff5a4e', .22, .5), orange: M('#e08a1e', .3), bulb: M('#f2f6fa', .15, .3)
    };
    for (const k of ['bulb', 'red', 'redc']) { m[k].emissive = new T.Color(k === 'bulb' ? '#fff6df' : '#ff1a10'); m[k].emissiveIntensity = 0; lit.push([m[k], k === 'bulb' ? 5 : 1.1]); }
    for (const k of ['chrome', 'redc', 'bowl', 'bulb', 'black']) m[k].side = T.DoubleSide;
    m.inside = new T.MeshBasicMaterial({ color: '#04060a', side: T.BackSide }); return m;
  }

  function build(id, lit) {
    const c = CARS[id], D = root.CarMesh[id], raw = Uint8Array.from(atob(D.b), x => x.charCodeAt(0)).buffer, mat = materials(c, lit), car = new THREE.Group(), wheel = new THREE.Group(); let at = 0;
    const take = (A, n) => { const a = new A(raw, at, n); at += Math.ceil(n * A.BYTES_PER_ELEMENT / 4) * 4; return a; };
    for (const [name, group, mirror, nv, nt, wide] of D.h) {
      const p = take(Int16Array, nv * 3), n = take(Int8Array, nv * 3), f = take(wide ? Uint32Array : Uint16Array, nt * 3), k = mirror ? 2 : 1, P = new Float32Array(nv * 3 * k), N = new Int8Array(nv * 3 * k), I = new Uint32Array(nt * 3 * k);
      for (let i = 0; i < nv * 3; i++) { P[i] = p[i] / 6500; N[i] = n[i]; if (mirror) { const s = i % 3 === 2 ? -1 : 1; P[i + nv * 3] = P[i] * s; N[i + nv * 3] = n[i] * s; } }
      for (let i = 0; i < nt * 3; i += 3) { I[i] = f[i]; I[i + 1] = f[i + 1]; I[i + 2] = f[i + 2]; if (mirror) { const j = i + nt * 3; I[j] = f[i] + nv; I[j + 1] = f[i + 2] + nv; I[j + 2] = f[i + 1] + nv; } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3, true)); g.setIndex(new THREE.BufferAttribute(I, 1));
      const m = new THREE.Mesh(g, mat[name]); m.renderOrder = name === 'glass' ? 3 : mat[name].transparent ? 2 : 0; (group === 'wheel' ? wheel : car).add(m); if (name === 'paint' && group === 'car') car.add(new THREE.Mesh(g, mat.inside));
    }
    for (const x of c.wx) for (const s of [1, -1]) { const w = wheel.clone(); w.position.set(x, c.R, s * c.track); if (s < 0) w.rotation.y = Math.PI; w.rotateZ(x); car.add(w); }
    car.userData = c; return car;
  }

  function environment(r) {
    const s = new THREE.Scene(), box = (k, p, d) => { const m = new THREE.Mesh(new THREE.BoxGeometry(...d), new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k, k * 1.03) })); m.position.set(...p); s.add(m); };
    s.add(new THREE.Mesh(new THREE.SphereGeometry(40, 48, 32), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 p; void main(){p=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 p; void main(){float y=normalize(p).y;vec3 sky=mix(vec3(.95,1.,1.08),vec3(.2,.3,.5),smoothstep(0.,.55,y));vec3 g=mix(vec3(.10,.11,.13),vec3(.03,.035,.045),smoothstep(0.,.5,-y));gl_FragColor=vec4(mix(g,sky,smoothstep(-.05,.05,y)),1.);}' })));
    box(9, [0, 16, 0], [16, .2, 3.2]); box(5, [-6, 9, 15], [12, 3, .2]); box(5, [-6, 9, -15], [12, 3, .2]); box(3, [-18, 7, 0], [.2, 3, 9]); box(3, [18, 7, 0], [.2, 3, 9]);
    const p = new THREE.PMREMGenerator(r), t = p.fromScene(s, .004).texture; p.dispose(); return t;
  }
  // Skripta umjesto fetch: radi i kad se stranica otvori direktno iz fajla.
  const files = {}, load = id => files[id] ||= new Promise((ok, no) => { if (root.CarMesh && root.CarMesh[id]) return ok(); const s = document.createElement('script'); s.src = (Car3D.base || '') + 'mesh-' + id + '.js?v=12'; s.onload = ok; s.onerror = () => { delete files[id]; s.remove(); no(new Error('Model auta nije učitan')); }; document.head.append(s); });

  function create(canvas, onPick) {
    let r; try { r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true }); } catch (e) { return null; }
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.2;
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(22, 2, .5, 60), lamps = [], cars = {}; scene.environment = environment(r);
    const sun = new THREE.DirectionalLight('#fff', 1.4); sun.position.set(-4, 8, 5); scene.add(sun);
    const sc = document.createElement('canvas'); sc.width = 512; sc.height = 256; const x = sc.getContext('2d'); x.filter = 'blur(15px)'; x.fillStyle = 'rgba(2,5,14,.62)'; x.beginPath(); x.roundRect(42, 44, 428, 168, 40); x.fill(); x.filter = 'blur(6px)'; x.fillStyle = 'rgba(2,5,14,.7)'; x.fillRect(62, 60, 388, 136);
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(5.1, 2.5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false, toneMapped: false })); sh.rotation.x = -Math.PI / 2; sh.position.y = .002; scene.add(sh);
    const dotTex = col => { const e = document.createElement('canvas'); e.width = e.height = 64; const q = e.getContext('2d'); q.beginPath(); q.arc(32, 32, 25, 0, 7); q.fillStyle = col; q.fill(); q.lineWidth = 8; q.strokeStyle = '#fff'; q.stroke(); const t = new THREE.CanvasTexture(e); t.colorSpace = THREE.SRGBColorSpace; return t; };
    const looks = { bad: ['#e5202a', .042], ok: ['#1f9d5b', .021] }; for (const k in looks) looks[k] = [new THREE.SpriteMaterial({ map: dotTex(looks[k][0]), depthTest: false, sizeAttenuation: false, toneMapped: false }), looks[k][1]];
    let car = null, id = null, dots = [], state = {}, on = false, yaw = .62, pitch = .16, queued = false;
    function draw() { queued = false; if (!car) return; const c = car.userData, d = Math.max(6.7, 12.6 / cam.aspect); cam.position.set(-Math.cos(yaw) * Math.cos(pitch) * d, c.look + Math.sin(pitch) * d, Math.sin(yaw) * Math.cos(pitch) * d); cam.lookAt(0, c.look - .06, 0); r.render(scene, cam); }
    const ask = () => { if (!queued) { queued = true; requestAnimationFrame(draw); } };
    const size = () => { const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return; r.setPixelRatio(Math.min(2, devicePixelRatio || 1)); r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); ask(); };
    new ResizeObserver(size).observe(canvas); canvas.addEventListener('webglcontextrestored', () => { scene.environment = environment(r); ask(); });
    let grab = null;
    canvas.addEventListener('pointerdown', e => { grab = { x: e.clientX, y: e.clientY, yaw, pitch, far: 0 }; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => { if (!grab) return; const dx = e.clientX - grab.x, dy = e.clientY - grab.y; grab.far = Math.max(grab.far, Math.hypot(dx, dy)); yaw = grab.yaw + dx * .011; if (e.pointerType === 'mouse') pitch = Math.min(1.2, Math.max(.02, grab.pitch + dy * .006)); ask(); });
    canvas.addEventListener('pointercancel', () => { grab = null; });
    canvas.addEventListener('pointerup', e => {
      const g = grab; grab = null; if (!g || g.far > 8) return; const b = canvas.getBoundingClientRect(); let best = 26, hit = null;
      for (const s of dots) { const v = s.position.clone().add(car.position).project(cam), q = Math.hypot((v.x + 1) / 2 * b.width + b.left - e.clientX, (1 - v.y) / 2 * b.height + b.top - e.clientY); if (q < best) { best = q; hit = s.name; } } if (hit) onPick(hit);
    });
    canvas.addEventListener('keydown', e => { const k = { ArrowLeft: -.25, ArrowRight: .25 }[e.key]; if (k) { yaw += k; e.preventDefault(); ask(); } });
    const place = () => { dots.forEach(s => s.removeFromParent()); dots = []; if (car) for (const k in state) { const p = car.userData.dots[k]; if (!p) continue; const s = new THREE.Sprite(looks[state[k]][0]); s.scale.setScalar(looks[state[k]][1]); s.position.set(...p); s.name = k; s.renderOrder = state[k] === 'bad' ? 9 : 8; car.add(s); dots.push(s); } ask(); };
    const light = () => { for (const [m, k] of lamps) m.emissiveIntensity = on ? k : 0; ask(); };
    size();
    return {
      async setCar(k) {
        id = k; state = {}; canvas.setAttribute('aria-busy', 'true'); try { await load(k); } finally { if (id === k) canvas.removeAttribute('aria-busy'); }
        if (id !== k) return; if (car) scene.remove(car); car = cars[k] ||= build(k, lamps); car.position.x = -car.userData.L / 2; scene.add(car); light(); place(); size();
      },
      setDots(s) { state = s; place(); }, setLit(v) { on = v; light(); }, setView(a, b, zoom = 1) { yaw = a; if (b != null) pitch = b; cam.zoom = zoom; cam.updateProjectionMatrix(); ask(); }
    };
  }
  root.Car3D = { create };
})(window);
