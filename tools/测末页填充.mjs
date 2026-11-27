/**
 * 末页填充量探针（2026-10-27 重写）
 * 手机翻页横排下，一页 = 一栏；所以“填了几成”要按**文字在末栏里占了多少高度**算，
 * 而不是内容宽度（栏宽恒定，任何非空栏的宽度都一样）。
 * 用法：node tools/测末页填充.mjs [书地址] [字号...]
 */
import { spawn } from 'node:child_process';

const 书 = process.argv[2] || 'http://127.0.0.1:4401/read/良人美梦最长眠/?device=mobile';
const 尺寸 = process.argv.slice(3).length ? process.argv.slice(3) : ['14', '15', '16', '17', '18', '19', '20', '21', '22', '23', '24'];
const PORT = 9697;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const 浏览器 = spawn('chromium', [
  '--headless=new', '--no-sandbox', '--disable-gpu',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${process.cwd()}/.pkgcache/cdp-末页3`,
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

console.log('  字号 | 总页 | 栏宽 | 末栏字数 | 末栏占高 | 判定');
console.log('  -----|------|------|----------|----------|------');

for (const 号 of 尺寸) {
  await 取值(`document.documentElement.style.setProperty('--reader-size', '${号}px')`);
  await 取值(`(window.__阅读器 && window.__阅读器.重排(), 1)`);
  await sleep(450);
  const 报 = await 取值(`(() => {
    const 文 = document.querySelector('.正文');
    const 夹 = document.querySelector('.页面夹');
    const 栏宽 = parseFloat(文.style.width) || 0;
    const 总 = window.__阅读器.总页();
    const 文框 = 文.getBoundingClientRect();
    const 起点 = (总 - 1) * 栏宽;              // 末栏在内容坐标里的左边缘
    const 走 = document.createTreeWalker(文, NodeFilter.SHOW_TEXT);
    let n = 0, 字 = 0, 顶 = Infinity, 底 = -Infinity;
    const 区 = document.createRange();
    while ((n = 走.nextNode())) {
      const v = n.nodeValue;
      if (!v || !v.trim()) continue;
      区.selectNodeContents(n);
      for (const r of 区.getClientRects()) {
        if (!r.width || !r.height) continue;
        const 左 = r.left - 文框.left;
        const 右 = r.right - 文框.left;
        if (右 <= 起点) continue;               // 不在末栏
        if (左 < 起点) continue;                // 跨栏的先不算
        字 += v.trim().length;
        顶 = Math.min(顶, r.top - 文框.top);
        底 = Math.max(底, r.bottom - 文框.top);
      }
    }
    const 夹高 = 夹.clientHeight;
    return { 总, 栏宽: Math.round(栏宽 * 100) / 100, 字, 高: 底 > 顶 ? Math.round(底 - 顶) : 0, 夹高 };
  })()`);
  if (typeof 报 === 'string') { console.log(`  ${号}px | ${报}`); continue; }
  const 比 = 报.夹高 ? Math.round((报.高 / 报.夹高) * 100) : 0;
  const 判 = 报.字 === 0 ? '空白页 ✗' : 比 < 60 ? '半空页 ⚠' : '正常';
  console.log(`  ${号}px | ${报.总} | ${报.栏宽} | ${报.字} | ${比}% | ${判}`);
}

ws.close();
浏览器.kill();
