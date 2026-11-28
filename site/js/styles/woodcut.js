// 画法三 · 剪影。木刻版画：几块平涂的颜色，大片黑色剪影，全是尖角。
// 一棵黑色的树从火种里长出来，每一棒是一根尖枝，枝头一簇棱角分明的火。夜里是靛黑的天，刻刀痕从火里放射出去。
// 高潮那一拍天一下翻成朱红，背后炸开一圈米白的放射光，四角星撒满天。纸纹和一点套色错位让它像印出来的。
// 2D canvas，不用 WebGL。
(() => {
const { SERIF, SANS, MONO, clamp, lerp, smooth, easeOut, easeIn, back, rng, hash, rgba } = PTF.util;
const BLACK = [16, 13, 12], CREAM = [241, 229, 203], NIGHT = [27, 29, 44], NIGHT2 = [46, 48, 68], RED = [206, 58, 30], RED2 = [168, 40, 22], PALE = [196, 210, 226];
let X = null;

function build(S) {
  const { root, all, nodes, W, H } = S, r = rng(hash(nodes.length + 'wood' + H));
  const ground = H * (H > 1600 ? .76 : .74), D = Math.max(1, ...all.map(n => n.depth));
  // 树：火种在地上，后来的人按扇面往上长。左右和上下各自定步长，长成一个尖顶的冠
  const bx = W / 2, by = ground - 20, rx = (W / 2 - 90) / D, ry = (by - 380) / D;
  const place = (n, a0, a1) => { const a = (a0 + a1) / 2; n.ang = a; if (n === root) { n.px = bx; n.py = by; } else { const d = n.slot ? n.depth - .3 : n.depth, j = (rng(hash(n.id))() - .5) * .12; n.px = bx + Math.cos(a + j) * d * rx; n.py = by + Math.sin(a + j) * d * ry; } let s = a0; for (const k of n.kids) { const sp = (a1 - a0) * k.w / n.w; place(k, s, s + sp); s += sp; } };
  place(root, -Math.PI + .2, -.2);
  // 每根枝：从父亲那里出发，中间拐一个硬弯，到枝头收成一个尖
  for (const n of all) {
    if (n === root) continue; const p = n.parent, dx = n.px - p.px, dy = n.py - p.py, rr = rng(hash(n.id + 'k'));
    n.elbow = [p.px + dx * .55 + dy * (rr() - .5) * .35, p.py + dy * .55 - dx * (rr() - .5) * .35];
    n.thick = n.slot ? 3 : 9 + 6 * Math.sqrt(n.desc + 1);
    n.fs = n.slot ? 0 : 22 + 7 * Math.sqrt(n.desc);
  }
  root.fs = 80;
  // 地面：一条锯齿山脊，尖峰；两边各一座压过来的大山，尖顶
  const ridge = []; for (let x = -W; x <= 2 * W; x += 30 + r() * 60) {
    let y = ground + (r() < .3 ? -40 - r() * 70 : -r() * 26);
    if (x > -40 && x < 260) y = Math.min(y, ground - 520 + Math.abs(x - 70) * 2.6); // 左边大山
    if (x > W - 300 && x < W + 60) y = Math.min(y, ground - 380 + Math.abs(x - (W - 60)) * 1.9); // 右边
    ridge.push([x, y]);
  }
  ridge.push([70, ground - 520], [W - 60, ground - 380]); ridge.sort((a, b) => a[0] - b[0]);
  // 天：夜里和高潮之后两块版，各画一次。刻刀痕从火种往外放射
  const sky = (base, cut) => {
    const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), rr = rng(9);
    x.fillStyle = rgba(base); x.fillRect(0, 0, W, H); x.strokeStyle = rgba(cut); x.lineCap = 'butt';
    for (let i = 0; i < 520; i++) { const a = -Math.PI * rr(), d = 120 + Math.pow(rr(), .7) * H * .95, l = 14 + rr() * 46, px = bx + Math.cos(a) * d, py = by + Math.sin(a) * d; x.lineWidth = 1 + rr() * 2.2; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke(); }
    return c;
  };
  // 纸纹：一层颗粒，正片叠底
  const grain = document.createElement('canvas'); grain.width = W; grain.height = H; { const x = grain.getContext('2d'), im = x.createImageData(W, H), d = im.data, rr = rng(3); for (let i = 0; i < d.length; i += 4) { const v = 200 + rr() * 55; d[i] = v; d[i + 1] = v * .98; d[i + 2] = v * .93; d[i + 3] = rr() < .5 ? 26 : 0; } x.putImageData(im, 0, 0); }
  const stars = []; for (let i = 0; i < 26 * Math.max(4, nodes.length) && i < 900; i++) { const a = -Math.PI * (.04 + .92 * r()), d = (.25 + .85 * Math.pow(r(), .6)) * Math.min(W * .62, by - 300) / .9; stars.push({ owner: nodes[i % nodes.length], tx: bx + Math.cos(a) * d * 1.15, ty: by + Math.sin(a) * d, s: 3 + Math.pow(r(), 3) * 12, ph: r() * 6.28, delay: r() * .5 }); }
  X = { ground, ridge, bx, by, night: sky(NIGHT, NIGHT2), day: sky(RED, RED2), grain, stars, W, H, cx: W / 2, cy: (300 + ground) / 2, view: null };
}

function view(F, S) {
  const { root, me } = S, z = 1 / (F.s * F.user.zoom);
  let fx = lerp(root.px, X.cx, F.m), fy = lerp(root.py - 60, X.cy, F.m);
  if (me) { fx = lerp(fx, me.px, .55); fy = lerp(fy, me.py, .55); }
  return { z, fx, fy, ox: X.cx - F.user.az * X.W * .6, oy: X.cy };
}
const toScreen = (V, x, y) => ({ x: (x - V.fx) * V.z + V.ox, y: (y - V.fy) * V.z + V.oy });

// 一簇火：几根尖舌头，外圈朱红，里面米白，两层错开一点像套色没对准
function flame(g, x, y, s, T, seed, inner, outer) {
  const tongues = 5, pts = [];
  for (let i = 0; i <= tongues * 2; i++) {
    const u = i / (tongues * 2), ax = lerp(-s * .55, s * .55, u), tip = i % 2 === 1;
    const h = tip ? s * (.7 + .5 * Math.sin(u * Math.PI)) * (1 + .18 * Math.sin(T * 9 + seed + i)) : s * (.15 + .2 * Math.sin(u * Math.PI));
    pts.push([x + ax + (tip ? Math.sin(T * 5 + i + seed) * s * .06 : 0), y - h]);
  }
  const shape = (k, dx, dy) => { g.beginPath(); g.moveTo(x - s * .5 * k + dx, y + dy); for (const [px, py] of pts) g.lineTo(x + (px - x) * k + dx, y + (py - y) * k + dy); g.lineTo(x + s * .5 * k + dx, y + dy); g.closePath(); g.fill(); };
  g.fillStyle = rgba(outer); shape(1, 2.5, 1.5);
  g.fillStyle = rgba(inner); shape(.62, 0, 0);
}
function star4(g, x, y, s) { const t = s * .22; g.beginPath(); g.moveTo(x, y - s); g.lineTo(x + t, y - t); g.lineTo(x + s, y); g.lineTo(x + t, y + t); g.lineTo(x, y + s); g.lineTo(x - t, y + t); g.lineTo(x - s, y); g.lineTo(x - t, y - t); g.closePath(); g.fill(); }
// 一根枝：根部有宽度，枝头收成尖，中间那个弯也是尖的
function branch(g, p, n, w, k) {
  const [ex, ey] = n.elbow, tx = lerp(p.px, n.px, 1), ty = n.py, len1 = Math.hypot(ex - p.px, ey - p.py), len2 = Math.hypot(tx - ex, ty - ey), L = (len1 + len2) * k;
  let mx = ex, my = ey, qx = tx, qy = ty;
  if (L < len1) { mx = lerp(p.px, ex, L / len1); my = lerp(p.py, ey, L / len1); qx = mx; qy = my; } else { const f = (L - len1) / len2; qx = lerp(ex, tx, f); qy = lerp(ey, ty, f); }
  const nx = -(my - p.py) / (len1 || 1), ny = (mx - p.px) / (len1 || 1);
  g.beginPath(); g.moveTo(p.px + nx * w, p.py + ny * w); g.lineTo(mx + nx * w * .45, my + ny * w * .45); g.lineTo(qx, qy); g.lineTo(mx - nx * w * .45, my - ny * w * .45); g.lineTo(p.px - nx * w, p.py - ny * w); g.closePath(); g.fill();
  return [mx, my, qx, qy];
}

function draw(g, F, S) {
  const { nodes, slots, root } = S, { C, T, kick, after, gather } = F, W = X.W, H = X.H, day = T >= C.drop || F.cold;
  const V = X.view = view(F, S);
  g.drawImage(day ? X.day : X.night, 0, 0);
  const rs = toScreen(V, root.px, root.py);
  // 放射光：高潮那一拍炸开，然后慢慢转。「聚」之前那一小节，夜空里先出现收拢的暗纹
  if (day) {
    const age = T - C.drop, grow = F.cold ? 1 : easeOut(age / .35), rot = age * .04 + .02 * kick * after, rays = 16;
    g.fillStyle = rgba(CREAM, .92);
    for (let i = 0; i < rays; i++) { const a0 = -Math.PI + (i + .5) / rays * Math.PI + rot, a1 = a0 + Math.PI / rays * .55 * (1 + .2 * kick * after), R = H * 1.6 * grow; g.beginPath(); g.moveTo(rs.x, rs.y); g.lineTo(rs.x + Math.cos(a0) * R, rs.y + Math.sin(a0) * R); g.lineTo(rs.x + Math.cos(a1) * R, rs.y + Math.sin(a1) * R); g.closePath(); g.fill(); }
  } else if (gather > 0) {
    g.fillStyle = rgba(NIGHT2, gather); const rays = 16, R = H * 1.6 * (1 - .5 * gather);
    for (let i = 0; i < rays; i++) { const a0 = -Math.PI + (i + .5) / rays * Math.PI, a1 = a0 + Math.PI / rays * .3; g.beginPath(); g.moveTo(rs.x, rs.y); g.lineTo(rs.x + Math.cos(a0) * R, rs.y + Math.sin(a0) * R); g.lineTo(rs.x + Math.cos(a1) * R, rs.y + Math.sin(a1) * R); g.closePath(); g.fill(); }
  }

  g.save(); g.setTransform(V.z, 0, 0, V.z, V.ox - V.fx * V.z, V.oy - V.fy * V.z);
  // 星：每一棒亮时往天上撒几颗；「聚」时被吸回火里；高潮那一拍一起冲出去，变大
  for (const s of X.stars) {
    const o = s.owner; if (!o.on && !F.cold) continue;
    let x, y, sz = s.s, a = 1;
    if (!day) { const k = easeOut((o.age - s.delay) / 2.2); if (k <= 0) continue; x = lerp(o.px, s.tx, k); y = lerp(o.py, s.ty, k); sz *= .55; x = lerp(x, root.px, easeIn(gather)); y = lerp(y, root.py - 40, easeIn(gather)); a = 1 - .3 * gather; }
    else { const k = F.cold ? easeOut((T - C.drop) / .9 + .25) : easeOut((T - C.drop - s.delay * .2) / 1.1); x = lerp(root.px, s.tx, k); y = lerp(root.py - 40, s.ty, k); sz *= (1 + .9 * Math.max(0, 1 - (T - C.drop) / .5)) * (1 + .3 * kick * after) * (.85 + .15 * Math.sin(T * 2 + s.ph)); }
    g.fillStyle = rgba(day ? CREAM : CREAM, a * (day ? 1 : .8)); star4(g, x, y, sz);
    if (day) { g.fillStyle = rgba(BLACK, .9); star4(g, x + 1.5, y + 1.5, sz * .28); }
  }
  // 地：黑的，一直铺到画面外
  g.fillStyle = rgba(BLACK); g.beginPath(); g.moveTo(-W, H * 3); for (const [x, y] of X.ridge) g.lineTo(x, y); g.lineTo(2 * W, H * 3); g.closePath(); g.fill();
  // 树
  const tips = [];
  for (const n of [...nodes, ...slots]) {
    if (n === root) continue;
    const k = n.slot ? n.a : n.k; if (!(k > 0)) continue;
    const f = n.slot ? 1 : F.dim(n);
    if (n.slot) { // 空位：一根还没长全的枝，只刻出轮廓
      g.strokeStyle = rgba(CREAM, .75 * n.a * n.hi); g.lineWidth = 2; g.lineJoin = 'miter';
      const p = n.parent; g.setLineDash([10, 7]); g.beginPath(); g.moveTo(p.px, p.py); g.lineTo(n.elbow[0], n.elbow[1]); g.lineTo(n.px, n.py); g.stroke(); g.setLineDash([]);
      const e = 9 + 18 * n.p; g.strokeStyle = rgba(CREAM, n.a * (1 - n.p)); g.beginPath(); g.moveTo(n.px, n.py - e); g.lineTo(n.px + e * .6, n.py); g.lineTo(n.px, n.py + e); g.lineTo(n.px - e * .6, n.py); g.closePath(); g.stroke();
      continue;
    }
    g.fillStyle = rgba(BLACK); const [mx, my, qx, qy] = branch(g, n.parent, n, n.thick, easeOut(k));
    // 枝上刻一道米白的线：火沿着它走
    if (n.q > 0) { g.strokeStyle = rgba(n.kind === 'remix' ? PALE : CREAM, .9 * f); g.lineWidth = Math.max(1.5, n.thick * .22); g.beginPath(); const p = n.parent, L1 = Math.hypot(n.elbow[0] - p.px, n.elbow[1] - p.py), L2 = Math.hypot(n.px - n.elbow[0], n.py - n.elbow[1]), L = (L1 + L2) * n.q; g.moveTo(p.px, p.py); if (L < L1) g.lineTo(lerp(p.px, n.elbow[0], L / L1), lerp(p.py, n.elbow[1], L / L1)); else { g.lineTo(n.elbow[0], n.elbow[1]); g.lineTo(lerp(n.elbow[0], n.px, (L - L1) / L2), lerp(n.elbow[1], n.py, (L - L1) / L2)); } g.stroke(); }
    if (n.on) tips.push(n);
  }
  // 搬过来的：一道刻出来的折线
  for (const n of nodes) if (n.from && n.on) { const k = easeOut(n.age / .8), a = n.from, mx = (a.px + n.px) / 2, my = Math.min(a.py, n.py) - 60; g.strokeStyle = rgba(CREAM, .85 * F.dim(n)); g.lineWidth = 2.5; g.beginPath(); g.moveTo(a.px, a.py); if (k < .5) g.lineTo(lerp(a.px, mx, k * 2), lerp(a.py, my, k * 2)); else { g.lineTo(mx, my); g.lineTo(lerp(mx, n.px, k * 2 - 1), lerp(my, n.py, k * 2 - 1)); } g.stroke(); }
  // 树干：火种底下一大块黑，往地里扎
  g.fillStyle = rgba(BLACK); g.beginPath(); g.moveTo(root.px - 70, X.ground + 40); g.lineTo(root.px - 18, root.py - 30); g.lineTo(root.px, root.py - 70); g.lineTo(root.px + 18, root.py - 30); g.lineTo(root.px + 80, X.ground + 40); g.closePath(); g.fill();
  // 枝头的火
  const pump = 1 + .25 * kick * after;
  for (const n of tips) { const sc = n.fs * back(n.age / .4) * pump * (1 - .4 * gather) * (.5 + .5 * F.dim(n)); flame(g, n.px, n.py + sc * .15, sc, T, hash(n.id) % 50, n.kind === 'remix' ? PALE : CREAM, RED); if (n.wish) { g.fillStyle = rgba(RED); g.beginPath(); g.moveTo(n.px + sc * .5, n.py - sc * .2); g.lineTo(n.px + sc * 1.2, n.py - sc * .05); g.lineTo(n.px + sc * .5, n.py + sc * .1); g.closePath(); g.fill(); } }
  // 火种：一大簇
  if (root.on) { const sc = root.fs * back(root.age / .5) * (1 + .35 * gather + .5 * F.blast) * pump * (1 + .25 * (F.litCount / nodes.length)); flame(g, root.px, root.py + 6, sc, T, 7, CREAM, RED); }
  g.restore();

  // 上面一条黑边，像版画的留边；字压在上面
  g.fillStyle = rgba(BLACK); g.fillRect(0, 0, W, 262); g.fillStyle = rgba(CREAM, .85); g.fillRect(56, 262, W - 112, 3);
  g.globalCompositeOperation = 'multiply'; g.drawImage(X.grain, 0, 0); g.globalCompositeOperation = 'source-over';
}

function anchor(n, S, k = 0) {
  const V = X.view; if (!V) return null;
  return k ? toScreen(V, n.px, n.py) : toScreen(V, n.px, n.py - (n.fs || 10) * .9);
}
// 名字：米白字，黑色描边，压在什么颜色上都看得清
function labels(g, F, S, { boxes }) {
  const put = (s, size, p, r, a) => {
    if (!p || a <= 0) return; g.font = `${size}px ${SANS}`; const w = g.measureText(s).width, h = size + 6;
    for (const [x, y] of [[p.x + r, p.y - h / 2], [p.x - r - w, p.y - h / 2], [p.x - w / 2, p.y - r - h]]) {
      const b = { x: x - 4, y, w: w + 8, h };
      if (b.x < 40 || b.x + b.w > X.W - 40 || b.y < 280 || b.y + b.h > X.H - 40 || boxes.some(o => b.x < o.x + o.w && o.x < b.x + b.w && b.y < o.y + o.h && o.y < b.y + b.h)) continue;
      boxes.push(b); g.textAlign = 'left'; g.lineJoin = 'round'; g.lineWidth = 6; g.strokeStyle = rgba(BLACK, a); g.strokeText(s, x, y + size * .86); g.fillStyle = rgba(CREAM, a); g.fillText(s, x, y + size * .86); return;
    }
  };
  for (const s of S.slots) if (s.a > 0) put(s.text, 22, anchor(s, S), 14, s.a);
  if (F.names > 0) for (const n of S.nodes) if (n !== S.root && n.on) put(n.by, 20, anchor(n, S), 14, (S.me === n ? 1 : F.names * .9) * F.dim(n));
}

PTF.style('silhouette', {
  name: '剪影', build, draw, anchor, labels, dispose() { X = null; },
  theme: { light: false, bg: '#100d0c', ink: CREAM, dim: [196, 176, 150], accent: [236, 92, 52], silver: PALE,
    display: SERIF, weight: 900, body: SANS, mono: MONO, vignette: null, frame: null, fig: false, flash: null, quoteY: .1 }
});
})();
