/**
 * 找出「底部留大缝」的页，并看下一页开头是不是章节分隔线（2026-10-27）
 * 用法：node tools/测页末留缝.mjs [书地址] [字号] [行高]
 */
import { spawn } from 'node:child_process';
const 书 = process.argv[2] || 'http://127.0.0.1:4401/read/良人美梦最长眠/?device=mobile';
const 字号 = process.argv[3] || '21';
const 行高 = process.argv[4] || '1.9';
const 隐藏分隔线 = process.argv[5] === '隐藏';
const PORT = 9689;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const 浏览器 = spawn('chromium', ['--headless=new','--no-sandbox','--disable-gpu',`--remote-debugging-port=${PORT}`,`--user-data-dir=${process.cwd()}/.pkgcache/cdp-留缝`,'--window-size=412,915','about:blank'], { stdio: 'ignore' });
for (let i = 0; i < 80; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) break; } catch {} await sleep(200); }
const ws = new WebSocket((await (await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(书)}`, { method: 'PUT' })).json()).webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0;
const 发 = (m, p = {}) => { const i = ++id; ws.send(JSON.stringify({ id: i, method: m, params: p })); return new Promise((res) => { const h = (e) => { const d = JSON.parse(e.data); if (d.id === i) { ws.removeEventListener('message', h); res(d.result); } }; ws.addEventListener('message', h); }); };
const 取值 = async (e) => { const r = await 发('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) return 'ERR:' + (r.exceptionDetails.exception?.description || '').split('\n')[0]; return r.result.value; };
await 发('Runtime.enable'); await 发('Page.enable'); await sleep(2500);
await 取值(`(() => { localStorage.setItem('awuwa.reader', JSON.stringify({'data-page':'paged','data-writing':'horizontal','data-scroll':'vertical'})); for (const k of Object.keys(localStorage)) if (k.indexOf('awuwa.pos') === 0) localStorage.removeItem(k); return 1; })()`);
await 发('Page.reload'); await sleep(3000);
await 取值(`document.documentElement.style.setProperty('--reader-size', '${字号}px')`);
await 取值(`document.documentElement.style.setProperty('--reader-leading', '${行高}')`);
await 取值(`(window.__阅读器 && window.__阅读器.重排(), 1)`);
await sleep(500);
// 关掉翻页过渡，否则每次按键后 18ms 量到的是动画中间态
await 取值(`(() => { const st = document.createElement('style'); st.textContent = '.正文{transition:none !important}' + ${JSON.stringify('')} + (${'${隐藏分隔线}'} ? '.正文 .章界{display:none !important}' : ''); document.head.appendChild(st); return 1; })()`);
await sleep(200);
const 总 = await 取值(`window.__阅读器.总页()`);

const 量 = () => 取值(`(() => {
  const 区 = document.querySelector('.正文区');
  const 框 = 区.getBoundingClientRect();
  const 算 = getComputedStyle(区);
  const 上 = parseFloat(算.paddingTop) || 0, 下 = parseFloat(算.paddingBottom) || 0;
  const 内容顶 = 框.top + 上, 内容底 = 框.top + 上 + (区.clientHeight - 上 - 下);
  const 走 = document.createTreeWalker(document.querySelector('.正文'), NodeFilter.SHOW_TEXT);
  let n, 最低 = -Infinity, 首行 = Infinity, 行 = new Set();
  const 范 = document.createRange();
  while ((n = 走.nextNode())) {
    if (!n.nodeValue || !n.nodeValue.trim()) continue;
    范.selectNodeContents(n);
    for (const r of 范.getClientRects()) {
      if (!r.width || !r.height) continue;
      if (r.left < 框.left - 1 || r.right > 框.right + 1) continue;
      if (r.top < 内容顶 - 1 || r.bottom > 内容底 + 1) continue;
      行.add(Math.round(r.top));
      最低 = Math.max(最低, r.bottom);
      首行 = Math.min(首行, r.top);
    }
  }
  // 页面顶部第一个元素是谁
  let 首元素 = '';
  for (const el of document.querySelector('.正文').children) {
    const r = el.getBoundingClientRect();
    if (!r.height || r.top > 内容底 || r.bottom < 内容顶) continue;
    if (r.left >= 框.left - 1 && r.right <= 框.right + 1) { 首元素 = el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).split(' ')[0] : ''); break; }
  }
  return { 行: 行.size, 缝: Math.round(内容底 - 最低), 首元素, 内容高: Math.round(内容底 - 内容顶) };
})()`);

let 少 = 0;
console.log(`  ${字号}px / 行高 ${行高}｜共 ${总} 页；只列出底部留缝 ≥ 字的 1.2 倍的页`);
for (let i = 1; i <= 总; i++) {
  const 量得 = await 量();
  const 行高px = Math.round((量得.内容高 - 0) / Math.max(1, 量得.行));
  const 阈 = 行高px * 1.2;
  if (量得.缝 >= 阈 && 量得.行 > 0) {
    少++;
    if (少 <= 8) console.log(`    第 ${i} 页：${量得.行} 行，底部缝 ${量得.缝}px（一行约 ${行高px}px）｜下一页开头：${量得.首元素}`);
  }
  await 取值(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))`);
  await sleep(45);
}
console.log(`    合计 ${少} 页有空缝（占 ${Math.round((少 / 总) * 100)}%）`);
ws.close(); 浏览器.kill();
