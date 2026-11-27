/**
 * 行距/段距扫描（2026-10-27）：看不同行高下末页是否变空白、前一页是否留大缝
 * 用法：node tools/测末页行距.mjs [书地址] [宽度]
 */
import { spawn } from 'node:child_process';

const 书 = process.argv[2] || 'http://127.0.0.1:4401/read/良人美梦最长眠/?device=mobile';
const 宽 = process.argv[3] || '411.428';
const PORT = 9693;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const 浏览器 = spawn('chromium', ['--headless=new','--no-sandbox','--disable-gpu',`--remote-debugging-port=${PORT}`,`--user-data-dir=${process.cwd()}/.pkgcache/cdp-行距`,'--window-size=412,915','about:blank'], { stdio: 'ignore' });
for (let i = 0; i < 80; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) break; } catch {} await sleep(200); }
const 页 = await (await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(书)}`, { method: 'PUT' })).json();
const ws = new WebSocket(页.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0;
const 发 = (m, p = {}) => { const i = ++id; ws.send(JSON.stringify({ id: i, method: m, params: p })); return new Promise((res) => { const h = (e) => { const d = JSON.parse(e.data); if (d.id === i) { ws.removeEventListener('message', h); res(d.result); } }; ws.addEventListener('message', h); }); };
const 取值 = async (e) => { const r = await 发('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) return 'ERR:' + (r.exceptionDetails.exception?.description || '').split('\n')[0]; return r.result.value; };
await 发('Runtime.enable'); await 发('Page.enable'); await sleep(2500);
await 取值(`(() => { localStorage.setItem('awuwa.reader', JSON.stringify({'data-page':'paged','data-writing':'horizontal','data-scroll':'vertical'})); return 1; })()`);
await 发('Page.reload'); await sleep(3000);
await 取值(`(() => { const 区 = document.querySelector('.正文区'); 区.style.width = '${宽}px'; return 1; })()`);

const 量页 = async (页号) => 取值(`(() => {
  const 文 = document.querySelector('.正文');
  const 栏宽 = parseFloat(文.style.width);
  const 文框 = 文.getBoundingClientRect();
  const 起 = (${页号} - 1) * 栏宽, 止 = ${页号} * 栏宽;
  const 走 = document.createTreeWalker(文, NodeFilter.SHOW_TEXT);
  let n, 行 = new Set(), 最低 = 0;
  const 区 = document.createRange();
  while ((n = 走.nextNode())) {
    if (!n.nodeValue || !n.nodeValue.trim()) continue;
    区.selectNodeContents(n);
    for (const r of 区.getClientRects()) {
      if (!r.width || !r.height) continue;
      const 左 = r.left - 文框.left, 右 = r.right - 文框.left;
      if (右 <= 起 + 1 || 左 >= 止 - 1) continue;
      行.add(Math.round(r.top - 文框.top));
      最低 = Math.max(最低, r.bottom - 文框.top);
    }
  }
  return { 行数: 行.size, 最低: Math.round(最低), 栏高: document.querySelector('.页面夹').clientHeight };
})()`);

console.log('  字号/行高 | 总页 | 前一页行数 | 前一页底部 | 末页行数 | 判定');
console.log('  ----------|------|------------|------------|----------|------');
for (const 号 of ['15', '17', '19', '21']) {
  for (const 行高 of ['1.5', '1.7', '1.9', '2.1']) {
    await 取值(`document.documentElement.style.setProperty('--reader-size', '${号}px')`);
    await 取值(`document.documentElement.style.setProperty('--reader-leading', '${行高}')`);
    await 取值(`(window.__阅读器 && window.__阅读器.重排(), 1)`);
    await sleep(400);
    const 总 = await 取值(`window.__阅读器.总页()`);
    const 前 = await 量页(总 - 1);
    const 末 = await 量页(总);
    const 缝 = 前.栏高 - 前.最低;
    const 判 = 末.行数 === 0 ? '空白 ✗' : 末.行数 <= 2 ? '一两行 ⚠' : (缝 > 40 ? '前页留缝大 ⚠' : '正常');
    console.log(`  ${号}px / ${行高} | ${总} | ${前.行数} | ${前.最低}/${前.栏高}（缝 ${Math.round(缝)}） | ${末.行数} | ${判}`);
  }
}
ws.close(); 浏览器.kill();
