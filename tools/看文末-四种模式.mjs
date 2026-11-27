#!/usr/bin/env node
/**
 * 验收「文末：回到阅读列表」（2026-10-29）
 *
 * 四种模式各截一张"书的最末尾"，用来确认：
 *   · 末尾都有「← 回到阅读列表」
 *   · 末尾没有孤零零的分隔线（<hr>）
 *
 * 用法：node tools/看文末-四种模式.mjs [baseUrl]
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const 根 = join(dirname(fileURLToPath(import.meta.url)), '..');
const 基 = process.argv[2] || 'http://127.0.0.1:4407';
const 书 = '/read/%E8%A3%82%E6%B4%9E/';
const 端口 = 9707;

const 子 = spawn('chromium', ['--headless=new', '--no-sandbox', '--disable-gpu',
  `--remote-debugging-port=${端口}`, '--user-data-dir=/tmp/cdp-end', '--window-size=1280,900', 'about:blank'], { stdio: 'ignore' });
const 等 = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 60; i++) {
  try { const r = await fetch(`http://127.0.0.1:${端口}/json/version`); if (r.ok) break; } catch {}
  await 等(200);
}
const 页 = await (await fetch(`http://127.0.0.1:${端口}/json/new?about:blank`, { method: 'PUT' })).json();
const ws = new WebSocket(页.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let 号 = 0;
const 发 = (m, p = {}) => {
  const i = ++号;
  ws.send(JSON.stringify({ id: i, method: m, params: p }));
  return new Promise((res) => {
    const 处 = (e) => { const d = JSON.parse(e.data); if (d.id === i) { ws.removeEventListener('message', 处); res(d.result); } };
    ws.addEventListener('message', 处);
  });
};
const 取 = async (式) => (await 发('Runtime.evaluate', { expression: 式, returnByValue: true, awaitPromise: true })).result?.value;
await 发('Runtime.enable');
await 发('Page.enable');

const 模式们 = [
  { 名: '横排-连续', 设: { 'data-page': 'scroll', 'data-writing': 'horizontal-tb', 'data-scroll': 'vertical' } },
  { 名: '横排-翻页', 设: { 'data-page': 'paged', 'data-writing': 'horizontal-tb', 'data-scroll': 'vertical' } },
  { 名: '竖排-连续', 设: { 'data-page': 'scroll', 'data-writing': 'vertical-rl', 'data-scroll': 'horizontal' } },
  { 名: '竖排-翻页', 设: { 'data-page': 'paged', 'data-writing': 'vertical-rl', 'data-scroll': 'vertical' } },
];

for (const { 名, 设 } of 模式们) {
  await 发('Page.navigate', { url: `${基}/` });
  await 等(1200);
  await 取(`localStorage.setItem('awuwa.reader', ${JSON.stringify(JSON.stringify(设))})`);
  await 发('Page.navigate', { url: `${基}${书}?device=desktop` });
  await 等(3200);

  // 走到末尾：翻页模式按方向键到底，连续模式把滚动条拉到底
  if (设['data-page'] === 'paged') {
    const 键 = 设['data-writing'] === 'vertical-rl' ? 'ArrowDown' : 'ArrowRight';
    for (let i = 0; i < 400; i++) {
      await 取(`document.dispatchEvent(new KeyboardEvent('keydown',{key:'${键}',bubbles:true}))`);
      await 等(12);
    }
  } else {
    /*
      连续滚动两种滚法（2026-10-29 实测）：
        · 横排连续 → 滚的是**文档本身**（document.scrollingElement）✓
        · 竖排连续 → 滚的是 `.正文区`，而且是 **RTL 滚动**：scrollLeft 是负数 ✗
                     写成正数会被夹到 0（之前一直"滚不动"就是这个）
      另外位置恢复会在首帧后把滚动条拉回去 ✗ → 多压两次并读回确认 ✓
    */
    const 到末尾 = 设['data-writing'] === 'vertical-rl'
      ? `(() => { const 区 = document.querySelector('.正文区'); 区.scrollLeft = -区.scrollWidth; return Math.round(区.scrollLeft); })()`
      : `(() => { window.scrollTo(0, document.scrollingElement.scrollHeight); return Math.round(window.scrollY); })()`;
    for (let i = 0; i < 3; i++) { await 取(到末尾); await 等(400); }
  }
  await 等(700);
  const 滚动 = await 取(`(() => { const 区 = document.querySelector('.正文区'); return { 区左: Math.round(区.scrollLeft), 文档上: Math.round(window.scrollY), 区宽: 区.scrollWidth, 区高: 区.scrollHeight }; })()`);
  console.log(`  ${名} 滚动状态: ${JSON.stringify(滚动)}`);

  const 信息 = await 取(`(() => {
    const 文 = document.querySelector('.正文');
    const 末 = document.querySelector('.文末');
    const 末后还有 = 末 && 末.nextElementSibling ? 末.nextElementSibling.tagName : null;
    const 分栏 = getComputedStyle(文).columnCount;
    return {
      文末存在: !!末,
      文末可见: 末 ? getComputedStyle(末).display !== 'none' && 末.getBoundingClientRect().width > 0 : false,
      文字: 末 ? 末.textContent.trim() : '',
      末后兄弟: 末后还有,
      行数: 分栏,
    };
  })()`);
  console.log(`  ${名}: ${JSON.stringify(信息)}`);

  const 图 = await 发('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(根, '.pkgcache', `文末-${名}.png`), Buffer.from(图.data, 'base64'));
}
console.log('  截图已存 .pkgcache/文末-*.png');
ws.close();
子.kill();
