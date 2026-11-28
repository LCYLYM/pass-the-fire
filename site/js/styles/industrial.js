// 画法二 · 工业。一张平面的工艺流程图：纸、坐标格、黑色空心管道、方块仪表。火是安全橙，沿管道灌过去；改成自己的那一支是钴蓝。
// 高潮那一拍整张纸硬切成橙色，坐标格上的十字从火种开始一圈圈亮开，就是这一版的满天星。
// 全部用 2D canvas 画，不用 WebGL，所以渲染快。
(() => {
const { SANS, MONO, clamp, lerp, smooth, easeOut, back, rng, hash, rgba } = PTF.util;
const PAPER = [232, 230, 223], INK = [24, 23, 20], ORANGE = [255, 86, 18], COBALT = [36, 72, 214];
let X = null;

// 把一条折线按长度走，用来画「灌到哪了」和流动的箭头
function poly(pts) { const segs = []; let L = 0; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < .5) continue; segs.push({ a, b, l, L }); L += l; } return { pts, segs, len: L }; }
function at(P, d) { for (const s of P.segs) if (d <= s.L + s.l) { const f = (d - s.L) / s.l; return [lerp(s.a[0], s.b[0], f), lerp(s.a[1], s.b[1], f), s]; } const s = P.segs[P.segs.length - 1]; return s ? [s.b[0], s.b[1], s] : [0, 0, null]; }
function stroke(g, P, upto = Infinity) {
  if (!P.segs.length) return; g.beginPath(); g.moveTo(P.segs[0].a[0], P.segs[0].a[1]);
  for (const s of P.segs) { if (upto <= s.L) break; if (upto >= s.L + s.l) g.lineTo(s.b[0], s.b[1]); else { const p = at(P, upto); g.lineTo(p[0], p[1]); break; } }
  g.stroke();
}

function build(S) {
  const { root, all, nodes, W, H } = S;
  // 从上往下的树：叶子排成一排，父亲在孩子中间；深度一层一行
  let leaf = 0; const walk = n => { if (!n.kids.length) n.ux = leaf++; else { n.kids.forEach(walk); n.ux = (n.kids[0].ux + n.kids[n.kids.length - 1].ux) / 2; } }; walk(root);
  const D = Math.max(1, ...all.map(n => n.depth)), L = Math.max(1, leaf - 1);
  const x0 = 110, x1 = W - 110, y0 = 360, y1 = H - 400, colW = (x1 - x0) / L, rowH = (y1 - y0) / D;
  const b = clamp(Math.min(leaf > 1 ? colW * .6 : 60, rowH * .34), 14, 60);
  for (const n of all) { n.px = leaf > 1 ? x0 + n.ux * colW : W / 2; n.py = y0 + n.depth * rowH; n.b = n === root ? b * 1.8 : n.slot ? b * .9 : b * (1 + .06 * Math.sqrt(n.desc)); }
  const pw = Math.max(5, b * .26);
  for (const n of all) {
    if (n === root) continue; const p = n.parent, bus = p.py + rowH * .5;
    n.pipe = poly([[p.px, p.py + p.b / 2], [p.px, bus], [n.px, bus], [n.px, n.py - n.b / 2]]);
    if (n.from) n.bypass = poly([[n.from.px + n.from.b / 2, n.from.py], [n.from.px + n.from.b / 2 + pw * 2, n.from.py], [n.from.px + n.from.b / 2 + pw * 2, n.py - n.b * .9], [n.px + n.b / 2, n.py - n.b * .9], [n.px + n.b / 2, n.py - n.b / 2]]);
  }
  // 坐标纸，画一次留着
  const bg = document.createElement('canvas'); bg.width = W; bg.height = H; const x = bg.getContext('2d');
  x.fillStyle = rgba(PAPER); x.fillRect(0, 0, W, H);
  for (let i = 0; i <= W; i += 30) { x.fillStyle = rgba(INK, i % 120 ? .045 : .09); x.fillRect(i, 0, 1, H); }
  for (let j = 0; j <= H; j += 30) { x.fillStyle = rgba(INK, j % 120 ? .045 : .09); x.fillRect(0, j, W, 1); }
  // 坐标格上的十字：每一棒分到几个，接住的时候亮
  const r = rng(hash(nodes.length + ':' + W + 'x' + H)), cross = [];
  for (let i = 60; i < W - 30; i += 60) for (let j = 60; j < H - 30; j += 60) cross.push({ x: i, y: j, owner: nodes[Math.floor(r() * nodes.length)], ph: r() * 6.28, big: r() < .12 });
  X = { bg, cross, pw, b, rowH, cx: W / 2, cy: (y0 + y1) / 2, W, H, view: null };
}

function view(F, S) {
  const { root, me } = S, z = 1 / (F.s * F.user.zoom);
  let fx = lerp(root.px, X.cx, F.m), fy = lerp(root.py, X.cy, F.m);
  if (me) { fx = lerp(fx, me.px, .55); fy = lerp(fy, me.py, .55); }
  return { z, fx, fy, ox: X.cx - F.user.az * X.W * .6, oy: X.cy };
}
const toScreen = (V, x, y) => ({ x: (x - V.fx) * V.z + V.ox, y: (y - V.fy) * V.z + V.oy });

// 易燃品标志那样的火：一个几何的火苗
function flameIcon(g, x, y, s, col) {
  g.fillStyle = rgba(col); g.beginPath();
  g.moveTo(x - s * .42, y + s * .5); g.lineTo(x - s * .48, y - s * .02); g.lineTo(x - s * .22, y - s * .3); g.lineTo(x - s * .12, y - s * .02); g.lineTo(x + s * .02, y - s * .55);
  g.lineTo(x + s * .22, y - s * .12); g.lineTo(x + s * .32, y - s * .3); g.lineTo(x + s * .48, y + s * .05); g.lineTo(x + s * .42, y + s * .5); g.closePath(); g.fill();
  g.fillStyle = rgba(PAPER); g.beginPath(); g.moveTo(x - s * .16, y + s * .5); g.lineTo(x - s * .04, y + s * .08); g.lineTo(x + s * .18, y + s * .5); g.closePath(); g.fill();
}
function hazard(g, x, y, w, h, s) {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = rgba(ORANGE); g.fillRect(x, y, w, h); g.fillStyle = rgba(INK);
  for (let i = -h; i < w + h; i += s * 2) { g.beginPath(); g.moveTo(x + i, y + h); g.lineTo(x + i + h, y); g.lineTo(x + i + h + s, y); g.lineTo(x + i + s, y + h); g.closePath(); g.fill(); }
  g.restore(); g.strokeStyle = rgba(INK); g.lineWidth = 2; g.strokeRect(x, y, w, h);
}

function draw(g, F, S) {
  const { nodes, slots, root } = S, { C, T, kick, after, gather } = F, W = X.W, H = X.H;
  const hard = T >= C.drop && T < C.drop + C.B / 2; // 高潮那一拍：整张纸硬切成橙色，半拍
  const V = X.view = view(F, S);
  if (hard) { g.fillStyle = rgba(ORANGE); g.fillRect(0, 0, W, H); } else g.drawImage(X.bg, 0, 0);
  // 背景里的大号编号：接过的人数
  const count = Math.max(0, F.litCount - 1);
  if (count) { g.save(); g.font = `800 ${Math.round(H * .3)}px ${MONO}`; g.textAlign = 'right'; g.lineWidth = 3; g.strokeStyle = rgba(INK, hard ? .3 : .08); g.strokeText(String(count).padStart(2, '0'), W - 60, H - 330); g.restore(); }

  // 十字：每一棒点亮自己那几个；「聚」时被吸向火种；高潮那一拍从火种一圈圈亮开
  const rs = toScreen(V, root.px, root.py);
  for (const c of X.cross) {
    const o = c.owner; if (!o.on && !F.cold) continue;
    let x = c.x, y = c.y, a, s = c.big ? 9 : 6;
    if (T < C.drop && !F.cold) { const age = o.age; a = lerp(1, .45, smooth(age / .6)); s *= 1 + 1.2 * Math.max(0, 1 - age / .3); x = lerp(x, rs.x, gather * gather); y = lerp(y, rs.y, gather * gather); a *= 1 - .5 * gather; }
    else { const wave = (T - C.drop) - Math.hypot(c.x - rs.x, c.y - rs.y) / 2400; if (wave < 0) continue; a = lerp(1, .5, smooth(wave / .5)); s *= (1 + 1.4 * Math.max(0, 1 - wave / .25)) * (1 + .5 * kick * after); }
    g.strokeStyle = rgba(hard ? INK : o.kind === 'remix' ? COBALT : ORANGE, a); g.lineWidth = c.big ? 3.5 : 2.5;
    g.beginPath(); g.moveTo(x - s, y); g.lineTo(x + s, y); g.moveTo(x, y - s); g.lineTo(x, y + s); g.stroke();
  }

  g.save(); g.setTransform(V.z, 0, 0, V.z, V.ox - V.fx * V.z, V.oy - V.fy * V.z);
  g.lineJoin = 'miter'; g.lineCap = 'butt';
  const pw = X.pw, live = nodes.filter(n => n !== root && (n.k > 0 || n.q > 0));
  // 还没人接的管道：虚线草图
  g.setLineDash([pw * .8, pw * .8]); g.lineWidth = 1.5;
  for (const n of nodes) if (n !== root && n.k <= 0 && !(n.q > 0)) { g.strokeStyle = rgba(INK, .18); stroke(g, n.pipe); }
  for (const s of slots) if (s.a > 0) { g.strokeStyle = rgba(INK, .55 * s.a); g.lineWidth = 2; stroke(g, s.pipe); }
  g.setLineDash([]);
  // 管道：先画所有外壁，再挖空，再灌火。接头会自然连在一起
  g.strokeStyle = rgba(hard ? INK : INK); g.lineWidth = pw;
  for (const n of live) stroke(g, n.pipe, n.pipe.len * Math.max(easeOut(n.k / .5), n.q));
  g.strokeStyle = rgba(hard ? ORANGE : PAPER); g.lineWidth = pw * .46;
  for (const n of live) stroke(g, n.pipe, n.pipe.len * Math.max(easeOut(n.k / .5), n.q));
  for (const n of live) { if (!(n.q > 0)) continue; g.strokeStyle = rgba(hard ? PAPER : n.kind === 'remix' ? COBALT : ORANGE, F.dim(n)); g.lineWidth = pw * .46; stroke(g, n.pipe, n.pipe.len * n.q); }
  // 高潮之后，管道里有东西在流：每拍往前走一格
  if (T >= C.drop && !hard) {
    g.fillStyle = rgba(PAPER, .9); const step = pw * 3.2, off = F.beatPh * step;
    for (const n of live) { if (n.q < 1) continue; for (let d = off; d < n.pipe.len - pw; d += step) { const [x, y, s] = at(n.pipe, d); if (!s) break; const dx = (s.b[0] - s.a[0]) / s.l, dy = (s.b[1] - s.a[1]) / s.l, h = pw * .2; g.beginPath(); g.moveTo(x + dx * h, y + dy * h); g.lineTo(x - dx * h - dy * h, y - dy * h + dx * h); g.lineTo(x - dx * h + dy * h, y - dy * h - dx * h); g.closePath(); g.fill(); } }
  }
  // 搬过来的：一条旁通管，虚线，金属色
  for (const n of nodes) if (n.bypass && n.on) { g.setLineDash([pw * .6, pw * .4]); g.lineWidth = pw * .35; g.strokeStyle = rgba(INK, .8 * F.dim(n)); stroke(g, n.bypass, n.bypass.len * easeOut(n.age / .9)); g.setLineDash([]); }
  // 「聚」：从每一盏灯拉一根细线到火种
  if (gather > 0) { g.strokeStyle = rgba(ORANGE, gather * .8); g.lineWidth = 1.5 / V.z; g.beginPath(); for (const n of nodes) if (n.on && n !== root) { g.moveTo(n.px, n.py); g.lineTo(root.px, root.py); } g.stroke(); }

  // 空位：虚线方框加十字准星，一拍一下
  for (const s of slots) {
    if (!(s.a > 0)) continue; const b = s.b, a = s.a * s.hi * (F.dim(s.parent) < 1 ? .35 : 1);
    g.setLineDash([b * .18, b * .12]); g.strokeStyle = rgba(INK, a); g.lineWidth = Math.max(2, b * .08); g.strokeRect(s.px - b / 2, s.py - b / 2, b, b);
    const e = b * (1 + s.p * 1.2); g.strokeStyle = rgba(ORANGE, a * (1 - s.p)); g.strokeRect(s.px - e / 2, s.py - e / 2, e, e); g.setLineDash([]);
    g.strokeStyle = rgba(INK, a); g.lineWidth = 1.5; g.beginPath(); g.moveTo(s.px - b * .25, s.py); g.lineTo(s.px + b * .25, s.py); g.moveTo(s.px, s.py - b * .25); g.lineTo(s.px, s.py + b * .25); g.stroke();
  }
  // 仪表：方块是接住的，菱形是改成自己的
  for (const n of nodes) {
    if (n === root || n.k <= 0) continue;
    const sc = easeOut(n.k / .4), b = n.b * sc, f = F.dim(n), round = n.kind === 'remix';
    g.save(); g.translate(n.px, n.py); if (round) g.rotate(Math.PI / 4);
    const bb = round ? b * .78 : b;
    g.fillStyle = rgba(hard ? INK : PAPER); g.fillRect(-bb / 2, -bb / 2, bb, bb); g.strokeStyle = rgba(INK, .4 + .6 * f); g.lineWidth = Math.max(2.5, b * .1); g.strokeRect(-bb / 2, -bb / 2, bb, bb);
    if (n.on) { const k = back(n.age / .35) * (1 + .18 * kick * after), e = bb * .56 * k; g.fillStyle = rgba(round ? COBALT : ORANGE, f); g.fillRect(-e / 2, -e / 2, e, e); }
    g.restore();
    if (n.wish && n.on) { g.fillStyle = rgba(ORANGE, f); g.beginPath(); g.moveTo(n.px + b * .62, n.py - b * .5); g.lineTo(n.px + b * 1.05, n.py - b * .32); g.lineTo(n.px + b * .62, n.py - b * .14); g.closePath(); g.fill(); g.fillRect(n.px + b * .58, n.py - b * .5, 2, b * .7); }
    if (sc > .9) { g.font = `600 ${Math.max(9, Math.round(n.b * .3))}px ${MONO}`; g.textAlign = 'center'; g.fillStyle = rgba(INK, .75 * f); g.fillText(n.id.replace(/^R-/, ''), n.px, n.py + n.b / 2 + n.b * .38); }
  }
  // 火种：黑色炉子，里面一团橙色的火，底下一条警示带
  { const b = root.b, pump = 1 + .25 * gather + .2 * F.blast + .08 * kick * after;
    hazard(g, root.px - b * .8, root.py + b * .5, b * 1.6, b * .22, b * .12);
    g.fillStyle = rgba(INK); g.fillRect(root.px - b / 2, root.py - b / 2, b, b);
    if (root.on) flameIcon(g, root.px, root.py + b * .04, b * .72 * pump * back(root.age / .5), hard ? PAPER : ORANGE);
    g.font = `700 ${Math.round(b * .2)}px ${MONO}`; g.textAlign = 'left'; g.fillStyle = rgba(INK); g.fillText('R-001', root.px + b * .62, root.py - b * .32); }
  g.restore();
}

function anchor(n, S, k = 0) {
  const V = X.view; if (!V) return null;
  return k ? toScreen(V, n.px, n.py) : toScreen(V, n.px, n.py - (n.b || 20) / 2 - 2);
}

PTF.style('industrial', {
  name: '工业', build, draw, anchor, dispose() { X = null; },
  theme: { light: true, bg: '#e8e6df', ink: INK, dim: [104, 101, 92], accent: [226, 70, 10], silver: COBALT,
    display: SANS, weight: 800, body: SANS, mono: MONO, vignette: PAPER, frame: 'rgba(24,23,20,.85)', frameW: 3, fig: true, flash: null }
});
})();
