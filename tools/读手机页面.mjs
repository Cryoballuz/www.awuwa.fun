/**
 * 直接读手机上的真实页面（2026-10-27，adb + Chrome devtools）
 * 前提：adb forward tcp:9222 localabstract:chrome_devtools_remote
 * 只读，不改动页面。
 */
const 端口 = process.env.CDP || '9222';
const 列表 = await (await fetch(`http://127.0.0.1:${端口}/json/list`)).json();
const 页 = 列表.find((t) => t.type === 'page');
if (!页) { console.error('  没有找到页面'); process.exit(1); }
const ws = new WebSocket(页.webSocketDebuggerUrl);
await new Promise((r) => (ws.onopen = r));
let id = 0;
const 发 = (m, p = {}) => {
  const i = ++id;
  ws.send(JSON.stringify({ id: i, method: m, params: p }));
  return new Promise((res) => { const h = (e) => { const d = JSON.parse(e.data); if (d.id === i) { ws.removeEventListener('message', h); res(d.result); } }; ws.addEventListener('message', h); });
};
await 发('Runtime.enable');
const 取值 = async (e) => {
  const r = await 发('Runtime.evaluate', { expression: e, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) return 'ERR:' + (r.exceptionDetails.exception?.description || '').split('\n')[0];
  return r.result.value;
};
console.log('  URL:', 页.url);
console.log('  ── 视口 ──');
console.log('   ', JSON.stringify(await 取值(`({ 内宽: innerWidth, 内高: innerHeight, dpr: devicePixelRatio, 屏宽: screen.width, 屏高: screen.height, 可视高: (visualViewport||{}).height })`)));
console.log('  ── 阅读设置 ──');
console.log('   ', JSON.stringify(await 取值(`(() => {
  const s = JSON.parse(localStorage.getItem('awuwa.reader') || '{}');
  const r = getComputedStyle(document.documentElement);
  return {
    存档: s,
    字号: r.getPropertyValue('--reader-size').trim(),
    行高: r.getPropertyValue('--reader-leading').trim(),
    段距: r.getPropertyValue('--reader-para-gap').trim(),
    字距: r.getPropertyValue('--reader-tracking').trim(),
    缩进: r.getPropertyValue('--reader-indent').trim(),
    对齐: r.getPropertyValue('--reader-align').trim(),
  };
})()`)));
console.log('  ── 阅读器状态 ──');
console.log('   ', JSON.stringify(await 取值(`(() => {
  const 文 = document.querySelector('.正文');
  const 区 = document.querySelector('.正文区');
  const 夹 = document.querySelector('.页面夹');
  if (!文 || !区) return { 没有正文: true };
  const 算 = getComputedStyle(区);
  return {
    总页: window.__阅读器 ? window.__阅读器.总页() : '无',
    胶囊: ((document.querySelector('[data-chapter-pill]') || {}).textContent || '').trim(),
    栏宽: 文.style.width,
    内容宽: 文.scrollWidth,
    区高: 区.clientHeight,
    内高: 区.clientHeight - (parseFloat(算.paddingTop) || 0) - (parseFloat(算.paddingBottom) || 0),
    上内边: 算.paddingTop,
    下内边: 算.paddingBottom,
    位移: 文.style.transform,
    html属性: [...document.documentElement.attributes].filter((a) => a.name.startsWith('data-')).map((a) => a.name + '=' + a.value).join(' '),
  };
})()`)));
ws.close();
