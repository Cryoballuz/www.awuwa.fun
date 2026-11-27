/*
  ══ Service Worker（PWA 用，2026-10-17）══════════════════════════════
  作用：Chrome / Edge 要求「有 SW 且有 fetch 处理器」才允许安装 PWA ✓
        （只做这一件事：让"添加到主屏幕"能变成真正的无地址栏应用 ✓）

  ⚠️ 故意**不做任何缓存** ✗ ——
     本站字体就有 5.8 MB ✓ 再加缓存策略会很难调试 ✗
     而且不做缓存时，用户每次打开都是最新内容 ✓ 不会看到旧页面 ✗
     （离线访问以后需要了再加 ✓）
*/
self.addEventListener('install', () => {
  // 立刻接管，不用等旧 SW 失效
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', () => {
  // 什么都不做 ✓ 请求照常走网络 ✓
  // （有 fetch 监听器是"可安装"的必要条件之一 ✓）
});
