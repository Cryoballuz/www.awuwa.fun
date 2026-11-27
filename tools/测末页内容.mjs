/**
 * 末页里到底有什么（2026-10-27）
 * 用法：node tools/测末页内容.mjs [书地址] [字号...]
 * 输出每个字号下最后一页的开始坐标、该页内的元素与首段文字，
 * 用来分辨“空白页”“只有分隔线的页”“只有一两行的页”。
 */
import { spawn } from 'node:child_process';

const 书 = process.argv[2] || 'http://127.0.0.1:4401/read/良人美梦最长眠/?device=mobile';
const 尺寸 = process.argv.slice(3).length ? process.argv.slice(3) : ['15', '17', '19', '21', '23'];
const PORT = 9698;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const 浏览器 = spawn('chromium', [
  '--headless=new', '--no-sandbox', '--disable-gpu',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${process.cwd()}/.pkgcache/cdp-末页2`,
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
  await sleep(400);
  const 报 = await 取值(`(() => {
    const 文 = document.querySelector('.正文');
    const 页步 = parseFloat(文.style.width) || 0;
    const 总 = window.__阅读器.总页();
    const 内容宽 = 文.scrollWidth;
    const 起点 = (总 - 1) * 页步;
    const 文框 = 文.getBoundingClientRect();
    const 换算 = (r) => r.right - 文框.right + 内容宽;   // 元素右边缘在“内容坐标”里的位置
    const 命中 = [];
    for (const el of 文.querySelectorAll('p, h1, h2, hr, section, div, blockquote')) {
      const 框 = el.getBoundingClientRect();
      if (!框.width || !框.height) continue;
      if (换算(框) > 起点 + 0.5) {
        命中.push({ 标签: el.tagName.toLowerCase(), 类: el.className || '', 文字: (el.textContent || '').trim().slice(0, 24) });
        if (命中.length >= 4) break;
      }
    }
    return { 总, 页步: Math.round(页步 * 100) / 100, 内容宽, 填充: Math.round((内容宽 - 起点) * 100) / 100, 命中 };
  })()`);
  if (typeof 报 === 'string') { console.log(`  ${号}px → ${报}`); continue; }
  console.log(`  ${号}px → 总页 ${报.总}｜末页填充 ${报.填充}/${报.页步}px`);
  for (const h of 报.命中) console.log(`      <${h.标签}${h.类 ? ' class="' + h.类 + '"' : ''}> ${h.文字}`);
  if (!报.命中.length) console.log('      （末页没有任何块级元素 → 纯空白页）');
}

ws.close();
浏览器.kill();
