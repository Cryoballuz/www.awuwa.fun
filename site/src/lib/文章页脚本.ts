/*
  ── 文章页脚本（阶段 E，2026-10-22）─────────────────────────────
  从 `[...slug].astro` 抽出来的公共部分，供两个页面共用：
    · 文章页（服务端渲染的正文）
    · 本地阅读页（浏览器注入的正文）
  职责：
    · 竖排下的公式图标与浮窗
    · 横向滚动的滚轮映射（含 deltaMode 规整、缓动、进度条联动）
    · 布局分栏的重算时机

  ⚠️ 两边**必须共用同一份**：横向滚动的逻辑相当绕，
     复制一份早晚会走样（本次就是本地页缺了它才"没法横向滚动"）
*/
import { 收尾文末 } from './文末';

export function 初始化文章页(): void {
  /*
    ── 文末收尾（2026-10-29）────────────────────────────────
    用户要求：所有阅读模式的末尾都要有「回到阅读列表」，
    不能让一条章节分隔线孤零零悬在最后 ✗
    ⚠️ 必须在量尺寸之前做 ✗ —— 剥掉末尾的 <hr> 会改变正文高度/宽度 ✓
  */
  收尾文末(document.querySelector<HTMLElement>('.正文'));

    /*
      ── 竖排下的公式：不渲染，只给图标，点开用浮窗看（阶段 3.6）──────────
      用户 2026-10-15 决定：「既然公式旋转不动，那么竖排就不渲染，
      只显示一个小图标告诉这里有公式，点开之后用浮窗查看。」

      ⚠️ 为什么不能靠旋转解决（三次都失败，别再试）：
        · `sideways-rl` → KaTeX 内部几何全按横排摆的，一换 writing-mode 就**散架**
        · `transform: rotate(90deg)` → 需要外层"槽"按**旋转后**尺寸占位，CSS 拿不到
        · 用 JS 量尺寸设槽 → 盒子在竖排流里被挤压，量到的值不稳定
      → 于是改为"不渲染 + 浮窗查看"，用**克隆**（KaTeX 的 DOM 是静态的，克隆即所得）。
    */
    const 公式浮窗 = document.querySelector<HTMLElement>('[data-formula-modal]');
    const 公式内容盒 = 公式浮窗?.querySelector<HTMLElement>('[data-formula-body]');
    const 公式们 = Array.from(document.querySelectorAll<HTMLElement>('.正文 .katex-display'));

    // 给每个**块级**公式加一个「ƒx 公式」图标（横排下由 CSS 隐藏）
    for (const 外 of 公式们) {
      if (外.querySelector('[data-formula-open]')) continue;
      const 钮 = document.createElement('button');
      钮.type = 'button';
      钮.className = '公式按钮';
      钮.setAttribute('data-formula-open', '');
      钮.setAttribute('aria-label', '查看公式');
      钮.textContent = 'ƒx 公式';
      外.appendChild(钮);
    }

    // **行内**公式同样处理（横排下由 CSS 隐藏；竖排下公式本体隐藏、只留小图标）
    const 行内公式们 = Array.from(document.querySelectorAll<HTMLElement>('.正文 .katex')).filter(
      (k) => !k.closest('.katex-display'),
    );
    for (const k of 行内公式们) {
      if (k.nextElementSibling?.hasAttribute('data-formula-open')) continue;
      const 钮 = document.createElement('button');
      钮.type = 'button';
      钮.className = '公式按钮 公式按钮--行内';
      钮.setAttribute('data-formula-open', '');
      钮.setAttribute('aria-label', '查看公式');
      钮.textContent = 'ƒx';
      k.insertAdjacentElement('afterend', 钮);
    }

    /** 从按钮找回它对应的公式元素（块级看祖先，行内看紧邻的前一个元素） */
    function 找公式(钮: Element): Element | null {
      const 块 = 钮.closest('.katex-display');
      if (块) return 块.querySelector('.katex');
      let 前 = 钮.previousElementSibling;
      while (前 && !前.classList.contains('katex')) 前 = 前.previousElementSibling;
      return 前;
    }

    function 关公式浮窗() {
      if (公式浮窗) 公式浮窗.hidden = true;
    }

    document.addEventListener('click', (e) => {
      const t = e.target;
      if (!(t instanceof Element)) return;

      const 开 = t.closest('[data-formula-open]');
      if (开 && 公式浮窗 && 公式内容盒) {
        const k = 找公式(开);
        if (k) {
          公式内容盒.replaceChildren(k.cloneNode(true));
          公式浮窗.hidden = false;
          公式浮窗.querySelector<HTMLElement>('[data-formula-close]')?.focus();
        }
        return;
      }

      // 点关闭按钮、或点浮窗背景（不是内容卡片）都关掉
      if (t.closest('[data-formula-close]') || t === 公式浮窗) 关公式浮窗();
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && 公式浮窗 && !公式浮窗.hidden) 关公式浮窗();
    });

    const 阅读区 = document.querySelector<HTMLElement>('.正文区');

    if (阅读区) {
      const 根 = document.documentElement;
      const 基础边距 = 32; // 与 CSS 里的 --paper-pad-x 一致

      /**
       * 让每一栏的宽度**精确等于**阅读区宽度。
       *
       * ⚠️⚠️ 为什么需要这段计算（踩过的坑，别再删）：
       *   `columns: <宽度>` 在 `column-count: auto` 时，浏览器会算"这个容器能放几栏"，
       *   然后**把栏拉伸填满容器**。例如视口 1400px、减掉边距剩 1336px、阅读区宽度 714px：
       *   只能放 1 栏 → 那一栏被拉伸成 **1336px**，用户设的 714px **完全没生效**。
       *   （更坑的是 `getComputedStyle().columnWidth` 仍然回报 714px —— 只看这个值会被骗，
       *     必须量**元素的真实 getBoundingClientRect().width**才能发现。）
       *
       * 解法：把容器的**内容宽度**调成正好 `N × 栏宽 + (N-1) × 栏间距`，
       *   多出来的余量平摊到左右内边距。这样浏览器算出的栏数恰好是 N、且每栏正好是栏宽。
       */
      function 布局分栏() {
        if (根.dataset.scroll !== 'horizontal') {
          阅读区.style.paddingLeft = '';
          阅读区.style.paddingRight = '';
          // 切回纵向：停掉横向滚动的动画与状态
          放弃动画();
          return;
        }
        const cs = getComputedStyle(阅读区);
        const 字号 = parseFloat(cs.fontSize) || 17;
        // `--reader-measure` 是 em 数（如 "42em"），乘字号得到像素栏宽
        const 栏宽em = parseFloat(getComputedStyle(根).getPropertyValue('--reader-measure')) || 42;
        const 栏宽 = 字号 * 栏宽em;
        const 栏间距 = 基础边距 * 2;

        // 用 border-box 宽度（不受 padding 影响），避免自己触发自己
        const 可用 = 阅读区.getBoundingClientRect().width;
        const 内容宽 = Math.max(0, 可用 - 基础边距 * 2);
        if (栏宽 <= 0) return;

        const 栏数 = Math.max(1, Math.floor((内容宽 + 栏间距) / (栏宽 + 栏间距)));
        const 用掉 = 栏数 * 栏宽 + (栏数 - 1) * 栏间距;
        const 余量 = Math.max(0, 内容宽 - 用掉);
        const 边距 = 基础边距 + 余量 / 2;
        阅读区.style.paddingLeft = 边距 + 'px';
        阅读区.style.paddingRight = 边距 + 'px';
      }

      // ① 纵向滚轮 → 横向滚动（用户需求 1b「滚轮控制从左到右滑动阅读」）
      //    ⚠️ 与 ReaderUI 的"滚轮左右拨"分工明确：
      //       倾斜滚轮（deltaX 为主）→ ReaderUI 开关面板；普通上下滚轮（deltaY 为主）→ 这里横向滚动
      /*
        ⚠️ 这里**必须带缓动**，不能写成 `阅读区.scrollLeft += e.deltaY`。

        用户 2026-10-15 的原话：「横向滚动的时候，有锯齿感，不如纵向滚动那么流畅，
        这不是卡顿，而感觉好像横向滚动是**量子化**的。」
        —— 症状描述得很准：直接赋值 `scrollLeft` 时，一个滚轮格（约 100px）是**一步跳过去**的；
        而浏览器原生的纵向滚动是**带缓动动画**的。所以差别不在速度，而在**有没有缓动**。
        → 用 `scrollBy({ behavior: 'smooth' })`，把缓动交给浏览器自己做
          （它还会在新事件到来时自动改变目标，而不是排队）。
      */
      /*
        ── 横向模式的滚轮滚动（2026-10-15 重写）────────────────────────
        ⚠️⚠️ 这里**不能**用 `scrollBy({ behavior: 'smooth' })`。

        原因（用户报障两次之后才想明白）：
          `scrollBy({behavior:'smooth'})` 每次调用都会**以"当前位置 + 本次 delta"重新算目标**。
          而滚轮一次会连发几十个事件 → **每来一个新事件，就把上一个动画没走完的那一段丢掉**。
          结果：实际滚动的距离**远小于**累加值 —— 用户的原话正是
          「横向滚动仍然远比竖向滚动要小，几乎没法阅读」。

        ⚠️ 为什么本地测不出来：无头 `--dump-dom` 模式**不产出帧**，
           平滑滚动压根不跑，我测到的其实是"保险丝"直接跳到位的距离（那是全量），
           所以看着完全正常。**这个 bug 只在真正产帧的浏览器里才出现。**

        现在的做法：**目标由我自己累加、缓动由我自己逐帧推进** —— 不经浏览器的手，就不会被丢掉。
      */
      /*
        ⚠️⚠️ `WheelEvent.deltaY` 的单位**不一定是像素**，必须先按 `deltaMode` 规整！

        用户 2026-10-15 报障：「滚动的步长太短了……」
        → 根因之一：**Firefox 在 Linux 上一个滚轮格可能是 `deltaY = 3`、`deltaMode = 1`（3 行）**，
          直接拿去滚就只滚 3 个像素。

        | deltaMode | 含义   | 典型来源    |
        | --------- | ------ | ----------- |
        | 0         | 像素   | Chromium    |
        | 1         | **行** | **Firefox** |
        | 2         | 页     | 少见        |
      */
      function 规整位移(e: WheelEvent): number {
        if (e.deltaMode === 1) {
          // 行 → 像素：用当前正文的行高换算（它跟着「正文字号 / 行高」设置走）
          const 行高 = parseFloat(getComputedStyle(阅读区).lineHeight) || 30;
          return e.deltaY * 行高;
        }
        if (e.deltaMode === 2) return e.deltaY * 阅读区.clientHeight;
        return e.deltaY;
      }

      /*
        ── 横向模式的滚轮滚动（2026-10-15 第三次重写，最终方案）──────────

        三条硬性要求，都是用户实测报障换来的，**不要为了"简化"删掉任何一条**：

        ① **绝对目标，不能从当前位置推导**
           用户报障「横向滚动远比竖向小」：根因是 `scrollBy({behavior:'smooth'})`
           以"当前位置 + 本次 delta"重算目标，而一个滚轮格会连发几十个事件，
           **每来一个新事件就把上一个动画没走完的部分丢掉**。
           → 所以这里自己累加 `目标`，并且用 `scrollTo({ left: 目标 })` 设**绝对**位置。

        ② **目标必须夹紧到 [0, 最大]**
           用户报障「滚到最左边后再滚 30 圈，页面没变化但默默记下了这 30 圈，
           要往回滚 30 圈才能继续往右」。
           → 不夹紧的话目标会一路减到 -3000，动画却只按 clamp(目标) 走，于是要"还债"。

        ③ **每一轮开始时以「真实位置」重新对齐**
           用户报障「一旦滚轮溢出过一次，进度条（原生横向滚动条）就失效：
           拖动时比鼠标慢，一松手又弹回原位」。
           → 那是我的旧目标在跟用户抢。每轮重新对齐后，
             **用户中途怎么滚都不会被我的旧目标拽走**。

        另外保留一个**看门狗**：`behavior:'smooth'` 依赖浏览器产出帧，
        在不容易产帧的环境里它可能一点都不动（实测无头下 3 秒都不动）。
        那样横向滚动会彻底失效，比"步长小"严重得多 —— 看门狗负责兜住。

        （历史：第一版直接 `scrollLeft += deltaY` → 无缓动，用户说"量子化"；
          第二版 `scrollBy({behavior:'smooth'})` → 丢距离；
          第三版自研 rAF 循环 → 目标没夹紧导致记账 + 跟用户抢滚动条。
          现在是第四版。改动前请先读完上面三条。）
      */
      const 平滑 = 'scrollBehavior' in document.documentElement.style;
      const 同轮间隔 = 150; // 距上次滚轮不超过这么久 → 算同一轮（目标继续累加）

      let 目标: number | null = null; // 本轮要滚到的绝对位置
      let 起点: number | null = null; // 本轮开始时的真实位置（看门狗用）
      let 上次滚轮 = 0;
      let 看门狗 = 0;

      /* 停掉横向滚动的动画与状态（切回纵向时调用；原来只有调用没有定义）*/
      function 放弃动画(): void {
        目标 = null;
        起点 = null;
        if (看门狗) {
          window.clearTimeout(看门狗);
          看门狗 = 0;
        }
      }

      function 是竖排(): boolean {
        return 根.getAttribute('data-writing') === 'vertical-rl';
      }

      /**
       * 当前该滚哪根轴。
       *   · 'y' = ③ 竖排·纵向（向下连续滚）
       *   · 'x' = ② 横排·横向 与 ④ 竖排·横向
       * （① 横排·纵向 页面自己上下滚，滚轮处理器根本不会接管）
       */
      function 滚轴(): 'x' | 'y' {
        return 根.dataset.scroll === 'vertical' && 是竖排() ? 'y' : 'x';
      }

      function 读位置(): number {
        return 滚轴() === 'y' ? 阅读区.scrollTop : 阅读区.scrollLeft;
      }

      function 写位置(v: number): void {
        if (滚轴() === 'y') 阅读区.scrollTop = v;
        else 阅读区.scrollLeft = v;
      }

      /**
       * 当前轴的**合法范围**。
       * ⚠️ ① 轴为 'y' 时是普通的 `[0, 最大]`（scrollTop 没有负值语义）。
       * ⚠️ ② 轴为 'x' 且**竖排**时必须是 `[-最大, 0]` ——
       *    `vertical-rl` 的 scrollLeft 是负值语义，一律用 `[0, 最大]` 会把目标钉死在 0，
       *    竖排就完全滚不动。
       */
      function 滚动范围(): [number, number] {
        if (滚轴() === 'y') {
          return [0, Math.max(0, 阅读区.scrollHeight - 阅读区.clientHeight)];
        }
        const 最大 = Math.max(0, 阅读区.scrollWidth - 阅读区.clientWidth);
        return 是竖排() ? [-最大, 0] : [0, 最大];
      }

      /**
       * 把**滚轮位移**换算成当前轴位置的增量。
       *
       * ⚠️⚠️ 这里在 2026-10-15 按用户的**明确要求**改过一次方向，**不要"顺手改回去"**。
       *
       * 用户的原话（说得非常具体）：
       *   「在竖排排版下，鼠标滚轮向下，页面向左滚动，然后我读到更先的段落。
       *     比如我现在在最后一章，也就是文章的最左侧，那么我鼠标滚轮向下，
       *     我会移动到倒数第 2 章……一直到文章开头。
       *     同样地，打开时我在第一章，我要想阅读到第二章、第三章，我就必须滚轮向前滚动。」
       *
       * 翻译成规则：
       *   · **横轴（② 横排·横向 与 ④ 竖排·横向）：滚轮向下 → 内容向左移动。**
       *       ② 横排：内容左移 = 视口右移 = 读到**更后面**（与 Firefox 默认横向滚动一致）。
       *       ④ 竖排：内容左移 = 视口右移 = 读到**更前面**（因为竖排里"后面"在左边）。
       *     两种模式下**屏幕上的观感一致**（内容都向左走），这正是用户要的"一致"。
       *   · **纵轴（③ 竖排·纵向）：滚轮向下 → 视口向下 → 读到更后面**（普通网页手感）。
       */
      function 滚轮换算(像素: number): number {
        // 横轴：两种模式都直接相加 —— scrollLeft 增大 = 视口右移 = 屏幕上的内容向左走
        // 纵轴：直接相加 —— scrollTop 增大 = 视口下移
        return 像素;
      }

      /** 平滑滚到某个位置（按当前轴选 left / top） */
      function 平滑滚到(v: number): void {
        if (!平滑) {
          写位置(v);
          return;
        }
        if (滚轴() === 'y') 阅读区.scrollTo({ top: v, behavior: 'smooth' });
        else 阅读区.scrollTo({ left: v, behavior: 'smooth' });
      }

      document.addEventListener(
        'wheel',
        (e) => {
          /*
            ⚠️⚠️ 这个判断曾经写成 `if (根.dataset.scroll !== 'horizontal') return;`，
            结果**竖排下滚轮完全无效** —— 因为竖排的 `data-scroll` 默认是 `vertical`，
            而竖排的滚动轴其实是**横向**（vertical-rl 的块方向），必须由这里接管。

            正确的条件：**阅读区沿"屏幕上横向"滚动的所有情形**都要接管：
              · 横排 + 横向滚动（②）
              · 竖排 + 任意滚动方向（③④）—— 竖排目前一律走横向滚动
            不接管的情形只有「横排 + 纵向滚动（①）」，那时页面自己上下滚。
          */
          /* 翻页模式不接管滚轮（竖排翻页是整页位移）*/
          if (根.dataset.page === 'paged') return;
          const 我该接管 = 根.dataset.scroll === 'horizontal' || 是竖排();
          if (!我该接管) return;

          /*
            ⚠️ 鼠标在**阅读器 UI**（设置面板 / 目录抽屉 / 搜索浮窗）上时，滚轮归它自己。

            用户 2026-10-15 报障：「打开设置面板，鼠标放在设置面板上的时候，滚动鼠标滚轮，
            滚动的仍然是阅读页面；我希望这时候应当滚动设置页面，**将鼠标移出这个区域
            才能滚动阅读区**。」
            —— 因为监听在 `document` 上且无条件 preventDefault，面板自己的滚动被吃掉了。
          */
          if (e.target instanceof Element && e.target.closest('.阅读器UI')) return;
          // 横向分量为主的事件留给 ReaderUI 的"左右拨"手势
          if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
          e.preventDefault();

          const 现在 = performance.now();
          // 要求 ③：新一轮就以**真实位置**重新对齐
          if (目标 === null || 现在 - 上次滚轮 > 同轮间隔) {
            目标 = 读位置();
            起点 = 读位置();
          }
          上次滚轮 = 现在;

          // 要求 ①（在目标上累加）+ 要求 ②（夹紧到当前方向的合法范围）
          const [下限, 上限] = 滚动范围();
          目标 = Math.max(下限, Math.min(目标 + 滚轮换算(规整位移(e)), 上限));

          平滑滚到(目标);

          window.clearTimeout(看门狗);
          看门狗 = window.setTimeout(() => {
            // 本轮里一点位移都没有 → 这个环境不推进平滑滚动 → 直接到位
            if (
              目标 !== null &&
              起点 !== null &&
              Math.abs(读位置() - 起点) < 1 &&
              Math.abs(读位置() - 目标) > 1
            ) {
              // ⚠️ 必须按**当前轴的合法范围**夹紧：
              //   竖排·横向是 [-最大, 0]，竖排·纵向是 [0, 最大]。
              //   曾经一律写成 `Math.max(0, …)`，把竖排·横向的目标钉死在 0 → 完全滚不动。
              const [lo, hi] = 滚动范围();
              写位置(Math.max(lo, Math.min(目标, hi)));
            }
            目标 = null;
            起点 = null;
          }, 320);
        },
        { passive: false },
      );

      // ② 需要重算分栏的时机：切模式、改设置（--reader-measure 写在 <html> 的 style 上）、窗口变化
      new MutationObserver(布局分栏).observe(根, {
        attributes: true,
        // ⚠️ `data-writing` 必须在内！否则切「横排/竖排」时不会重算分栏、
        //    也不会重（这个漏掉过一次，症状是公式压根没转）。
        attributeFilter: ['style', 'data-scroll', 'data-writing'],
      });
      window.addEventListener('resize', 布局分栏);
      // 字体加载完字号度量可能变，重算一次
      document.fonts?.ready.then(布局分栏).catch(() => {});
      布局分栏();
    }
  
}
