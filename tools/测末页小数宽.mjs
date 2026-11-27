/**
 * 小数宽度下的末页探针（2026-10-27）
 * 手机真机 innerWidth 是小数（1080/2.625=411.428），这里强制同样的宽度，
 * 逐字号看「末页有几行 / 是不是空白」。
 * 用法：node tools/测末页小数宽.mjs [书地址] [宽度] [字号...]
 */
import { spawn } from 'node:child_process';

const 书 = process.argv[2] || 'http://127.0.0.1:4401/read/良人美梦最长眠/?device=mobile';
const 宽 = process.argv[3] || '411.428';
const 尺寸 = process.argv.slice(4).length ? process.argv.slice(4) : ['14','15','16','17','18','19','20','21','22','23','24'];
const PORT = 9694;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const 浏览器 = spawn('chromium', [
  '--headless=new', '--no-sandbox', '--disable-gpu',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${process.cwd()}/.pkgcache/cdp-末页5`,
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
await 取值(`(() => { const 区 = document.querySelector('.正文区'); 区.style.width = '${宽}px'; return 区.getBoundingClientRect().width; })()`);

const 量页 = async (页号) => 取值(`(() => {
  const 文 = document.querySelector('.正文');
  const 栏宽 = parseFloat(文.style.width);
  const 文框 = 文.getBoundingClientRect();
  const 起 = (${页号} - 1) * 栏宽, 止 = ${页号} * 栏宽;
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
  return { 栏宽: Math.round(栏宽 * 100) / 100, 行数: 行.size, 最低: Math.round(最低), 字 };
})()`);

console.log(`  宽 ${宽}px｜字号 | 总页 | 栏宽 | 倒数第二页行数 | 末页行数 | 末页字数 | 判定`);
console.log('  -----|------|------|----------------|----------|----------|------');
for (const 号 of 尺寸) {
  await 取值(`document.documentElement.style.setProperty('--reader-size', '${号}px')`);
  await 取值(`(window.__阅读器 && window.__阅读器.重排(), 1)`);
  await sleep(450);
  const 总 = await 取值(`window.__阅读器.总页()`);
  const 前 = await 量页(总 - 1);
  const 末 = await 量页(总);
  const 判 = 末.字 === 0 ? '空白页 ✗' : 末.行数 <= 2 ? '一两行 ⚠' : '正常';
  console.log(`  ${号}px | ${总} | ${末.栏宽} | ${前.行数} | ${末.行数} | ${末.字} | ${判}`);
}
ws.close(); 浏览器.kill();
