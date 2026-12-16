/**
 * 「换主题的瞬间动画」探针。
 * 验证：① 支持视图过渡时，从手指落点画圆扩散（中途截帧能看到圆边）
 *      ② 不支持时退化成整屏颜色渐变，不是硬切
 *      ③ 减弱动态效果时直接切、不留动画
 *      ④ 两种路径最后都落到正确的令牌上，且开关/持久化一致
 * 截图输出 _verify/shots/theme-*.jpg。不联网、不打包。
 *
 * 用法：node _verify/probe_theme.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, '_verify', 'shots');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 7803;
const DEBUG = 9348;
const W = 390;
const H = 844;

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
  async viewport(width, height, mobile, dsf = 2) {
    await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dsf, mobile });
    await sleep(420);
  }
  async shot() {
    const s = await this.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    return s.data;
  }
  /** 抓一张图存成 jpg（顺手可拿去做像素采样） */
  async snap(file, quality = 0.9) {
    const b64 = await this.shot();
    const jpg = await this.evalJs(`(async () => {
      const img = new Image();
      img.src = 'data:image/png;base64,${b64}';
      await img.decode();
      const c = document.createElement('canvas');
      c.width = ${W}; c.height = ${H};
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      g.drawImage(img, 0, 0, ${W}, ${H});
      return c.toDataURL('image/jpeg', ${quality}).split(',')[1];
    })()`);
    const buf = Buffer.from(jpg, 'base64');
    fs.writeFileSync(path.join(OUT, file), buf);
    console.log(`  ✓ ${file}  ${(buf.length / 1024).toFixed(0)} KB`);
    return b64;
  }
  /** 拿一张已有截图，按 CSS 坐标采样若干点的颜色 */
  async sample(b64, points) {
    const res = await this.evalJs(`(async () => {
      const img = new Image();
      img.src = 'data:image/png;base64,${b64}';
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width; c.height = img.height;
      const g = c.getContext('2d');
      g.drawImage(img, 0, 0);
      const sx = img.width / ${W}, sy = img.height / ${H};
      return JSON.stringify(${JSON.stringify(points)}.map(p => {
        const d = g.getImageData(Math.round(p[0] * sx), Math.round(p[1] * sy), 1, 1).data;
        return [d[0], d[1], d[2]];
      }));
    })()`);
    return JSON.parse(res);
  }
  async tap(x, y) {
    const base = { x, y, button: 'left', clickCount: 1 };
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...base });
    await sleep(30);
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...base });
  }
}

fs.mkdirSync(OUT, { recursive: true });
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'diary-theme-'));
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${tmp}`,
  '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', 'about:blank'
], { stdio: 'ignore' });

let cdp = null;
const rows = [];
const check = (name, ok, detail) => {
  rows.push({ name, ok, detail });
  console.log(`  ${ok ? '✓' : '✗'} ${name}${detail ? '  — ' + detail : ''}`);
};
const isDark = (rgb) => rgb[0] < 60 && rgb[1] < 60 && rgb[2] < 60;
const isLight = (rgb) => rgb[0] > 180 && rgb[1] > 180 && rgb[2] > 180;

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

  await cdp.viewport(W, H, true, 2);
  await cdp.send('Page.navigate', { url: `http://127.0.0.1:${PORT}/?t=` + Date.now() });
  await sleep(3000);
  if (await cdp.evalJs(`document.getElementById('screen-cover').classList.contains('show')`)) {
    await cdp.evalJs(`document.getElementById('screen-cover').click()`);
    await sleep(700);
  }
  if (await cdp.evalJs(`document.getElementById('screen-lock').classList.contains('show')`)) {
    await cdp.evalJs(`(() => { const b = document.getElementById('lockSkip'); if (b) b.click(); return !!b; })()`);
    await sleep(500);
  }

  /* ---------- ⓪ 底子：这个 Chrome 到底支不支持视图过渡 ---------- */
  const env = await cdp.evalJs(`(() => JSON.stringify({
    vt: typeof document.startViewTransition === 'function',
    reduce: window.__diary__.reduceMotion(),
    ua: navigator.userAgent.match(/Chrome\\/[\\d.]+/)[0]
  }))()`).then(JSON.parse);
  check('浏览器支持 View Transitions（不支持就走退化方案）', env.vt === true, `${env.ua} / vt=${env.vt} / reduce=${env.reduce}`);

  // 把动画拨慢，才能稳定抓到中间帧；正式包里是 420ms
  await cdp.evalJs(`(() => { window.__diary__.ThemeAnim.ms = 1500; return true; })()`);

  /* ---------- ① 进设置页，找到「深色模式」这一行 ---------- */
  await cdp.evalJs(`(async () => {
    const D = window.__diary__;
    D.applyTheme('light');
    D.Meta.save({ theme: 'light' });
    D.switchTab('mine');
    await new Promise(r => setTimeout(r, 600));
    document.getElementById('settingsScroll').scrollTop = 0;
    await new Promise(r => setTimeout(r, 300));
    return true;
  })()`);
  const rowBox = await cdp.evalJs(`(() => {
    const r = document.getElementById('switchTheme').getBoundingClientRect();
    return JSON.stringify({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
  })()`).then(JSON.parse);
  check('「深色模式」开关在可视区域里', rowBox.y > 40 && rowBox.y < H - 40, `落点 ${Math.round(rowBox.x)},${Math.round(rowBox.y)}`);
  await cdp.snap('theme-before-light.jpg');

  /* ---------- ② 点一下：应该看见"从开关处铺开"的圆 ---------- */
  await cdp.tap(rowBox.x, rowBox.y);
  await sleep(120);
  const anims = await cdp.evalJs(`(() => JSON.stringify(
    document.getAnimations().map(a => ({
      p: a.effect && a.effect.pseudoElement || null,
      clip: a.effect && a.effect.getKeyframes ? (a.effect.getKeyframes()[0].clipPath || '') : ''
    }))
  ))()`).then(JSON.parse);
  const vtAnim = anims.find((a) => /circle/.test(a.clip));
  check('动画在跑：clip-path 的圆', !!vtAnim, JSON.stringify(anims.slice(0, 3)));
  check('圆作用在「新主题」那一层上', !!vtAnim && /view-transition-new\(root\)/.test(vtAnim.p || ''), vtAnim && vtAnim.p);

  // 中途抓帧：开关附近应该已经变深色，远角还是浅色 —— 这就是"正在扩散"
  const mid1 = await cdp.snap('theme-spread-1.jpg');
  const pNear = [rowBox.x - 40, rowBox.y];
  const pFar = [24, H - 60];
  const [near1, far1] = await cdp.sample(mid1, [pNear, pFar]);
  check('扩散中：开关附近已变深', isDark(near1), `near=[${near1}]`);
  check('扩散中：远角还是浅的（说明是铺开不是整屏闪一下）', isLight(far1), `far=[${far1}]`);

  await sleep(500);
  const mid2 = await cdp.snap('theme-spread-2.jpg');
  const [near2, far2] = await cdp.sample(mid2, [pNear, pFar]);
  check('半程：圆在继续外扩（远角由浅转深）', isDark(near2), `near=[${near2}] far=[${far2}]`);

  await sleep(1400);
  const after = await cdp.snap('theme-after-dark.jpg');
  const [bgAfter] = await cdp.sample(after, [[200, H - 8]]);
  check('动画结束后整屏落到深色底', isDark(bgAfter), `bottom=[${bgAfter}]`);
  const tokens = await cdp.evalJs(`(() => {
    const cs = getComputedStyle(document.getElementById('app'));
    return JSON.stringify({
      theme: document.getElementById('app').getAttribute('data-theme'),
      bg: cs.getPropertyValue('--bg').trim(),
      card: cs.getPropertyValue('--card').trim(),
      meta: document.querySelector('meta[name=theme-color]').content,
      stored: window.__diary__.Meta.data.theme,
      sw: document.getElementById('switchTheme').classList.contains('on')
    });
  })()`).then(JSON.parse);
  check('data-theme 切到 dark', tokens.theme === 'dark', tokens.theme);
  check('令牌是深色那一套', tokens.bg === '#0F0F0F' && tokens.card === '#1C1C1E', `${tokens.bg} / ${tokens.card}`);
  check('状态栏 theme-color 跟着变', /^#0F0F0F$/i.test(tokens.meta), tokens.meta);
  check('开关 on 态已翻到深色', tokens.sw === true);
  check('选择已落盘（重开还是深色）', tokens.stored === 'dark', tokens.stored);

  /* ---------- ③ 再点回去：浅色也得是同一套动画 ---------- */
  await cdp.tap(rowBox.x, rowBox.y);
  await sleep(120);
  const backAnim = await cdp.evalJs(`(() => JSON.stringify(
    document.getAnimations().filter(a => a.effect && /circle/.test((a.effect.getKeyframes()[0] || {}).clipPath || '')).length
  ))()`).then(JSON.parse);
  check('切回浅色同样走扩散动画', backAnim >= 1, 'circle 动画数 ' + backAnim);
  const mid3 = await cdp.snap('theme-spread-back.jpg');
  const [nearB, farB] = await cdp.sample(mid3, [pNear, pFar]);
  check('切回时同样是"近处先亮、远处还暗"', isLight(nearB) && isDark(farB), `near=[${nearB}] far=[${farB}]`);
  await sleep(1700);
  const lightAgain = await cdp.evalJs(`(() => document.getElementById('app').getAttribute('data-theme'))()`);
  check('回到浅色', lightAgain === 'light', lightAgain);

  /* ---------- ③b 时间线上也来一遍：内容多的时候看着更明显 ---------- */
  await cdp.evalJs(`(async () => {
    const D = window.__diary__;
    await D.publishText('晚上把这一周的照片整理了一遍，删掉不少重复的。');
    await D.publishText('中午在食堂吃了碗面，顺路把快递取了。');
    await D.publishText('清晨的第一件事：把窗户打开，风是凉的。');
    D.switchTab('timeline');
    await new Promise(r => setTimeout(r, 900));
    return true;
  })()`);
  await sleep(2600);   // 等「已发表」的 toast 散掉
  await cdp.evalJs(`(() => { window.__diary__.switchTheme('dark', 330, 690); return true; })()`);
  await sleep(140);
  await cdp.snap('theme-timeline-1.jpg');
  await sleep(260);
  await cdp.snap('theme-timeline-2.jpg');
  await sleep(1600);
  await cdp.evalJs(`(() => {
    const D = window.__diary__;
    D.applyTheme('light'); D.Meta.save({ theme: 'light' });
    D.switchTab('mine');
    return true;
  })()`);
  await sleep(700);

  /* ---------- ④ 不支持视图过渡时的退化方案 ---------- */
  const fb = await cdp.evalJs(`(async () => {
    const D = window.__diary__;
    // 把 document 上的这个方法遮掉，模拟老 WebView
    Object.defineProperty(document, 'startViewTransition', { value: undefined, configurable: true });
    const has = typeof document.startViewTransition === 'function';
    D.switchTheme('dark', 340, 60);
    await new Promise(r => setTimeout(r, 60));
    const app = document.getElementById('app');
    const fading = app.classList.contains('theme-fade');
    const trans = getComputedStyle(app).transitionProperty;
    return JSON.stringify({ has, fading, trans, theme: app.getAttribute('data-theme') });
  })()`).then(JSON.parse);
  check('遮掉 startViewTransition 后确实走不到扩散那条路', fb.has === false);
  check('退化方案：整页挂上颜色渐变', fb.fading === true && /background-color/.test(fb.trans), fb.trans);
  const midFade = await cdp.snap('theme-fade-fallback.jpg');
  const [fadePx] = await cdp.sample(midFade, [[200, H - 8]]);
  check('渐变中途是"半深半浅"的中间色（不是硬切）', !isDark(fadePx) && !isLight(fadePx), `bottom=[${fadePx}]`);
  await sleep(700);
  const fbEnd = await cdp.evalJs(`(() => JSON.stringify({
    theme: document.getElementById('app').getAttribute('data-theme'),
    fading: document.getElementById('app').classList.contains('theme-fade')
  }))()`).then(JSON.parse);
  check('退化方案最后也落到深色', fbEnd.theme === 'dark', fbEnd.theme);
  check('渐变类用完就摘掉（不长期挂在整棵树上）', fbEnd.fading === false);
  await cdp.evalJs(`(() => { delete document.startViewTransition; window.__diary__.applyTheme('light'); return true; })()`);
  await sleep(300);

  /* ---------- ⑤ 系统开了「减弱动态效果」：直接切，不留动画 ---------- */
  await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
  await sleep(200);
  const rm = await cdp.evalJs(`(async () => {
    const D = window.__diary__;
    const detected = D.reduceMotion();
    D.switchTheme('dark', 340, 60);
    const immediate = document.getElementById('app').getAttribute('data-theme');
    await new Promise(r => setTimeout(r, 80));
    const animCount = document.getAnimations().filter(a => a.effect && /circle/.test((a.effect.getKeyframes()[0] || {}).clipPath || '')).length;
    return JSON.stringify({ detected, immediate, animCount, fading: document.getElementById('app').classList.contains('theme-fade') });
  })()`).then(JSON.parse);
  check('能识别系统的「减弱动态效果」', rm.detected === true);
  check('减弱动态效果时同一次调用里就切完（没有过渡）', rm.immediate === 'dark', rm.immediate);
  check('减弱动态效果时不起扩散动画、也不挂渐变类', rm.animCount === 0 && rm.fading === false, `circle=${rm.animCount} fade=${rm.fading}`);
  await cdp.send('Emulation.setEmulatedMedia', { features: [] });
  await cdp.evalJs(`(() => { window.__diary__.applyTheme('light'); window.__diary__.Meta.save({ theme: 'light' }); return true; })()`);
  await sleep(300);
  await cdp.snap('theme-settings-final.jpg');

} catch (e) {
  console.error('探针异常：' + e.message);
  rows.push({ name: '探针执行', ok: false, detail: e.message });
} finally {
  const bad = rows.filter((r) => !r.ok);
  console.log(`\n===== 换主题动画结果：${rows.length - bad.length} 通过 / ${bad.length} 失败 =====`);
  chrome.kill();
  server.close();
  process.exit(bad.length ? 1 : 0);
}
