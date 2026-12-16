/**
 * 「检查更新」探针：只验证版本比较与面板三态，不联网。
 * 把 fetch 换掉，构造「同版本 / 有新版本 / 请求失败」三种结果。
 * 截图输出到 _verify/shots/upd-*.jpg。
 *
 * 用法：node _verify/probe_update.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, '_verify', 'shots');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 7797;
const DEBUG = 9342;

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
  async snap(file, targetW, targetH, quality = 0.85) {
    const shot = await this.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    const b64 = await this.evalJs(`(async () => {
      const img = new Image();
      img.src = 'data:image/png;base64,${shot.data}';
      await img.decode();
      const c = document.createElement('canvas');
      c.width = ${targetW}; c.height = ${targetH};
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      g.drawImage(img, 0, 0, ${targetW}, ${targetH});
      return c.toDataURL('image/jpeg', ${quality}).split(',')[1];
    })()`);
    const buf = Buffer.from(b64, 'base64');
    fs.writeFileSync(path.join(OUT, file), buf);
    console.log(`  ✓ ${file}  ${(buf.length / 1024).toFixed(0)} KB`);
  }
}

fs.mkdirSync(OUT, { recursive: true });
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'diary-upd-'));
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

  await cdp.viewport(390, 844, true, 2);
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

  /* ---------- ① 版本比较：这是这个功能最容易写错的地方 ---------- */
  const cmp = await cdp.evalJs(`(() => {
    const D = window.__diary__;
    return JSON.stringify({
      same: D.cmpVer('v2.13.1', 'v2.13.1'),
      newerPatch: D.cmpVer('v2.13.2', 'v2.13.1'),
      olderPatch: D.cmpVer('v2.13.0', 'v2.13.1'),
      twoNineVs213: D.cmpVer('v2.9.1', 'v2.13.1'),   // 字符串比较会判错的那一组
      noVPrefix: D.cmpVer('2.14', 'v2.13.9'),
      trailingZero: D.cmpVer('v2.13', 'v2.13.0'),
      parsed: D.parseVer('v2.13.1')
    });
  })()`);
  const c = JSON.parse(cmp);
  check('同版本相等', c.same === 0, 'cmp=0');
  check('2.13.2 > 2.13.1', c.newerPatch > 0);
  check('2.13.0 < 2.13.1', c.olderPatch < 0);
  check('2.9.1 < 2.13.1（字符串比会判反）', c.twoNineVs213 < 0, 'cmp=' + c.twoNineVs213);
  check('带不带 v 都一样', c.noVPrefix > 0);
  check('2.13 与 2.13.0 视为相同', c.trailingZero === 0);
  check('解析成数字段', JSON.stringify(c.parsed) === '[2,13,1]', JSON.stringify(c.parsed));

  /* ---------- ② 造三种返回，看面板状态 ---------- */
  const stub = async (mode) => cdp.evalJs(`(() => {
    const D = window.__diary__;
    localStorage.removeItem('wd_update');          // 清缓存，保证每次都真"请求"
    window.fetch = function (url) {
      if (String(url).indexOf('api.github.com') < 0) return Promise.reject(new Error('unexpected'));
      if ('${mode}' === 'fail') return Promise.reject(new Error('network'));
      if ('${mode}' === 'html500') return Promise.resolve({ ok: false, status: 500, json: () => Promise.resolve({}) });
      const tag = '${mode}' === 'new' ? 'v9.9.9' : 'v2.13.1';
      return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({
        tag_name: tag, name: 'my-diary-' + tag, html_url: 'https://github.com/C33laichi/my-diary-fakeWechat/releases/tag/' + tag,
        published_at: '2026-12-20T03:00:00Z',
        assets: [{ name: 'my-diary-' + tag + '-release.apk', browser_download_url: 'https://example.com/a.apk' }]
      }) });
    };
    return true;
  })()`);

  const dialogText = () => cdp.evalJs(`document.getElementById('dialogText').innerText`);
  const dialogBtns = () => cdp.evalJs(`Array.from(document.querySelectorAll('#dialogBtns button')).map(b => b.innerText.trim())`);

  // 同版本
  await stub('same');
  await cdp.evalJs(`(() => { window.__diary__.openInfoDialog(); return true; })()`);
  await sleep(700);
  let t = await dialogText();
  check('同版本时显示「已是最新」', /已是最新（v2\.13\.1）/.test(t), t.split('\n')[1]);
  await cdp.snap('upd-latest.jpg', 390, 844);

  // 有新版本
  await stub('new');
  await cdp.evalJs(`(() => { window.__diary__.openInfoDialog(); return true; })()`);
  await sleep(700);
  t = await dialogText();
  let b = await dialogBtns();
  check('新版本写出 tag 与发布日期', /v9\.9\.9（12月20日发布）/.test(t), t.split('\n')[1]);
  check('新版本时给「去下载」按钮', b.includes('去下载'), JSON.stringify(b));
  check('新版本时提示覆盖安装不丢数据', /覆盖安装/.test(await cdp.evalJs(`document.querySelector('#dialogInputs .hint') ? document.querySelector('#dialogInputs .hint').innerText : ''`)));
  await cdp.snap('upd-new.jpg', 390, 844);

  // 请求失败
  await stub('fail');
  await cdp.evalJs(`(() => { window.__diary__.openInfoDialog(); return true; })()`);
  await sleep(700);
  t = await dialogText();
  check('连不上时说人话而不是空白', /没连上 GitHub/.test(t), t.split('\n')[1]);
  await cdp.snap('upd-fail.jpg', 390, 844);

  // HTTP 500 也走失败分支
  await stub('html500');
  await cdp.evalJs(`(() => { window.__diary__.openInfoDialog(); return true; })()`);
  await sleep(700);
  t = await dialogText();
  check('HTTP 错误也归到失败', /没连上 GitHub/.test(t));

  /* ---------- ③ 缓存：6 小时内不重复请求 ---------- */
  const cacheHit = await cdp.evalJs(`(async () => {
    const D = window.__diary__;
    localStorage.setItem('wd_update', JSON.stringify({ at: Date.now(), rel: { tag: 'v8.8.8', page: 'p', apk: 'a', date: '' } }));
    let hits = 0;
    window.fetch = function () { hits++; return Promise.reject(new Error('should not call')); };
    const rel = await D.checkUpdate(false);
    const forced = await D.checkUpdate(true).then(() => 'ok').catch(() => 'threw');
    return JSON.stringify({ tag: rel.tag, hits: hits, forced: forced });
  })()`);
  const ch = JSON.parse(cacheHit);
  check('缓存内直接返回、不发请求', ch.tag === 'v8.8.8' && ch.hits === 1, JSON.stringify(ch));
  check('force=true 会真的重发请求', ch.forced === 'threw', '真请求被 stub 拒掉才说明绕过了缓存');

  /* ---------- ④ 启动检查：红点什么时候挂、什么时候消 ---------- */
  const dot = await cdp.evalJs(`(() => {
    const D = window.__diary__;
    const tab = document.querySelector('.tabbar .tab[data-tab="mine"]');
    const has = () => tab.classList.contains('has-update');
    const out = {};
    localStorage.removeItem('wd_update_seen');

    // 有新版本 + 没看过 → 挂点
    out.newer = D.syncUpdateDot({ tag: 'v9.9.9' }, '2.13.1') && has();
    // 同版本 → 不挂
    D.syncUpdateDot({ tag: 'v2.13.1' }, '2.13.1');
    out.same = has();
    // 有新版本但已经看过 → 不挂
    localStorage.setItem('wd_update_seen', 'v9.9.9');
    D.syncUpdateDot({ tag: 'v9.9.9' }, '2.13.1');
    out.seen = has();
    // 再出现更高的版本 → 又挂
    localStorage.removeItem('wd_update_seen');
    out.again = D.syncUpdateDot({ tag: 'v10.0.0' }, '2.13.1') && has();
    return JSON.stringify(out);
  })()`);
  const d = JSON.parse(dot);
  check('有新版本：底部「我的」挂红点', d.newer === true, JSON.stringify(d));
  check('已是最新：不挂红点', d.same === false);
  check('看过了就不再挂（记 tag）', d.seen === false);
  check('出现更高版本又会挂', d.again === true);

  // 留一个"有新版"的状态截图看红点（先把上一步的弹窗关掉，别挡住底栏）
  await cdp.evalJs(`(() => {
    const D = window.__diary__;
    try { D.closeMask(); } catch (e) {}
    localStorage.removeItem('wd_update_seen');
    D.syncUpdateDot({ tag: 'v9.9.9' }, '2.13.1');
    D.switchTab('timeline');
    return true;
  })()`);
  await sleep(900);
  await cdp.snap('upd-dot.jpg', 390, 844);

  // 打开面板看过之后红点要消失
  const cleared = await cdp.evalJs(`(async () => {
    const D = window.__diary__;
    localStorage.removeItem('wd_update_seen');
    D.syncUpdateDot({ tag: 'v9.9.9' }, '2.13.1');
    const tab = document.querySelector('.tabbar .tab[data-tab="mine"]');
    const before = tab.classList.contains('has-update');
    D.openInfoDialog();
    await new Promise((r) => setTimeout(r, 700));
    return JSON.stringify({ before: before, after: tab.classList.contains('has-update') });
  })()`);
  const cl = JSON.parse(cleared);
  check('打开面板看过之后红点消失', cl.before === true && cl.after === false, cleared);

} catch (e) {
  console.error('探针异常：' + e.message);
  rows.push({ name: '探针执行', ok: false, detail: e.message });
} finally {
  const bad = rows.filter((r) => !r.ok);
  console.log(`\n===== 检查更新结果：${rows.length - bad.length} 通过 / ${bad.length} 失败 =====`);
  chrome.kill();
  server.close();
  process.exit(bad.length ? 1 : 0);
}
