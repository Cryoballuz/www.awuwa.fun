/*
  验收工具：检查翻页模式「总页数」是否与实际内容一致（末尾会不会多一张空页）。

  为什么要强设小数宽度：真实手机 innerWidth 就是小数（1080 / 2.625 = 411.428），
  而 CDP 的 Emulation.setDeviceMetricsOverride 不接受小数 → 直接改元素宽度再重排，
  等价于「页宽是小数」的真实情况。

  用法：
    node tools/测翻页页数.mjs                      # 手机版（?device=mobile）
    node tools/测翻页页数.mjs <url>                # 指定页面
  判定：总页 与 应页 相等即 ✓；多一页 = 末尾空页（用户 2026-10-27 报的问题）。
*/
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const 基址 = process.argv[2] || 'http://127.0.0.1:4399/read/裂洞/?device=desktop';
const 端口 = 9402;
const 配置 = mkdtempSync(join(tmpdir(), 'cdp-w-'));
const 进程 = spawn('chromium', ['--headless=new','--no-sandbox','--disable-gpu',`--remote-debugging-port=${端口}`,`--user-data-dir=${配置}`,'--window-size=900,900','about:blank'], { stdio: 'ignore' });
const 睡 = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; i < 60; i++) { try { const r = await fetch(`http://127.0.0.1:${端口}/json/version`); if (r.ok) break; } catch {} await 睡(200); }
const t = await (await fetch(`http://127.0.0.1:${端口}/json/new?about:blank`, { method: 'PUT' })).json();
const ws = new WebSocket(t.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let 序 = 0;
const 发 = (m, p = {}) => { const i = ++序; ws.send(JSON.stringify({ id: i, method: m, params: p })); return new Promise((好) => { const h = (e) => { const d = JSON.parse(e.data); if (d.id === i) { ws.removeEventListener('message', h); 好(d); } }; ws.addEventListener('message', h); }); };
const 取 = async (e) => { const r = await 发('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true }); return r.result?.result?.value; };

await 发('Runtime.enable');
await 发('Page.enable');
await 发('Page.navigate', { url: 'http://127.0.0.1:4399/' });
await 睡(900);
await 取(`localStorage.setItem('awuwa.reader', JSON.stringify({'data-page':'paged','data-writing':'horizontal','data-scroll':'vertical'}))`);
await 发('Page.navigate', { url: 基址 });
await 睡(2600);

console.log('  区宽      栏数  页宽       页步        scrollW    内容最右     总页  应页  判定');
const 宽度们 = [300.4, 320.75, 341.428, 360.75, 375.3, 390.5, 411.428, 428.571, 432.1];
for (const 宽 of 宽度们) {
  await 取(`(() => {
    const 区 = document.querySelector('.正文区');
    区.style.width = '${宽}px';
    window.__阅读器.重排();
  })()`);
  await 睡(420);
  const 原始 = await 取(`(() => {
    const 区 = document.querySelector('.正文区');
    const 文 = document.querySelector('.正文');
    const 文R = 文.getBoundingClientRect();
    let 最右 = 0;
    for (const el of 文.querySelectorAll('*')) { const r = el.getBoundingClientRect(); if (r.width) 最右 = Math.max(最右, r.right - 文R.left); }
    return JSON.stringify({
      区宽: 区.getBoundingClientRect().width,
      页宽: parseFloat(文.style.width),
      栏数: Number(文.style.columnCount || 0),
      缝: parseFloat(文.style.columnGap) || 0,
      内边距: parseFloat(getComputedStyle(区).paddingLeft),
      scrollW: 文.scrollWidth,
      内容最右: 最右,
      总页: window.__阅读器.总页()
    });
  })()`);
  const d = JSON.parse(原始);
  const 页步 = d.页宽 + (d.栏数 > 1 ? d.缝 : 0);
  const 应页 = Math.ceil((d.内容最右 - 2) / 页步);
  const 末尾余量 = d.内容最右 - (d.总页 - 1) * 页步;
  const 判定 = d.总页 > 应页 ? `⚠️ 多 ${d.总页 - 应页} 页` : d.总页 < 应页 ? `⚠️ 少 ${应页 - d.总页} 页` : '✓';
  console.log(`  ${String(宽).padEnd(9)} ${d.栏数}    ${d.页宽.toFixed(3).padEnd(10)} ${页步.toFixed(3).padEnd(10)} ${String(d.scrollW).padEnd(10)} ${d.内容最右.toFixed(1).padEnd(11)} ${String(d.总页).padEnd(5)} ${String(应页).padEnd(5)} ${判定}  (末页内容 ${末尾余量.toFixed(1)}px)`);
}
ws.close();
进程.kill();
