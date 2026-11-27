/**
 * 截指定页（2026-10-27）：node tools/截第几页.mjs <字号> <页号> [书地址]
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const 字号 = process.argv[2] || '17';
const 目标 = Number(process.argv[3] || 1);
const 行高 = process.argv[4] || '1.8';
const 书 = process.argv[5] || 'http://127.0.0.1:4401/read/良人美梦最长眠/?device=mobile';
const PORT = 9695;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const 浏览器 = spawn('chromium', [
  '--headless=new', '--no-sandbox', '--disable-gpu',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${process.cwd()}/.pkgcache/cdp-截页`,
  '--window-size=412,915', 'about:blank',
], { stdio: 'ignore' });
for (let i = 0; i < 80; i++) {
  try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) break; } catch {}
  await sleep(200);
}
const 页 = await (await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(书)}`, { method: 'PUT' })).json();
const ws = new WebSocket(页.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0;
const 发 = (method, params = {}) => {
  const i = ++id;
  ws.send(JSON.stringify({ id: i, method, params }));
  return new Promise((res) => { const h = (e) => { const d = JSON.parse(e.data); if (d.id === i) { ws.removeEventListener('message', h); res(d.result); } }; ws.addEventListener('message', h); });
};
const 取值 = async (表达式) => {
  const r = await 发('Runtime.evaluate', { expression: 表达式, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) return 'ERR:' + (r.exceptionDetails.exception?.description || '').split('\n')[0];
  return r.result.value;
};
await 发('Runtime.enable');
await 发('Page.enable');
await sleep(2500);
await 取值(`(() => { localStorage.setItem('awuwa.reader', JSON.stringify({'data-page':'paged','data-writing':'horizontal','data-scroll':'vertical'})); return 1; })()`);
await 发('Page.reload');
await sleep(3000);
await 取值(`document.documentElement.style.setProperty('--reader-size', '${字号}px')`);
await 取值(`document.documentElement.style.setProperty('--reader-leading', '${行高}')`);
await 取值(`(window.__阅读器 && window.__阅读器.重排(), 1)`);
await sleep(450);
for (let i = 0; i < 目标 - 1; i++) {
  await 取值(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))`);
  await sleep(25);
}
await sleep(500);
const 报 = await 取值(`(() => {
  const 文 = document.querySelector('.正文');
  const 夹 = document.querySelector('.页面夹');
  const 栏宽 = parseFloat(文.style.width);
  const 文框 = 文.getBoundingClientRect();
  const 起 = (${目标} - 1) * 栏宽, 止 = ${目标} * 栏宽;
  const 走 = document.createTreeWalker(文, NodeFilter.SHOW_TEXT);
  let n, 行 = new Set(), 最低 = 0, 字 = 0;
  const 区 = document.createRange();
  while ((n = 走.nextNode())) {
    if (!n.nodeValue || !n.nodeValue.trim()) continue;
    区.selectNodeContents(n);
    for (const r of 区.getClientRects()) {
      if (!r.width || !r.height) continue;
      const 左 = r.left - 文框.left, 右 = r.right - 文框.left;
      if (右 <= 起 + 1 || 左 >= 止 - 1) continue;
      字 += n.nodeValue.trim().length;
      行.add(Math.round(r.top - 文框.top));
      最低 = Math.max(最低, r.bottom - 文框.top);
    }
  }
  return { 栏宽, 夹高: 夹.clientHeight, 行数: 行.size, 最低: Math.round(最低), 字 };
})()`);
console.log(`  ${字号}px 第 ${目标} 页 → 行数 ${报.行数}｜文字最低 ${报.最低}px / 栏高 ${报.夹高}px｜字数 ${报.字}`);
const 图 = await 发('Page.captureScreenshot', { format: 'png' });
writeFileSync(`.pkgcache/页-${字号}-${行高}-${目标}.png`, Buffer.from(图.data, 'base64'));
ws.close(); 浏览器.kill();
