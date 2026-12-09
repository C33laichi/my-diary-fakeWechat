/**
 * 置顶功能的效果图探针（只看效果，不进 README、不打包）。
 * 输出到 _verify/shots/pin-*.jpg|png。
 *
 * 用法：node _verify/probe_pin.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, '_verify', 'shots');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 7793;
const DEBUG = 9338;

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
  async click(sel) {
    const ok = await this.evalJs(`(() => { const e = document.querySelector(${JSON.stringify(sel)});
      if (!e) return false; e.click(); return true; })()`);
    if (!ok) throw new Error('找不到元素 ' + sel);
  }
  async snap(file, targetW, targetH, opts = {}) {
    const fmt = opts.format || 'jpeg';
    const q = opts.quality || 0.85;
    const shot = await this.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    let b64 = shot.data;
    if (targetW) {
      const type = fmt === 'jpeg' ? 'image/jpeg' : 'image/png';
      b64 = await this.evalJs(`(async () => {
        const img = new Image();
        img.src = 'data:image/png;base64,${shot.data}';
        await img.decode();
        const c = document.createElement('canvas');
        c.width = ${targetW}; c.height = ${targetH};
        const g = c.getContext('2d');
        g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
        g.drawImage(img, 0, 0, ${targetW}, ${targetH});
        return c.toDataURL(${JSON.stringify(type)}, ${q}).split(',')[1];
      })()`);
    }
    const buf = Buffer.from(b64, 'base64');
    fs.writeFileSync(path.join(OUT, file), buf);
    console.log(`  ✓ ${file}  ${(buf.length / 1024).toFixed(0)} KB`);
  }
}

fs.mkdirSync(OUT, { recursive: true });
await new Promise((r) => server.listen(PORT, '127.0.0.1', r));

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'diary-pin-'));
const chrome = spawn(CHROME, [
  '--headless=new', `--remote-debugging-port=${DEBUG}`, `--user-data-dir=${tmp}`,
  '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--hide-scrollbars', 'about:blank'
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

  const base = `http://127.0.0.1:${PORT}/`;
  const enter = async () => {
    await cdp.send('Page.navigate', { url: base + '?t=' + Date.now() });
    await sleep(3200);
    if (await cdp.evalJs(`document.getElementById('screen-cover').classList.contains('show')`)) {
      await cdp.evalJs(`document.getElementById('screen-cover').click()`);
      await sleep(800);
    }
    if (await cdp.evalJs(`document.getElementById('screen-lock').classList.contains('show')`)) {
      await cdp.evalJs(`(() => { const b = document.getElementById('lockSkip'); if (b) b.click(); return !!b; })()`);
      await sleep(600);
    }
  };

  await cdp.viewport(390, 844, true, 2);
  const toTimeline = async () => {
    await cdp.evalJs(`(() => { const b = document.querySelector('.tabbar .tab[data-tab="timeline"]'); if (b) b.click(); return true; })()`);
    await sleep(700);
  };
  await enter();
  await toTimeline();

  console.log('写入示例数据…');
  await cdp.evalJs(`(async () => {
    const D = window.__diary__;
    const S = D.Store;
    const old = await S.listEntries();
    for (const e of old) await S.deleteEntryCascade(e.id);

    const palettes = [
      ['#7B5EA7', '#B06AB3', '#4568DC'],
      ['#F2994A', '#F2C94C', '#EB5757'],
      ['#2193B0', '#6DD5ED', '#2C5364'],
      ['#11998E', '#38EF7D', '#0B7A6B'],
      ['#C33764', '#E96443', '#F2C14E']
    ];
    const grad = (w, h, p) => new Promise((res) => {
      const cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      const x = cv.getContext('2d');
      const g = x.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, p[0]); g.addColorStop(0.55, p[1]); g.addColorStop(1, p[2]);
      x.fillStyle = g; x.fillRect(0, 0, w, h);
      const rg = x.createRadialGradient(w * 0.78, h * 0.2, 0, w * 0.78, h * 0.2, w * 0.75);
      rg.addColorStop(0, 'rgba(255,255,255,.32)');
      rg.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = rg; x.fillRect(0, 0, w, h);
      cv.toBlob(res, 'image/jpeg', 0.86);
    });

    const now = new Date();
    const at = (daysAgo, hh, mm) => {
      const d = new Date(now);
      d.setDate(d.getDate() - daysAgo);
      d.setHours(hh, mm, 0, 0);
      return d.getTime();
    };

    // [天前, 时, 分, 正文, 图数, 心情]
    const rows = [
      [0, 9, 12, '早上醒来还有点困，泡了杯咖啡，把今天的待办写在便签上。', 1, 5],
      [1, 21, 14, '晚上整理书架，翻到三年前买的《夜航西飞》。窗外起风了。', 1, 4],
      [2, 8, 30, '早起去河边走了四十分钟，雾还没散。', 2, 4],
      [3, 22, 5, '方案推翻重来了两次，第三版删掉一半，反而顺了。', 0, 3],
      [5, 19, 45, '把阳台的薄荷修了一遍，晚饭是番茄牛腩。', 1, 5],
      [7, 12, 10, '午休时在楼下拍了几张银杏，黄得很彻底。', 3, 4],
      [9, 23, 10, '失眠。窗帘拉开一条缝，路灯把天花板照出一块暖黄。', 0, 2],
      [12, 16, 40, '周末去看了场展，回来路上买了束小雏菊。', 1, 5],
      [16, 10, 5, '傍晚下了场雨，关窗时闻到泥土味。', 0, 2],
      [21, 20, 15, '楼下的桂花开了，一路走过去都是甜的。', 1, 4],
      [26, 9, 30, '把夏天的衣服收进箱子，翻出去年很喜欢的衬衫。', 0, 3],
      [34, 21, 40, '开始记日记的第一天。把当天最想记住的一件小事写下来就够了。', 0, 0]
    ];

    for (let i = 0; i < rows.length; i++) {
      const [d, hh, mm, text, n, mood] = rows[i];
      const id = 'pd-' + i;
      const imgs = [];
      for (let k = 0; k < n; k++) {
        const pid = id + '-p' + k;
        const blob = await grad(1200, 900, palettes[(i + k) % palettes.length]);
        await S.putImage({ id: pid, entryId: id, w: 1200, h: 900, size: blob.size, blob: blob });
        imgs.push(pid);
      }
      await S.saveEntry({ id: id, text: text, images: imgs, location: '', mood: mood, createdAt: at(d, hh, mm), updatedAt: 0 });
    }
    D.Meta.save({ nickname: '我', sign: '把日子写成一行行字，只有自己看得到。', pinnedIds: [] });
    return true;
  })()`);

  await enter();
  await toTimeline();
  const T = { phone: [300, 649] };

  console.log('截图：');

  // ① 置顶一篇（12 天前那篇，跨了好几天才更能看出"它不在自己的日期上"）
  await cdp.evalJs(`(() => { window.__diary__.togglePin('pd-7'); return true; })()`);
  await sleep(2200);
  await cdp.snap('pin-one.jpg', T.phone[0], T.phone[1]);
  await cdp.snap('pin-one-full.png', 390, 844, { format: 'png' });

  // ①b 展开后改一遍正文：条目上应该就地换字，位置和顺序都不动（因为只存了 id）
  await cdp.evalJs(`(() => { const D = window.__diary__; D.State.pinOpen = true; D.renderTimeline(); return true; })()`);
  await sleep(600);
  await cdp.evalJs(`(async () => {
    const D = window.__diary__;
    const list = await D.Store.listEntries();
    const e = list.filter(function (x) { return x.id === 'pd-7'; })[0];
    e.text = '改过一遍：书架整完了，顺手把去年没看完的那本翻出来。';
    await D.Store.saveEntry(e);
    D.State.entries = await D.Store.listEntries();
    D.renderTimeline();
    return true; })()`);
  await sleep(800);
  await cdp.snap('pin-edited.jpg', T.phone[0], T.phone[1]);

  // ② 置顶三篇（展开态：一眼看到三条）
  await cdp.evalJs(`(() => {
    const D = window.__diary__;
    D.togglePin('pd-4');
    D.togglePin('pd-9');
    return true; })()`);
  await sleep(2200);
  await cdp.snap('pin-three.jpg', T.phone[0], T.phone[1]);

  // ②b 深色模式：横框用的是 --card，得确认它跟着变深
  await cdp.evalJs(`(() => { document.getElementById('app').dataset.theme = 'dark'; return true; })()`);
  await sleep(700);
  await cdp.snap('pin-three-dark.jpg', T.phone[0], T.phone[1]);
  await cdp.evalJs(`(() => { document.getElementById('app').dataset.theme = 'light'; return true; })()`);
  await sleep(600);

  // ②c 收起：只留一条横框
  await cdp.evalJs(`(() => { const D = window.__diary__; D.State.pinOpen = false; D.renderTimeline(); return true; })()`);
  await sleep(700);
  await cdp.snap('pin-collapsed.jpg', T.phone[0], T.phone[1]);

  // ③ 时间流卡片菜单里的入口
  await cdp.evalJs(`(() => {
    const b = document.querySelectorAll('#timeline .post .post-more');
    if (b[3]) b[3].click();
    return true; })()`);
  await sleep(600);
  await cdp.snap('pin-menu.jpg', T.phone[0], T.phone[1]);

  // ③b 已置顶的文章：菜单里那一项变成"取消置顶"（展开后点「⋯」会打开它）
  await cdp.evalJs(`(() => { window.__diary__.closeMask(); return true; })()`);
  await sleep(500);
  await cdp.evalJs(`(() => {
    const D = window.__diary__;
    D.State.pinOpen = true; D.renderTimeline();
    return true; })()`);
  await sleep(600);
  await cdp.evalJs(`(() => { window.__diary__.openPostMenu('pd-7'); return true; })()`);
  await sleep(600);
  await cdp.snap('pin-menu-on.jpg', T.phone[0], T.phone[1]);

  // ③c 点条目：看全文
  await cdp.evalJs(`(() => { window.__diary__.closeMask(); return true; })()`);
  await sleep(500);
  await cdp.evalJs(`(() => { const c = document.querySelector('#pinBar .pin-row'); if (c) c.click(); return true; })()`);
  await sleep(700);
  await cdp.snap('pin-detail.jpg', T.phone[0], T.phone[1]);
  await cdp.evalJs(`(() => {
    const bs = document.querySelectorAll('#dialogBtns button');
    for (let i = 0; i < bs.length; i++) { if (bs[i].textContent.trim() === '关闭') { bs[i].click(); return true; } }
    return false; })()`);
  await sleep(600);

  // ③d 从置顶条目的「⋯」进编辑：正文应回填；改完发表后条目就地跟着变
  await cdp.evalJs(`(() => { window.__diary__.openPostMenu('pd-7'); return true; })()`);
  await sleep(600);
  await cdp.evalJs(`(() => {
    const bs = document.querySelectorAll('#actionSheet .sheet-item');
    for (let i = 0; i < bs.length; i++) {
      if (bs[i].textContent.trim() === '编辑这篇日记') { bs[i].click(); return true; }
    }
    return false; })()`);
  await sleep(1000);
  await cdp.snap('pin-edit-compose.jpg', T.phone[0], T.phone[1]);

  await cdp.evalJs(`(() => {
    const ta = document.getElementById('composerText');
    ta.value = '从置顶条目进来改的：这条还是原来那一篇，没有变成新日记。';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    document.getElementById('btnPublish').click();
    return true; })()`);
  await sleep(2600);
  await cdp.snap('pin-edit-saved.jpg', T.phone[0], T.phone[1]);
  await cdp.evalJs(`(() => { window.__diary__.closeMask(); return true; })()`);
  await sleep(500);
  await cdp.evalJs(`(() => { window.__diary__.togglePin('pd-1'); return true; })()`);
  await sleep(320);
  await cdp.snap('pin-limit.jpg', T.phone[0], T.phone[1]);

  // ⑤ 筛选到某个月：置顶区不该出现
  await sleep(2000);
  await cdp.evalJs(`(() => {
    const D = window.__diary__;
    const chips = document.querySelectorAll('#tlTimebar .tb-chip');
    // 点当月那枚（形如「12月 · 7篇」）
    const m = Array.from(chips).find(function (c) { return c.getAttribute('data-tb') === 'm' && c.textContent.trim().indexOf('12月') === 0; });
    if (m) m.click();
    return true; })()`);
  await sleep(900);
  await cdp.snap('pin-filter.jpg', T.phone[0], T.phone[1]);

  // ⑤b 从月份点回「全年」：筛选该真正退干净，置顶条要回来
  const back = await cdp.evalJs(`(() => {
    const chips = document.querySelectorAll('#tlTimebar .tb-chip');
    const y = Array.from(chips).find(function (c) { return c.getAttribute('data-tb') === 'm' && c.textContent.trim() === '全年'; });
    if (y) y.click();
    const f = window.__diary__.State.tlFilter;
    return JSON.stringify(f); })()`);
  await sleep(900);
  const pinBack = await cdp.evalJs(`(() => {
    const bar = document.getElementById('pinBar');
    return JSON.stringify({ hidden: bar.hidden, rows: bar.querySelectorAll('.pin-head').length }); })()`);
  console.log('  点回全年后的筛选=' + back + '  置顶条=' + pinBack);
  await cdp.snap('pin-back.jpg', T.phone[0], T.phone[1]);

  // ⑥ 单年数据里点某一天：年份会被补齐（标签写"2026年12月2日"），
  //   之后点「全年」必须能把这层年份清回 null，置顶条随之恢复 —— 就是用户报的那个 bug。
  const picked = await cdp.evalJs(`(() => {
    const D = window.__diary__;
    D.State.tlFilter.y = null; D.State.tlFilter.m = null; D.State.tlFilter.d = null; D.renderTimeline();
    const m = Array.from(document.querySelectorAll('#tlTimebar .tb-chip'))
      .find(function (c) { return c.getAttribute('data-tb') === 'm' && c.textContent.trim().indexOf('12月') === 0; });
    if (m) m.click();
    const d = Array.from(document.querySelectorAll('#tlTimebar .tb-chip'))
      .find(function (c) { return c.getAttribute('data-tb') === 'd' && c.getAttribute('data-v'); });
    if (d) d.click();
    return JSON.stringify({ d: D.State.tlFilter, label: document.getElementById('meStat').textContent }); })()`);
  console.log('  点完某一天后的筛选=' + picked);
  await sleep(500);

  // ⑦ 筛选挡住的日记：搜索跳转应该先放开筛选，而不是点了没反应
  const jump1 = await cdp.evalJs(`(async () => {
    const D = window.__diary__;
    D.State.tlFilter.y = null; D.State.tlFilter.m = 12; D.State.tlFilter.d = null; D.renderTimeline();
    const before = D.State.tlFilter.m;
    D.gotoPost('pd-11');
    await new Promise(function (r) { setTimeout(r, 600); });
    const el = document.querySelector('.post[data-id="pd-11"]');
    return JSON.stringify({ before: before, after: D.State.tlFilter, found: !!el, hl: !!(el && el.classList.contains('hl')) }); })()`);
  console.log('  筛选后跳转=' + jump1);
  await cdp.snap('pin-jump.jpg', T.phone[0], T.phone[1]);

  // ⑧ 已置顶的日记：跳转要落在置顶条里（展开 + 高亮），不能没声没息
  await sleep(2000);
  const jump2 = await cdp.evalJs(`(async () => {
    const D = window.__diary__;
    D.State.pinOpen = false; D.State.tlFilter.y = null; D.State.tlFilter.m = null; D.State.tlFilter.d = null; D.renderTimeline();
    D.gotoPost('pd-7');
    await new Promise(function (r) { setTimeout(r, 500); });
    const bar = document.getElementById('pinBar');
    const row = bar.querySelector('.pin-row[data-pin="pd-7"]');
    return JSON.stringify({ open: !bar.hidden && !!row, hl: !!(row && row.classList.contains('hl')) }); })()`);
  console.log('  跳到已置顶的日记=' + jump2);
  await cdp.snap('pin-jump-pinned.jpg', T.phone[0], T.phone[1]);

  // ⑨ 删光日记：置顶条必须跟着收起，不能挂着"置顶 N 篇"点开是空
  await sleep(2000);
  const empty = await cdp.evalJs(`(async () => {
    const D = window.__diary__;
    const list = await D.Store.listEntries();
    for (const e of list) await D.Store.deleteEntryCascade(e.id);
    D.State.entries = await D.Store.listEntries();
    D.renderTimeline();
    const bar = document.getElementById('pinBar');
    return JSON.stringify({ entries: D.State.entries.length, hidden: bar.hidden, html: bar.innerHTML.length }); })()`);
  console.log('  删光后=' + empty);
  await cdp.snap('pin-empty.jpg', T.phone[0], T.phone[1]);

  console.log('完成');
} finally {
  try { if (cdp) await cdp.send('Browser.close'); } catch (e) { /* ignore */ }
  server.close();
  try { chrome.kill(); } catch (e) { /* ignore */ }
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* ignore */ }
}