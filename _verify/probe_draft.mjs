/**
 * 「草稿自动保存 + 备份提醒」探针。
 * 只验证这两件事，不联网、不打包。截图输出 _verify/shots/draft-*.jpg、bk-*.jpg。
 *
 * 用法：node _verify/probe_draft.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, '_verify', 'shots');
const CHROME = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const PORT = 7799;
const DEBUG = 9344;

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
  async snap(file, targetW, targetH, quality = 0.88) {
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

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'diary-draft-'));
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

  const type = (txt) => cdp.evalJs(`(() => {
    const t = document.getElementById('composerText');
    t.value = ${JSON.stringify('')} + ${JSON.stringify(txt)};
    t.dispatchEvent(new Event('input'));
    return t.value;
  })()`);
  const draftRec = () => cdp.evalJs(`(async () => {
    const raw = localStorage.getItem('wd_draft');
    return raw ? JSON.parse(raw) : null;
  })()`);
  const barHidden = (id) => cdp.evalJs(`document.getElementById('${id}').hidden`);

  /* ---------- ① 空白进来不该有草稿条 ---------- */
  await cdp.evalJs(`(() => { window.__diary__.openComposer(); return true; })()`);
  await sleep(800);
  check('刚打开发布页没有草稿条', (await barHidden('draftBar')) === true);

  /* ---------- ② 打字后自动存 ---------- */
  await type('今天去了图书馆，把借的两本书还了。');
  await sleep(1000);
  const rec1 = await draftRec();
  check('停手约 1 秒后草稿落盘', !!rec1, rec1 ? JSON.stringify(rec1.text) : 'null');
  check('草稿里带文字内容', !!rec1 && rec1.text.indexOf('图书馆') >= 0);
  check('打字后出现「草稿已自动保存」', (await barHidden('draftBar')) === false);
  const barTxt = await cdp.evalJs(`document.getElementById('draftBar').innerText`);
  check('草稿条文案说清了是自动保存', /草稿已自动保存/.test(barTxt.replace(/\s+/g, '')), barTxt.replace(/\n/g, ' | '));
  await cdp.snap('draft-typing.jpg', 390, 844);

  /* ---------- ③ 返回时保留草稿、再进来能接上 ---------- */
  await cdp.evalJs(`document.getElementById('btnCancelCompose').click()`);
  await sleep(500);
  const cancelTxt = await cdp.evalJs(`document.getElementById('dialogText').innerText`);
  const cancelBtns = await cdp.evalJs(`Array.from(document.querySelectorAll('#dialogBtns button')).map(b => b.innerText.trim())`);
  check('返回时说明内容已经存好了', /已经替你存好/.test(cancelTxt), cancelTxt);
  check('返回弹窗给「退出（保留草稿）」', cancelBtns.some((s) => s.indexOf('保留草稿') >= 0), JSON.stringify(cancelBtns));
  await cdp.snap('draft-cancel.jpg', 390, 844);

  await cdp.evalJs(`(() => {
    const b = Array.from(document.querySelectorAll('#dialogBtns button')).find(x => x.innerText.indexOf('保留草稿') >= 0);
    b.click(); return true;
  })()`);
  await sleep(900);
  check('退出后回到时间线', (await cdp.evalJs(`document.getElementById('screen-composer').classList.contains('active')`)) === false);
  check('退出后草稿还在', !!(await draftRec()));

  await cdp.evalJs(`(() => { window.__diary__.openComposer(); return true; })()`);
  await sleep(900);
  const restored = await cdp.evalJs(`document.getElementById('composerText').value`);
  check('再次打开发布页，文字被接上', restored.indexOf('图书馆') >= 0, restored);
  check('接上时草稿条可见', (await barHidden('draftBar')) === false);

  /* ---------- ④ 图片也进草稿（连同 blob 落库） ---------- */
  await cdp.evalJs(`(async () => {
    const D = window.__diary__;
    // 造一张 8x8 的小图，直接塞进草稿，模拟"已经选了图还没发"
    const c = document.createElement('canvas'); c.width = 8; c.height = 8;
    const g = c.getContext('2d'); g.fillStyle = '#07C160'; g.fillRect(0, 0, 8, 8);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9));
    const id = 'draftprobe' + Date.now();
    const url = URL.createObjectURL(blob);
    D.State.draftImages.push({ id: id, blob: blob, w: 8, h: 8, url: url, isNew: true });
    D.renderComposerGrid();
    return id;
  })()`);
  await sleep(1100);
  const rec2 = await draftRec();
  check('图片 id 记进草稿', !!rec2 && (rec2.imageIds || []).length === 1, JSON.stringify(rec2 && rec2.imageIds));
  const imgOwner = await cdp.evalJs(`(async () => {
    const D = window.__diary__;
    const rec = JSON.parse(localStorage.getItem('wd_draft'));
    const r = await D.Store.getImage(rec.imageIds[0]);
    return r ? r.entryId : 'missing';
  })()`);
  check('草稿图片的 blob 落在库里（伪 entryId __draft__）', imgOwner === '__draft__', String(imgOwner));
  await cdp.snap('draft-with-image.jpg', 390, 844);

  /* ---------- ⑤ 清空按钮：连库里的图一起清 ---------- */
  const clearRes = await cdp.evalJs(`(async () => {
    const D = window.__diary__;
    const rec = JSON.parse(localStorage.getItem('wd_draft'));
    const id = rec.imageIds[0];
    document.querySelector('#draftBar [data-draft-clear]').click();
    await new Promise(r => setTimeout(r, 400));
    const img = await D.Store.getImage(id);
    return JSON.stringify({
      text: document.getElementById('composerText').value,
      rec: localStorage.getItem('wd_draft'),
      barHidden: document.getElementById('draftBar').hidden,
      imgGone: !img
    });
  })()`);
  const cr = JSON.parse(clearRes);
  check('点「清空」后输入框空了', cr.text === '', JSON.stringify(cr.text));
  check('点「清空」后草稿记录没了', cr.rec === null);
  check('点「清空」后草稿条收起', cr.barHidden === true);
  check('点「清空」后图片 blob 一起删掉（不占空间）', cr.imgGone === true);

  /* ---------- ⑥ 正常发表：草稿清掉、图归这篇日记 ---------- */
  const pubRes = await cdp.evalJs(`(async () => {
    const D = window.__diary__;
    const c = document.createElement('canvas'); c.width = 8; c.height = 8;
    const g = c.getContext('2d'); g.fillStyle = '#FA5151'; g.fillRect(0, 0, 8, 8);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9));
    const id = 'pubprobe' + Date.now();
    const url = URL.createObjectURL(blob);
    D.State.draftImages.push({ id: id, blob: blob, w: 8, h: 8, url: url, isNew: true });
    const t = document.getElementById('composerText');
    t.value = '草稿转正：这一篇带一张图';
    t.dispatchEvent(new Event('input'));
    D.renderComposerGrid();
    await new Promise(r => setTimeout(r, 900));      // 让草稿先落一次盘
    const before = !!localStorage.getItem('wd_draft');
    document.getElementById('btnPublish').click();
    await new Promise(r => setTimeout(r, 1500));
    const img = await D.Store.getImage(id);
    return JSON.stringify({
      before: before,
      after: localStorage.getItem('wd_draft'),
      imgOwner: img ? img.entryId : 'missing',
      composerOpen: document.getElementById('screen-composer').classList.contains('active')
    });
  })()`);
  const pr = JSON.parse(pubRes);
  check('发表前确实存过草稿', pr.before === true);
  check('发表后草稿记录被清掉', pr.after === null);
  check('发表后图片归属到日记、不是伪 entryId', pr.imgOwner !== '__draft__' && pr.imgOwner !== 'missing', pr.imgOwner);
  check('发表后回到时间线', pr.composerOpen === false);

  /* ---------- ⑦ 编辑已有日记不写草稿 ---------- */
  const editRes = await cdp.evalJs(`(async () => {
    const D = window.__diary__;
    const list = await D.Store.listEntries();
    D.openComposer(list[0]);
    await new Promise(r => setTimeout(r, 800));
    const t = document.getElementById('composerText');
    t.value = t.value + '（改一点）';
    t.dispatchEvent(new Event('input'));
    await new Promise(r => setTimeout(r, 1000));
    const rec = localStorage.getItem('wd_draft');
    // 收摊：别把这次改动留下
    document.getElementById('btnCancelCompose').click();
    await new Promise(r => setTimeout(r, 400));
    const btns = Array.from(document.querySelectorAll('#dialogBtns button'));
    const give = btns.find(b => b.innerText.trim() === '放弃');
    if (give) give.click();
    await new Promise(r => setTimeout(r, 600));
    return JSON.stringify({ rec: rec, cancelTitle: document.getElementById('dialogTitle').innerText });
  })()`);
  const er = JSON.parse(editRes);
  check('编辑已有日记时不写草稿', er.rec === null, JSON.stringify(er.rec));

  /* ---------- ⑧ 备份提醒：从没备份过 ---------- */
  const bk1 = await cdp.evalJs(`(async () => {
    const D = window.__diary__;
    D.Meta.save({ lastBackupAt: 0, backupSnoozeUntil: 0 });
    D.switchTab('timeline');
    await new Promise(r => setTimeout(r, 500));
    D.paintBackupBar();
    return JSON.stringify({
      hidden: document.getElementById('bkBar').hidden,
      text: document.getElementById('bkBar').innerText.replace(/\\n/g, ' | ')
    });
  })()`);
  const b1 = JSON.parse(bk1);
  check('从没备份过：时间线顶上出现提醒', b1.hidden === false, b1.text);
  check('文案点明「还没备份过」', /还没备份过/.test(b1.text), b1.text);
  await cdp.snap('bk-never.jpg', 390, 844);

  /* ---------- ⑨ 点 × 歇 3 天 ---------- */
  const snooze = await cdp.evalJs(`(async () => {
    const D = window.__diary__;
    document.querySelector('#bkBar [data-bk-x]').click();
    await new Promise(r => setTimeout(r, 300));
    const meta = D.Meta.data;
    return JSON.stringify({
      hidden: document.getElementById('bkBar').hidden,
      days: Math.round((meta.backupSnoozeUntil - Date.now()) / 86400000)
    });
  })()`);
  const sz = JSON.parse(snooze);
  check('点 × 后提醒收起', sz.hidden === true);
  check('歇 3 天再提醒', sz.days === 3, sz.days + ' 天');

  /* ---------- ⑩ 10 天没备份：文案给天数 ---------- */
  const bk2 = await cdp.evalJs(`(async () => {
    const D = window.__diary__;
    D.Meta.save({ lastBackupAt: Date.now() - 10 * 86400000 - 3600000, backupSnoozeUntil: 0 });
    D.paintBackupBar();
    return JSON.stringify({
      hidden: document.getElementById('bkBar').hidden,
      text: document.getElementById('bkBar').innerText.replace(/\\n/g, ' | ')
    });
  })()`);
  const b2 = JSON.parse(bk2);
  check('10 天没备份：提醒出现', b2.hidden === false);
  check('文案写出「10 天没备份了」', /10 天没备份了/.test(b2.text), b2.text);
  // 一行必须放得下：被截成"手机丢了就找…"这种反而看着像 bug
  const fit = await cdp.evalJs(`(() => {
    const el = document.querySelector('#bkBar .bk-txt');
    return JSON.stringify({ sw: el.scrollWidth, cw: el.clientWidth });
  })()`);
  const f = JSON.parse(fit);
  check('文案一行放得下、不被截断', f.sw <= f.cw + 1, JSON.stringify(f));
  await cdp.snap('bk-10days.jpg', 390, 844);

  /* ---------- ⑪ 点「去备份」落到设置页导出那一行 ---------- */
  const goRes = await cdp.evalJs(`(async () => {
    const D = window.__diary__;
    document.querySelector('#bkBar [data-bk-go]').click();
    await new Promise(r => setTimeout(r, 500));
    const row = document.getElementById('setExport');
    const sc = document.getElementById('settingsScroll');
    const r = row.getBoundingClientRect();
    const s = sc.getBoundingClientRect();
    return JSON.stringify({
      tab: D.State.tab,
      highlighted: row.classList.contains('hl'),
      visible: r.top >= s.top - 4 && r.bottom <= s.bottom + 4,
      top: Math.round(r.top - s.top)
    });
  })()`);
  const gr = JSON.parse(goRes);
  check('点「去备份」进到我的页', gr.tab === 'mine', gr.tab);
  check('导出那一行被滚到可见区', gr.visible === true, '距顶部 ' + gr.top + 'px');
  check('导出那一行闪了一下（hl）', gr.highlighted === true);
  await cdp.snap('bk-goto-export.jpg', 390, 844);

  /* ---------- ⑫ 导出成功后提醒消失、上次备份变「今天」 ---------- */
  const doneRes = await cdp.evalJs(`(async () => {
    const D = window.__diary__;
    D.markBackupDone();
    await new Promise(r => setTimeout(r, 300));
    return JSON.stringify({
      hidden: document.getElementById('bkBar').hidden,
      row: document.getElementById('lastBackupValue').innerText,
      due: D.backupDue()
    });
  })()`);
  const dr = JSON.parse(doneRes);
  check('导出成功后提醒条消失', dr.hidden === true);
  check('设置页「上次备份」显示今天', dr.row === '今天', dr.row);
  check('刚备份完不再催', dr.due === false);

  /* ---------- ⑬ 一篇都没有时不催 ---------- */
  const emptyRes = await cdp.evalJs(`(async () => {
    const D = window.__diary__;
    D.Meta.save({ lastBackupAt: Date.now() - 30 * 86400000 });
    const keep = D.State.entries;
    D.State.entries = [];
    D.paintBackupBar();
    const hidden = document.getElementById('bkBar').hidden;
    D.State.entries = keep;
    D.paintBackupBar();
    return JSON.stringify({ hiddenWhenEmpty: hidden });
  })()`);
  check('没有日记时不催备份', JSON.parse(emptyRes).hiddenWhenEmpty === true);

  /* ---------- ⑭ 设置页那行文字：3 天前 ---------- */
  const agoRes = await cdp.evalJs(`(() => {
    const D = window.__diary__;
    D.Meta.save({ lastBackupAt: Date.now() - 3 * 86400000 - 3600000 });
    D.renderBackupRow();
    return document.getElementById('lastBackupValue').innerText;
  })()`);
  check('3 天前备份显示「3 天前」', agoRes === '3 天前', agoRes);
  await cdp.snap('bk-settings-row.jpg', 390, 844);

  /* ---------- ⑮ 深色模式下这两条也得看得清 ---------- */
  const darkRes = await cdp.evalJs(`(async () => {
    const D = window.__diary__;
    D.applyTheme('dark');
    D.Meta.save({ lastBackupAt: Date.now() - 10 * 86400000, backupSnoozeUntil: 0 });
    D.switchTab('timeline');
    await new Promise(r => setTimeout(r, 600));
    D.paintBackupBar();
    const t = document.querySelector('#bkBar .bk-txt');
    const cs = getComputedStyle(t);
    return JSON.stringify({ fg: cs.color, size: cs.fontSize });
  })()`);
  const dk = JSON.parse(darkRes);
  check('深色模式下提醒文案用浅色文字（不是黑字压深底）', /255|2[0-9][0-9]/.test(dk.fg), dk.fg);
  await cdp.snap('bk-dark.jpg', 390, 844);
  await cdp.evalJs(`(() => { window.__diary__.applyTheme('light'); return true; })()`);

} catch (e) {
  console.error('探针异常：' + e.message);
  rows.push({ name: '探针执行', ok: false, detail: e.message });
} finally {
  const bad = rows.filter((r) => !r.ok);
  console.log(`\n===== 草稿 + 备份提醒结果：${rows.length - bad.length} 通过 / ${bad.length} 失败 =====`);
  chrome.kill();
  server.close();
  process.exit(bad.length ? 1 : 0);
}
