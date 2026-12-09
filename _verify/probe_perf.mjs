/**
 * 点击延迟探针：造一批日记，量"点一下 → 界面变"到底花在哪。
 * 只做诊断，不改文件；输出到控制台。
 *
 * 用法：node _verify/probe_perf.mjs [篇数]
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 7795;
const DEBUG = 9340;
const N = Number(process.argv[2] || 150);
const CPU = Number(process.argv[3] || 1);   // 降频倍数，模拟中端手机：node probe_perf.mjs 150 4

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
      setTimeout(() => { if (this.waiting.has(id)) { this.waiting.delete(id); rej(new Error('timeout ' + method)); } }, 60000);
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
}

await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'diary-perf-'));
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${tmp}`,
  '--no-first-run', '--no-default-browser-check', '--hide-scrollbars', 'about:blank'
], { stdio: 'ignore' });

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
const cdp = await CDP.connect(wsUrl);
await cdp.send('Runtime.enable');
await cdp.send('Page.enable');
await cdp.send('Profiler.enable');

const base = `http://127.0.0.1:${PORT}/`;
const enter = async () => {
  await cdp.send('Page.navigate', { url: base + '?t=' + Date.now() });
  await sleep(3000);
  if (await cdp.evalJs(`document.getElementById('screen-cover').classList.contains('show')`)) {
    await cdp.evalJs(`document.getElementById('screen-cover').click()`);
    await sleep(700);
  }
  if (await cdp.evalJs(`document.getElementById('screen-lock').classList.contains('show')`)) {
    await cdp.evalJs(`(() => { const b = document.getElementById('lockSkip'); if (b) b.click(); return !!b; })()`);
    await sleep(500);
  }
};

await cdp.viewport(390, 844, true, 2);
if (CPU > 1) { await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU }); console.log(`（CPU 降频 ${CPU}x，模拟手机）`); }
await enter();
await cdp.evalJs(`(() => { const b = document.querySelector('.tabbar .tab[data-tab="timeline"]'); if (b) b.click(); return true; })()`);
await sleep(700);

console.log(`写入 ${N} 篇示例日记…`);
await cdp.evalJs(`(async () => {
  const D = window.__diary__;
  const S = D.Store;
  const old = await S.listEntries();
  for (const e of old) await S.deleteEntryCascade(e.id);

  const blob = await new Promise((res) => {
    const cv = document.createElement('canvas');
    cv.width = 1200; cv.height = 900;
    const x = cv.getContext('2d');
    const g = x.createLinearGradient(0, 0, 1200, 900);
    g.addColorStop(0, '#7B5EA7'); g.addColorStop(1, '#4568DC');
    x.fillStyle = g; x.fillRect(0, 0, 1200, 900);
    cv.toBlob(res, 'image/jpeg', 0.86);
  });

  const long = '今天把这一周的事重新捋了一遍。早上依旧是先泡咖啡，再去河边走一段，回来路上顺手买了两根油条。' +
    '中午在整理房间，把柜子上面那层全部清空，扔掉了三个空盒子，又把电线用一个挂钩绕起来挂在桌腿内侧，' +
    '这样桌面上就没那么乱了。下午改了两版方案，第三版删掉一半反而更顺手。晚上泡脚的时候想，' +
    '其实每天记下来的东西都很小，但连起来就是一段日子。';
  const short = ['早上去河边走了四十分钟，雾还没散。', '把阳台的薄荷修了一遍，晚饭是番茄牛腩。',
    '失眠，窗帘拉开一条缝，路灯把天花板照出一块暖黄。', '周末去看了场展，回来路上买了束小雏菊。'];

  const now = new Date();
  for (let i = 0; i < ${N}; i++) {
    const d = new Date(now);
    d.setDate(d.getDate() - Math.floor(i * 0.7));
    d.setHours(9 + (i % 12), (i * 7) % 60, 0, 0);
    const id = 'pf-' + i;
    const imgs = [];
    if (i % 5 === 0) {                       // 每 5 篇带一张图，贴近真实分布
      const pid = id + '-p0';
      await S.putImage({ id: pid, entryId: id, w: 1200, h: 900, size: blob.size, blob: blob });
      imgs.push(pid);
    }
    await S.saveEntry({
      id: id,
      text: i % 3 === 0 ? long : short[i % short.length],
      images: imgs, location: '', mood: (i % 5) + 1,
      createdAt: d.getTime(), updatedAt: 0
    });
  }
  D.Meta.save({ nickname: '我', sign: '把日子写成一行行字，只有自己看得到。', pinnedIds: ['pf-0', 'pf-3', 'pf-6'] });
  return true;
})()`);

await enter();
await cdp.evalJs(`(() => { const b = document.querySelector('.tabbar .tab[data-tab="timeline"]'); if (b) b.click(); return true; })()`);
await sleep(1200);

/* ---------- 1) 整套重绘要多久 ---------- */
const redraw = await cdp.evalJs(`(async () => {
  const D = window.__diary__;
  const runs = [];
  for (let i = 0; i < 4; i++) {
    const t0 = performance.now();
    D.renderTimeline();
    const t1 = performance.now();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    runs.push({ sync: +(t1 - t0).toFixed(1), toPaint: +(performance.now() - t0).toFixed(1) });
  }
  return JSON.stringify({ entries: D.State.entries.length, runs: runs });
})()`);
console.log('① 整体重绘 renderTimeline：' + redraw);

/* ---------- 2) 点一下筛选要多久 ---------- */
const chip = await cdp.evalJs(`(async () => {
  const D = window.__diary__;
  D.State.tlFilter.y = null; D.State.tlFilter.m = null; D.State.tlFilter.d = null; D.renderTimeline();
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const out = [];
  const months = Array.from(document.querySelectorAll('#tlTimebar .tb-chip'))
    .filter((c) => c.getAttribute('data-tb') === 'm' && c.getAttribute('data-v'));
  for (const c of months.slice(0, 3)) {
    const t0 = performance.now();
    c.click();
    const t1 = performance.now();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    out.push({ chip: c.textContent.trim(), sync: +(t1 - t0).toFixed(1), toPaint: +(performance.now() - t0).toFixed(1) });
    const back = Array.from(document.querySelectorAll('#tlTimebar .tb-chip'))
      .find((x) => x.getAttribute('data-tb') === 'm' && !x.getAttribute('data-v'));
    if (back) back.click();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  }
  return JSON.stringify(out);
})()`);
console.log('② 点日期筛选 chip：' + chip);

/* ---------- 3) 点置顶横框展开要多久 ---------- */
const pin = await cdp.evalJs(`(async () => {
  const D = window.__diary__;
  D.State.pinOpen = false; D.renderTimeline();
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const out = [];
  for (let i = 0; i < 2; i++) {
    const head = document.querySelector('#pinBar [data-pin-toggle]');
    const t0 = performance.now();
    head.click();
    const t1 = performance.now();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    out.push({ open: D.State.pinOpen, sync: +(t1 - t0).toFixed(1), toPaint: +(performance.now() - t0).toFixed(1) });
  }
  return JSON.stringify(out);
})()`);
console.log('③ 点置顶横框展开／收起：' + pin);

/* ---------- 4) 拆开看：各段耗时 ---------- */
const parts = await cdp.evalJs(`(async () => {
  const D = window.__diary__;
  const S = D.State;
  const wrap = document.getElementById('timeline');

  // 只压 html 字符串 + innerHTML 赋值，不含任何 hydrate / 折叠测量
  const t0 = performance.now();
  let html = '';
  S.entries.forEach(function (e) { if (e.text) html += '<div class="post"><div class="post-main"><div class="post-text">' + e.text + '</div></div></div>'; });
  const t1 = performance.now();
  wrap.innerHTML = html;
  const t2 = performance.now();

  // 单跑一次 hydrateImages（从 IndexedDB 取图 + 建 blob URL）
  const t3 = performance.now();
  D.hydrateImages ? D.hydrateImages(wrap) : null;
  const t4 = performance.now();

  return JSON.stringify({
    htmlBuild: +(t1 - t0).toFixed(1),
    innerHTML: +(t2 - t1).toFixed(1),
    hydrateImages: +(t4 - t3).toFixed(1),
    hasHydrate: !!D.hydrateImages
  });
})()`);
console.log('④ 分段（str/innerHTML/hydrate）：' + parts);

/* ---------- 6) 切标签页 / 开菜单 ---------- */
const others = await cdp.evalJs(`(async () => {
  const D = window.__diary__;
  const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const out = {};
  for (const tab of ['gallery', 'mine', 'timeline']) {
    const btn = document.querySelector('.tabbar .tab[data-tab="' + tab + '"]');
    const t0 = performance.now();
    btn.click();
    const t1 = performance.now();
    await frame();
    out['切到' + tab] = { sync: +(t1 - t0).toFixed(1), toPaint: +(performance.now() - t0).toFixed(1) };
  }
  const more = document.querySelector('.post-more');
  if (more) {
    const t0 = performance.now();
    more.click();
    const t1 = performance.now();
    await frame();
    out['打开日记菜单'] = { sync: +(t1 - t0).toFixed(1), toPaint: +(performance.now() - t0).toFixed(1) };
    document.querySelector('.sheet-mask') && document.querySelector('.sheet-mask').click();
  }
  return JSON.stringify(out);
})()`);
console.log('⑥ 切标签页／开菜单：' + others);

/* ---------- 5) CPU profile：点一次筛选，谁在耗时间 ---------- */
await cdp.evalJs(`(() => { window.__diary__.renderTimeline(); return true; })()`);
await sleep(300);
await cdp.send('Profiler.setSamplingInterval', { interval: 150 });
await cdp.send('Profiler.start');
await cdp.evalJs(`(async () => {
  const months = Array.from(document.querySelectorAll('#tlTimebar .tb-chip'))
    .filter((c) => c.getAttribute('data-tb') === 'm' && c.getAttribute('data-v'));
  if (months[0]) months[0].click();
  await new Promise((r) => setTimeout(r, 900));
  return true;
})()`);
const prof = await cdp.send('Profiler.stop');
const nodes = new Map(prof.profile.nodes.map((n) => [n.id, n]));
const self = new Map();
const dt = prof.profile.timeDeltas;
const samples = prof.profile.samples;
for (let i = 0; i < samples.length; i++) {
  const n = nodes.get(samples[i]);
  if (!n) continue;
  const key = (n.callFrame.functionName || '(anonymous)') + ' @' + (n.callFrame.url || '').split('/').pop() + ':' + n.callFrame.lineNumber;
  self.set(key, (self.get(key) || 0) + (dt[i] || 0));
}
const top = [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
console.log('⑤ 点一次筛选的 CPU 自身耗时 top12（ms）：');
top.forEach(([k, v]) => console.log('   ' + (v / 1000).toFixed(1).padStart(7) + '  ' + k));

chrome.kill();
server.close();
process.exit(0);