/**
 * 把「换主题的瞬间动画」录成一段真实速度的视频。
 *
 * 做法：CDP 的 Page.startScreencast 在视图过渡期间只给得出两三帧（合成器那边不按帧吐），
 * 所以改用「连续截屏」：每张约 28ms，35fps 上下的采样，再按真实时间戳还原成 30fps 时间轴。
 * 时间轴按真实毫秒铺，停顿不会被打快 —— 视频里看到的快慢就是手机上的快慢。
 *
 * 用法：node _verify/record_theme.mjs
 * 产物：_verify/video/theme-demo.mp4
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, '_verify', 'video');
const FRAMES = path.join(OUT, 'frames');
const FFMPEG = process.env.FFMPEG || 'C:/Users/陈畅/.dsh/tools/ffmpeg/bin/ffmpeg.exe';
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 7825;
const DEBUG = 9370;
const W = 390, H = 844;
/**
 * 采样倍率：录的时候把动画临时拉长 SLOW 倍，录完再按 SLOW 倍速压回去。
 * 屏幕截屏最快也就 30fps 上下，300ms 的扩散只能抓到 3 帧（看着像跳了一下）。
 * 拉长到 3 倍后同样的 3 帧率能抓到 8~9 帧，压回原速就等于"用更高帧率拍的"，
 * 动作路径和快慢跟手机上完全一样，只是采样密了。
 */
const SLOW = 3;
const FPS = 60;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/index.html';
  fs.readFile(path.join(ROOT, p), (err, buf) => {
    if (err) { res.writeHead(404); res.end('not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(buf);
  });
});

class CDP {
  constructor(ws) { this.ws = ws; this.id = 0; this.waiting = new Map(); }
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    const c = new CDP(ws);
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && c.waiting.has(msg.id)) {
        const { res, rej } = c.waiting.get(msg.id);
        c.waiting.delete(msg.id);
        msg.error ? rej(new Error(JSON.stringify(msg.error))) : res(msg.result);
      }
    };
    return c;
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((res, rej) => {
      this.waiting.set(id, { res, rej });
      this.ws.send(JSON.stringify({ id, method, params }));
      setTimeout(() => { if (this.waiting.has(id)) { this.waiting.delete(id); rej(new Error('timeout ' + method)); } }, 30000);
    });
  }
  evalJs(expr) {
    return this.send('Runtime.evaluate', {
      expression: `(async () => { return (${expr}); })()`,
      awaitPromise: true, returnByValue: true
    }).then((r) => {
      if (r.exceptionDetails) throw new Error('页面异常: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
      return r.result.value;
    });
  }
  async tap(x, y) {
    const base = { x, y, button: 'left', clickCount: 1 };
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...base, buttons: 0 });
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...base });
    await sleep(24);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...base });
  }
  shot() {
    return this.send('Page.captureScreenshot', {
      format: 'jpeg', quality: 78, captureBeyondViewport: false, optimizeForSpeed: true
    }).then((r) => r.data);
  }
}

// 目录本身不删（Windows 上偶尔被资源管理器/杀软占着会 EBUSY），只清里面的东西
fs.mkdirSync(FRAMES, { recursive: true });
for (const f of fs.readdirSync(FRAMES)) fs.rmSync(path.join(FRAMES, f), { force: true });
for (const f of fs.readdirSync(OUT)) {
  if (f.endsWith('.mp4') || f.endsWith('.jpg')) fs.rmSync(path.join(OUT, f), { force: true });
}
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'diary-rec-'));
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${tmp}`,
  '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', 'about:blank'
], { stdio: 'ignore' });

let cdp = null;
try {
  let wsUrl = null;
  for (let i = 0; i < 40; i++) {
    await sleep(300);
    try {
      const list = await (await fetch(`http://127.0.0.1:${DEBUG}/json/list`)).json();
      const t = list.find((x) => x.type === 'page');
      if (t) { wsUrl = t.webSocketDebuggerUrl; break; }
    } catch (e) { /* 还没起来 */ }
  }
  if (!wsUrl) throw new Error('无法连接 Chrome 调试端口');
  cdp = await CDP.connect(wsUrl);
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');
  // 1 倍像素：截屏快（约 28ms/张），出来的就是 390×844 的原尺寸
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: true });
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/?t=` + Date.now() });
  await sleep(3000);
  if (await cdp.evalJs(`document.getElementById('screen-cover').classList.contains('show')`)) {
    await cdp.evalJs(`(document.getElementById('screen-cover').click(), true)`);
    await sleep(700);
  }
  if (await cdp.evalJs(`document.getElementById('screen-lock').classList.contains('show')`)) {
    await cdp.evalJs(`(() => { const b = document.getElementById('lockSkip'); if (b) b.click(); return !!b; })()`);
    await sleep(500);
  }

  await cdp.evalJs(`(async () => {
    const D = window.__diary__;
    await D.publishText('晚上把这一周的照片整理了一遍，删掉不少重复的。');
    await D.publishText('中午在食堂吃了碗面，顺路把快递取了。');
    await D.publishText('清晨的第一件事：把窗户打开，风是凉的。');
    D.applyTheme('light'); D.Meta.save({ theme: 'light' });
    D.ThemeAnim.ms = 300 * ${SLOW};   // 正式包 300ms；录制时拉长，压回时再除回去
    D.switchTab('mine');
    await new Promise(r => setTimeout(r, 800));
    document.getElementById('settingsScroll').scrollTop = 0;
    return true;
  })()`);
  await sleep(2600);   // 等「已发表」的 toast 散掉

  const box = await cdp.evalJs(`(() => {
    const r = document.getElementById('switchTheme').getBoundingClientRect();
    return JSON.stringify({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
  })()`).then(JSON.parse);

  /* ---------- 时间轴：到点就触发，其余时间一直在截屏（时间按 SLOW 倍拉长） ---------- */
  const EVENTS = [
    { at: 1100, label: '点开关 → 深色', run: () => cdp.tap(box.x, box.y) },
    { at: 3100, label: '再点一次 → 浅色', run: () => cdp.tap(box.x, box.y) },
    { at: 5100, label: '切到时间线', run: () => cdp.evalJs(`(async () => { window.__diary__.switchTab('timeline'); await new Promise(r => setTimeout(r, 400)); return true; })()`) },
    { at: 6400, label: '时间线 → 深色', run: () => cdp.evalJs(`(() => { window.__diary__.switchTheme('dark', 330, 690); return true; })()`) },
    { at: 8100, label: '时间线 → 浅色', run: () => cdp.evalJs(`(() => { window.__diary__.switchTheme('light', 330, 690); return true; })()`) }
  ].map((e) => ({ ...e, at: e.at * SLOW }));
  const TOTAL = 9500 * SLOW;

  const frames = [];
  const t0 = Date.now();
  let ei = 0;
  while (true) {
    const el = Date.now() - t0;
    if (el >= TOTAL) break;
    if (ei < EVENTS.length && el >= EVENTS[ei].at) {
      const ev = EVENTS[ei++];
      console.log(`  · ${ev.label}  +${el}ms`);
      await ev.run();
    }
    const data = await cdp.shot();
    frames.push({ t: Date.now() - t0, data });
  }
  console.log(`  截到 ${frames.length} 帧，跨度 ${(frames[frames.length - 1].t / 1000).toFixed(2)}s（≈${(frames.length / (frames[frames.length - 1].t / 1000)).toFixed(0)}fps）`);

  /* ---------- 按真实时间戳还原成 60fps（并把 SLOW 倍的时长压回去） ---------- */
  const perFrame = (1000 / FPS) * SLOW;   // 输出一帧对应录制里的多少毫秒
  const n = Math.ceil(frames[frames.length - 1].t / perFrame);
  let cursor = 0;
  for (let i = 0; i < n; i++) {
    const tt = i * perFrame;
    while (cursor + 1 < frames.length && frames[cursor + 1].t <= tt) cursor++;
    fs.writeFileSync(path.join(FRAMES, `f_${String(i).padStart(5, '0')}.jpg`), Buffer.from(frames[cursor].data, 'base64'));
  }
  console.log(`  还原 ${n} 帧（${FPS}fps / ${(n / FPS).toFixed(2)}s）`);

  const mp4 = path.join(OUT, 'theme-demo.mp4');
  const r = spawnSync(FFMPEG, [
    '-y', '-framerate', String(FPS), '-i', path.join(FRAMES, 'f_%05d.jpg'),
    '-vf', `scale=${W * 2}:-2:flags=lanczos,format=yuv420p`,
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-tune', 'animation', '-movflags', '+faststart',
    mp4
  ], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error('ffmpeg 失败：' + (r.stderr || '').slice(-600));
  console.log(`  ✓ ${mp4}  ${(fs.statSync(mp4).size / 1024 / 1024).toFixed(2)} MB`);

} catch (e) {
  console.error('录制异常：' + e.message);
  process.exitCode = 1;
} finally {
  chrome.kill();
  server.close();
  await sleep(300);
  process.exit(process.exitCode || 0);
}
