/**
 * 全站搜索（阶段 3.10）
 * ============================================================================
 *
 * 用户 2026-10-15 定的形态：
 *   「全站搜索页我希望放在**「阅读」页面**，触发方式、界面都和阅读器里面一样，
 *    「搜」按钮的位置也一样，但是要注意的是：
 *     1. 搜索的内容既包括阅读页面内的**书名、简介**，也要包括**所有书籍内的文字**，
 *        点击浮窗内相应的元素就可以**跳转到相应位置**；
 *     2. **点搜索界面外只是收起界面**，注意**不要点到下面的书籍之类的，防止额外触发**。」
 *
 * 与 3.9「页内搜索」的关系：**两者独立**。
 *   · 页内搜索 = 当前这一篇，纯前端 TreeWalker，无索引
 *   · 全站搜索 = 跨文章，靠 **Pagefind** 在构建时生成的索引（见 package.json 的 postbuild）
 *   界面上两者**共用同一个组件**（`SearchUI.astro`）与同一份样式（`styles/搜索.css`）。
 *
 * ── 落点：为什么是「B 方案」──────────────────────────────────────────────
 * 用户看过取舍后选了 B：「有些小说一章可能很长……人在阅读页面搜索就应该知道这个后果。」
 * 也就是：**结果点击后要精确到关键词出现的那一处**，而不只是跳到那一章。
 *
 * 但 Pagefind 只给到**章节级**锚点，所以做法是**两段接力**：
 *   ① 这里：跳到 `文章网址?搜=<词>#<章节锚点>`
 *   ② 目标页（文章页）：读 `?搜=`，**再跑一次 3.9 的页内搜索**，
 *      跳到该章节**之内**的第一处命中 —— 这才真正落到"第几段"。
 * 代价就是用户认可的那句「在阅读页面搜索就应该知道这个后果」：会慢一点点。
 *
 * ── 与索引的配合 ────────────────────────────────────────────────────────
 * · 文章页标了 `data-pagefind-body` → 只索引正文，不索引导航/UI 这些噪声
 * · 阅读列表页标了 `data-pagefind-ignore` → 列表本身不进索引
 *   （但**书名与简介照样搜得到**，因为它们在**文章页**的 `<h1>` 与
 *    `<meta name="description">` 里，Pagefind 会一并索引 ✓）
 */

/** 一次最多渲染多少条结果 */
const 结果上限 = 40;

let 已启动 = false;

interface Pagefind子结果 {
  title: string;
  url: string;
  excerpt: string;
}
interface Pagefind数据 {
  url: string;
  excerpt: string;
  meta?: Record<string, string>;
  sub_results?: Pagefind子结果[];
}
interface Pagefind模块 {
  init: () => Promise<void>;
  search: (词: string) => Promise<{ results: { data: () => Promise<Pagefind数据> }[] }>;
}

/** 把 `?搜=` 插到锚点之前（Pagefind 给的 url 是"路径#锚点"这种形态） */
function 带查询串(url: string, 词: string): string {
  const 井 = url.indexOf('#');
  const 路径 = 井 >= 0 ? url.slice(0, 井) : url;
  const 锚点 = 井 >= 0 ? url.slice(井) : '';
  const 接 = 路径.includes('?') ? '&' : '?';
  return 路径 + 接 + '搜=' + encodeURIComponent(词) + 锚点;
}

export function 启动全站搜索(): void {
  if (已启动) return;
  已启动 = true;

  const 条 = document.querySelector<HTMLElement>('[data-search-bar]');
  const 输入 = document.querySelector<HTMLInputElement>('[data-search-input]');
  const 计数 = document.querySelector<HTMLElement>('[data-search-count]');
  const 浮窗 = document.querySelector<HTMLElement>('[data-search-results]');
  const 列表 = document.querySelector<HTMLElement>('[data-search-list]');
  const 拦截 = document.querySelector<HTMLElement>('[data-search-backdrop]');
  if (!条 || !输入 || !计数 || !浮窗 || !列表 || !拦截) return;

  let 索引: Pagefind模块 | null = null;
  let 防抖 = 0;
  let 上次词 = '';
  /** 当前选中的第几条（-1 = 还没选）。用户 2026-10-15 要求「加上上下键选择的功能」。 */
  let 当前 = -1;

  /** 懒加载 Pagefind（构建时生成的 /pagefind/pagefind.js） */
  async function 取索引(): Promise<Pagefind模块> {
    if (索引) return 索引;
    /*
      ⚠️⚠️ 为什么这里用 `new Function` 包一层，而不是直接 `import(地址)`
      —— 2026-10-15 连踩两次，把两次的坑都记下来：

      ① 写成**字面量** `import('/pagefind/pagefind.js')`
         → Vite 在 **dev** 下也去静态解析它 → 这个文件是 `pagefind --site dist`
           **构建之后**才生成的，dev 又不服务 `dist/` → 找不到 → **整个页面报错** ✗

      ② 改成**变量**再 import（并在前面加 vite 的 ignore 注释）
         → dev 下页面不崩了，但搜索**永远失败**。抓到的真实错误是：
           `Failed to fetch dynamically imported module: …/pagefind/pagefind.js?import`
         → **Vite 会给动态导入自动加 `?import`** ✗，
           而 `pagefind.js` 是 `public/` 里的**静态文件**，带 `?import` 就取不到 ✗
           （`@vite-ignore` 只压掉"变量导入"的警告，**挡不住这个改写** ✗）

      → 结论：**只要让这段路径不经过 Vite 的静态分析就行**。
        `new Function` 里的字符串 Vite 看不到 → 浏览器拿到的是干净的
        `/pagefind/pagefind.js` ✓ **dev 与 build 都正常** ✓
    */
    const 载入 = new Function('u', 'return import(u)') as (u: string) => Promise<Pagefind模块>;
    索引 = await 载入('/pagefind/pagefind.js');
    await 索引.init();
    return 索引;
  }

  async function 搜(词原文: string): Promise<void> {
    const 词 = 词原文.trim();
    上次词 = 词;
    if (词.length === 0) {
      列表.replaceChildren();
      浮窗.hidden = true;
      计数.textContent = '';
      return;
    }

    计数.textContent = '搜索中…';
    let 数据们: Pagefind数据[] = [];
    try {
      const p = await 取索引();
      const r = await p.search(词);
      数据们 = await Promise.all(r.results.slice(0, 结果上限).map((x) => x.data()));
    } catch (e) {
      列表.replaceChildren();
      浮窗.hidden = true;
      console.error('[全站搜索]', e);
      /*
        最常见的失败原因是**索引还没生成**（尤其 dev 下）：
        索引由 `pnpm build` 末尾的 pagefind 生成；dev 下要先用 `pnpm 索引` 把它放进 public/。
        这种情况给一句人话，别让访客看到一堆栈。
      */
      计数.textContent = '索引还没生成';
      return;
    }
    // 输入框里的词已经变了 → 这轮结果作废（避免慢请求覆盖新结果）
    if (词 !== 上次词) return;

    渲染(词, 数据们);
  }

  function 渲染(词: string, 数据们: Pagefind数据[]): void {
    const 项们: HTMLLIElement[] = [];

    for (const d of 数据们) {
      const 书名 = d.meta?.title ?? '';
      const 子们 = (d.sub_results ?? []).filter((s) => s.url);
      // 有章节锚点 → 每个章节一条（便于一眼看出"命中在哪一章"）
      // 没有（页面里没有标题）→ 整页一条
      const 条目 = 子们.length > 0 ? 子们 : [{ title: '', url: d.url, excerpt: d.excerpt }];

      for (const 子 of 条目) {
        const li = document.createElement('li');
        li.className = '结果行';

        const 钮 = document.createElement('button');
        钮.type = 'button';
        钮.className = '结果项';
        // 交给 CSS 排版：书名 / 章节名 / 摘录三段
        钮.innerHTML =
          '<span class="结果书名"></span>' +
          '<span class="结果章节"></span>' +
          '<span class="结果摘录"></span>';
        (钮.querySelector('.结果书名') as HTMLElement).textContent = 书名;
        (钮.querySelector('.结果章节') as HTMLElement).textContent = 子.title ?? '';
        // Pagefind 的摘要自带 `<mark>` 高亮 → 用 innerHTML（内容是索引里生成的，不是用户输入）
        (钮.querySelector('.结果摘录') as HTMLElement).innerHTML = 子.excerpt ?? '';

        钮.addEventListener('click', () => {
          /*
            用户 2026-10-17：「点击搜索到的条目就**立刻跳转，同时关闭搜索界面**」✓
            先关 ✓ 再跳 ✓ —— 关掉之后就不会出现"跳过去了但搜索框还挂着"的错觉 ✗
          */
          关闭();
          // 落点 = 文章 + 章节锚点 + `?搜=`，由目标页接力定位到具体那处
          window.location.href = 带查询串(子.url, 词);
        });

        li.appendChild(钮);
        项们.push(li);
        if (项们.length >= 结果上限) break;
      }
      if (项们.length >= 结果上限) break;
    }

    列表.replaceChildren(...项们);
    浮窗.hidden = 项们.length === 0;
    拦截.hidden = false;
    当前 = 项们.length > 0 ? 0 : -1;
    刷新当前();
  }

  /** 取当前所有的结果按钮 */
  function 取项们(): HTMLElement[] {
    return Array.from(列表.querySelectorAll<HTMLElement>('.结果项'));
  }

  /** 同步"当前选中"的高亮、滚动与计数 */
  function 刷新当前(): void {
    const 项们 = 取项们();
    if (项们.length === 0) {
      计数.textContent = 输入.value.trim() ? '没有找到' : '';
      return;
    }
    if (当前 < 0) 当前 = 0;
    if (当前 >= 项们.length) 当前 = 项们.length - 1;
    项们.forEach((x, i) => x.toggleAttribute('data-当前', i === 当前));
    // `nearest` = 只在看不见时才滚，不做无谓跳动
    项们[当前].scrollIntoView({ block: 'nearest' });
    // 与阅读器的计数写法保持一致（用户要求两处界面一样）
    计数.textContent = `第 ${当前 + 1} / 共 ${项们.length}`;
  }

  /** 上下移动选择（↑ = -1，↓ = +1），到头回卷 */
  function 移动(方向: number): void {
    const 项们 = 取项们();
    if (项们.length === 0) return;
    当前 = (当前 + 方向 + 项们.length) % 项们.length;
    刷新当前();
  }

  /** 打开当前选中的那一条（点它 = 走它自己的跳转逻辑） */
  function 打开当前(): void {
    const 项们 = 取项们();
    if (项们.length === 0 || 当前 < 0) return;
    项们[当前].click();
  }

  // ── 交互 ────────────────────────────────────────────────────────

  输入.addEventListener('input', () => {
    window.clearTimeout(防抖);
    防抖 = window.setTimeout(() => void 搜(输入.value), 200);
  });

  输入.addEventListener('keydown', (e) => {
    // ⚠️ 单行输入框里 ↑↓ 本来没什么用，正好拿来"上下选择"（用户要求）
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      移动(1);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      移动(-1);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      // 已经有结果 → 打开当前那条；还没有 → 立刻搜一次
      if (取项们().length > 0) 打开当前();
      else {
        window.clearTimeout(防抖);
        void 搜(输入.value);
      }
    }
    e.stopPropagation();
  });

  function 打开(): void {
    条.hidden = false;
    拦截.hidden = false;
    输入.focus();
    输入.select();
    if (输入.value.trim()) void 搜(输入.value);
    同步圆钮();
  }

  function 关闭(): void {
    条.hidden = true;
    拦截.hidden = true;
    浮窗.hidden = true;
    列表.replaceChildren();
    计数.textContent = '';
    当前 = -1;
    同步圆钮();
  }

  function 切换(): void {
    if (条.hidden) 打开();
    else 关闭();
  }

  function 同步圆钮(): void {
    document
      .querySelector('[data-reader-toggle="search"]')
      ?.setAttribute('aria-expanded', String(!条.hidden));
  }

  // 有两个关闭按钮（搜索条上一个 ✓ 结果浮层右上角一个 ✓）→ 都要绑 ✓
  document.querySelectorAll('[data-search-close]').forEach((b) => {
    b.addEventListener('click', 关闭);
  });
  document.querySelector('[data-search-prev]')?.addEventListener('click', () => 移动(-1));
  document.querySelector('[data-search-next]')?.addEventListener('click', () => 移动(1));

  // Ctrl+G / Shift+Ctrl+G = 下一个 / 上一个（与阅读器、GNOME 官方标准一致）
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    if (e.key !== 'g' && e.key !== 'G') return;
    if (条.hidden) return;
    e.preventDefault();
    移动(e.shiftKey ? -1 : 1);
  });

  /*
    ── 点界面外收起（用户要求 2）──────────────────────────────────
    ⚠️ 这里**只负责"收起"**；"不要点穿到底下的书籍卡片"是靠那层
       **隐形拦截层**（`.搜索拦截层`）做到的 —— 它铺在页面内容之上，
       把这一下点击**吃掉**，所以事件根本到不了卡片。
       光靠下面这个监听是拦不住跳转的（点击会先命中卡片）。
  */
  拦截.addEventListener('click', () => 关闭());

  // Esc 也能关（与阅读器一致）
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !条.hidden) 关闭();
  });

  (window as unknown as Record<string, unknown>).__全站搜索 = { 打开, 关闭, 切换 };
}
