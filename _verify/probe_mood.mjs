/**
 * 心情功能的效果图探针（只看效果，不进 README、不打包）。
 *
 * 输出到 _verify/shots/mood-*.jpg|png，和 docs/screenshots 分开 ——
 * 那批图是给外人看的门面，改一次功能就重刷一遍会让 diff 全是二进制。
 *
 * 用法：node _verify/probe_mood.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, '_verify', 'shots');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 7792;
const DEBUG = 9337;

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

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'diary-mood-'));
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
  await enter();

  /* ---------- 造一批带心情的日记 ---------- */
  console.log('写入示例数据…');
  await cdp.evalJs(`(async () => {
    const D = window.__diary__;
    const S = D.Store;
    const old = await S.listEntries();
    for (const e of old) await S.deleteEntryCascade(e.id);

    const now = new Date();
    const at = (daysAgo, hh, mm) => {
      const d = new Date(now);
      d.setDate(d.getDate() - daysAgo);
      d.setHours(hh, mm, 0, 0);
      return d.getTime();
    };
    // [天前, 时, 分, 正文, 心情(0=没记)]
    const rows = [
      [0, 9, 12, '早上醒来还有点困，泡了杯咖啡，把今天的待办写在便签上。', 5],
      [1, 21, 14, '晚上整理书架，翻到三年前买的《夜航西飞》。窗外起风了。', 4],
      [2, 8, 30, '早起去河边走了四十分钟，雾还没散。', 4],
      [3, 22, 5, '方案推翻重来了两次，第三版删掉一半，反而顺了。', 3],
      [5, 19, 45, '把阳台的薄荷修了一遍，晚饭是番茄牛腩。', 5],
      [6, 23, 40, '失眠。窗帘拉开一条缝，路灯把天花板照出一块暖黄。', 1],
      [8, 12, 10, '午休时在楼下拍了几张银杏，黄得很彻底。', 4],
      [11, 18, 20, '下班的地铁里几乎没人，买了杯豆浆。', 3],
      [13, 16, 40, '周末去看了场展，回来路上买了束小雏菊。', 5],
      [16, 10, 5, '傍晚下了场雨，关窗时闻到泥土味。', 2],
      [19, 20, 15, '楼下的桂花开了，一路走过去都是甜的。', 4],
      [23, 9, 30, '把夏天的衣服收进箱子，翻出去年很喜欢的衬衫。', 2],
      [26, 21, 40, '开始记日记的第一天。把当天最想记住的一件小事写下来就够了。', 0],
      [29, 8, 0, '早起赶车，站台上风很大，手冻得握不住杯子。', 1]
    ];
    for (let i = 0; i < rows.length; i++) {
      const [d, hh, mm, text, mood] = rows[i];
      await S.saveEntry({ id: 'md-' + i, text: text, images: [], location: '', mood: mood, createdAt: at(d, hh, mm), updatedAt: 0 });
    }
    D.Meta.save({ nickname: '我', sign: '把日子写成一行行字，只有自己看得到。' });
    return true;
  })()`);

  await enter();

  const T = { phone: [300, 649] };

  console.log('截图：');

  // ① 发布页：填了一段话，心情选了"很好"
  await cdp.click('#deskWrite');
  await sleep(900);
  await cdp.evalJs(`(() => {
    const t = document.getElementById('composerText');
    t.value = '今天把拖了很久的方案写完了，删掉一半反而更顺。';
    t.dispatchEvent(new Event('input', { bubbles: true }));
    return true; })()`);
  await sleep(400);
  await cdp.click('.mood-btn[data-mood="5"]');
  await sleep(500);
  await cdp.snap('mood-composer.jpg', T.phone[0], T.phone[1]);
  // 1:1 大图，专门用来看图标细节（README 用的 300 宽会把 29px 的图标缩到 22px，看不清）
  await cdp.snap('mood-composer-full.png', 390, 844, { format: 'png' });

  // ② 换成"低落"，看选中态的颜色是不是和上一张一样清楚
  await cdp.click('.mood-btn[data-mood="2"]');
  await sleep(450);
  await cdp.snap('mood-composer-bad.jpg', T.phone[0], T.phone[1]);

  await cdp.click('#btnCancelCompose');
  await sleep(600);
  // 有内容时会问"放弃这次编辑"，点「放弃」
  await cdp.evalJs(`(() => {
    const b = Array.from(document.querySelectorAll('#dialogBtns button'))
      .find(function (x) { return x.textContent.trim() === '放弃'; });
    if (b) { b.click(); return true; }
    return false; })()`);
  await sleep(800);

  // ③ 时间线：昵称后面那枚小图标
  await cdp.evalJs(`(() => { window.__diary__.switchTab('timeline'); return true; })()`);
  await sleep(900);
  await cdp.snap('mood-timeline.jpg', T.phone[0], T.phone[1]);
  await cdp.snap('mood-timeline-full.png', 390, 844, { format: 'png' });

  // ④ 统计页的心情卡
  await cdp.evalJs(`(() => {
    window.__diary__.switchTab('home');
    const t = document.querySelector('.tile[data-go="stats"]');
    if (t) t.click();
    return true; })()`);
  await sleep(1400);
  await cdp.evalJs(`(() => {
    const el = document.querySelector('#statInner .mood-band');
    if (!el) return false;
    el.closest('.chart-card').scrollIntoView({ block: 'center' });
    return true; })()`);
  await sleep(600);
  await cdp.snap('mood-stats.png', T.phone[0], T.phone[1], { format: 'png' });

  // ⑤ 深色模式下的发布页
  await cdp.evalJs(`(() => { window.__diary__.applyTheme('dark'); return true; })()`);
  await sleep(500);
  await cdp.evalJs(`(() => { document.getElementById('btnStatsBack').click(); return true; })()`);
  await sleep(600);
  await cdp.click('#deskWrite');
  await sleep(800);
  await cdp.evalJs(`(() => {
    const t = document.getElementById('composerText');
    t.value = '夜里写一点东西，桌上只有一盏灯。';
    t.dispatchEvent(new Event('input', { bubbles: true }));
    return true; })()`);
  await sleep(300);
  await cdp.click('.mood-btn[data-mood="4"]');
  await sleep(450);
  await cdp.snap('mood-dark.jpg', T.phone[0], T.phone[1]);

  // ⑥ 图标对照表：72px 下逐个看，5 张脸到底差在哪
  await cdp.evalJs(`(() => {
    const D = window.__diary__;
    const wrap = document.createElement('div');
    wrap.id = 'moodSheet';
    wrap.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:24px';
    const row = function (colored) {
      return '<div style="display:flex;gap:16px">' + D.MOODS.map(function (m) {
        const cls = colored ? ('mc m' + m.v) : 'mg';
        return '<div style="width:70px;text-align:center">' +
          '<div class="' + cls + '" style="width:70px;height:70px">' + D.moodIcon(m.v) + '</div>' +
          '<div style="font-size:12px;color:#8A8A8E;margin-top:8px">' + m.name + '</div>' +
        '</div>';
      }).join('') + '</div>';
    };
    wrap.innerHTML = '<style>#moodSheet svg{width:70px;height:70px}#moodSheet .mg{color:#B2B2B2}' +
      D.MOODS.map(function (m) { return '.mc.m' + m.v + '{color:var(--c' + m.v + ')}'; }).join('') +
      '</style><div style="font-size:12.5px;color:#B2B2B2">形状</div>' + row(false) +
      '<div style="font-size:12.5px;color:#B2B2B2;margin-top:4px">选中色</div>' + row(true);
    document.body.appendChild(wrap);
    return true; })()`);
  await sleep(500);
  await cdp.snap('mood-icons.png', 390, 844, { format: 'png' });

  // ⑦ 备份往返：导出 → 清库 → 导入，心情还在不在
  const rt = await cdp.evalJs(`(async () => {
    const D = window.__diary__, S = D.Store;
    const before = await S.listEntries();
    const beforeMood = before.filter(function (e) { return Number(e.mood) >= 1; }).length;
    const data = await D.buildBackup({});
    const inBackup = (data.entries || []).filter(function (e) { return Number(e.mood) >= 1; }).length;
    for (const e of before) await S.deleteEntryCascade(e.id);
    const n = await D.doImport(data);
    const after = await S.listEntries();
    const afterMood = after.filter(function (e) { return Number(e.mood) >= 1; }).length;
    return { beforeMood: beforeMood, inBackup: inBackup, imported: n, afterMood: afterMood };
  })()`);
  const ok = rt.beforeMood === rt.inBackup && rt.inBackup === rt.afterMood && rt.afterMood > 0;
  console.log(`  ${ok ? '✓' : '✗'} 备份往返  ${JSON.stringify(rt)}`);
  if (!ok) throw new Error('备份往返丢了心情');

  console.log('完成');
} finally {
  try { if (cdp) await cdp.send('Browser.close'); } catch (e) { /* ignore */ }
  server.close();
  try { chrome.kill(); } catch (e) { /* ignore */ }
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (e) { /* ignore */ }
}