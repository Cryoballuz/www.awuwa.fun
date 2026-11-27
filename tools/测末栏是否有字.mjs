/**
 * 最后一栏里到底有没有字（2026-10-27）
 * 假设：内容正好排满 N 页时，Chromium 的 scrollWidth 会多算一栏（空栏），
 * 于是 总页 = N+1，最后一页全空。
 * 这里直接量「最右的文字/元素边缘」，与 scrollWidth 对比。
 */
import { spawn } from 'node:child_process';
const 书 = process.argv[2] || 'http://127.0.0.1:4401/read/良人美梦最长眠/?device=mobile';
const PORT = 9690;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const 浏览器 = spawn('chromium', ['--headless=new','--no-sandbox','--disable-gpu',`--remote-debugging-port=${PORT}`,`--user-data-dir=${process.cwd()}/.pkgcache/cdp-末栏`,'--window-size=412,915','about:blank'], { stdio: 'ignore' });
for (let i = 0; i < 80; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) break; } catch {} await sleep(200); }
const ws = new WebSocket((await (await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(书)}`, { method: 'PUT' })).json()).webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0;
const 发 = (m, p = {}) => { const i = ++id; ws.send(JSON.stringify({ id: i, method: m, params: p })); return new Promise((res) => { const h = (e) => { const d = JSON.parse(e.data); if (d.id === i) { ws.removeEventListener('message', h); res(d.result); } }; ws.addEventListener('message', h); }); };
const 取值 = async (e) => { const r = await 发('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) return 'ERR:' + (r.exceptionDetails.exception?.description || '').split('\n')[0]; return r.result.value; };
await 发('Runtime.enable'); await 发('Page.enable'); await sleep(2500);
await 取值(`(() => { localStorage.setItem('awuwa.reader', JSON.stringify({'data-page':'paged','data-writing':'horizontal','data-scroll':'vertical'})); return 1; })()`);
await 发('Page.reload'); await sleep(3000);

console.log('  字号/行高 | scrollWidth | 栏宽 | 商 | 最右文字边缘 | 末栏有字? | 总页');
console.log('  ----------|-------------|------|----|--------------|-----------|------');
for (const [号, 行高] of [['15','1.8'],['17','1.8'],['19','1.8'],['21','1.9'],['21','1.8'],['24','2.1']]) {
  await 取值(`document.documentElement.style.setProperty('--reader-size', '${号}px')`);
  await 取值(`document.documentElement.style.setProperty('--reader-leading', '${行高}')`);
  await 取值(`(window.__阅读器 && window.__阅读器.重排(), 1)`);
  await sleep(450);
  const 报 = await 取值(`(() => {
    const 文 = document.querySelector('.正文');
    const 栏宽 = parseFloat(文.style.width);
    const 文框 = 文.getBoundingClientRect();
    const 总 = window.__阅读器.总页();
    // 最右的文字边缘（内容坐标 = 相对 .正文 左边）
    const 走 = document.createTreeWalker(文, NodeFilter.SHOW_TEXT);
    let n, 右 = 0;
    const 区 = document.createRange();
    while ((n = 走.nextNode())) {
      if (!n.nodeValue || !n.nodeValue.trim()) continue;
      区.selectNodeContents(n);
      for (const r of 区.getClientRects()) if (r.width) 右 = Math.max(右, r.right - 文框.left);
    }
    for (const el of 文.querySelectorAll('img, hr')) {
      const r = el.getBoundingClientRect();
      if (r.width) 右 = Math.max(右, r.right - 文框.left);
    }
    return { 宽: 文.scrollWidth, 栏宽, 商: Math.round((文.scrollWidth / 栏宽) * 1000) / 1000, 最右: Math.round(右 * 100) / 100, 总 };
  })()`);
  const 末栏起点 = (报.总 - 1) * 报.栏宽;
  console.log(`  ${号}px/${行高} | ${报.宽} | ${Math.round(报.栏宽 * 100) / 100} | ${报.商} | ${报.最右} | ${报.最右 > 末栏起点 + 1 ? '有 ✓' : '没有 ✗'} | ${报.总}`);
}
ws.close(); 浏览器.kill();
