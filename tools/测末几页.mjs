/**
 * 末尾几页的可见行数（2026-10-27）
 * 不复用存档位置，从第 1 页连按到末尾，再往回逐页量「可见栏里有几行」。
 * 用法：node tools/测末几页.mjs [书地址] [字号] [行高]
 */
import { spawn } from 'node:child_process';

const 书 = process.argv[2] || 'http://127.0.0.1:4401/read/良人美梦最长眠/?device=mobile';
const 字号 = process.argv[3] || '21';
const 行高 = process.argv[4] || '1.9';
const PORT = 9692;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const 浏览器 = spawn('chromium', ['--headless=new','--no-sandbox','--disable-gpu',`--remote-debugging-port=${PORT}`,`--user-data-dir=${process.cwd()}/.pkgcache/cdp-末几页`,'--window-size=412,915','about:blank'], { stdio: 'ignore' });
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

const 可见行 = () => 取值(`(() => {
  const 区 = document.querySelector('.正文区');
  const 框 = 区.getBoundingClientRect();
  const 走 = document.createTreeWalker(document.querySelector('.正文'), NodeFilter.SHOW_TEXT);
  let n, 行 = new Set(), 最低 = 0;
  const 范 = document.createRange();
  while ((n = 走.nextNode())) {
    if (!n.nodeValue || !n.nodeValue.trim()) continue;
    范.selectNodeContents(n);
    for (const r of 范.getClientRects()) {
      if (!r.width || !r.height) continue;
      if (r.left < 框.left - 1 || r.right > 框.right + 1) continue;
      if (r.top < 框.top - 1 || r.bottom > 框.bottom + 1) continue;
      行.add(Math.round(r.top));
      最低 = Math.max(最低, r.bottom - 框.top);
    }
  }
  const 算 = getComputedStyle(区);
  const 上 = parseFloat(算.paddingTop) || 0, 下 = parseFloat(算.paddingBottom) || 0;
  const 内容底 = 框.top + 上 + (区.clientHeight - 上 - 下);
  return { 行数: 行.size, 最低: Math.round(最低), 内容高: Math.round(区.clientHeight - 上 - 下), 缝: Math.round(内容底 - 框.top - 最低) };
})()`);

// 连按到末尾
let 前 = '', 现 = '';
for (let i = 0; i < 400; i++) {
  前 = 现;
  await 取值(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))`);
  await sleep(20);
  现 = await 取值(`((document.querySelector('[data-chapter-pill]')||{}).textContent||'').trim()`);
  if (现 === 前) break;
}

const 末页 = 现;
const 结果 = [];
for (let i = 0; i < 5; i++) {
  const 描 = await 取值(`((document.querySelector('[data-chapter-pill]')||{}).textContent||'').trim()`);
  const 量 = await 可见行();
  结果.unshift(`    ${描} → 可见 ${量.行数} 行，正文区内容高 ${量.内容高}px，底部余量 ${量.缝}px`);
  await 取值(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}))`);
  await sleep(120);
}
console.log(`  ${字号}px / 行高 ${行高}｜末页 ${末页}`);
console.log(结果.join('\n'));
ws.close(); 浏览器.kill();
