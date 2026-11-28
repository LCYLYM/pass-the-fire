// 画法一 · 灯阵。暗色等轴测：石台上一根根柱子，每一棒一盏灯，火沿着台面的槽爬过去；高潮那一拍火星从火盆里冲上天。
// 这是原来的那一版，只搬了家，样子不变。接口见 skills/pass-the-fire/references/styles.md。
(() => {
const { SERIF, SANS, MONO, clamp, lerp, smooth, easeOut, easeIn, back, rng, hash, fan, gl } = PTF.util;
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const MAT = { slab: 0x1b1b1d, body: 0x29292c, cap: 0x38383c, groove: 0x050505, line: 0x5c5c62, brass: 0x6a5a3c, tick: 0x3c3c40, plate: ['#121213', '#4a4a4e', '#b9b9bd'] };
const FIRE = { warm: [0xff7a1a, 0xffe6a8, [255, 176, 96]], silver: [0xb9c8ff, 0xffffff, [214, 226, 255]], gold: 0xffcf70, ring: 0xffe6a8 };
const EL = .5774, BLOOM = [.5, .35, .86];
let R = null, M = null, X = null; // 渲染器、材质、这一版的场景

const fireOf = kind => kind === 'remix' ? FIRE.silver : FIRE.warm;
let DOT = null;
const dot = () => DOT || (DOT = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, '#fff'); gr.addColorStop(.35, 'rgba(255,255,255,.7)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })());
function solid(geo, mat, parent, edges = true) { const mesh = new THREE.Mesh(geo, mat); if (edges) mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), M.line)); parent.add(mesh); return mesh; }
function plate(txt) {
  const [bg, bd, fg] = MAT.plate, c = document.createElement('canvas'); c.width = 160; c.height = 64; const x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, 160, 64); x.strokeStyle = bd; x.lineWidth = 3; x.strokeRect(3, 3, 154, 58); x.fillStyle = fg; x.font = `600 34px ${MONO}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(txt, 80, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return new THREE.Mesh(new THREE.PlaneGeometry(.5, .2), new THREE.MeshBasicMaterial({ map: t }));
}
let flameGeo = null;
function flame(kind, parent) {
  flameGeo = flameGeo || new THREE.LatheGeometry([[0, 0], [.15, .07], [.2, .2], [.15, .38], [.06, .58], [0, .74]].map(p => new THREE.Vector2(p[0], p[1])), 14);
  const f = fireOf(kind), grp = new THREE.Group();
  grp.add(new THREE.Mesh(flameGeo, new THREE.MeshBasicMaterial({ color: f[0], transparent: true, opacity: .5, depthWrite: false })));
  const inner = new THREE.Mesh(flameGeo, new THREE.MeshBasicMaterial({ color: f[1] })); inner.scale.set(.6, .66, .6); inner.position.y = .02; grp.add(inner);
  grp.visible = false; parent.add(grp); return grp;
}
// 一段槽：暗槽一直在，火沿着它填过去
function strip(a, b, color, parent, wide = .1) {
  const len = a.distanceTo(b), dir = b.clone().sub(a).normalize(), q = new THREE.Quaternion().setFromUnitVectors(V3(1, 0, 0), dir);
  const mk = (mat, w, lift) => { const geo = new THREE.BoxGeometry(len, w === wide ? .012 : .02, w); geo.translate(len / 2, 0, 0); const m = new THREE.Mesh(geo, mat); m.quaternion.copy(q); m.position.copy(a).addScaledVector(V3(0, 1, 0), dir.y ? 0 : lift); if (dir.y) m.position.addScaledVector(V3(0, 0, 1), lift); parent.add(m); return m; };
  const dark = mk(M.groove, wide, .007), lit = mk(new THREE.MeshBasicMaterial({ color, transparent: true }), wide * .62, .016); lit.visible = false;
  return { a, dir, len, dark, lit };
}

function build(S) {
  R = gl(); const { nodes, slots, all, root, W, H } = S;
  const mk = c => new THREE.MeshLambertMaterial({ color: c });
  M = { slab: mk(MAT.slab), body: mk(MAT.body), cap: mk(MAT.cap), brass: mk(MAT.brass), groove: new THREE.MeshBasicMaterial({ color: MAT.groove }), line: new THREE.LineBasicMaterial({ color: MAT.line }), tick: new THREE.LineBasicMaterial({ color: MAT.tick }) };
  R.setClearColor(0x040404);
  fan(root, all);
  for (const n of all) { n.w0 = n === root ? 1.5 : n.slot ? .56 : .62 + .1 * Math.sqrt(n.desc); n.h = n === root ? .55 : .75 + .85 * n.depth; n.top = n.h + (n === root ? .3 : .22); }

  const scene = new THREE.Scene();
  scene.add(new THREE.AmbientLight(0xffffff, 1.5)); const sun = new THREE.DirectionalLight(0xffffff, 2.1); sun.position.set(.35, 1, .55); scene.add(sun);
  // 石台
  const xs = all.map(n => n.x), zs = all.map(n => n.z), x0 = Math.min(...xs) - 1.3, z0 = Math.min(...zs) - 1.3, x1 = 1.5, z1 = 1.5, sx = x1 - x0, sz = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  solid(new THREE.BoxGeometry(sx, .45, sz), M.slab, scene).position.set(cx, -.225, cz);
  solid(new THREE.BoxGeometry(sx + .5, .22, sz + .5), M.slab, scene).position.set(cx, -.56, cz);
  for (const [fx, fz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) { solid(new THREE.BoxGeometry(.6, .2, .6), M.body, scene).position.set(fx + (fx === x0 ? .3 : -.3), -.77, fz + (fz === z0 ? .3 : -.3)); solid(new THREE.CylinderGeometry(.07, .07, .03, 10), M.cap, scene).position.set(fx + (fx === x0 ? .32 : -.32), .015, fz + (fz === z0 ? .32 : -.32)); }
  { const tk = [], y = .004;
    for (let i = 0, x = x0 + .75; x <= x1 - .75; x += .25, i++) tk.push(x, y, z1 - .1, x, y, z1 - (i % 4 ? .2 : .34));
    for (let i = 0, z = z0 + .75; z <= z1 - .75; z += .25, i++) tk.push(x1 - .1, y, z, x1 - (i % 4 ? .2 : .34), y, z);
    const inset = .55; tk.push(x0 + inset, y, z0 + inset, x1 - inset, y, z0 + inset, x0 + inset, y, z0 + inset, x0 + inset, y, z1 - inset, x1 - inset, y, z0 + inset, x1 - inset, y, z1 - inset, x0 + inset, y, z1 - inset, x1 - inset, y, z1 - inset);
    const tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.Float32BufferAttribute(tk, 3)); scene.add(new THREE.LineSegments(tg, M.tick)); }
  { const hc = document.createElement('canvas'); hc.width = hc.height = 128; const hx = hc.getContext('2d'), hg = hx.createRadialGradient(64, 64, 10, 64, 64, 64); hg.addColorStop(0, 'rgba(0,0,0,.95)'); hg.addColorStop(1, 'rgba(0,0,0,0)'); hx.fillStyle = hg; hx.fillRect(0, 0, 128, 128);
    const halo = new THREE.Mesh(new THREE.PlaneGeometry(sx * 2.3, sz * 2.3), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(hc), transparent: true, depthWrite: false })); halo.rotation.x = -Math.PI / 2; halo.position.set(cx, -.9, cz); scene.add(halo); }
  // 高潮那一拍：沿台面荡开的一圈火
  const shock = new THREE.Mesh(new THREE.RingGeometry(.92, 1, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: FIRE.warm[1], transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  shock.position.set(root.x, .02, root.z); scene.add(shock);

  for (const n of all) {
    const grp = n.grp = new THREE.Group(); grp.position.set(n.x, 0, n.z); scene.add(grp);
    const round = n.kind === 'remix', w = n.w0;
    if (n === root) { // 火盆
      solid(new THREE.BoxGeometry(w, n.h, w), M.body, grp).position.y = n.h / 2; solid(new THREE.BoxGeometry(w + .3, .12, w + .3), M.slab, grp).position.y = .06;
      solid(new THREE.CylinderGeometry(.62, .4, .3, 20), M.cap, grp).position.y = n.h + .15; n.flame = flame('seed', grp); n.flame.position.y = n.h + .26; n.fs = 2.5;
      const pl = plate(n.id.replace(/^R-/, '')); pl.rotation.y = Math.PI / 2; pl.position.set(w / 2 + .006, n.h * .5, 0); grp.add(pl);
    } else if (n.slot) { // 空位：座子和槽都备好了，只差一个人
      solid(new THREE.BoxGeometry(w, .16, w), M.body, grp).position.y = .08; solid(new THREE.CylinderGeometry(.19, .13, .12, 12), M.cap, grp).position.y = .22;
      const gh = new THREE.BoxGeometry(w, n.h, w); gh.translate(0, n.h / 2, 0);
      n.ghost = new THREE.LineSegments(new THREE.EdgesGeometry(gh), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 })); grp.add(n.ghost);
      const rg = new THREE.RingGeometry(.5, .53, 40); rg.rotateX(-Math.PI / 2); n.ring = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 })); n.ring.position.y = .01; grp.add(n.ring);
      grp.visible = false;
    } else {
      const geo = round ? new THREE.CylinderGeometry(w * .56, w * .56, n.h, 8) : new THREE.BoxGeometry(w, n.h, w); geo.translate(0, n.h / 2, 0); if (round) geo.rotateY(Math.PI / 8);
      n.col = solid(geo, M.body, grp); n.head = new THREE.Group(); grp.add(n.head);
      for (let k = 1; k < n.depth; k++) { const sg2 = round ? new THREE.CylinderGeometry(w * .56 + .025, w * .56 + .025, .035, 8) : new THREE.BoxGeometry(w + .05, .035, w + .05); if (round) sg2.rotateY(Math.PI / 8); solid(sg2, M.cap, n.col, false).position.y = .75 + .85 * k - .3; }
      solid(round ? new THREE.CylinderGeometry(w * .56 + .1, w * .56 + .1, .1, 8).rotateY(Math.PI / 8) : new THREE.BoxGeometry(w + .2, .1, w + .2), M.slab, grp).position.y = .05;
      const cg = round ? new THREE.CylinderGeometry(w * .56 + .09, w * .56 + .09, .08, 8) : new THREE.BoxGeometry(w + .16, .08, w + .16); if (round) cg.rotateY(Math.PI / 8);
      solid(cg, M.cap, n.head).position.y = .04; solid(new THREE.CylinderGeometry(.2, .13, .14, 12), M.cap, n.head).position.y = .15;
      if (n.wish) { const tr = new THREE.TorusGeometry(.27, .028, 8, 28); tr.rotateX(Math.PI / 2); n.ringM = new THREE.Mesh(tr, new THREE.MeshBasicMaterial({ color: FIRE.ring })); n.ringM.position.y = .2; n.head.add(n.ringM); }
      n.flame = flame(n.kind, n.head); n.flame.position.y = .2; n.fs = 1 + .12 * Math.sqrt(n.desc);
      n.ap = round ? w * .56 * .924 : w / 2;
      const pl = plate(n.id.replace(/^R-/, '')); pl.rotation.y = Math.PI / 2; pl.position.set(n.ap + .006, Math.min(n.h - .22, n.h * .8), 0); n.col.add(pl);
      grp.visible = false;
    }
    if (!n.slot) { n.light = new THREE.PointLight(n.kind === 'remix' ? 0xcdd8ff : 0xff9a4a, 0, n === root ? 9 : 5.5, 1.6); n.light.position.set(n.x, n.top + .5, n.z); scene.add(n.light); }
    if (n === root) continue;
    // 槽：贴着台面走直角，再沿柱子正面爬上去
    const p = n.parent, col = n.slot ? 0xffffff : fireOf(n.kind)[0], xf = hash(n.id) % 2, mid = xf ? V3(n.x, 0, p.z) : V3(p.x, 0, n.z);
    const A = V3(p.x, 0, p.z), Cc = V3(n.x, 0, n.z), F = V3(n.x, 0, n.z + (n.ap || n.w0 / 2));
    n.route = [[A, mid], [mid, Cc]].filter(([a, b]) => a.distanceTo(b) > .01).map(([a, b]) => strip(a, b, col, scene));
    if (!n.slot) n.route.push(strip(F, V3(F.x, n.h, F.z), col, scene, .09));
    n.len = n.route.reduce((s, r) => s + r.len, 0);
    n.bead = new THREE.Mesh(new THREE.SphereGeometry(.1, 10, 8), new THREE.MeshBasicMaterial({ color: fireOf(n.kind)[1] })); n.bead.visible = false; scene.add(n.bead);
    for (const r of n.route) r.dark.visible = false;
    if (n.from) { // 嫁接：一根架在空中的金线，两头落在碗沿上
      const a = V3(n.from.x, n.from.top, n.from.z), b = V3(n.x, n.top, n.z), c = a.clone().add(b).multiplyScalar(.5); c.y = Math.max(a.y, b.y) + 1.5;
      const tg2 = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, c, b), 48, .028, 6); n.wire = new THREE.Mesh(tg2, new THREE.MeshBasicMaterial({ color: FIRE.gold })); n.wireN = tg2.index.count; tg2.setDrawRange(0, 0); scene.add(n.wire);
    }
  }
  // 镜头：等轴测正交
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -100, 300), dir0 = V3(Math.SQRT1_2, EL, Math.SQRT1_2).normalize();
  cam.position.copy(dir0.clone().multiplyScalar(60)); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
  const Rv = V3().setFromMatrixColumn(cam.matrixWorld, 0), U = V3().setFromMatrixColumn(cam.matrixWorld, 1);
  const pts = []; for (const n of all) pts.push(V3(n.x, n.top + (n.slot ? 0 : .8), n.z)); for (const [px0, pz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) pts.push(V3(px0, -.9, pz));
  const as = pts.map(p => p.dot(Rv)), bs = pts.map(p => p.dot(U)), a0 = Math.min(...as), a1 = Math.max(...as), b0 = Math.min(...bs), b1 = Math.max(...bs);
  const asp = W / H, topPx = 300, botPx = 330, size = Math.max((b1 - b0) / (2 * (H - topPx - botPx) / H), (a1 - a0) / (2 * asp * .9));
  const bc = (b0 + b1) / 2 + ((topPx - botPx) / H) * size, center = Rv.clone().multiplyScalar((a0 + a1) / 2).addScaledVector(U, bc);
  // 火星：每一棒放一把上天。高潮前一小节全被吸回火盆，高潮那一拍一起散出去
  const PER = 18, r = rng(11), stars = [];
  for (const n of nodes) for (let k = 0; k < PER; k++) { const a = lerp(-size * asp * .96, size * asp * .96, r()), b = lerp(-size * .05, size * .95, Math.pow(r(), .8)); stars.push({ n, to: center.clone().addScaledVector(Rv, a).addScaledVector(U, b), delay: r() * 1.6, ph: r() * 6.28, sway: (r() - .5) * 1.4, burst: V3(r() - .5, r() * .8 + .2, r() - .5).normalize(), silver: n.kind === 'remix' && k < 9 }); }
  for (let k = 0; k < 160; k++) { const a = lerp(-size * asp, size * asp, r()), b = lerp(-size * .2, size, Math.pow(r(), .7)); stars.push({ n: null, extra: true, to: center.clone().addScaledVector(Rv, a).addScaledVector(U, b), delay: r() * .5, ph: r() * 6.28, sway: 0, burst: V3(r() - .5, r() * .8 + .2, r() - .5).normalize(), silver: r() < .3 }); }
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(stars.length * 3), 3)); sg.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(stars.length * 4), 4));
  const sp = new THREE.Points(sg, new THREE.PointsMaterial({ size: 9, sizeAttenuation: false, map: dot(), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false }));
  sp.frustumCulled = false; sp.renderOrder = 9; scene.add(sp);

  R.setSize(W, H, false);
  const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 }), composer = new THREE.EffectComposer(R, rt);
  composer.addPass(new THREE.RenderPass(scene, cam)); const bloom = new THREE.UnrealBloomPass(new THREE.Vector2(W, H), ...BLOOM); composer.addPass(bloom); composer.addPass(new THREE.OutputPass());
  X = { scene, cam, size, center, stars, sg, asp, bloom, shock, composer, rt, W, H };
}

function pose(F, S) {
  const { cam, size, center, asp } = X, { root, me } = S;
  const s = F.s * size * F.user.zoom;
  let tgt = V3(root.x, 1.1, root.z).lerp(center, F.m);
  if (me) tgt = tgt.lerp(V3(me.x, me.top * .6, me.z), .55);
  const az = Math.PI / 4 + .09 * Math.sin(F.T * .17 + .6) * smooth((F.T - F.C.drop) / 4) + F.user.az, d = V3(Math.sin(az), EL, Math.cos(az)).normalize();
  cam.left = -s * asp; cam.right = s * asp; cam.top = s; cam.bottom = -s; cam.position.copy(tgt).addScaledVector(d, 60); cam.lookAt(tgt); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
}

function draw(g, F, S) {
  const { nodes, slots, root, me } = S, { C, T, kick, after, gather, blast } = F, { stars, sg } = X;
  pose(F, S);
  X.bloom.strength = BLOOM[0] * (1 + 1.6 * blast + .35 * kick * after);
  for (const n of nodes) {
    const on = n.on, age = n.age, f = F.dim(n);
    if (n !== root) {
      const k = n.k; n.grp.visible = k > 0;
      const rise = easeOut(k / .45); n.col.scale.y = Math.max(.001, rise); n.head.position.y = n.h * rise;
      const q = n.q * n.len; let acc = 0, head = null;
      for (const r of n.route) { const fr = clamp((q - acc) / r.len); r.dark.visible = k > 0 || n.q > 0; r.lit.visible = fr > 0; r.lit.scale.x = Math.max(.001, fr); r.lit.material.opacity = f; if (fr > 0 && fr < 1) head = r.a.clone().addScaledVector(r.dir, fr * r.len); acc += r.len; }
      n.bead.visible = !!head && q < n.len; if (head) { n.bead.position.copy(head); if (head.y > 0) n.bead.position.z += .06; else n.bead.position.y = .06; }
      if (n.wire) n.wire.geometry.setDrawRange(0, Math.floor(n.wireN * easeOut(age / 1.1) / 3) * 3);
      if (n.ringM) n.ringM.scale.setScalar(on ? lerp(1.8, 1, easeOut((age - .2) / .4)) : .001);
    }
    n.flame.visible = on;
    const pump = 1 + .22 * kick * after, shrink = 1 - .45 * gather;
    if (on) { const fl = 1 + .09 * Math.sin(T * 9 + n.order) + .06 * Math.sin(T * 15.3 + n.order * 2), sc = (n === root ? n.fs * (1 + .4 * F.litCount / nodes.length) : n.fs) * back(age / .5) * pump * shrink * (n === root ? 1 + .5 * gather + .6 * blast : 1) * (.55 + .45 * f); n.flame.scale.set(sc * (1 + .05 * Math.sin(T * 6 + n.order)), sc * fl, sc); n.flame.rotation.z = .07 * Math.sin(T * 4.1 + n.order); }
    if (n.light) n.light.intensity = on ? (n === root ? 16 + 14 * F.litCount / nodes.length : 9) * (easeOut(age / .5) + 1.6 * Math.max(0, 1 - age / .7)) * (1 + .08 * Math.sin(T * 11 + n.order)) * pump * (1 - .6 * gather) * (1 + 2 * blast) * f : 0;
  }
  for (const s of slots) {
    const a = s.a * (F.dim(s.parent) < 1 ? .35 : 1); s.grp.visible = a > 0; for (const r of s.route) { r.dark.visible = a > 0; r.lit.visible = a > 0; r.lit.scale.x = 1; r.lit.material.opacity = a * .25; }
    s.ghost.material.opacity = a * s.hi * (.35 + .25 * Math.sin(T * 2.2 + hash(s.id) % 5)); s.ring.material.opacity = a * s.hi * .85 * (1 - s.p); s.ring.scale.setScalar(.6 + s.p * 2.1);
  }
  const sw = clamp((T - C.drop) / 1.1); X.shock.material.opacity = T >= C.drop && sw < 1 ? (1 - sw) : 0; X.shock.scale.setScalar(.5 + easeOut(sw) * X.size * 2.2);
  const P = sg.attributes.position.array, CA = sg.attributes.color.array, rootTop = V3(root.x, root.top + .4, root.z);
  stars.forEach((s, i) => {
    const n = s.n, col = s.silver ? FIRE.silver[2] : FIRE.warm[2]; let b = 0, v = null;
    if (s.extra) {
      const age = T - C.drop - s.delay * .3;
      if (age > 0) { const k = easeOut(age / 2.2); v = rootTop.clone().lerp(s.to, k).addScaledVector(s.burst, Math.sin(k * Math.PI) * X.size * .5); b = lerp(1.2, .22 + .14 * Math.sin(T * 1.7 + s.ph), smooth(age / 3)) * smooth(age / .08); }
    } else {
      const age = T - n.litT - s.delay;
      if (age > 0) {
        const k = easeOut(age / 5.5), sy = n.top + .5;
        v = V3(lerp(n.x, s.to.x, k) + Math.sin(age * 1.3 + s.ph) * s.sway * (1 - k) * .5, lerp(sy, s.to.y, k), lerp(n.z, s.to.z, k));
        if (n.kind === 'remix') { const e = easeOut(age / .9) * 1.5; v.addScaledVector(s.burst, e * (1 - k)); }
        b = lerp(1, .32 + .3 * Math.sin(T * 1.7 + s.ph), smooth(age / 4)) * smooth(age / .25);
        if (n.lit < C.drop && !me) { // 聚：被吸回火盆；散：从火盆冲回原处
          if (T < C.drop) v.lerp(rootTop, gather);
          else { const back2 = easeOut((T - C.drop) / 1.8); v = rootTop.clone().lerp(v, back2).addScaledVector(s.burst, Math.sin(back2 * Math.PI) * X.size * .35); b *= 1 + .8 * blast; }
        }
      }
    }
    b *= 1 + .5 * kick * after;
    if (!v) { v = rootTop; b = 0; }
    P[i * 3] = v.x; P[i * 3 + 1] = v.y; P[i * 3 + 2] = v.z;
    CA[i * 4] = col[0] / 255 * b; CA[i * 4 + 1] = col[1] / 255 * b; CA[i * 4 + 2] = col[2] / 255 * b; CA[i * 4 + 3] = 1;
  });
  sg.attributes.position.needsUpdate = sg.attributes.color.needsUpdate = true;
  X.composer.render();
  g.drawImage(R.domElement, 0, 0, X.W, X.H);
}

function anchor(n, S, k = 0) {
  const v = k ? V3(n.x, .1, n.z) : n.slot ? V3(n.x, n.h + .25, n.z) : V3(n.x, n.top + .45, n.z);
  const q = v.project(X.cam); return { x: (q.x + 1) / 2 * X.W, y: (1 - q.y) / 2 * X.H };
}
function dispose() {
  if (!X) return;
  X.scene.traverse(o => { o.geometry?.dispose?.(); if (o.material) { o.material.map?.dispose?.(); o.material.dispose?.(); } });
  X.rt.dispose(); X.composer.passes.forEach(p => p.dispose?.()); X = null;
}

PTF.style('lamp', {
  name: '灯阵', ok: () => !!gl(), build, draw, anchor, dispose,
  theme: { light: false, bg: '#0b0b0b', ink: [236, 236, 236], dim: [163, 163, 163], accent: [255, 150, 60], silver: [214, 226, 255],
    display: SERIF, body: SANS, mono: MONO, vignette: [8, 8, 8], frame: 'rgba(236,236,236,.1)', fig: true,
    flash: [255, 236, 200], flashA: .2, flashMode: 'lighter' }
});
})();
