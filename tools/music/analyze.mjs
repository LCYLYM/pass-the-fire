// 把一首背景音乐分析成星图能读的节拍表。只用 Node 自带模块和 ffmpeg。
//
//   node tools/music/analyze.mjs site/music/newbg.mp3            -> site/music/newbg.js
//   node tools/music/analyze.mjs 某首歌.mp3 --name mysong --drop 30.3
//   加 --no-embed：不把音频塞进 .js（网页就只能用 http 打开才有声音）
//
// 产出一个 .js 文件（不是 .json：双击打开的网页读不了本地 json），内容是
//   window.PTF_TRACKS['名字'] = { file, duration, bpm, beat, beats[], bars[], phrases[], drop, kicks[], env:{rms,sub,hi}, data }
// 星图模板只认这几个字段。换歌就是重新跑一次这个脚本。字段含义见 skills/pass-the-fire/references/music.md。
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const file = args.find(a => !a.startsWith('--'));
if (!file) { console.error('用法：node tools/music/analyze.mjs <音乐文件> [--name 名字] [--drop 秒] [--out 目录]'); process.exit(1); }
const opt = k => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : null; };
const name = opt('name') || path.basename(file).replace(/\.[^.]+$/, '');
const outDir = opt('out') || path.dirname(file);
const FPS = 30, SR = 22050, N = 2048, HOP = 256, FR = SR / HOP; // FR: 每秒多少个分析帧

// 1. 解码成单声道浮点
const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], {maxBuffer: 256 * 1024 * 1024});
const y = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
const duration = y.length / SR;

// 2. 短时傅里叶，按频段取能量
const hann = Float32Array.from({length: N}, (_, i) => 0.5 * (1 - Math.cos(2 * Math.PI * i / N)));
const LOG = Math.log2(N), rev = new Uint32Array(N);
for (let i = 0; i < N; i++) { let x = i, r = 0; for (let b = 0; b < LOG; b++) { r = (r << 1) | (x & 1); x >>= 1; } rev[i] = r; }
const cosT = Float32Array.from({length: N / 2}, (_, i) => Math.cos(-2 * Math.PI * i / N));
const sinT = Float32Array.from({length: N / 2}, (_, i) => Math.sin(-2 * Math.PI * i / N));
function fft(re, im) {
  for (let i = 0; i < N; i++) { const j = rev[i]; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
  for (let len = 2; len <= N; len <<= 1) {
    const half = len >> 1, step = N / len;
    for (let i = 0; i < N; i += len) for (let j = 0; j < half; j++) {
      const k = j * step, c = cosT[k], s = sinT[k], a = i + j, b = a + half;
      const tr = re[b] * c - im[b] * s, ti = re[b] * s + im[b] * c;
      re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
    }
  }
}
const nF = 1 + Math.floor((y.length - N) / HOP);
const sub = new Float32Array(nF), hi = new Float32Array(nF), rms = new Float32Array(nF), flux = new Float32Array(nF);
const re = new Float32Array(N), im = new Float32Array(N), prev = new Float32Array(N / 2 + 1), binHz = SR / N;
for (let f = 0; f < nF; f++) {
  const off = f * HOP; let r2 = 0;
  for (let i = 0; i < N; i++) { const v = y[off + i]; r2 += v * v; re[i] = v * hann[i]; im[i] = 0; }
  rms[f] = Math.sqrt(r2 / N); fft(re, im);
  let es = 0, eh = 0, fl = 0;
  for (let b = 1; b <= N / 2; b++) {
    const hz = b * binHz, m = Math.hypot(re[b], im[b]), lm = Math.log1p(m);
    if (hz < 120) es += m; else if (hz >= 5000 && hz < 11000) eh += m;
    if (hz < 8000) fl += Math.max(0, lm - prev[b]); prev[b] = lm;
  }
  sub[f] = es; hi[f] = eh; flux[f] = fl;
}
const norm = a => { let mx = 1e-9; for (const v of a) mx = Math.max(mx, v); for (let i = 0; i < a.length; i++) a[i] /= mx; };
[sub, hi, rms, flux].forEach(norm);
// 去掉慢变的部分，只留"敲下去"的那一下
const onset = new Float32Array(nF);
for (let f = 0; f < nF; f++) { let s = 0, c = 0; for (let k = -16; k <= 16; k++) { const v = flux[f + k]; if (v !== undefined) { s += v; c++; } } onset[f] = Math.max(0, flux[f] - s / c); }
const at = (arr, t) => { const x = t * FR, i = Math.floor(x); return i < 0 || i + 1 >= arr.length ? 0 : arr[i] * (i + 1 - x) + arr[i + 1] * (x - i); };

// 3. 速度和相位：在 60–180 BPM 里找一把"梳子"，让齿尖落在最多的敲击上
function comb(period, phase) { let s = 0; for (let t = phase; t < duration; t += period) s += at(onset, t); return s / Math.ceil(duration / period); }
let best = {score: -1};
for (let bpm = 60; bpm <= 180; bpm += 0.5) {
  const p = 60 / bpm;
  for (let ph = 0; ph < p; ph += 0.01) { const s = comb(p, ph) * (1 + 0.15 * Math.exp(-(((bpm - 122) / 30) ** 2))); if (s > best.score) best = {score: s, p, ph}; }
}
for (let p = best.p - 0.006; p <= best.p + 0.006; p += 0.0002) for (let ph = best.ph - 0.03; ph <= best.ph + 0.03; ph += 0.002) { const s = comb(p, ph); if (s > best.score) best = {score: s, p, ph: ph < 0 ? ph + p : ph}; }
// 半速陷阱：每隔一拍才重的歌，梳子会挑成一半的速度。快一倍的梳子也敲得中，就用快的
while (60 / best.p < 90 || (60 / best.p * 2 <= 180 && comb(best.p / 2, best.ph % (best.p / 2)) > 0.55 * comb(best.p, best.ph))) {
  const p = best.p / 2; let b = {score: -1};
  for (let ph = 0; ph < p; ph += 0.002) { const s = comb(p, ph); if (s > b.score) b = {score: s, p, ph}; }
  best = b;
}
const BEAT = best.p, bpm = 60 / BEAT;
// 网格往低频的峰上对齐：耳朵听到的"咚"在低频能量的峰上，比频谱突变晚几十毫秒
const lagScore = d => { let s = 0; for (let t = best.ph + d; t < duration; t += BEAT) s += at(sub, t); return s; };
let nudge = 0; for (let d = -0.06; d <= 0.08; d += 0.005) if (lagScore(d) > lagScore(nudge)) nudge = d;
const beats = []; for (let t = (best.ph + nudge + BEAT) % BEAT; t < duration - 0.05; t += BEAT) beats.push(+t.toFixed(3));

// 4. 高潮：哪一拍之后四个小节明显比之前四个小节响（可以用 --drop 手动指定）。高潮那一拍一定是小节的第一拍
const mean = (arr, t0, t1) => { let s = 0, c = 0; for (let f = Math.max(0, Math.floor(t0 * FR)); f < Math.min(arr.length, t1 * FR); f++) { s += arr[f]; c++; } return c ? s / c : 0; };
// 用中位数：高潮前常有几下加花（很响但很短），平均值会被它们带偏
const med = (arr, t0, t1) => { const v = Array.from(arr.slice(Math.max(0, Math.floor(t0 * FR)), Math.min(arr.length, Math.floor(t1 * FR)))).sort((x, y) => x - y); return v.length ? v[v.length >> 1] : 0; };
const BAR = 4 * BEAT; let dropI = -1, dropScore = 0;
if (opt('drop')) { const want = +opt('drop'); dropI = beats.reduce((bi, b, i) => Math.abs(b - want) < Math.abs(beats[bi] - want) ? i : bi, 0); }
else for (let i = 16; i < beats.length - 16; i++) {
  const t = beats[i], lift = med(rms, t, t + 4 * BAR) - med(rms, t - 4 * BAR, t) + 0.5 * (med(rms, t, t + BAR) - med(rms, t - BAR, t));
  if (lift > dropScore) { dropScore = lift; dropI = i; }
}
if (dropI < 0) dropI = 4 * Math.floor(beats.length / 8);
const drop = beats[dropI];
// 5. 小节线和段落都从高潮那一拍往前往后数：一小节四拍，一段八小节
const bars = beats.filter((_, i) => (i - dropI) % 4 === 0);
const phrases = bars.filter((b, i) => (Math.round((b - drop) / BAR) % 8 + 8) % 8 === 0);
const barE = bars.map((b, i) => +mean(rms, b, bars[i + 1] ?? duration).toFixed(3));

// 6. 低频的敲击（大鼓），给画面打点用
const kicks = [];
for (let f = 4, last = -99; f < nF - 4; f++) {
  const d = sub[f] - sub[f - 1];
  if (d > 0.08 && sub[f] >= sub[f - 1] && sub[f] >= sub[f + 1] && f - last > 0.18 * FR) { kicks.push(+(f / FR).toFixed(3)); last = f; }
}
const perFrame = a => Array.from({length: Math.ceil(duration * FPS)}, (_, f) => { let mx = 0; for (let i = Math.floor(f / FPS * FR); i < Math.min(a.length, (f + 1) / FPS * FR); i++) mx = Math.max(mx, a[i]); return +mx.toFixed(2); });

const track = {
  name, file: path.basename(file), duration: +duration.toFixed(3), bpm: +bpm.toFixed(2), beat: +BEAT.toFixed(4),
  beats, bars, barEnergy: barE, phrases, drop, kicks, fps: FPS,
  env: {rms: perFrame(rms), sub: perFrame(sub), hi: perFrame(hi)},
};
// 默认把音频本身也塞进来（base64）：双击打开的网页不能 fetch 本地文件，塞进来以后声音、剪辑、连声音录视频都能用。--no-embed 不塞
const MIME = {'.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.wav': 'audio/wav'};
if (!args.includes('--no-embed')) track.data = `data:${MIME[path.extname(file).toLowerCase()] || 'audio/mpeg'};base64,` + fs.readFileSync(file).toString('base64');
const out = path.join(outDir, name + '.js');
fs.writeFileSync(out, `// 由 tools/music/analyze.mjs 生成，别手改。换歌就重新跑。\nwindow.PTF_TRACKS = window.PTF_TRACKS || {};\nwindow.PTF_TRACKS[${JSON.stringify(name)}] = ${JSON.stringify(track)};\n`);
console.log(`${out}\n时长 ${track.duration}s  速度 ${track.bpm} BPM  一拍 ${track.beat}s  小节 ${bars.length}  段落 ${phrases.map(p => p.toFixed(2)).join(' / ')}`);
console.log(`高潮 ${drop}s${opt('drop') ? '（手动指定）' : `（前后四小节响度中位数差 ${dropScore.toFixed(3)}）`}`);
console.log('每小节响度 ' + barE.map((e, i) => `${bars[i].toFixed(1)}:${e.toFixed(2)}`).join(' '));
