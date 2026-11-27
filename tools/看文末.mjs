/** 打印 .正文 末尾的 8 个节点（2026-10-27） */
import { spawn } from 'node:child_process';
const 书 = process.argv[2] || 'http://127.0.0.1:4401/read/良人美梦最长眠/?device=mobile';
const PORT = 9691;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const 浏览器 = spawn('chromium', ['--headless=new','--no-sandbox','--disable-gpu',`--remote-debugging-port=${PORT}`,`--user-data-dir=${process.cwd()}/.pkgcache/cdp-文末`,'--window-size=412,915','about:blank'], { stdio: 'ignore' });
for (let i = 0; i < 80; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) break; } catch {} await sleep(200); }
const ws = new WebSocket((await (await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(书)}`, { method: 'PUT' })).json()).webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0;
const 发 = (m, p = {}) => { const i = ++id; ws.send(JSON.stringify({ id: i, method: m, params: p })); return new Promise((res) => { const h = (e) => { const d = JSON.parse(e.data); if (d.id === i) { ws.removeEventListener('message', h); res(d.result); } }; ws.addEventListener('message', h); }); };
const 取值 = async (e) => { const r = await 发('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) return 'ERR:' + (r.exceptionDetails.exception?.description || '').split('\n')[0]; return r.result.value; };
await 发('Runtime.enable'); await sleep(2600);
const 报 = await 取值(`(() => {
  const 文 = document.querySelector('.正文');
  const 尾 = [...文.children].slice(-8).map((el) => {
    const s = getComputedStyle(el);
    return {
      标签: el.tagName.toLowerCase(),
      类: el.className || '',
      文字: (el.textContent || '').trim().slice(0, 20),
      高: Math.round(el.getBoundingClientRect().height),
      下边距: s.marginBottom,
      上边距: s.marginTop,
    };
  });
  return { 子节点数: 文.children.length, 尾, 内容宽: 文.scrollWidth, 栏宽: parseFloat(文.style.width) };
})()`);
console.log('  子节点数', 报.子节点数, '｜内容宽', 报.内容宽, '｜栏宽', 报.栏宽, '｜页数', Math.ceil(报.内容宽 / 报.栏宽));
for (const t of 报.尾) console.log(`    <${t.标签}${t.类 ? ' class="' + t.类 + '"' : ''}> 高 ${t.高} 上 ${t.上边距} 下 ${t.下边距} ｜ ${t.文字}`);
ws.close(); 浏览器.kill();
