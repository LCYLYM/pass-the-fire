// 画法三 · 手稿。一张印在暖白纸上的传承图：火种在正中，一圈一代往外长。
// 每一棒是一个实心圆，里面一簇火；接着做的是墨黑的圆，改成自己的是深绿的圆。名字直接标在旁边。
// 连线像图纸上的树形图：从上一棒径直出来，沿着这一代的圆弧走，再拐到这一棒。火沿着这条线一点一点走过去。
// 纸纹、网点、轴线、圆规画的圆、色标和十字校准点只做底，不抢人。
// 2D canvas，不用 WebGL。
(() => {
const { SANS, MONO, clamp, lerp, smooth, easeOut, back, rng, hash, rgba } = PTF.util;
const PAPER = [237, 232, 220], INK = [27, 26, 24], GREEN = [44, 86, 62], TINT = [146, 166, 138], RED = [218, 64, 40], DIM = [112, 108, 98];
const POST = .1; // 高潮以后整张图比之前舒展一点
let X = null;
const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

function build(S) {
  const { root, nodes, slots, W, H } = S, all = [...nodes, ...slots];
  const top = 300, bot = H - 330, cx = W / 2, cy = (top + bot) / 2;
  const D = Math.max(1, ...nodes.map(n => n.depth)), Dx = D + (slots.some(s => s.depth > D) ? .6 : 0); // 空位只往外多占半圈
  // 一代一圈：火种在中心，每一棒按它后面有多少人分到一段扇面
  const fan = (n, a0, a1) => { n.ang = (a0 + a1) / 2; let a = a0; for (const k of n.kids) { const sp = (a1 - a0) * k.w / n.w; fan(k, a, a + sp); a += sp; } };
  fan(root, -Math.PI / 2 - Math.PI, -Math.PI / 2 + Math.PI);
  const Rmax = Math.min(W * .4, (bot - top) * .47) / (1 + POST), ring = Rmax / (Dx + .1);
  for (const n of all) n.rad = n === root ? 0 : n.slot ? n.parent.rad + ring * .62 : n.depth * ring;
  // 圆的大小：火种最大；其余看后面有多少人，同时不能和同一圈的邻居挤在一起
  const byDepth = {}; for (const n of nodes) if (n !== root) (byDepth[n.depth] = byDepth[n.depth] || []).push(n);
  const cap = {}; for (const d in byDepth) { const L = byDepth[d].length; cap[d] = Math.min(ring * .4, (2 * Math.PI * d * ring / Math.max(1, L)) * .4); }
  for (const n of all) n.r = n === root ? Math.min(ring * .72, 140) : n.slot ? Math.min(ring * .26, cap[n.parent.depth] || ring * .26) : clamp(cap[n.depth] * (.78 + .1 * Math.sqrt(n.desc)), 10, cap[n.depth] * 1.15);
  const r = rng(hash(nodes.length + 'draft' + H)); for (const n of all) n.jit = r();

  // 纸：颗粒和一点脏点
  const paper = mk(W, H); { const x = paper.getContext('2d'), q = rng(11); x.fillStyle = rgba(PAPER); x.fillRect(0, 0, W, H);
    const im = x.getImageData(0, 0, W, H), d = im.data; for (let i = 0; i < d.length; i += 4) { const v = (q() - .5) * 13; d[i] += v; d[i + 1] += v; d[i + 2] += v * .9; } x.putImageData(im, 0, 0);
    for (let i = 0; i < 260; i++) { x.fillStyle = rgba(INK, .04 + q() * .14); x.beginPath(); x.arc(q() * W, q() * H, .4 + Math.pow(q(), 5) * 2.2, 0, 6.29); x.fill(); } }
  // 印刷磨损：盖在实心圆上的纸色斑点和竖纹
  const wear = mk(W, H); { const x = wear.getContext('2d'), q = rng(5);
    for (let i = 0; i < 5000; i++) { x.fillStyle = rgba(PAPER, .2 + q() * .55); const s = .5 + Math.pow(q(), 3) * 2.4; x.fillRect(q() * W, q() * H, s, s); }
    for (let i = 0; i < 180; i++) { x.strokeStyle = rgba(PAPER, .12 + q() * .22); x.lineWidth = .5 + q(); const px = q() * W, py = q() * H, l = 10 + q() * 60, a = -Math.PI / 2 + (q() - .5) * .6; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke(); }
    for (let i = 0; i < W; i += 3) if (q() < .3) { x.fillStyle = rgba(PAPER, q() * .06); x.fillRect(i, 0, 1 + q() * 1.5, H); } }
  const tile = mk(10, 10); { const x = tile.getContext('2d'); x.fillStyle = rgba(GREEN, .45); x.beginPath(); x.arc(5, 5, 2.2, 0, 6.29); x.fill(); }
  // 浅绿网点的大四分之一圆，放在人最少的那一角压住重量
  const qn = [0, 0, 0, 0]; for (const n of nodes) if (n !== root) { const x = Math.cos(n.ang), y = Math.sin(n.ang); qn[(x >= 0 ? 0 : 1) + (y >= 0 ? 0 : 2)]++; }
  const qi = qn.indexOf(Math.min(...qn)), qa = [0, Math.PI / 2, -Math.PI / 2, Math.PI][qi];
  X = { W, H, cx, cy, D: Dx, ring, Rmax, qa, paper, wear, tile, L: mk(W, H), pat: new WeakMap(), V: null };
}

// 从上一棒到这一棒：径直出来，沿圆弧走，再拐进去
function route(n, K) {
  const p = n.parent, s = 1 + K, rp = p.rad * s, rc = n.rad * s, pts = [];
  if (!p.parent) { // 火种：直接一条线出去
    for (let i = 0; i <= 8; i++) { const rr = lerp(p.r * .9, rc, i / 8); pts.push([Math.cos(n.ang) * rr, Math.sin(n.ang) * rr]); }
    return pts;
  }
  const rm = lerp(rp, rc, .5);
  pts.push([Math.cos(p.ang) * rp, Math.sin(p.ang) * rp], [Math.cos(p.ang) * rm, Math.sin(p.ang) * rm]);
  const steps = Math.max(2, Math.ceil(Math.abs(n.ang - p.ang) * 14)); for (let i = 1; i <= steps; i++) { const a = lerp(p.ang, n.ang, i / steps); pts.push([Math.cos(a) * rm, Math.sin(a) * rm]); }
  pts.push([Math.cos(n.ang) * rc, Math.sin(n.ang) * rc]);
  return pts;
}
function lens(pts) { const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return L; }
function along(g, pts, L, f) { // 画到全长的 f，返回走到的点
  if (f <= 0) return null; const want = L[L.length - 1] * Math.min(1, f);
  g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); let e = pts[0];
  for (let i = 1; i < pts.length; i++) { if (L[i] <= want) { g.lineTo(pts[i][0], pts[i][1]); e = pts[i]; continue; } const t = (want - L[i - 1]) / (L[i] - L[i - 1] || 1); e = [lerp(pts[i - 1][0], pts[i][0], t), lerp(pts[i - 1][1], pts[i][1], t)]; g.lineTo(e[0], e[1]); break; }
  g.stroke(); return e;
}
// 一簇火：水滴形，里面挖一个小的
function flame(g, x, y, s, T, seed, col, hole) {
  const w = 1 + .06 * Math.sin(T * 9 + seed), h = 1 + .08 * Math.sin(T * 7 + seed * 1.7);
  g.fillStyle = rgba(col); g.beginPath(); g.moveTo(x, y - s * h);
  g.bezierCurveTo(x + s * .6 * w, y - s * .3, x + s * .62 * w, y + s * .32, x, y + s * .6);
  g.bezierCurveTo(x - s * .62 * w, y + s * .32, x - s * .6 * w, y - s * .3, x, y - s * h); g.fill();
  if (hole) { g.fillStyle = rgba(hole); g.beginPath(); g.moveTo(x, y - s * .05); g.bezierCurveTo(x + s * .22, y + s * .15, x + s * .2, y + s * .42, x, y + s * .46); g.bezierCurveTo(x - s * .2, y + s * .42, x - s * .22, y + s * .15, x, y - s * .05); g.fill(); }
}

function draw(g, F, S) {
  const { nodes, slots, root, me } = S, { C, T, kick, after, gather } = F, W = X.W, H = X.H;
  const post = F.cold || T >= C.drop, t = T - C.drop;
  const imp = post ? (t < .16 ? easeOut(t / .16) : 1 - smooth((t - .16) / 1.2)) * (F.cold ? .3 : 1) : 0;
  const K = (post ? POST * (F.cold ? 1 : smooth(t / .7)) : 0) + .22 * imp + .01 * kick * after - .06 * gather;
  const rv = F.cold ? 1 : smooth((T - Math.max(C.S0, C.ignite)) / (2 * C.BAR)); // 底下的草图线慢慢画出来
  // 开头那一小节一上来就是整张图，慢慢退远一点
  const cs = F.cold ? lerp(.82, 1, smooth(F.v / C.BAR)) : F.s, z = 1 / (cs * F.user.zoom);
  let fx = 0, fy = 0; if (me) { fx = Math.cos(me.ang) * me.rad * (1 + K) * .45; fy = Math.sin(me.ang) * me.rad * (1 + K) * .45; }
  const V = X.V = { z, fx, fy, ox: X.cx - F.user.az * W * .6, oy: X.cy };
  const world = c => c.setTransform(z, 0, 0, z, V.ox - fx * z, V.oy - fy * z), hw = 1 / z;
  const all = [...nodes, ...slots];
  for (const n of all) {
    const rr = n.rad * (1 + K); n.px = Math.cos(n.ang) * rr; n.py = Math.sin(n.ang) * rr;
    n.sx = (n.px - fx) * z + V.ox; n.sy = (n.py - fy) * z + V.oy; n.sh = n.r * z;
    if (n !== root) { n.rt = route(n, K); n.rl = lens(n.rt); }
  }
  const pat = c => { let p = X.pat.get(c); if (!p) { p = c.createPattern(X.tile, 'repeat'); X.pat.set(c, p); } return p; };

  g.drawImage(X.paper, 0, 0);
  world(g); g.lineCap = 'butt';
  const R = X.Rmax * (1 + K), ring = X.ring * (1 + K);
  // ---- 底：浅绿网点、轴线、每一代一圈细圆、圆规画的外圈
  { const Rq = R * 1.02 * rv; if (Rq > 1) { g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, Rq, X.qa, X.qa + Math.PI / 2); g.closePath(); g.fillStyle = rgba(TINT, .3); g.fill(); g.fillStyle = pat(g); g.fill(); } }
  const line = (x1, y1, x2, y2, a) => { g.strokeStyle = rgba(INK, a); g.lineWidth = hw; g.beginPath(); g.moveTo(x1, y1); g.lineTo(lerp(x1, x2, rv), lerp(y1, y2, rv)); g.stroke(); };
  const ex = W * .47 / z + Math.abs(fx), ey = H * .42 / z + Math.abs(fy);
  line(0, 0, -ex, 0, .45); line(0, 0, ex, 0, .45); line(0, 0, 0, -ey, .45); line(0, 0, 0, ey, .45);
  for (let d = 1; d <= Math.floor(X.D); d++) { g.strokeStyle = rgba(INK, .16); g.lineWidth = hw; g.beginPath(); g.arc(0, 0, d * ring, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * rv); g.stroke(); }
  g.strokeStyle = rgba(INK, .45); g.lineWidth = 1.2 * hw; g.beginPath(); g.arc(0, 0, R * 1.08, Math.PI / 2, Math.PI / 2 + Math.PI * 2 * rv); g.stroke();
  g.setLineDash([1.5 * hw, 7 * hw]); g.strokeStyle = rgba(INK, .4); g.beginPath(); g.arc(0, 0, R * 1.22, -Math.PI, -Math.PI + Math.PI * 1.3 * rv); g.stroke(); g.setLineDash([]);

  // ---- 连线：还没接的是浅虚线；接上的是墨线
  g.setLineDash([4 * hw, 5 * hw]); g.strokeStyle = rgba(INK, .2); g.lineWidth = hw;
  for (const n of nodes) if (n !== root && !n.on && !(n.q > 0)) along(g, n.rt, n.rl, 1);
  for (const s of slots) if (s.a > 0) { g.strokeStyle = rgba(INK, .5 * s.a); along(g, s.rt, s.rl, s.a); }
  g.setLineDash([]); g.lineJoin = 'round';
  for (const n of nodes) if (n !== root && n.q > 0) { g.strokeStyle = rgba(n.kind === 'remix' ? GREEN : INK, .85 * F.dim(n)); g.lineWidth = 2.2 * hw + .9; along(g, n.rt, n.rl, n.q); }
  // ---- 搬过来的：一段深绿虚线
  for (const n of nodes) if (n.from && n.on) { g.strokeStyle = rgba(GREEN, .85 * F.dim(n)); g.lineWidth = 1.6 * hw; g.setLineDash([6 * hw, 5 * hw]); g.beginPath(); g.moveTo(n.from.px, n.from.py); g.quadraticCurveTo((n.from.px + n.px) * .35, (n.from.py + n.py) * .35, n.px, n.py); g.stroke(); g.setLineDash([]); }
  // ---- 还没轮到的人：虚线圆
  for (const n of nodes) if (!n.on) { g.strokeStyle = rgba(INK, .22 + .5 * (n.k || 0)); g.lineWidth = hw; g.setLineDash(n.k > 0 ? [] : [3 * hw, 4 * hw]); g.beginPath(); g.arc(n.px, n.py, n.r, 0, 6.29); g.stroke(); g.setLineDash([]); }

  // ---- 实心圆：画在一层上，盖一层印刷磨损
  const lg = X.L.getContext('2d'); lg.setTransform(1, 0, 0, 1, 0, 0); lg.globalCompositeOperation = 'source-over'; lg.clearRect(0, 0, W, H); world(lg);
  const stamp = n => { const e = easeOut(n.age / .3), p = n.parent; return { ox: p ? (p.px - n.px) * .4 * (1 - e) : 0, oy: p ? (p.py - n.py) * .4 * (1 - e) : 0, sc: lerp(.4, 1, back(n.age / .36)) }; };
  for (const n of nodes) {
    if (!n.on) continue; const st = n.st = stamp(n);
    lg.fillStyle = rgba(n.kind === 'remix' ? GREEN : INK, F.dim(n)); lg.beginPath(); lg.arc(n.px + st.ox + 1.5 * hw, n.py + st.oy + hw, n.r * st.sc, 0, 6.29); lg.fill();
  }
  lg.setTransform(1, 0, 0, 1, 0, 0); lg.globalCompositeOperation = 'source-atop'; lg.drawImage(X.wear, 0, 0); lg.globalCompositeOperation = 'source-over';
  g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(X.L, 0, 0); world(g);
  // 套印：细线圈和实心圆差一点没对齐
  g.strokeStyle = rgba(INK, .45); g.lineWidth = hw;
  for (const n of nodes) if (n.on && n.age > .3) { g.beginPath(); g.arc(n.px - hw, n.py - hw, n.r, 0, 6.29); g.stroke(); }

  // ---- 火：每个亮了的圆里一簇。火种最大，里面再套一圈米白
  const pump = 1 + .12 * kick * after;
  for (const n of nodes) {
    if (!n.on) continue; const st = n.st, x = n.px + st.ox, y = n.py + st.oy;
    if (n === root) {
      const s = n.r * .52 * (1 + .25 * gather + .3 * F.blast) * pump * st.sc;
      g.strokeStyle = rgba(PAPER, .9); g.lineWidth = n.r * .05; g.beginPath(); g.arc(x, y, n.r * .74 * st.sc, 0, 6.29); g.stroke();
      flame(g, x, y + s * .1, s, T, 3, RED, INK); continue;
    }
    const s = n.r * .62 * clamp(n.age / .25) * pump * st.sc;
    g.globalAlpha = F.dim(n); flame(g, x, y + s * .12, s, T, n.jit * 40, RED, n.kind === 'remix' ? GREEN : INK); g.globalAlpha = 1;
  }
  // ---- 替人实现了愿望：圆的右上角盖一个红章，里面一个勾
  for (const n of nodes) {
    if (!n.on || !n.wish || n.age < .3) continue; const st = n.st, e = back(clamp((n.age - .3) / .35));
    const mr = Math.max(n.r * .3, 8 * hw) * e, mx = n.px + st.ox + n.r * .74, my = n.py + st.oy - n.r * .74;
    g.globalAlpha = F.dim(n); g.fillStyle = rgba(RED); g.strokeStyle = rgba(PAPER); g.lineWidth = Math.max(mr * .22, 1.5 * hw);
    g.beginPath(); g.arc(mx, my, mr, 0, 6.29); g.fill(); g.stroke();
    g.lineWidth = Math.max(mr * .2, 1.2 * hw); g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); g.moveTo(mx - mr * .45, my + mr * .02); g.lineTo(mx - mr * .1, my + mr * .36); g.lineTo(mx + mr * .48, my - mr * .32); g.stroke(); g.lineCap = 'butt'; g.globalAlpha = 1;
  }

  // ---- 火沿着线走：接力时红点从上一棒走到这一棒；高潮以后一拍往外走一代
  const front = post && !F.cold ? (t / C.B) % (Math.floor(X.D) + 2) : -9;
  g.lineCap = 'round';
  for (const n of nodes) {
    if (n === root) continue; let f = 0, a = 1;
    if (n.q > 0 && !n.on) f = n.q; else if (n.on && n.age < C.B && !F.cold) { f = 1; a = 1 - n.age / C.B; }
    const fr = front - (n.depth - 1); if (n.on && fr > 0 && fr < 1) { f = fr; a = .9; }
    if (f <= 0) continue;
    g.strokeStyle = rgba(RED, a * F.dim(n)); g.lineWidth = 3 * hw + .8; const e = along(g, n.rt, n.rl, f);
    if (e && f < 1) { g.fillStyle = rgba(RED, a); g.beginPath(); g.arc(e[0], e[1], 5 * hw + 1, 0, 6.29); g.fill(); }
  }
  g.lineCap = 'butt';
  // ---- 聚：每一棒拉一根红线回火种
  if (gather > 0) { g.strokeStyle = rgba(RED, gather * .55); g.lineWidth = hw; g.beginPath(); for (const n of nodes) if (n.on && n !== root) { g.moveTo(n.px, n.py); g.lineTo(0, 0); } g.stroke(); }
  // ---- 空位：一个虚线圆，里面一个十字，跟着拍子荡一圈；邀请时那一圈是红的
  for (const s of slots) {
    if (!(s.a > 0)) continue; const a = s.a * s.hi * (F.dim(s.parent) < 1 ? .35 : 1);
    g.strokeStyle = rgba(INK, .75 * a); g.lineWidth = 1.5 * hw; g.setLineDash([5 * hw, 4 * hw]); g.beginPath(); g.arc(s.px, s.py, s.r, 0, 6.29); g.stroke(); g.setLineDash([]);
    const c = s.r * .45; g.lineWidth = hw; g.beginPath(); g.moveTo(s.px - c, s.py); g.lineTo(s.px + c, s.py); g.moveTo(s.px, s.py - c); g.lineTo(s.px, s.py + c); g.stroke();
    g.strokeStyle = rgba(s.hi >= 1 ? RED : INK, a * (1 - s.p) * .8); g.beginPath(); g.arc(s.px, s.py, s.r * (1 + 1.1 * s.p), 0, 6.29); g.stroke();
  }
  // ---- 高潮那一拍：三圈红色同心圆从火种荡开
  if (post) for (let i = 0; i < 3; i++) { const tt = t - i * .13; if (tt <= 0 || tt > 1.1) continue; g.strokeStyle = rgba(RED, (1 - tt / 1.1) * .8); g.lineWidth = (3 - 1.8 * tt) * hw; g.beginPath(); g.arc(0, 0, lerp(root.r, R * 1.5, easeOut(tt / 1.1)), 0, 6.29); g.stroke(); }

  // ---- 屏幕上固定的：十字校准点、色标（黑 = 接着做，绿 = 改成自己的，虚线 = 空位，红章 = 有人想要的）
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = rv;
  const cross = (x, y, s) => { g.strokeStyle = rgba(INK, .75); g.lineWidth = 1.5; g.beginPath(); g.moveTo(x - s, y); g.lineTo(x + s, y); g.moveTo(x, y - s); g.lineTo(x, y + s); g.stroke(); };
  cross(W - 76, 300, 20); cross(76, H - 352, 20);
  const sx = 86, sy = H - 520; g.fillStyle = rgba(INK); g.beginPath(); g.arc(sx, sy, 13, 0, 6.29); g.fill(); g.fillStyle = rgba(GREEN); g.beginPath(); g.arc(sx, sy + 38, 13, 0, 6.29); g.fill();
  g.strokeStyle = rgba(INK, .8); g.lineWidth = 1.5; g.setLineDash([4, 3]); g.beginPath(); g.arc(sx, sy + 76, 13, 0, 6.29); g.stroke(); g.setLineDash([]);
  g.fillStyle = rgba(RED); g.beginPath(); g.arc(sx, sy + 114, 9, 0, 6.29); g.fill(); g.strokeStyle = rgba(PAPER); g.lineWidth = 2; g.lineCap = 'round'; g.beginPath(); g.moveTo(sx - 4, sy + 114); g.lineTo(sx - 1, sy + 117); g.lineTo(sx + 4.5, sy + 111); g.stroke(); g.lineCap = 'butt';
  g.font = `18px ${SANS}`; g.textAlign = 'left'; g.fillStyle = rgba(DIM); g.fillText('接着做', sx + 26, sy + 6); g.fillText('改成自己的', sx + 26, sy + 44); g.fillText('还空着', sx + 26, sy + 82); g.fillText('有人想要的', sx + 26, sy + 120);
  g.globalAlpha = 1;
}

function anchor(n, S, k = 0) {
  if (!X || !X.V || n.sx == null) return null;
  return k ? { x: n.sx, y: n.sy } : { x: n.sx, y: n.sy - n.sh };
}
// 名字：亮了就标在旁边，往外的方向放；放不下就换个方向，再放不下就不放
function labels(g, F, S, { boxes }) {
  const W = X.W, H = X.H, V = X.V; if (!V) return;
  const O = { x: -V.fx * V.z + V.ox, y: -V.fy * V.z + V.oy };
  boxes.push({ x: 60, y: H - 545, w: 150, h: 160 });
  for (const n of [...S.nodes, ...S.slots]) if (n.sx != null && (n.on || n.a > 0)) boxes.push({ x: n.sx - n.sh, y: n.sy - n.sh, w: 2 * n.sh, h: 2 * n.sh });
  const put = (s, size, n, a, col, weight = 400) => {
    if (a <= 0 || n.sx == null) return; g.font = `${weight} ${size}px ${SANS}`; const w = g.measureText(s).width, h = size + 8;
    let dx = n.sx - O.x, dy = n.sy - O.y, d = Math.hypot(dx, dy); if (d < 1) { dx = 0; dy = 1; d = 1; } dx /= d; dy /= d;
    const cands = [[dx, dy], [dx >= 0 ? 1 : -1, 0], [dx >= 0 ? -1 : 1, 0], [0, dy >= 0 ? 1 : -1], [0, dy >= 0 ? -1 : 1]];
    for (const [ux, uy] of cands) for (const gap of [8, 26]) {
      const r = n.sh + gap, cx = n.sx + ux * r, cy = n.sy + uy * r;
      const x = Math.abs(ux) < .35 ? cx - w / 2 : ux > 0 ? cx : cx - w, y = Math.abs(uy) < .35 ? cy - h / 2 : uy > 0 ? cy : cy - h;
      const b = { x: x - 3, y, w: w + 6, h };
      if (b.x < 40 || b.x + b.w > W - 40 || b.y < 255 || b.y + b.h > H - 300 || boxes.some(o => b.x < o.x + o.w && o.x < b.x + b.w && b.y < o.y + o.h && o.y < b.y + b.h)) continue;
      boxes.push(b); g.textAlign = 'left'; g.fillStyle = rgba(PAPER, .75 * a); g.fillRect(b.x, b.y + 2, b.w, b.h - 4); g.fillStyle = rgba(col, a); g.fillText(s, x, y + h / 2 + size * .36); return;
    }
  };
  const newest = [...S.nodes].reverse().find(n => n.on && n !== S.root);
  put(S.root.by, 24, S.root, S.root.on ? 1 : 0, INK, 600);
  if (S.me) put(S.me.by, 24, S.me, 1, RED, 600);
  if (newest && newest !== S.me && newest.age < 1.2) put(newest.by, 24, newest, 1, newest.kind === 'remix' ? GREEN : INK, 600);
  for (const n of S.nodes) if (n !== S.root && n !== S.me && n !== newest && n.on) put(n.by, 21, n, .85 * F.dim(n), n.kind === 'remix' ? GREEN : INK);
  if (newest && newest !== S.me && newest.age >= 1.2) put(newest.by, 21, newest, .85 * F.dim(newest), newest.kind === 'remix' ? GREEN : INK);
  for (const s of S.slots) if (s.a > 0) put(s.text, 21, s, s.a * .85, DIM);
}

PTF.style('draft', {
  name: '手稿', build, draw, anchor, labels, dispose() { X = null; },
  theme: { light: true, bg: '#ede8dc', ink: INK, dim: DIM, accent: RED, silver: GREEN,
    display: SANS, weight: 700, body: SANS, mono: MONO, vignette: PAPER, frame: null, fig: false, flash: null }
});
})();
