// 传火 · 星图引擎。
// 这里管：数据、谁接的谁、一张跟着音乐走的时间表、音乐怎么剪、画面上的字、交互、读登记、录视频。
// 怎么画交给 styles/ 下的画法，每种画法一个文件，用 PTF.style('名字', {...}) 登记。接口见 skills/pass-the-fire/references/styles.md。
(() => {
'use strict';
const PTF = window.PTF = window.PTF || {};
PTF.styles = PTF.styles || {}; PTF.order = PTF.order || [];
PTF.style = (key, def) => { PTF.styles[key] = def; if (!PTF.order.includes(key)) PTF.order.push(key); };

// 登记处。publish 脚本会填上公开仓库；网址里的 ?hub= / ?host= 优先
const CONFIG = { hub: 'LCYLYM/pass-the-fire', gitcodeHub: '2401_88785264/pass-the-fire', branch: 'main', music: 'newbg' };

// ---------------------------------------------------------------- 小工具，画法文件也用
const SERIF = '"Songti SC","Noto Serif CJK SC","Source Han Serif SC",STSong,serif';
const SANS = '-apple-system,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif';
const MONO = '"SF Mono",ui-monospace,Menlo,monospace';
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = x => { x = clamp(x); return x * x * (3 - 2 * x); };
const easeOut = x => 1 - Math.pow(1 - clamp(x), 3);
const easeIn = x => Math.pow(clamp(x), 3);
const whip = x => { x = clamp(x); return x < .5 ? 16 * x ** 5 : 1 - Math.pow(-2 * x + 2, 5) / 2; };
const back = x => { x = clamp(x); const c = 1.9; return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2); };
function rng(seed) { let a = seed >>> 0; return () => { a += 0x6D2B79F5; let t = Math.imul(a ^ a >>> 15, 1 | a); t ^= t + Math.imul(t ^ t >>> 7, 61 | t); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const hash = s => { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0; };
const pad = i => 'R-' + String(i).padStart(3, '0');
const rgba = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${clamp(a)})`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const $ = id => document.getElementById(id);
// 扇形排布：火种在 (0,0)，后来的人往 -x/-z 方向、一层一层往外。灯阵和工业都用它；n.ang 是它在扇面上的角度
function fan(root, all, R = 2.3, minD = 1.75) {
  const place = (n, a0, a1, d) => { const r = rng(hash(n.id)), ang = (a0 + a1) / 2 + (r() - .5) * .05, rad = n === root ? 0 : (n.slot ? d - .35 : d) * R; n.ang = ang; n.x = -Math.cos(ang) * rad; n.z = -Math.sin(ang) * rad; let a = a0; for (const k of n.kids) { const sp = (a1 - a0) * k.w / n.w; place(k, a, a + sp, d + 1); a += sp; } };
  place(root, .04, Math.PI / 2 - .04, 0);
  for (let it = 0; it < 60; it++) for (const a of all) for (const b of all) { if (a === b || a === root) continue; const dx = a.x - b.x, dz = a.z - b.z, d = Math.hypot(dx, dz) || .01, min = b === root ? R : minD; if (d < min) { a.x += dx / d * (min - d) * .5; a.z += dz / d * (min - d) * .5; } }
  for (const n of all) { n.x = Math.round(n.x * 4) / 4; n.z = Math.round(n.z * 4) / 4; }
}
// 所有 three.js 画法共用一个 WebGL 渲染器：来回切画法不会把浏览器的 WebGL 上下文用完
let GL;
function gl() { if (GL === undefined) { try { GL = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); GL.setPixelRatio(1); } catch (e) { GL = null; } } return GL; }
PTF.util = { SERIF, SANS, MONO, clamp, lerp, smooth, easeOut, easeIn, whip, back, rng, hash, rgba, fan, gl };

// ---------------------------------------------------------------- 示例数据
const DEMO = {
  demo: true, title: '猫猫记账本', quote: '导出卡住了，我不想再熬了。', quoteBy: '小周 · 周五 23:40',
  nodes: [
    { id: 'R-001', base: null, kind: 'seed', by: '小周', title: '给两只猫记账的网页', form: '网页',
      letter: { at: '记账能用了，猫粮、疫苗、看病都能记。', pit: '数据只放在浏览器里，我不想要后端。', next: '导出没做完；iOS 上日期选择器有 bug。' } },
    { id: 'R-002', base: 'R-001', kind: 'continue', by: '阿柚', title: '多猫分开记', wish: '三猫家长',
      letter: { at: '三只猫各有各的账本了。', pit: '别碰 html2canvas，中文会变方块。', next: '每只猫的头像还是默认图。' } },
    { id: 'R-003', base: 'R-001', kind: 'remix', by: '豆豆爸', title: '改成给狗记账',
      letter: { at: '换了一套狗的分类：驱虫、洗澡、寄养。', pit: '分类写死在一个数组里，改那里就行。', next: '想要遛狗打卡。' } },
    { id: 'R-004', base: 'R-003', kind: 'continue', by: '林间', title: '导出一张长图', wish: '爱吃鱼的橘猫' },
    { id: 'R-005', base: 'R-002', kind: 'continue', by: '阿哲', title: '疫苗到期提醒' },
    { id: 'R-006', base: 'R-002', kind: 'continue', graft: 'R-004', by: '阿杰', title: '把长图导出接了过来',
      letter: { at: '多猫分开记和长图导出，两样都有了。', pit: '两边存储结构不一样，我选了按猫分开存。', next: '长图里还没有合计。' } },
    { id: 'R-007', base: 'R-001', kind: 'remix', by: '木木', title: '剪成一分钟的记账视频', form: '视频',
      letter: { at: '用网页录屏剪了一条一分钟的视频，配了字。', pit: '工程文件和导出的成片都在仓库里，别只传成片。', next: '还没有英文字幕。' } },
    { id: 'R-008', base: 'R-005', kind: 'continue', by: '阿哲', title: '打卡生成周报海报', form: '海报', wish: '柴犬阿福' },
    { id: 'R-009', base: 'R-003', kind: 'remix', by: '老K', title: '写成一篇养宠记账的文章', form: '文章' },
    { id: 'R-010', base: 'R-006', kind: 'continue', by: '南风', title: '导出 PDF 账单' },
    { id: 'R-011', base: 'R-006', kind: 'continue', by: '小潮', title: '几只猫合并统计', wish: '路过的狸花' },
    { id: 'R-012', base: 'R-010', kind: 'continue', by: 'Lin', title: '账单加上手写签名',
      letter: { at: 'PDF 最后一页可以手写签名了。', pit: '签名用的是 canvas，别换成图片上传。', next: '有人想用嘴记账，我没做。' } }
  ],
  slots: [{ on: 'R-012', text: '用语音记一笔' }, { on: 'R-007', text: '视频还没有英文字幕' }, { on: 'R-009', text: '想做成一份 PPT' }, { on: 'R-011', text: '想要暗色模式' }]
};
function sample(n) { // 检查用：?sample=1 / 12 / 40
  const r = rng(7), names = ['阿柚', '豆豆爸', '林间', '阿哲', '阿杰', '木木', '老K', '南风', '小潮', 'Lin', '一一', '七月', '山海', '阿北', '栗子', '小满'];
  const nodes = [{ id: 'R-001', base: null, kind: 'seed', by: '小周', title: '给两只猫记账的网页' }];
  for (let i = 2; i <= n; i++) { const b = nodes[Math.floor((1 - Math.pow(r(), 1.6)) * nodes.length)]; nodes.push({ id: pad(i), base: b.id, kind: r() < .25 ? 'remix' : 'continue', by: names[i % names.length], title: `第 ${i} 棒做的事`, wish: r() < .12 ? '路过的人' : null, graft: i > 4 && r() < .06 ? nodes[Math.floor(r() * (i - 2)) + 1].id : null }); }
  const slots = []; for (let k = 0; k < Math.min(4, n); k++) slots.push({ on: nodes[nodes.length - 1 - Math.floor(r() * Math.min(n, 8))].id, text: ['想要暗色模式', '用语音记一笔', '加个图表', '想分开记'][k] });
  return { demo: true, title: '猫猫记账本', quote: DEMO.quote, quoteBy: DEMO.quoteBy, nodes, slots };
}

// ---------------------------------------------------------------- 状态
const params = new URLSearchParams(location.search);
const W = 1080; let H = params.get('ratio') === '916' ? 1920 : 1440;
let styleKey = params.get('style') || 'lamp';
let cutMode = params.get('cut') === 'full' || params.get('len') === 'full' ? 'full' : 'hook';
const frozen = params.has('t') ? parseFloat(params.get('t')) : null, RENDER = params.has('render');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches && frozen === null && !RENDER;
const HUB = params.get('hub') || CONFIG.hub;
const REGISTRY = (params.get('registry') || (HUB ? `https://raw.githubusercontent.com/${HUB}/${CONFIG.branch}/registry` : '')).replace(/\/+$/, '');
const P = PTF.protocol;
let data = params.get('sample') ? sample(clamp(parseInt(params.get('sample'), 10) || 12, 1, 80)) : DEMO;
let meId = params.get('me');
let meComment = params.get('comment');
let meRef = params.get('ref');
let meIssue = params.get('issue');
const user = { az: 0, zoom: 1 };
let S = null, ST = null;
const cv = $('c'), g = cv.getContext('2d');
if (RENDER) document.body.classList.add('render');

// ---------------------------------------------------------------- 音乐：节拍表来自 tools/music/analyze.mjs。没有歌就按 128 BPM 的空拍子走
function synthTrack() {
  const beat = 60 / 128, beats = [], bars = []; for (let t = .3; t < 62; t += beat) beats.push(+t.toFixed(3));
  beats.forEach((b, i) => i % 4 === 0 && bars.push(b));
  return { name: 'none', file: null, duration: 62, bpm: 128, beat, beats, bars, phrases: bars.filter((_, i) => i % 8 === 0), drop: bars[16], kicks: beats, fps: 30, env: null };
}
const musicKey = params.get('music') || CONFIG.music;
const TRACK = (musicKey !== 'none' && window.PTF_TRACKS?.[musicKey]) || synthTrack();
const envAt = (k, T) => TRACK.env ? (TRACK.env[k][Math.floor(T * TRACK.fps)] || 0) : 0;

// ---------------------------------------------------------------- 时间表
// 快版（默认，约 22 秒）：先放一小节高潮——整张星图炸开，配发起人的一句原话；然后切回高潮前四小节，从火种开始一路亮过来，
//   高潮那一拍再炸一次；之后两小节名字、两小节挑几件事、三小节邀请。
// 完整版：从歌的开头放，前面慢慢亮。看自己那一棒（me=）：从高潮前四小节开始，自己在高潮那一拍亮。
// 所有时间都是歌里的时间（秒）；segs 把视频时间接到歌里的哪一段。
function cue(nNodes, me) {
  const B = TRACK.beat, BAR = 4 * B, drop = TRACK.drop, inhale = drop - BAR, fast = cutMode !== 'full' || !!me;
  const S0 = fast ? Math.max(0, drop - 4 * BAR) : 0;
  const cold = fast && !me && cutMode === 'hook';
  const ignite = fast ? S0 - 1 : (TRACK.beats.find(b => b >= .05) ?? 0);
  const relay0 = fast ? S0 + B / 2 : S0 + 4 * BAR;
  const outro = fast ? drop + 4 * BAR : Math.min(drop + 8 * BAR, TRACK.duration - 7 * BAR);
  const end = Math.min(outro + (fast ? 3 : 5) * BAR, TRACK.duration - .05);
  // 快版开头那一小节：画面先放高潮时的样子（vis），声音却从 S0 前一小节顺着往下放，不往回跳
  const segs = cold ? [{ from: S0 - BAR, vis: drop, dur: BAR, cold: true }, { from: S0, dur: end - S0, cold: false }] : [{ from: S0, dur: end - S0, cold: false }];
  let v = 0; for (const s of segs) { s.v0 = v; v += s.dur; }
  const lit = new Array(nNodes).fill(0), fly = new Array(nNodes).fill(.85); lit[0] = ignite;
  // 高潮前能落几棒：快版落在八分音符上，完整版落在拍子上
  const grid = []; const step0 = fast ? B / 2 : B; for (let t = relay0; t < inhale - 1e-3; t += step0) grid.push(t);
  const rest = nNodes - 1, cap = Math.max(1, Math.floor(grid.length / (fast ? 1.6 : 1.4)));
  let pre = Math.min(cap, rest <= 2 ? rest - (rest ? 1 : 0) : Math.round(rest * .58)), cascade = Math.min(32, rest - pre); const early = rest - pre - cascade;
  for (let i = 1; i <= early; i++) { lit[i] = ignite + .05 * i; fly[i] = .3; } // 太多的话，最早的几棒一开始就立着
  let last = -1;
  for (let k = 0; k < pre; k++) { // 先疏后密
    let idx = Math.round(Math.pow((k + .5) / pre, fast ? .9 : .78) * (grid.length - 1)); idx = Math.max(idx, last + 1); last = idx;
    const i = early + 1 + k; lit[i] = grid[Math.min(idx, grid.length - 1)]; fly[i] = Math.min(fast ? .45 : .85, 1.6 * B);
  }
  const step = cascade > 16 ? B / 4 : B / 2;
  for (let k = 0; k < cascade; k++) { const i = early + pre + 1 + k; lit[i] = drop + k * step; fly[i] = .3; }
  return { fast, cold, S0, start: S0, ignite, relay0, inhale, drop, outro, end, lit, fly, BAR, B, segs, total: v, names: drop + (fast ? 1 : 2) * BAR, hl: drop + 2 * BAR, hlLen: (fast ? 1 : 2) * BAR };
}
function songAt(v) { const C = S.C; let seg = C.segs[0]; for (const s of C.segs) if (v >= s.v0) seg = s; return { T: (seg.vis ?? seg.from) + (v - seg.v0), cold: seg.cold }; }

// 镜头关键帧：[歌里的时间, 画面大小（1 = 全景，越小越近）, 看向（0 火种 → 1 全景中心）, 进入这一帧用的缓动]
function camKeys(C, me, cold) {
  if (cold) return [[C.drop, .34, .35], [C.drop + .6, 1.04, 1, 'whip'], [C.drop + C.BAR, 1.0, 1]];
  if (me) return [[C.S0, .34, 0], [C.relay0, .45, .3], [C.inhale, .62, .55], [C.drop - .02, .4, .35], [C.drop + .55, .78, .7, 'whip'], [C.end, .74, .7]];
  if (C.fast) return [[C.S0, .3, 0], [C.inhale, .66, .6], [C.drop - .02, .3, .1, 'in'], [C.drop + .6, 1.04, 1, 'whip'], [C.end, .96, 1]];
  return [[C.S0, .3, 0], [C.relay0, .36, .1], [C.inhale, .78, .82], [C.drop - .02, .34, .12, 'in'], [C.drop + .6, 1.04, 1, 'whip'], [C.outro, 1.0, 1], [C.end, .97, 1]];
}
function camAt(K, T) {
  let i = 0; while (i < K.length - 1 && T > K[i + 1][0]) i++;
  const a = K[i], b = K[Math.min(i + 1, K.length - 1)], raw = b[0] > a[0] ? clamp((T - a[0]) / (b[0] - a[0])) : 1;
  const f = b[3] === 'whip' ? whip(raw) : b[3] === 'in' ? easeIn(raw) : smooth(raw);
  return { s: lerp(a[1], b[1], f), m: lerp(a[2], b[2], f) };
}

// ---------------------------------------------------------------- 树
function tree() {
  const nodes = data.nodes.map((n, i) => ({ ...n, kind: i === 0 ? 'seed' : n.kind === 'remix' ? 'remix' : 'continue', kids: [], desc: 0, order: i + 1 }));
  const map = new Map(nodes.map(n => [n.id, n])), root = nodes[0];
  const slots = (data.slots || []).filter(s => map.has(s.on)).map((s, i) => ({ id: 'slot-' + i, slot: true, base: s.on, text: s.text, kids: [] }));
  const all = nodes.concat(slots);
  for (const n of all.slice(1)) { n.parent = map.get(n.base) || root; n.parent.kids.push(n); }
  root.parent = null;
  for (const n of nodes) { const f = n.graft && map.get(n.graft); n.from = f && f !== n && f !== n.parent && f.order < n.order ? f : null; }
  for (const n of nodes) for (let p = n.parent; p; p = p.parent) p.desc++;
  const weight = n => n.w = n.slot ? .8 : Math.max(1, n.kids.reduce((s, k) => s + weight(k), 0)); weight(root);
  const depth = (n, d) => { n.depth = d; n.kids.forEach(k => depth(k, d + 1)); }; depth(root, 0);
  const me = P.resolveMeNode(nodes, { meId, meRef, meIssue, meComment });
  const C = cue(me ? 2 : nodes.length, me);
  if (!me) nodes.forEach((n, i) => { n.lit = C.lit[i]; n.fly = C.fly[i]; });
  else { // 我亮了：别人早就立着；从火种到我的那条线在「聚」之前一节一节亮，我在高潮那一拍亮
    const path = []; for (let p = me.parent; p; p = p.parent) path.unshift(p);
    nodes.forEach(n => { n.lit = C.ignite; n.fly = .01; });
    path.forEach((p, j) => { p.trace = C.relay0 + j * Math.max(C.B, (C.inhale - C.relay0) / Math.max(1, path.length)); });
    me.lit = C.drop; me.fly = .32; for (const n of nodes) if (n.order > me.order) n.lit = C.drop + .2 + .05 * (n.order - me.order);
  }
  for (const s of slots) { s.parent = map.get(s.base); s.lit = Math.max(s.parent.lit, C.drop) + (C.fast ? C.BAR : 2 * C.BAR); }
  return { nodes, slots, all, map, root, me, C, W, H, hover: null, sel: null, total: C.total, hl: nodes.filter(n => n.parent && (n.wish || n.kind === 'remix' || n.from)).slice(0, 6) };
}
const pathOf = n => { const s = new Set(); for (let p = n; p; p = p.parent) s.add(p); return s; };

// 每一帧：把时间换成每一棒「亮没亮、亮了多久、火走到哪了」，画法只读这些
function frame(v) {
  const { T, cold } = songAt(v), C = S.C;
  const F = { v, T, cold, C, B: C.B, BAR: C.BAR, me: S.me, user, W, H };
  F.kick = envAt('sub', T); F.loud = envAt('rms', T);
  F.after = cold ? 1 : smooth((T - C.drop) / .3);
  F.gather = cold || S.me ? 0 : easeIn((T - C.inhale) / (C.drop - C.inhale)) * (T < C.drop ? 1 : 0);
  F.blast = T >= C.drop ? Math.max(0, 1 - (T - C.drop) / .45) * (cold ? .8 : 1) : 0;
  Object.assign(F, camAt(camKeys(C, S.me, cold), T));
  for (const n of S.nodes) {
    n.litT = cold ? -1e9 : n.lit; n.on = T >= n.litT; n.age = T - n.litT;
    n.k = cold ? 1 : clamp((T - (n.lit - n.fly)) / n.fly);
    let q = smooth((n.k - .12) / .88); if (n.trace != null && !cold) q = Math.max(q, smooth((T - n.trace) / .7)); n.q = q;
  }
  const bi = TRACK.beats.findIndex(b => b > T), beatPh = bi > 0 ? (T - TRACK.beats[bi - 1]) / TRACK.beat : (T * .5) % 1;
  for (const s of S.slots) {
    s.litT = cold ? -1e9 : s.lit; s.a = smooth((T - s.litT) / .9);
    s.p = T > C.drop ? (((T - Math.max(s.litT, C.drop)) / (2 * TRACK.beat) + (hash(s.id) % 4) * .25) % 1 + 1) % 1 : beatPh; s.hi = cold || T >= C.outro ? 1 : .75;
  }
  F.beatPh = beatPh;
  F.litCount = S.nodes.filter(n => n.on).length;
  const focus = S.sel ? pathOf(S.sel) : S.hover ? pathOf(S.hover) : S.me ? pathOf(S.me) : null;
  F.dim = n => !focus || focus.has(n) ? 1 : .25;
  F.names = cold ? 0 : S.me ? 1 : clamp((T - C.names) / .6);
  return F;
}

// ---------------------------------------------------------------- 画面上的字。规则见 skills/pass-the-fire/references/styles.md：能用原话就用原话，不解释画面
function text(s, x, y, font, color, align = 'left', spacing = 0) { g.font = font; g.fillStyle = color; g.textAlign = align; try { g.letterSpacing = spacing + 'px'; } catch (e) {} g.fillText(s, x, y); }
function defaultLabels(F, boxes, label) {
  const th = ST.theme, c = th.labelInk || th.headInk || th.ink;
  for (const s of S.slots) if (s.a > 0) { const p = ST.anchor(s, S); label(s.text, `22px ${th.display}`, 22, p, 14, rgba(c, s.a)); }
  if (F.names <= 0) return;
  for (const n of S.nodes) { if (n === S.root || !n.on) continue; const p = ST.anchor(n, S); label(n.by, `20px ${th.body}`, 20, p, 16, rgba(c, (S.me === n ? 1 : F.names * .85) * F.dim(n))); }
}
function overlay(F) {
  const th = ST.theme, { nodes, slots, root, C, me } = S, T = F.T, ink = th.ink, head = th.headInk || ink, dim = th.dim, acc = th.accent;
  const D = (px, w = th.weight || 600) => `${w} ${px}px ${th.display}`, Bd = px => `${px}px ${th.body}`, Mo = px => `${px}px ${th.mono || MONO}`;
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  if (th.vignette) { const vg = g.createLinearGradient(0, H - 420, 0, H); vg.addColorStop(0, rgba(th.vignette, 0)); vg.addColorStop(.7, rgba(th.vignette, .86)); g.fillStyle = vg; g.fillRect(0, H - 420, W, 420); }
  if (th.frame) { g.strokeStyle = th.frame; g.lineWidth = th.frameW || 1.5; g.strokeRect(26.5, 26.5, W - 53, H - 53); }
  if (F.blast > 0 && th.flash) { g.globalCompositeOperation = th.flashMode || 'lighter'; g.fillStyle = rgba(th.flash, F.blast * (th.flashA ?? .2)); g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'source-over'; }
  if (data.loading || data.dark) return;
  const fadeOut = F.cold ? 0 : smooth((T - (C.end - C.BAR)) / C.BAR);

  // 名字和空位：互相不压，放不下就不放
  const boxes = [{ x: 0, y: 0, w: W, h: 250 }, { x: 0, y: H - 300, w: W, h: 300 }];
  const label = (s, font, size, p, r, color) => {
    g.font = font; const w = g.measureText(s).width, h = size + 6;
    for (const [x, y] of [[p.x + r, p.y - h / 2], [p.x - r - w, p.y - h / 2], [p.x - w / 2, p.y - r - h], [p.x - w / 2, p.y + r]]) {
      const b = { x: x - 4, y, w: w + 8, h };
      if (b.x < 40 || b.x + b.w > W - 40 || b.y < 40 || b.y + b.h > H - 40 || boxes.some(o => b.x < o.x + o.w && o.x < b.x + b.w && b.y < o.y + o.h && o.y < b.y + b.h)) continue;
      boxes.push(b); text(s, x, y + size * .86, font, color); return true;
    }
    return false;
  };
  if (!F.cold) (ST.labels ? ST.labels(g, F, S, { boxes, label, text }) : defaultLabels(F, boxes, label));

  // 抬头：快版一切进来就在
  const headA = F.cold ? 0 : (C.fast ? 1 : smooth((T - C.relay0 + .4) / .8)) * (1 - fadeOut);
  if (headA > 0 && th.header !== false) {
    if (th.fig) text(`FIG. ${String(Math.max(1, F.litCount)).padStart(2, '0')}`, 64, 92, Mo(20), rgba(dim, headA), 'left', 2);
    if (data.demo || data.curated) text(data.demo ? '示例' : '策展', W - 64, 92, Bd(20), rgba(dim, headA * .8), 'right', 4);
    text(data.title, 62, 186, D(72), rgba(head, headA), 'left', 3);
    text(`${root.by}点的火`, 66, 238, Bd(24), rgba(th.headDim || dim, headA), 'left', 2);
  }
  // 发起人的一句原话：快版放在开头那一下高潮上；完整版放在火种刚点着时
  const q = F.cold ? smooth(F.v / .12) * (1 - smooth((F.v - C.BAR + .15) / .15)) : !C.fast && !me ? smooth((T - C.ignite - .2) / .7) * (1 - smooth((T - C.relay0 + .8) / .6)) : 0;
  if (q > 0 && data.quote) {
    const qa = th.quoteInk || head, y = th.quoteY ? th.quoteY * H : H * .17;
    if (F.cold && !th.quoteY) { g.globalAlpha = q * .82; g.fillStyle = th.bg; g.fillRect(0, y - 78, W, 186); g.globalAlpha = 1; } // 开头那一下画面很满，原话底下垫一条
    text(`「${data.quote}」`, W / 2, y, D(F.cold ? 58 : 50), rgba(qa, q), 'center', 2);
    text(data.quoteBy || root.by, W / 2, y + 66, Bd(24), rgba(th.headDim || dim, q), 'center', 2);
  }
  if (!me && !F.cold) { // 聚 / 散
    const ju = smooth((T - C.inhale) / (.6 * C.BAR)) * (1 - smooth((T - C.drop + .05) / .1));
    if (ju > 0) text('聚是一团火', W / 2, H - 196, D(64), rgba(ink, ju), 'center', 10);
    const san = (T >= C.drop ? 1 : 0) * (1 - smooth((T - C.drop - 2 * C.BAR) / .4));
    if (san > 0) text('散作满天星', W / 2, H - 196, D(Math.round(64 + 16 * F.blast)), rgba(ink, san), 'center', 10 + 8 * (1 - easeOut((T - C.drop) / 1.2)));
  }
  if (me && !F.cold) {
    const a = smooth((T - C.drop - .3) / .6) * (1 - fadeOut);
    if (a > 0) { text(`你是第 ${me.order - 1} 个接住的人`, W / 2, H - 200, D(56), rgba(ink, a), 'center', 3); text(`${me.title}，接的是${me.parent.by}`, W / 2, H - 138, Bd(24), rgba(dim, a), 'center', 1); }
  }
  if (!me && !F.cold && T < C.inhale) { // 高潮之前：每亮一棒一行字。快的时候不淡入，直接换
    const cur = [...nodes].reverse().find(n => n.parent && T >= n.lit - n.fly && n.fly > .4);
    if (cur) {
      const a = (C.fast ? 1 : smooth((T - (cur.lit - cur.fly)) / .25)) * (1 - smooth((T - C.inhale + .3) / .3)), c = cur.kind === 'remix' ? (th.silver || acc) : acc;
      text(`${cur.by} ${cur.kind === 'remix' ? '拿去改成了自己的' : '接了下一棒'}`, W / 2, H - 236, Bd(26), rgba(c, a), 'center', 1);
      text(cur.title, W / 2, H - 172, D(48), rgba(ink, a), 'center', 2);
      if (cur.wish && !C.fast) text(`${cur.wish}想要的，做出来了`, W / 2, H - 126, Bd(22), rgba(dim, a), 'center', 1);
    }
  }
  if (!me && !F.cold && T >= C.hl && T < C.outro) { // 满天星那一段：挑几件事
    const slot = Math.floor((T - C.hl) / C.hlLen), n = S.hl[slot];
    if (n) {
      const k = (T - C.hl) / C.hlLen - slot, a = smooth(k * 6) * (1 - smooth((k - .85) * 7));
      const line = n.wish ? `${n.wish}想要的，做出来了` : n.from ? `${n.by}把${n.from.by}的${n.from.title}搬了过来` : `${n.by}把它改成了自己的`;
      text(n.title, W / 2, H - 176, D(46), rgba(ink, a), 'center', 2);
      text(line, W / 2, H - 126, Bd(22), rgba(dim, a), 'center', 1);
    }
  }
  if (!F.cold && F.litCount > 1 && T < C.outro) text(`已经有 ${F.litCount - 1} 个人接过`, 64, H - 62, Bd(22), rgba(dim, 1 - fadeOut), 'left', 2);
  const end = F.cold ? 0 : smooth((T - C.outro) / .5);
  if (end > 0 && !me) {
    const lastN = nodes[nodes.length - 1], n2 = smooth((T - C.outro - C.B) / .4), a = end * (1 - fadeOut);
    const want = slots.length ? slots[Math.floor((T - C.outro) / C.BAR) % slots.length] : null;
    if (want) text(`「${want.text}」`, W / 2, H - 262, Bd(24), rgba(dim, a), 'center', 2);
    text(nodes.length === 1 ? '第一棒，你来吗？' : '下一棒，你来吗？', W / 2, H - 200, D(60), rgba(ink, a), 'center', 4);
    text(`接 ${data.title} ${lastN.id}`, W / 2, H - 132, Mo(28), rgba(acc, n2 * (1 - fadeOut)), 'center', 1);
  }
  ST.after?.(g, F, S);
  if (fadeOut > 0) { g.fillStyle = th.bg; g.globalAlpha = fadeOut * .9; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
  try { g.letterSpacing = '0px'; } catch (e) {}
}
function render(v) { const F = frame(v); g.setTransform(1, 0, 0, 1, 0, 0); ST.draw(g, F, S); overlay(F); return F; }

// ---------------------------------------------------------------- 声音：把歌按 segs 剪好排进 WebAudio，帧和声音用同一个钟
const AU = { ctx: null, buf: null, dest: null, srcs: [], t0: 0, on: false, loading: null };
function b64(dataUrl) { const s = atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u.buffer; }
function audioReady() {
  if (!TRACK.file) return Promise.reject(new Error('none'));
  if (!AU.loading) AU.loading = (async () => {
    AU.ctx = AU.ctx || new AudioContext(); AU.dest = AU.ctx.createMediaStreamDestination();
    const ab = TRACK.data ? b64(TRACK.data) : await (await fetch('music/' + TRACK.file)).arrayBuffer();
    AU.buf = await AU.ctx.decodeAudioData(ab);
  })();
  return AU.loading;
}
function stopAudio() { for (const s of AU.srcs) try { s.stop(); } catch (e) {} AU.srcs = []; }
function playAudio(v0) {
  stopAudio(); const ctx = AU.ctx, at = ctx.currentTime + .08, C = S.C; AU.t0 = at - v0;
  for (const seg of C.segs) {
    const segEnd = seg.v0 + seg.dur; if (segEnd <= v0) continue;
    const off = Math.max(0, v0 - seg.v0), when = at + Math.max(0, seg.v0 - v0), dur = seg.dur - off;
    const src = ctx.createBufferSource(), gn = ctx.createGain(); src.buffer = AU.buf; src.connect(gn); gn.connect(ctx.destination); gn.connect(AU.dest);
    const prev = C.segs[C.segs.indexOf(seg) - 1], joined = prev && Math.abs(prev.from + prev.dur - seg.from) < 1e-3, next = C.segs[C.segs.indexOf(seg) + 1], joinNext = next && Math.abs(seg.from + seg.dur - next.from) < 1e-3;
    const fin = off > 0 ? .03 : seg.v0 === 0 ? .25 : joined ? 0 : .006; // 开头淡入；首尾相接的两段不做淡入淡出
    if (fin) { gn.gain.setValueAtTime(0, when); gn.gain.linearRampToValueAtTime(1, when + fin); } else gn.gain.setValueAtTime(1, when);
    if (!joinNext || segEnd >= C.total - .01) { const fadeAt = when + dur - (segEnd >= C.total - .01 ? Math.min(1.6, dur) : .006); gn.gain.setValueAtTime(1, fadeAt); gn.gain.linearRampToValueAtTime(0, when + dur); }
    src.start(when, seg.from + off, dur); AU.srcs.push(src);
  }
}

// ---------------------------------------------------------------- 时钟：有声音时以声音为准
let t0 = performance.now(), recorder = null, everSound = false;
const clock = () => {
  if (frozen !== null) return frozen;
  if (reduce) return S.total - 2 * S.C.BAR;
  if (AU.on && AU.ctx) return AU.ctx.currentTime - AU.t0;
  return (performance.now() - t0) / 1000;
};
function replay() { t0 = performance.now(); if (AU.on && AU.buf) playAudio(0); }
function tick() {
  let v = clock();
  if (v > S.total + .8 && frozen === null && !reduce) { if (recorder) { recorder.stop(); recorder = null; } replay(); v = 0; } // 放完停一下，从头再来
  render(Math.min(v, S.total));
  $('saveme').style.display = S.me && v > S.C.drop - S.C.S0 + 2 && !recorder ? 'block' : 'none';
  $('tap').style.display = !everSound && TRACK.file && !RENDER ? 'block' : 'none';
  requestAnimationFrame(tick);
}
async function soundOn() {
  try { await audioReady(); await AU.ctx.resume(); AU.on = true; everSound = true; playAudio(0); marks(); }
  catch (e) { say(TRACK.file ? '这首歌没读到。从网址打开试试。' : '这一版没有配乐。'); }
}
function soundOff() { stopAudio(); AU.on = false; t0 = performance.now() - clock() * 1000; marks(); }

function viewportSize() {
  const cw = document.documentElement.clientWidth || innerWidth;
  const ch = document.documentElement.clientHeight || innerHeight;
  return { w: Math.min(cw, innerWidth || cw), h: Math.min(ch, innerHeight || ch) };
}
function restart() {
  if (S && ST) ST.dispose?.();
  ST = PTF.styles[styleKey] || PTF.styles[PTF.order[0]]; styleKey = Object.keys(PTF.styles).find(k => PTF.styles[k] === ST);
  document.body.classList.toggle('light', !!ST.theme.light); document.body.style.background = ST.theme.bg;
  S = tree(); fit(); cv.width = W; cv.height = H; ST.build(S); fit(); replay();
}
function fit() {
  const { w, h } = viewportSize();
  const s = Math.min(w / W, h / H);
  cv.style.width = Math.floor(W * s) + 'px';
  cv.style.height = Math.floor(H * s) + 'px';
}
addEventListener('resize', fit);
addEventListener('orientationchange', fit);
const say = (s, html) => { $('msg').innerHTML = html || esc(s); };

// 给离线渲染脚本用（tools/video/render.mjs）：画视频里的第 v 秒，交回一帧
window.__ptf = { ready: false, ok: false, error: null,
  frame(v) { render(v); return cv.toDataURL('image/jpeg', .9); },
  info() { const C = S.C, d = C.drop - C.S0 + (C.cold ? C.BAR : 0); return { total: C.total, segments: C.segs.map(s => ({ from: s.from, dur: s.dur })), music: TRACK.file, bpm: TRACK.bpm, style: styleKey, cut: C.cold ? 'hook' : C.fast ? 'me' : 'full',
    marks: { cold: C.cold ? .15 : null, open: (C.cold ? C.BAR : 0) + .2, build: d - 2.5 * C.BAR, inhale: d - .5, drop: d + .1, stars: d + 2.2, story: d + C.BAR * (C.fast ? 2.6 : 5), invite: C.total - 2 } }; } };

// ---------------------------------------------------------------- 控件：不动三秒就淡掉
let idle = 0;
const wake = () => { document.body.classList.remove('idle'); clearTimeout(idle); idle = setTimeout(() => { if (!$('more').classList.contains('open')) document.body.classList.add('idle'); }, 3000); };
['pointermove', 'pointerdown', 'keydown', 'wheel'].forEach(e => addEventListener(e, wake, { passive: true })); wake();
function marks() {
  document.querySelectorAll('[data-style]').forEach(b => b.classList.toggle('on', b.dataset.style === styleKey));
  $('r34').classList.toggle('on', H === 1440); $('r916').classList.toggle('on', H === 1920);
  $('cutHook').classList.toggle('on', cutMode === 'hook'); $('cutFull').classList.toggle('on', cutMode === 'full'); $('sound').classList.toggle('on', AU.on);
}
function controls() {
  $('styles').innerHTML = PTF.order.map(k => `<button data-style="${k}">${esc(PTF.styles[k].name)}</button>`).join('');
  document.querySelectorAll('[data-style]').forEach(b => b.onclick = () => { styleKey = b.dataset.style; marks(); restart(); });
  $('moreBtn').onclick = () => $('more').classList.toggle('open');
  $('r34').onclick = () => { H = 1440; marks(); restart(); }; $('r916').onclick = () => { H = 1920; marks(); restart(); };
  $('cutHook').onclick = () => { cutMode = 'hook'; marks(); restart(); }; $('cutFull').onclick = () => { cutMode = 'full'; marks(); restart(); };
  $('sound').onclick = () => AU.on ? soundOff() : soundOn();
  $('replay').onclick = replay;
  $('cover').onclick = shot; $('saveme').onclick = shot;
  $('rec').onclick = record;
  $('close').onclick = closeDrawer;
  $('demo').onclick = showDemo;
  $('load').onclick = () => {
    const raw = $('repo').value.trim();
    const isGC = /^https?:\/\/(?:gitcode|atomgit)\.com\//i.test(raw) || /^(?:gitcode|atomgit):/i.test(raw);
    const repo = (raw || (CONFIG.gitcodeHub || HUB))
      .replace(/^https?:\/\/(?:github|gitcode|atomgit)\.com\//i, '')
      .replace(/^(?:github|gitcode|atomgit):/i, '')
      .replace(/\/+$/, '');
    const issue = $('issue').value.trim();
    if (!P.REPO_SLUG_RE.test(repo) || !/^\d+$/.test(issue)) return say('还差仓库地址和 issue 编号。');
    const host = isGC || (CONFIG.gitcodeHub && repo === CONFIG.gitcodeHub) ? 'gitcode' : 'github';
    meId = meComment = meRef = meIssue = null;
    loadChain({ repo, issue, host });
  };
}
function save(name, href) { const a = document.createElement('a'); a.download = name; a.href = href; a.click(); }
const shot = () => save(`传火-${data.title}${S.me ? '-' + S.me.id : ''}.png`, cv.toDataURL('image/png'));
async function record() {
  if (recorder) return;
  if (!window.MediaRecorder) return say('这个浏览器录不了，换 Chrome 试试。');
  const stream = cv.captureStream(30);
  if (TRACK.file) { try { await audioReady(); await AU.ctx.resume(); AU.on = true; everSound = true; AU.dest.stream.getAudioTracks().forEach(t => stream.addTrack(t)); } catch (e) { say('这首歌没读到，录出来没有声音。'); } }
  const mime = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m));
  const chunks = [], rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 12e6 });
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  rec.onstop = () => { save(`传火-${data.title}.${mime.includes('mp4') ? 'mp4' : 'webm'}`, URL.createObjectURL(new Blob(chunks, { type: mime }))); say('录好了。'); marks(); };
  user.az = 0; user.zoom = 1; S.sel = S.hover = null; closeDrawer(); marks();
  recorder = rec; replay(); rec.start(); say(`正在录，${Math.ceil(S.total)} 秒。别切走。`);
}

// ---------------------------------------------------------------- 信的抽屉
function closeDrawer() { $('drawer').classList.remove('open'); if (S) S.sel = null; }
function open(n) {
  S.sel = n; const l = n.letter || {}, go = p => `<button data-go="${esc(p.id)}">${esc(p.by)}　${esc(p.id)}</button>`;
  $('dbody').innerHTML = n.slot
    ? `<div class="id">还没有人</div><h2>${esc(n.text)}</h2><dl><dt>挂在</dt><dd>${go(n.parent)}</dd></dl><div class="acts"><button data-copy="接 ${esc(data.title)} ${esc(n.parent.id)}">我来</button></div>`
    : `<div class="id">${esc(n.id)}　${esc(n.by)}</div><h2>${esc(n.title)}</h2><dl>` +
      (l.at ? `<dt>我走到这里了</dt><dd>${esc(l.at)}</dd>` : '') + (l.pit ? `<dt>这个坑别踩</dt><dd>${esc(l.pit)}</dd>` : '') + (l.next ? `<dt>剩下的，交给你</dt><dd>${esc(l.next)}</dd>` : '') +
      (n.parent ? `<dt>接的是</dt><dd>${go(n.parent)}</dd>` : '') + (n.from ? `<dt>搬过来的</dt><dd>${go(n.from)}</dd>` : '') +
      (n.wish ? `<dt>谁想要的</dt><dd>${esc(n.wish)}</dd>` : '') + (n.form ? `<dt>是什么</dt><dd>${esc(n.form)}</dd>` : '') + (n.repo ? `<dt>放在哪</dt><dd class="repo">${esc(n.repo)}</dd>` : '') +
      `</dl><div class="acts"><button data-copy="接 ${esc(data.title)} ${esc(n.id)}">接这一棒</button></div>`;
  $('drawer').classList.add('open');
}
function drawerClicks() {
  $('dbody').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.go) return open(S.map.get(b.dataset.go));
    if (b.dataset.copy) { const s = b.dataset.copy; navigator.clipboard ? navigator.clipboard.writeText(s).then(() => b.textContent = '复制好了', () => b.textContent = s) : (b.textContent = s); }
  };
}

// ---------------------------------------------------------------- 指针：停留看来路，点开看信，拖动换角度，滚轮和双指调远近，双击回全景；第一次轻点打开声音
const toCanvas = e => { const b = cv.getBoundingClientRect(); return { x: (e.clientX - b.left) * W / b.width, y: (e.clientY - b.top) * H / b.height }; };
function hit(e) {
  const p = toCanvas(e); let best = null, bd = 64;
  for (const n of S.all) { if (n.slot ? !(n.a > 0) : !n.on) continue; for (const k of [0, 1]) { const q = ST.anchor(n, S, k); if (!q) continue; const d = Math.hypot(q.x - p.x, q.y - p.y); if (d < bd) { bd = d; best = n; } } }
  return best;
}
function pointers() {
  const ptrs = new Map(); let downAt = null, moved = false, pinch = 0;
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, e); downAt = { x: e.clientX, y: e.clientY }; moved = false; if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); } });
  cv.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId)) { if (e.pointerType === 'mouse') { const h = hit(e); S.hover = h; cv.style.cursor = h ? 'pointer' : ''; } return; }
    const prev = ptrs.get(e.pointerId); ptrs.set(e.pointerId, e);
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); if (pinch) user.zoom = clamp(user.zoom * pinch / d, .45, 1.5); pinch = d; moved = true; return; }
    if (Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 5) { moved = true; cv.classList.add('drag'); }
    if (moved) user.az = clamp(user.az - (e.clientX - prev.clientX) * .004, -.7, .7);
  });
  cv.addEventListener('pointerup', e => {
    ptrs.delete(e.pointerId); cv.classList.remove('drag'); if (ptrs.size) return; pinch = 0; if (moved) return;
    const h = hit(e); if (h) return open(h);
    closeDrawer(); if (!everSound && TRACK.file) soundOn();
  });
  cv.addEventListener('pointercancel', e => { ptrs.delete(e.pointerId); pinch = 0; });
  cv.addEventListener('pointerleave', () => { S.hover = null; });
  cv.addEventListener('wheel', e => { e.preventDefault(); user.zoom = clamp(user.zoom * Math.exp(e.deltaY * .001), .45, 1.5); }, { passive: false });
  cv.addEventListener('dblclick', () => { user.az = 0; user.zoom = 1; closeDrawer(); });
  addEventListener('keydown', e => {
    if (e.target.tagName === 'INPUT') return;
    if (e.key === 'Escape') return closeDrawer();
    if (e.key === ' ') { e.preventDefault(); return AU.on ? soundOff() : soundOn(); }
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const lit = S.nodes.filter(n => n.on), i = S.sel && !S.sel.slot ? lit.indexOf(S.sel) : -1;
    open(lit[clamp(i + (e.key === 'ArrowRight' ? 1 : i < 0 ? lit.length : -1), 0, lit.length - 1)]);
  });
}

// ---------------------------------------------------------------- 数据：登记处存档（registry）优先，再补上全部相关 issue 的新评论。字段见 skills/pass-the-fire/references/protocol.md
function toData(meta, list) {
  const nodes = [], ids = new Set();
  for (const n of list) {
    if (!n) continue;
    if (nodes.length && !ids.has(n.base)) continue;
    if (!nodes.length) { n.base = null; n.kind = 'seed'; }
    ids.add(n.id);
    nodes.push(n);
  }
  if (!nodes.length) return null;
  const filled = new Set(nodes.map(n => n.fills).filter(Boolean)), slots = [];
  for (const n of nodes) for (const w of n.wishes || []) if (!filled.has(w)) slots.push({ on: n.id, text: w });
  for (const n of nodes) if (n.graft && !ids.has(n.graft)) n.graft = null;
  return { title: String(meta.title || '').slice(0, 16), quote: meta.quote || null, quoteBy: meta.quoteBy || null, curated: !!meta.curated, nodes, slots };
}
function normalizeHost(h) { return (h === 'gitcode' || h === 'atomgit') ? 'gitcode' : 'github'; }
function issueApiBase(repo, host = 'github') {
  return normalizeHost(host) === 'gitcode'
    ? `https://api.gitcode.com/api/v5/repos/${repo}`
    : `https://api.github.com/repos/${repo}`;
}
async function fetchIssueInfo(repo, issue, host = 'github') {
  const r = await fetch(`${issueApiBase(repo, host)}/issues/${issue}`);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}
async function fetchIssueComments(repo, issue, host = 'github') {
  const api = `${issueApiBase(repo, host)}/issues/${issue}/comments`;
  let all = [];
  for (let p = 1; p <= 30; p++) {
    const r = await fetch(`${api}?per_page=100&page=${p}`);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const arr = await r.json();
    all = all.concat(arr);
    if (arr.length < 100) break;
  }
  return all;
}
const blank = extra => ({ title: '', nodes: [{ id: 'R-001', kind: 'seed', by: '' }], slots: [], ...extra });
async function loadDirectIssue(repo, issue, host = 'github') {
  const effHost = normalizeHost(host);
  const [info, cms] = await Promise.all([fetchIssueInfo(repo, issue, effHost), fetchIssueComments(repo, issue, effHost)]);
  const built = P.buildIssueChain(repo, issue, info, cms, effHost);
  const d = built.meta ? toData(built.meta, built.nodes) : null;
  if (!d) {
    data = blank({ dark: true }); restart();
    window.__ptf.ok = false; window.__ptf.error = '这里还没有人放火种。';
    say('这里还没有人放火种。');
    return false;
  }
  data = d; restart();
  window.__ptf.ok = true; window.__ptf.error = null;
  return true;
}
async function loadArchivedSeed(slug, opts = {}) {
  const r = await fetch(`${REGISTRY}/seeds/${encodeURIComponent(slug)}.json`, { cache: 'no-store' });
  if (r.status === 404) return { missing: true };
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const chain = await r.json();
  let issues = Array.isArray(chain.issues) ? chain.issues.map(i => ({ ...i })) : [];
  if (opts.issueNum != null && opts.repo) {
    const wantHost = normalizeHost(opts.host);
    const inChain = issues.some(i => normalizeHost(i.host) === wantHost && i.repo === opts.repo && Number(i.number) === opts.issueNum);
    if (!inChain) {
      // 检查是否是未归档的记录者 issue；如果不是（同名冲突新火种），不混用旧存档
      let attached = false;
      try {
        const info = await fetchIssueInfo(opts.repo, opts.issueNum, wantHost);
        const { payload } = P.parseBlock(info.body || '', 'seed');
        const head = payload?.continues && typeof payload.continues === 'object' ? payload.continues.head : null;
        if (head && Array.isArray(chain.nodes) && chain.nodes.some(n => n.hash === head)) {
          issues.push({ host: wantHost, repo: opts.repo, number: opts.issueNum, role: 'recorder', last_comment: 0 });
          attached = true;
        }
      } catch (e) {}
      if (!attached) return { collision: true };
    }
  }
  const baseList = (chain.nodes || []).map(n => {
    const node = P.fromRelay(n, n.login, n.id, { ref: n.ref });
    if (node) { node.base = n.base || null; node.kind = n.kind; }
    return node;
  }).filter(Boolean);
  let merged = baseList;
  const liveIssues = issues.filter(i => !i.host || i.host === 'github' || i.host === 'gitcode');
  if (liveIssues.length) {
    try {
      // 全有或全无：任一 issue 拉取失败时不应用残缺增量，回退已归档节点
      const batches = await Promise.all(liveIssues.map(async i => {
        const h = normalizeHost(i.host);
        return {
          host: h,
          repo: i.repo,
          number: Number(i.number),
          last_comment: Number(i.last_comment || 0),
          comments: await fetchIssueComments(i.repo, i.number, h),
        };
      }));
      merged = P.mergeLiveComments(baseList, batches);
    } catch (e) {}
  }
  const d = toData({ title: chain.title, quote: chain.quote, quoteBy: chain.nodes?.[0]?.by, curated: chain.curated }, merged);
  if (!d) throw new Error('存档里没有有效节点');
  data = d; restart();
  window.__ptf.ok = true; window.__ptf.error = null;
  return { ok: true };
}
async function loadChain({ seed, repo, issue, host }) {
  closeDrawer(); say(''); data = blank({ loading: true }); restart();
  window.__ptf.ok = false; window.__ptf.error = null;
  const issueNum = issue && /^\d+$/.test(String(issue)) ? Number(issue) : null;
  const validRepo = repo && P.REPO_SLUG_RE.test(repo) ? repo : null;
  const effHost = host ? normalizeHost(host) : (validRepo && CONFIG.gitcodeHub && validRepo === CONFIG.gitcodeHub ? 'gitcode' : 'github');
  const retry = () => loadChain({ seed, repo, issue, host: effHost });
  try {
    // 1. 带有 issue 时优先查 index.json 按 (host, repo, issue) 找 canonical slug（兼容删评与 slug 冲突改名）
    if (issueNum !== null && validRepo && REGISTRY) {
      try {
        const idxRes = await fetch(`${REGISTRY}/index.json`, { cache: 'no-store' });
        if (idxRes.ok) {
          const matchedSlug = P.findSeedInIndex(await idxRes.json(), validRepo, issueNum, effHost);
          if (matchedSlug) {
            const res = await loadArchivedSeed(matchedSlug);
            if (res.ok) return;
          }
        }
      } catch (e) {}
    }
    // 2. 尝试按 seed 读存档；未归档或 slug 冲突时若带有 issue 则无缝回退直读 issue
    if (seed) {
      if (REGISTRY) {
        const res = await loadArchivedSeed(seed, { repo: validRepo, issueNum, host: effHost });
        if (res.ok) return;
        if ((res.missing || res.collision) && issueNum !== null && validRepo) {
          await loadDirectIssue(validRepo, issueNum, effHost);
          return;
        }
        return fail(retry, `没有找到火种 ${seed} 的存档。`);
      }
      if (issueNum !== null && validRepo) {
        await loadDirectIssue(validRepo, issueNum, effHost);
        return;
      }
      return fail(retry, '没有配置登记处（hub / registry），没法按 seed 读取。');
    }
    // 3. 仅有 repo + issue：直读 issue
    if (issueNum !== null && validRepo) {
      await loadDirectIssue(validRepo, issueNum, effHost);
      return;
    }
    fail(retry, '链接里的 repo 或 issue 参数不对。');
  } catch (e) {
    fail(retry, e?.message || '没读到星图数据。');
  }
}
function fail(retry, errMsg) {
  data = blank({ dark: true }); restart();
  window.__ptf.ok = false; window.__ptf.error = errMsg || '没读到。仓库是公开的吗？';
  say('', `没读到。仓库是公开的吗？<div class="row"><button id="retry">再试一次</button><button id="toDemo">看看示例</button></div>`);
  $('retry').onclick = retry; $('toDemo').onclick = showDemo;
}
function showDemo() { data = DEMO; meId = meComment = meRef = meIssue = null; say(''); closeDrawer(); restart(); window.__ptf.ok = true; window.__ptf.error = null; }

// ---------------------------------------------------------------- 开始
PTF.boot = () => {
  if (!PTF.order.length) {
    say('没有可用的画法。');
    window.__ptf.ok = false; window.__ptf.error = '没有可用的画法。'; window.__ptf.ready = true;
    return;
  }
  for (const k of [...PTF.order]) if (PTF.styles[k].ok && !PTF.styles[k].ok()) { delete PTF.styles[k]; PTF.order.splice(PTF.order.indexOf(k), 1); }
  if (!PTF.order.length) {
    say('没有可用的画法。');
    window.__ptf.ok = false; window.__ptf.error = '没有可用的画法。'; window.__ptf.ready = true;
    return;
  }
  controls(); drawerClicks(); pointers(); marks(); restart(); marks();
  const qSeed = params.get('seed'), qIssue = params.get('issue'), qHost = params.get('host');
  const qRepo = params.get('repo') || (qHost === 'gitcode' && CONFIG.gitcodeHub ? CONFIG.gitcodeHub : HUB);
  let boot = Promise.resolve();
  if (params.has('seed') || params.has('issue')) {
    if (qRepo && $('repo')) $('repo').value = qHost === 'gitcode' ? `gitcode:${qRepo}` : qRepo;
    if (qIssue && $('issue')) $('issue').value = qIssue;
    boot = loadChain({ seed: qSeed, repo: qRepo, issue: qIssue, host: qHost });
  } else {
    window.__ptf.ok = true; window.__ptf.error = null;
  }
  boot.finally(() => { window.__ptf.ready = true; }); // 渲染脚本等数据读完再开始
  if (!RENDER) tick();
};
})();
