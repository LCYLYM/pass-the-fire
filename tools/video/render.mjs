// 把星图逐帧渲染成视频，配上音乐。不靠屏幕录制，所以每一帧都准、不掉帧。
// 只用 Node 24 自带模块 + ffmpeg + 一个 Chrome（Chrome for Testing / headless shell / 平常的 Chrome 都行）。
//
//   node tools/video/render.mjs                               -> out/传火-lamp.mp4（快版，约 22 秒，1080x1440，30 帧，带配乐）
//   node tools/video/render.mjs --style draft --ratio 916
//   node tools/video/render.mjs --cut full                    完整版（从歌的开头放）
//   node tools/video/render.mjs --stills                      -> out/stills/*.jpg + sheet.jpg（关键时刻拼一张，看个大概）
//   node tools/video/render.mjs --preview                     半尺寸、15 帧，几秒钟出一个能看节奏的样片
//   node tools/video/render.mjs --query "seed=猫猫记账本&hub=someone/pass-the-fire"
//   --workers 4   同时开几个页面一起画（默认按 CPU 数，最多 6）
//
// 帧是歌里时间的纯函数，所以可以几个页面分头画、最后按顺序拼。
// 声音按页面给的 segments 从歌里剪出来再接上（快版开头那一小节是高潮，然后跳回高潮前四小节）。
// 找 Chrome 的顺序：环境变量 CHROME → Playwright 缓存里的 headless shell → Chrome for Testing → 系统 Chrome。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {spawn, execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SITE = path.join(ROOT, 'site');
const FFMPEG = process.env.FFMPEG || 'ffmpeg';
const args = process.argv.slice(2);
const flag = n => args.includes('--' + n);
const opt = (n, d) => { const i = args.indexOf('--' + n); return i >= 0 ? args[i + 1] : d; };
const STILLS = flag('stills'), PREVIEW = flag('preview'), style = opt('style', 'lamp'), ratio = opt('ratio', '34'), cut = opt('cut', opt('len', 'hook'));
const FPS = +opt('fps', PREVIEW ? 15 : 30), SCALE = +opt('scale', PREVIEW ? .5 : 1), NO_MUSIC = flag('no-music');
const WORKERS = STILLS ? 1 : Math.max(1, Math.min(+opt('workers', Math.min(6, Math.floor(os.cpus().length / 2))), 8));
const name = `传火-${style}${ratio === '916' ? '-916' : ''}${cut === 'full' ? '-full' : ''}${opt('me') ? '-' + opt('me') : ''}${PREVIEW ? '-preview' : ''}`;
const out = path.resolve(opt('out', path.join(ROOT, 'out', STILLS ? 'stills' : name + '.mp4')));

function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  const pw = path.join(os.homedir(), os.platform() === 'darwin' ? 'Library/Caches/ms-playwright' : '.cache/ms-playwright');
  const cands = [];
  if (fs.existsSync(pw)) for (const d of fs.readdirSync(pw).sort().reverse()) {
    if (d.startsWith('chromium_headless_shell-')) for (const s of ['chrome-headless-shell-mac-arm64', 'chrome-headless-shell-mac-x64', 'chrome-headless-shell-linux64']) cands.push(path.join(pw, d, s, 'chrome-headless-shell'));
    if (d.startsWith('chromium-')) for (const s of ['chrome-mac-arm64', 'chrome-mac', 'chrome-linux']) cands.push(path.join(pw, d, s, s === 'chrome-linux' ? 'chrome' : 'Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'));
  }
  for (const dir of (process.env.PATH || '').split(path.delimiter).filter(Boolean)) {
    for (const n of ['google-chrome', 'chrome', 'chromium', 'chromium-browser']) cands.push(path.join(dir, n));
  }
  cands.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser');
  const executable = f => { try { if (!fs.statSync(f).isFile()) return false; fs.accessSync(f, fs.constants.X_OK); return true; } catch { return false; } };
  const hit = cands.find(executable);
  if (!hit) { console.error('找不到 Chrome。设一下环境变量 CHROME=Chrome 可执行文件的路径'); process.exit(1); }
  return hit;
}

// 静态服务：只给 site/ 下的文件
const types = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mp3': 'audio/mpeg', '.json': 'application/json'};
const server = http.createServer((req, res) => {
  const f = path.join(SITE, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!f.startsWith(SITE)) { res.writeHead(403); return res.end(); }
  fs.readFile(f, (e, b) => { if (e) { res.writeHead(404); return res.end(); } res.writeHead(200, {'Content-Type': types[path.extname(f)] || 'application/octet-stream'}); res.end(b); });
});
await new Promise(r => server.listen(0, '127.0.0.1', r));

// Chrome + DevTools 协议（Node 24 自带 WebSocket）
const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'ptf-chrome-'));
const chrome = spawn(findChrome(), ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${prof}`, '--no-first-run', '--hide-scrollbars',
  '--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', 'about:blank'], {stdio: ['ignore', 'ignore', 'pipe']});
const wsUrl = await new Promise((ok, no) => {
  let buf = ''; const t = setTimeout(() => no(new Error('Chrome 没起来')), 20000);
  chrome.stderr.on('data', d => { buf += d; const m = /DevTools listening on (ws:\S+)/.exec(buf); if (m) { clearTimeout(t); ok(m[1]); } });
  chrome.on('exit', c => no(new Error('Chrome 退出了 ' + c)));
});
const browser = new WebSocket(wsUrl); await new Promise(r => browser.onopen = r);
let seq = 0; const waits = new Map();
browser.onmessage = e => { const m = JSON.parse(e.data); if (m.id && waits.has(m.id)) { const w = waits.get(m.id); waits.delete(m.id); m.error ? w.no(new Error(m.error.message)) : w.ok(m.result); } else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') console.log('[page]', m.params.args.map(a => a.value ?? a.description).join(' ')); else if (m.method === 'Runtime.exceptionThrown') console.log('[page]', m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text); };
const send = (method, params = {}, sessionId) => new Promise((ok, no) => { const id = ++seq; waits.set(id, {ok, no}); browser.send(JSON.stringify({id, method, params, sessionId})); });
const quit = () => { try { chrome.kill(); } catch (e) {} server.close(); try { fs.rmSync(prof, {recursive: true, force: true, maxRetries: 5, retryDelay: 100}); } catch (e) {} }; // Chrome 退出时还在写配置目录，删不干净就留给系统清
process.on('exit', quit);

const q = new URLSearchParams(opt('query', '')); q.set('render', '1'); q.set('style', style); q.set('cut', cut); if (ratio === '916') q.set('ratio', '916'); if (NO_MUSIC) q.set('music', 'none');
for (const k of ['me', 'sample']) if (opt(k)) q.set(k, opt(k));
const url = `http://127.0.0.1:${server.address().port}/index.html?${q}`;

// 开一个页面，等它把数据和字体都准备好；读取失败时立刻报错退出，不渲染错误画面
async function openPage() {
  const {targetId} = await send('Target.createTarget', {url: 'about:blank'});
  const {sessionId} = await send('Target.attachToTarget', {targetId, flatten: true});
  const page = (m, p) => send(m, p, sessionId);
  const evaluate = async expr => { const r = await page('Runtime.evaluate', {expression: expr, awaitPromise: true, returnByValue: true}); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  await page('Runtime.enable'); await page('Page.enable'); await page('Page.navigate', {url});
  let status = null;
  for (let i = 0; i < 600; i++) {
    status = await evaluate('window.__ptf ? { ready: !!window.__ptf.ready, ok: !!window.__ptf.ok, error: window.__ptf.error || null } : null').catch(() => null);
    if (status && status.ready) break;
    await new Promise(r => setTimeout(r, 100));
  }
  if (!status || !status.ready) {
    console.error('页面加载超时，星图未就绪');
    process.exit(1);
  }
  if (!status.ok) {
    console.error(`星图数据加载失败：${status.error || '未知错误'}`);
    process.exit(1);
  }
  await evaluate('document.fonts.ready.then(() => 1)');
  return {evaluate, frame: async t => Buffer.from((await evaluate(`window.__ptf.frame(${t})`)).split(',')[1], 'base64')};
}

const first = await openPage();
const info = await first.evaluate('window.__ptf && window.__ptf.ready && window.__ptf.ok && window.__ptf.info()');
if (!info) { console.error('页面没准备好'); process.exit(1); }
const W0 = await first.evaluate('document.getElementById("c").width'), H0 = await first.evaluate('document.getElementById("c").height');
const W = Math.round(W0 * SCALE / 2) * 2, H = Math.round(H0 * SCALE / 2) * 2;
console.log(`${info.style} ${info.cut} ${W0}x${H0}  ${info.total.toFixed(1)}s  高潮在第 ${info.marks.drop.toFixed(2)}s  ${info.music ? '配乐 ' + info.music + ' ' + info.bpm + ' BPM' : '无配乐'}`);

if (STILLS) {
  // 默认挑几个关键时刻：开头那一下、开场、一棒一棒、聚、散的那一拍、满天星、挑几件事、邀请
  const m = info.marks, times = opt('times')?.split(',').map(Number) ?? [m.cold, m.open, m.build, m.inhale, m.drop, m.stars, m.story, m.invite].filter(t => t != null);
  fs.mkdirSync(out, {recursive: true});
  for (const f of fs.readdirSync(out)) if (/^s\d+_.*\.jpg$|^sheet\.jpg$/.test(f)) fs.rmSync(path.join(out, f));
  const files = [];
  for (const [i, t] of times.entries()) { const f = path.join(out, `s${i}_${t.toFixed(2)}.jpg`); fs.writeFileSync(f, await first.frame(t)); files.push(f); }
  const cols = Math.min(4, files.length), rows = Math.ceil(files.length / cols);
  const sheetPath = path.join(out, 'sheet.jpg');
  try {
    execFileSync(FFMPEG, ['-v', 'error', '-y', ...files.flatMap(f => ['-i', f]), '-filter_complex', files.map((_, i) => `[${i}]scale=360:-2[v${i}]`).join(';') + ';' + files.map((_, i) => `[v${i}]`).join('') + `xstack=inputs=${files.length}:layout=` + files.map((_, i) => `${(i % cols) ? Array.from({length: i % cols}, () => 'w0').join('+') : '0'}_${Math.floor(i / cols) ? Array.from({length: Math.floor(i / cols)}, () => 'h0').join('+') : '0'}`).join('|') + (files.length < cols * rows ? ':fill=black' : ''), sheetPath]);
  } catch (e) {
    console.error(`拼图失败（ffmpeg）：${e.message}`);
    process.exit(1);
  }
  if (!fs.existsSync(sheetPath) || fs.statSync(sheetPath).size === 0) {
    console.error(`ffmpeg 未生成有效拼图：${sheetPath}`);
    process.exit(1);
  }
  console.log(`${files.length} 张 + sheet.jpg -> ${out}`);
  process.exit(0);
}

// 视频：几个页面分头画，按顺序进 ffmpeg；声音按 segments 剪好接上
fs.mkdirSync(path.dirname(out), {recursive: true});
const music = !NO_MUSIC && info.music ? path.join(SITE, 'music', info.music) : null;
const segs = info.segments, total = info.total;
const audioFilter = segs.map((s, i) => `[1:a]atrim=start=${s.from.toFixed(3)}:end=${(s.from + s.dur).toFixed(3)},asetpts=PTS-STARTPTS,afade=t=in:d=0.006,afade=t=out:st=${Math.max(0, s.dur - .006).toFixed(3)}:d=0.006[a${i}]`).join(';')
  + ';' + segs.map((_, i) => `[a${i}]`).join('') + `concat=n=${segs.length}:v=0:a=1,afade=t=out:st=${Math.max(0, total - 1.6).toFixed(3)}:d=1.6[a]`;
const ff = spawn(FFMPEG, ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
  ...(music ? ['-i', music, '-filter_complex', audioFilter, '-map', '0:v', '-map', '[a]'] : []),
  '-vf', `scale=${W}:${H}`, '-c:v', 'libx264', '-preset', SCALE < 1 ? 'veryfast' : 'medium', '-crf', SCALE < 1 ? '23' : '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
  ...(music ? ['-c:a', 'aac', '-b:a', '192k', '-shortest'] : []), out], {stdio: ['pipe', 'inherit', 'inherit']});
let ffErr = null, ffClosed = false;
const ffExit = new Promise(resolve => {
  ff.once('error', err => { ffErr = err; ffClosed = true; resolve({code: null, signal: null, err}); });
  ff.once('close', (code, signal) => { ffClosed = true; resolve({code, signal, err: ffErr}); });
});
ff.stdin.on('error', err => { ffErr = ffErr || err; });

const N = Math.ceil(total * FPS), T0 = Date.now();
const pages = [first]; while (pages.length < WORKERS) pages.push(await openPage());
const done = new Map(); let next = 0, written = 0;
async function flush() {
  while (done.has(written)) {
    if (ffClosed || ffErr) { done.clear(); return; }
    const buf = done.get(written); done.delete(written); written++;
    if (!ff.stdin.write(buf)) await Promise.race([new Promise(r => ff.stdin.once('drain', r)), ffExit]);
  }
}
let flushing = Promise.resolve();
await Promise.all(pages.map(async p => {
  while (next < N && !ffClosed && !ffErr) {
    const i = next++; done.set(i, await p.frame(i / FPS));
    flushing = flushing.then(flush);
    // 别让画得快的页面跑太远，内存会涨
    while (i - written > 120 && !ffClosed && !ffErr) await new Promise(r => setTimeout(r, 20));
    if (i % FPS === 0) process.stdout.write(`\r${(i / FPS).toFixed(0)}/${total.toFixed(0)}s  ${((Date.now() - T0) / 1000).toFixed(0)}s 已用  ${pages.length} 个页面`);
  }
}));
await flushing; await flush();
if (!ffClosed) {
  try { ff.stdin.end(); } catch (e) {}
}
const {code, signal, err} = await ffExit;
if (err || code !== 0 || signal || ffErr) {
  try { if (fs.existsSync(out)) fs.rmSync(out, {force: true}); } catch (e) {}
  console.error(`\n编码失败：${err ? err.message : ffErr ? ffErr.message : `ffmpeg 退出码 ${code}${signal ? ` (signal ${signal})` : ''}`}`);
  process.exit(1);
}
if (!fs.existsSync(out) || fs.statSync(out).size === 0) {
  try { if (fs.existsSync(out)) fs.rmSync(out, {force: true}); } catch (e) {}
  console.error(`\n编码器虽返回 0，但未生成有效文件：${out}`);
  process.exit(1);
}
console.log(`\n${out}  ${N} 帧  ${((Date.now() - T0) / 1000).toFixed(1)}s`);
process.exit(0);
