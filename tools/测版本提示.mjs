#!/usr/bin/env node
/**
 * 验收「新版本提示条」（2026-10-29）
 *
 * 流程：
 *   ① 起 CDP，打开一页，确认提示条**是藏着的**（本站版本 == 服务器版本 时不打扰）
 *   ② 把 dist/版本.json 改成 `20261029.99`（模拟"服务器已经更新了"）
 *   ③ 触发 visibilitychange（等价于用户从后台切回来）
 *   ④ 确认提示条出现、文字里有新旧两个版本号
 *   ⑤ 截图留证
 *
 * 用法：node tools/测版本提示.mjs [url]
 */
import { spawn } from 'node:child_process';
import { writeFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const 根 = join(dirname(fileURLToPath(import.meta.url)), '..');
const 版本文件 = join(根, 'site', 'dist', '版本.json');
const url = process.argv[2] || 'http://127.0.0.1:4405/read/%E8%A3%82%E6%B4%9E/?device=desktop';
const 端口 = 9699;

const 子 = spawn('chromium', ['--headless=new', '--no-sandbox', '--disable-gpu',
  `--remote-debugging-port=${端口}`, '--user-data-dir=/tmp/cdp-ver', '--window-size=1280,900', 'about:blank'], { stdio: 'ignore' });
const 等 = (ms) => new Promise((r) => setTimeout(r, ms));

for (let i = 0; i < 60; i++) {
  try { const r = await fetch(`http://127.0.0.1:${端口}/json/version`); if (r.ok) break; } catch {}
  await 等(200);
}
const 页 = await (await fetch(`http://127.0.0.1:${端口}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' })).json();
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
await 等(3500);

const 前 = await 取(`(() => { const 条 = document.querySelector('[data-version-bar]'); return { 存在: !!条, 隐藏: 条 ? 条.hidden : null, 本站: (document.querySelector('[data-version-old]') || {}).textContent || '' }; })()`);
console.log('  ① 初始:', JSON.stringify(前));

const 原 = readFileSync(版本文件, 'utf8');
writeFileSync(版本文件, JSON.stringify({ 版本: '20261029.99', 构建时间: '2026-10-29T23:59:59+08:00' }, null, 2) + '\n', 'utf8');

await 取(`document.dispatchEvent(new Event('visibilitychange'))`);
await 等(1500);

const 后 = await 取(`(() => { const 条 = document.querySelector('[data-version-bar]'); return { 隐藏: 条 ? 条.hidden : null, 文字: 条 ? 条.textContent.replace(/\\s+/g, ' ').trim() : '' }; })()`);
console.log('  ② 改号并切回前台后:', JSON.stringify(后));

const 图 = await 发('Page.captureScreenshot', { format: 'png' });
writeFileSync(join(根, '.pkgcache', '版本提示.png'), Buffer.from(图.data, 'base64'));
console.log('  ③ 已截图 .pkgcache/版本提示.png');

writeFileSync(版本文件, 原, 'utf8');
console.log('  ④ 版本.json 已还原');
ws.close();
子.kill();
