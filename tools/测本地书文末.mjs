#!/usr/bin/env node
/**
 * 验收「本地书末尾也有回到阅读列表」（2026-10-29）
 *
 * 做法：在当前源的 IndexedDB 里塞一本三章的小书 → 打开 /read/local/?id=…
 * 检查：① `.文末` 存在且在最后 ② 末尾没有悬空的 <hr> ③ 截图
 *
 * 用法：node tools/测本地书文末.mjs [baseUrl]
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const 根 = join(dirname(fileURLToPath(import.meta.url)), '..');
const 基 = process.argv[2] || 'http://127.0.0.1:4407';
const 端口 = 9715;

const 子 = spawn('chromium', ['--headless=new', '--no-sandbox', '--disable-gpu',
  `--remote-debugging-port=${端口}`, '--user-data-dir=/tmp/cdp-local-end', '--window-size=1280,900', 'about:blank'], { stdio: 'ignore' });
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

// ① 先到同源页面，把书塞进 IndexedDB
await 发('Page.navigate', { url: `${基}/` });
await 等(1500);
const 塞 = await 取(`(async () => {
  const 开 = () => new Promise((res, rej) => { const r = indexedDB.open('awuwa-books', 1); r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('books')) r.result.createObjectStore('books', { keyPath: 'id' }); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const 库 = await 开();
  const 书 = {
    id: 'test-文末', 书名: '文末测试', 作者: '自己', 简介: '测试本地书末页', 来源: 'md',
    章节: [
      { 标题: '第一章', html: '<p>第一章正文，随便写一点，好让排版有东西可排。</p>' },
      { 标题: '第二章', html: '<p>第二章正文，同样随便写一点内容。</p>' },
      { 标题: '第三章', html: '<p>第三章正文，最后一句在这里结束。</p><hr>' },
    ],
    封面: null, 大小: 100, 时间: Date.now(), 原文: '# 第一章\\n\\n第一章正文。',
  };
  await new Promise((res, rej) => { const 交 = 库.transaction('books', 'readwrite'); 交.objectStore('books').put(书); 交.oncomplete = () => res(); 交.onerror = () => rej(交.error); });
  库.close();
  return '已塞入';
})()`);
console.log('  ①', 塞);

// ② 打开本地书页
await 发('Page.navigate', { url: `${基}/read/local/?id=${encodeURIComponent('test-文末')}` });
await 等(4000);

const 状态 = await 取(`(() => {
  const 正文 = document.querySelector('.正文');
  const 末 = 正文 ? 正文.querySelector('.文末') : null;
  const 最后子 = 正文 ? 正文.lastElementChild : null;
  const 前一个 = 末 ? 末.previousElementSibling : null;
  return {
    正文有内容: 正文 ? 正文.textContent.trim().length : 0,
    文末存在: !!末,
    文末是最后一个: 最后子 === 末,
    文末前是: 前一个 ? 前一个.tagName : null,
    文字: 末 ? 末.textContent.trim() : '',
    页数: (window.__阅读器 && window.__阅读器.总页) ? window.__阅读器.总页() : null,
  };
})()`);
console.log('  ② 本地书页:', JSON.stringify(状态));

const 图 = await 发('Page.captureScreenshot', { format: 'png' });
writeFileSync(join(根, '.pkgcache', '文末-本地书.png'), Buffer.from(图.data, 'base64'));
console.log('  ③ 已截图 .pkgcache/文末-本地书.png');

// ④ 滚到末尾再截一张
await 取(`(() => { window.scrollTo(0, document.scrollingElement.scrollHeight); return Math.round(window.scrollY); })()`);
await 等(600);
const 图2 = await 发('Page.captureScreenshot', { format: 'png' });
writeFileSync(join(根, '.pkgcache', '文末-本地书-末尾.png'), Buffer.from(图2.data, 'base64'));
console.log('  ④ 已截图 .pkgcache/文末-本地书-末尾.png');

ws.close();
子.kill();
