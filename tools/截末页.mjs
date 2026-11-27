/**
 * 截「最后一页」（2026-10-27）
 * 用法：node tools/截末页.mjs [书地址] [字号...]
 * 每个字号截一张 .pkgcache/末页-<字号>.png
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const 书 = process.argv[2] || 'http://127.0.0.1:4401/read/良人美梦最长眠/?device=mobile';
const 尺寸 = process.argv.slice(3).length ? process.argv.slice(3) : ['17', '18'];
const PORT = 9696;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const 浏览器 = spawn('chromium', [
  '--headless=new', '--no-sandbox', '--disable-gpu',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${process.cwd()}/.pkgcache/cdp-末页4`,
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

for (const 号 of 尺寸) {
  await 取值(`document.documentElement.style.setProperty('--reader-size', '${号}px')`);
  await 取值(`(window.__阅读器 && window.__阅读器.重排(), 1)`);
  await sleep(450);
  const 总 = await 取值(`window.__阅读器.总页()`);
  // 跳到最后一页：翻页是 transform 驱动的，scrollTop 没用，只能连按 →
  const 次 = Math.min(总 + 4, 400);
  for (let i = 0; i < 次; i++) {
    await 取值(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}))`);
    await sleep(25);
  }
  await sleep(400);
  const 现 = await 取值(`(document.querySelector('[data-chapter-pill]') || {}).textContent || ''`);
  const 图 = await 发('Page.captureScreenshot', { format: 'png' });
  writeFileSync(`.pkgcache/末页-${号}.png`, Buffer.from(图.data, 'base64'));
  console.log(`  ${号}px：总页 ${总}｜${现.trim()}，已截 .pkgcache/末页-${号}.png`);
}

ws.close();
浏览器.kill();
