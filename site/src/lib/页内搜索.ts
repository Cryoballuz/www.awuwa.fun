/**
 * 页内搜索（阶段 3.9）
 * ============================================================================
 *
 * 用户 2026-10-15 定的形态（原文）：
 *   「按下"/"或者搜索键，呼出底部的搜索框，输入搜索后，画面中央的浮窗列出可以点的段落列表，
 *    二者互不干扰。而按下 Ctrl+F，则只呼出系统自带的搜索。」
 *
 * 于是有**两个同时存在、互不干扰的区域**：
 *   ① 底部搜索框：输入、「第 N / 共 M」、上一个 / 下一个
 *   ② 中央结果浮窗：列出**可点击的匹配段落**，点击跳到文中位置
 * 「互不干扰」= 两者同时可用，不是二选一；各自的点击/按键不串到对方。
 *
 * ⚠️ 与旧形态的区别：**「搜」不再是全屏模态**（3.1 那版是全屏模态 + 遮罩），
 *    改成这个「底部框 + 中央浮窗」组合。遮罩去掉了 —— 阅读区仍然可见、可读。
 *
 * ⚠️ 与 3.10「全站搜索页」的关系：**两者独立**。
 *    本模块只搜**当前这一篇**（纯前端、无需索引）；跨文章查找由 3.10 的搜索页负责。
 *
 * 实现要点：
 *   · 用 `TreeWalker` 遍历正文的文本节点，命中处包一层 `<mark data-搜索>`
 *   · 关掉搜索时把 `<mark>` 拆回纯文本（`normalize()` 合并相邻文本节点）
 *   · 匹配数**封顶 500**：本书 9 万字，搜一个常用字可能有上千处，
 *     全包一遍会卡；封顶后仍然是"够用且不卡"的取舍
 *   · 结果列表**按段落归组**（不是每一处匹配一行），封顶 200 段
 *
 * 导出的 `启动页内搜索()` 只做一次初始化，重复调用无副作用。
 */

/** 匹配封顶（正文里最多包这么多处） */
const 匹配上限 = 500;
/** 结果列表封顶（最多列这么多段） */
const 结果上限 = 200;
/** 输入防抖 */
const 防抖毫秒 = 160;

let 已启动 = false;

export function 启动页内搜索(): void {
  if (已启动) return;
  已启动 = true;

  const 正文 = document.querySelector<HTMLElement>('.正文');
  const 条 = document.querySelector<HTMLElement>('[data-search-bar]');
  const 输入 = document.querySelector<HTMLInputElement>('[data-search-input]');
  const 计数 = document.querySelector<HTMLElement>('[data-search-count]');
  const 浮窗 = document.querySelector<HTMLElement>('[data-search-results]');
  const 列表 = document.querySelector<HTMLElement>('[data-search-list]');

  if (!正文 || !条 || !输入 || !计数 || !浮窗 || !列表) return;

  let 匹配们: HTMLElement[] = [];
  let 当前 = -1;
  let 防抖计时 = 0;

  // ── 高亮的收与放 ────────────────────────────────────────────────

  /** 清掉上一次的高亮：把 `<mark>` 拆回纯文本，并合并相邻文本节点 */
  function 清高亮(): void {
    const 旧 = Array.from(正文!.querySelectorAll<HTMLElement>('mark[data-搜索]'));
    if (旧.length === 0) return;
    const 父们 = new Set<Node>();
    for (const m of 旧) {
      const 父 = m.parentNode;
      if (!父) continue;
      父.replaceChild(document.createTextNode(m.textContent ?? ''), m);
      父们.add(父);
    }
    // 合并被拆碎的文本节点，否则反复搜索会让 DOM 越来越碎
    for (const 父 of 父们) {
      if (父 instanceof Element) 父.normalize();
    }
  }

  /** 收集"值得搜"的文本节点（跳过脚本/样式/公式/已高亮处） */
  function 收集文本节点(): Text[] {
    const 出: Text[] = [];
    const 走 = document.createTreeWalker(正文!, NodeFilter.SHOW_TEXT, {
      acceptNode(节点) {
        const 父 = (节点 as Text).parentElement;
        if (!父) return NodeFilter.FILTER_REJECT;
        if (父.closest('script, style, mark, .katex, .katex-display')) return NodeFilter.FILTER_REJECT;
        const 文 = 节点.nodeValue;
        if (!文 || 文.trim().length === 0) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    let 节 = 走.nextNode();
    while (节) {
      出.push(节 as Text);
      节 = 走.nextNode();
    }
    return 出;
  }

  // ── 搜索本体 ────────────────────────────────────────────────────

  function 搜(关键词: string): void {
    清高亮();
    匹配们 = [];
    当前 = -1;

    const 词 = 关键词.trim();
    if (词.length === 0) {
      列表.replaceChildren();
      浮窗.hidden = true;
      计数.textContent = '';
      return;
    }

    const 小写词 = 词.toLocaleLowerCase();

    for (const 节点 of 收集文本节点()) {
      if (匹配们.length >= 匹配上限) break;
      const 文 = 节点.nodeValue ?? '';
      const 小写文 = 文.toLocaleLowerCase();
      let 位 = 小写文.indexOf(小写词);
      if (位 < 0) continue;

      const 片 = document.createDocumentFragment();
      let 游标 = 0;
      while (位 >= 0) {
        if (位 > 游标) 片.appendChild(document.createTextNode(文.slice(游标, 位)));
        const m = document.createElement('mark');
        m.setAttribute('data-搜索', '');
        m.textContent = 文.slice(位, 位 + 词.length);
        片.appendChild(m);
        匹配们.push(m);
        游标 = 位 + 词.length;
        if (匹配们.length >= 匹配上限) break;
        位 = 小写文.indexOf(小写词, 游标);
      }
      if (游标 < 文.length) 片.appendChild(document.createTextNode(文.slice(游标)));
      节点.parentNode?.replaceChild(片, 节点);
    }

    渲染结果(词);
    if (匹配们.length > 0) 跳到(0);
    else 更新计数();
  }

  // ── 结果列表（按段落归组）──────────────────────────────────────

  function 渲染结果(词: string): void {
    if (匹配们.length === 0) {
      列表.replaceChildren();
      浮窗.hidden = true;
      return;
    }

    // 按"所在段落"归组 —— 用户要的是**段落列表**，不是每一处匹配一行
    const 组 = new Map<HTMLElement, HTMLElement[]>();
    for (const m of 匹配们) {
      const 段 =
        m.closest<HTMLElement>('p, li, blockquote, h1, h2, h3, h4, h5, h6, td, th, dt, dd, pre') ??
        m.parentElement;
      if (!段) continue;
      const 桶 = 组.get(段);
      if (桶) 桶.push(m);
      else 组.set(段, [m]);
    }

    const 项们: HTMLLIElement[] = [];
    for (const [段, 处们] of 组) {
      if (项们.length >= 结果上限) break;
      const 首 = 处们[0];
      const li = document.createElement('li');
      li.className = '结果行';

      const 钮 = document.createElement('button');
      钮.type = 'button';
      钮.className = '结果项';

      // 摘要：段落文字，围绕**第一处匹配**截一段
      const 全 = (段.textContent ?? '').replace(/\s+/g, ' ').trim();
      const 命中词 = 首.textContent ?? 词;
      const 命中位置 = 全.indexOf(命中词);
      const 起 = Math.max(0, 命中位置 - 20);
      const 摘 = (起 > 0 ? '…' : '') + 全.slice(起, 起 + 88) + (全.length > 起 + 88 ? '…' : '');
      钮.textContent = 摘;
      钮.title = 摘;

      const 序号 = 匹配们.indexOf(首);
      // 记下这一条覆盖的**匹配序号区间**，好让"当前那一条"跟着上下移动一起走
      钮.dataset.起 = String(序号);
      钮.dataset.止 = String(序号 + 处们.length - 1);
      钮.addEventListener('click', () => {
        /*
          用户 2026-10-17：「点击搜索到的条目就**立刻跳转，同时关闭搜索界面**」✓
          先跳 ✓ 再关 ✓（关掉之后用户立刻看到正文，不会被浮层挡着 ✓）
        */
        跳到(序号);
        关闭();
      });

      li.appendChild(钮);
      项们.push(li);
    }

    列表.replaceChildren(...项们);
    浮窗.hidden = false;
  }

  // ── 跳转与计数 ──────────────────────────────────────────────────

  function 跳到(i: number): void {
    if (i < 0 || i >= 匹配们.length) return;
    if (当前 >= 0 && 匹配们[当前]) 匹配们[当前].removeAttribute('data-当前');
    当前 = i;
    const m = 匹配们[i];
    m.setAttribute('data-当前', '');
    // 不用 smooth：跳转要可靠（平滑滚动依赖产帧）
    m.scrollIntoView({ block: 'center', inline: 'center' });
    更新计数();
    刷新列表当前();
  }

  /**
   * 让**结果列表**里"当前那一条"跟着亮起来（用户 2026-10-15 要求内外统一）。
   * 列表是**按段落归组**的，而 ↑↓ 走的是**每一处匹配** ——
   * 所以这里用"匹配序号落在哪一条的区间里"来定位 ✓
   */
  function 刷新列表当前(): void {
    const 项们 = Array.from(列表.querySelectorAll<HTMLElement>('.结果项'));
    项们.forEach((x) => x.removeAttribute('data-当前'));
    if (当前 < 0) return;
    const 命中 = 项们.find((x) => {
      const 起 = Number(x.dataset.起 ?? -1);
      const 止 = Number(x.dataset.止 ?? -1);
      return 起 >= 0 && 当前 >= 起 && 当前 <= 止;
    });
    if (!命中) return;
    命中.setAttribute('data-当前', '');
    // `nearest` = 只在看不见时才滚，不做无谓跳动
    命中.scrollIntoView({ block: 'nearest' });
  }

  function 更新计数(): void {
    if (匹配们.length === 0) {
      计数.textContent = 输入.value.trim() ? '无匹配' : '';
      return;
    }
    const 号 = 当前 >= 0 ? 当前 + 1 : 1;
    const 封顶注 = 匹配们.length >= 匹配上限 ? '+' : '';
    // ① 底部框显示「第 N / 共 M」—— 归底部框所有，与中央浮窗互不干扰
    计数.textContent = `第 ${号} / 共 ${匹配们.length}${封顶注}`;
  }

  // ── 交互 ────────────────────────────────────────────────────────

  输入.addEventListener('input', () => {
    window.clearTimeout(防抖计时);
    防抖计时 = window.setTimeout(() => 搜(输入.value), 防抖毫秒);
  });

  // 回车 = 下一个匹配（与浏览器查找一致的习惯）
  输入.addEventListener('keydown', (e) => {
    /*
      ↑↓ = 上一个 / 下一个命中（用户 2026-10-15 要求「内外统一」：
      全站搜索那边支持 ↑↓ 选择，阅读器这边也要有）。
      单行输入框里 ↑↓ 本来没什么用，正好拿来移动 ✓
    */
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      下一个(1);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      下一个(-1);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      下一个(e.shiftKey ? -1 : 1);
    }
    // ⚠️ 这里**不处理 Esc**：Esc 归 ReaderUI 的全局处理，避免两处抢同一个键
    e.stopPropagation();
  });

  function 下一个(方向: number): void {
    if (匹配们.length === 0) return;
    跳到((当前 + 方向 + 匹配们.length) % 匹配们.length);
  }

  document.querySelector('[data-search-prev]')?.addEventListener('click', () => 下一个(-1));
  document.querySelector('[data-search-next]')?.addEventListener('click', () => 下一个(1));

  /*
    ⚠️ 有两个关闭按钮 ✓（搜索条上一个 + 结果浮层右上角一个 ✓）
    （用户 2026-10-17：「现在搜索页面没有关闭按钮」→ 我在 SearchUI 里补了一个 ✓
      但它必须在**每个**搜索模块里都绑定 ✓ 页内与全站是两套代码 ✗ 容易漏 ✓）
  */
  document.querySelectorAll('[data-search-close]').forEach((b) => {
    b.addEventListener('click', () => 关闭());
  });

  // Ctrl+G / Shift+Ctrl+G = 下一个 / 上一个（GNOME 官方标准，与 Firefox 一致）
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
    if (e.key !== 'g' && e.key !== 'G') return;
    if (条.hidden) return;
    e.preventDefault();
    下一个(e.shiftKey ? -1 : 1);
  });

  // ── 开与关 ──────────────────────────────────────────────────────

  /** 「搜」圆钮：用来同步 aria-expanded（它是开关，读屏软件靠这个属性） */
  function 同步圆钮(): void {
    document
      .querySelector('[data-reader-toggle="search"]')
      ?.setAttribute('aria-expanded', String(!条.hidden));
  }

  /** 开关：开着就收起，藏着就打开（与其它圆钮的 toggle 语义一致） */
  function 切换(): void {
    if (条.hidden) 打开();
    else 关闭();
  }

  function 打开(): void {
    // 通知阅读器：窗口化翻页需要临时恢复全文，才能搜索整本书（而非只搜当前窗口）
    window.dispatchEvent(new CustomEvent('页内搜索-将开'));
    条.hidden = false;
    输入.focus();
    输入.select();
    // 重新打开时，如果输入框里还留着上次的词，直接复用结果
    if (输入.value.trim() && 匹配们.length === 0) 搜(输入.value);
    else if (匹配们.length > 0) 浮窗.hidden = false;
    同步圆钮();
  }

  function 关闭(): void {
    清高亮();
    匹配们 = [];
    当前 = -1;
    列表.replaceChildren();
    浮窗.hidden = true;
    条.hidden = true;
    计数.textContent = '';
    同步圆钮();
    window.dispatchEvent(new CustomEvent('页内搜索-关'));
  }

  function 是开着的(): boolean {
    return !条.hidden;
  }

  /*
    ── 点空白处收起（用户 2026-10-15 追加要求）────────────────────
    「希望我们这个搜索界面可以点击其他空白处（阅读区）直接收起。」
    → 点在**搜索的两个区域之外**就收起。

    ⚠️ 三种"不算空白处"必须排除，否则会误关：
      ① 底部搜索框内（输入框、↑↓、×）
      ② 中央结果浮窗内（点结果是要跳转的，不能顺手关掉）
      ③ 「搜」圆钮本身 —— 它是**开关**，由上面的点击处理负责 toggle
    ⚠️ 也不用担心"打开它的那一次点击会立刻把它关掉"：
       脚本是**懒加载**的，第一次打开时这个监听还没挂上；
       之后每次都先判 `条.hidden`，而点「搜」时它要么还藏着、要么走 ③ 排除掉。
  */
  document.addEventListener('click', (e) => {
    if (条.hidden) return;
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (t.closest('[data-search-bar], [data-search-results]')) return;
    if (t.closest('[data-reader-toggle="search"]')) return;
    关闭();
  });

  /**
   * 供**全站搜索接力**用（阶段 3.10 的 B 方案第二段）：
   * 从 `?搜=<词>#<章节锚点>` 跳过来时，打开页内搜索、带入这个词，
   * 并**跳到锚点之后的第一处命中** —— 不然会倒回上一章，落点就错了 ✗
   */
  function 带入(词: string, 起始?: Element | null): void {
    打开();
    输入.value = 词;
    搜(词);
    if (起始) {
      // 用文档顺序比较，而不是屏幕坐标 —— 四种阅读形态下坐标的含义都不一样
      const 序 = 匹配们.findIndex(
        (m) => (起始.compareDocumentPosition(m) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
      );
      if (序 > 0) 跳到(序);
    }
  }

  // 供 ReaderUI 调用
  (window as unknown as Record<string, unknown>).__页内搜索 = { 打开, 关闭, 切换, 带入, 是开着的 };
}
