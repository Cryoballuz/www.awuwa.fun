/*
  临时调试工具：用 CDP 打开一个页面，反复取值直到满足条件或超时。
  用途：需要**真实等待**的验证（IndexedDB、DecompressionStream 等）
         —— headless 的 --virtual-time-budget 不会推进这类异步任务 ✗

  用法：node tools/打开页面取值.mjs <url> <取值的 JS 表达式> [超时秒]
*/
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const 地址 = process.argv[2];
const 表达式 = process.argv[3] || 'document.title';
const 超时 = Number(process.argv[4] || 40) * 1000;
if (!地址) {
  console.error('用法：node tools/打开页面取值.mjs <url> <表达式> [超时秒]');
  process.exit(1);
}

const 端口 = 9333;
const 配置 = mkdtempSync(join(tmpdir(), 'cdp-'));
const 进程 = spawn(
  'chromium',
  [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    `--remote-debugging-port=${端口}`,
    `--user-data-dir=${配置}`,
    '--window-size=1200,900',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

const 睡 = (ms) => new Promise((r) => setTimeout(r, ms));

async function 等端口() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${端口}/json/version`);
      if (r.ok) return;
    } catch {
      /* 还没起来 */
    }
    await 睡(200);
  }
  throw new Error('CDP 端口没起来');
}

async function 开标签页(地址) {
  const r = await fetch(`http://127.0.0.1:${端口}/json/new?${encodeURIComponent(地址)}`, { method: 'PUT' });
  if (!r.ok) throw new Error('开标签页失败 ' + r.status);
  return r.json();
}

function 连(ws地址) {
  return new Promise((成, 败) => {
    const ws = new WebSocket(ws地址);
    ws.onopen = () => 成(ws);
    ws.onerror = () => 败(new Error('WS 连接失败'));
  });
}

let 序号 = 0;
function 发(ws, 方法, 参数 = {}) {
  const id = ++序号;
  ws.send(JSON.stringify({ id, method: 方法, params: 参数 }));
  return new Promise((成) => {
    const 处理 = (e) => {
      const m = JSON.parse(e.data);
      if (m.id === id) {
        ws.removeEventListener('message', 处理);
        成(m.result);
      }
    };
    ws.addEventListener('message', 处理);
  });
}

try {
  await 等端口();
  const 标签 = await 开标签页(地址);
  const ws = await 连(标签.webSocketDebuggerUrl);
  await 发(ws, 'Runtime.enable');

  const 开始 = Date.now();
  let 上次 = '';
  while (Date.now() - 开始 < 超时) {
    const 结果 = await 发(ws, 'Runtime.evaluate', {
      expression: 表达式,
      returnByValue: true,
      awaitPromise: false,
    });
    const 值 = 结果?.result?.value;
    if (值 !== undefined && 值 !== null && String(值) !== 上次) {
      上次 = String(值);
      if (/^(L\||ERR|OK|DONE)/.test(上次)) {
        console.log(上次);
        break;
      }
    }
    await 睡(400);
  }
  if (!上次) console.log('(超时，没取到值)');
  ws.close();
} catch (e) {
  console.error('  出错:', e.message);
} finally {
  进程.kill();
}
