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

      // ① 纵向滚轮 → 横向/竖排滚动
      //    ⚠️ 与 ReaderUI 的"滚轮左右拨"分工明确：
      //       倾斜滚轮（deltaX 为主）→ ReaderUI 开关面板；普通上下滚轮（deltaY 为主）→ 这里接管
      /*
        ⚠️⚠️ `WheelEvent.deltaY` 的单位**不一定是像素**，必须先按 `deltaMode` 规整：

        | deltaMode | 含义   | 典型来源    |
        | --------- | ------ | ----------- |
        | 0         | 像素   | Chromium    |
        | 1         | **行** | **Firefox** |
        | 2         | 页     | 少见        |

        直接用行值会只滚几个像素（用户 2026-10-15 报障「步长太短」）。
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
        ── 滚轮平滑滚动（2026-12-16 第五版：自研 rAF，不再每个事件调用原生 smooth）──

        旧版在每一个 wheel 事件里调用 `阅读区.scrollTo({ behavior: 'smooth' })`。
        在 Chrome 里连续快速滚轮时，每次调用都会重置/重启原生平滑动画，
        于是滚轮一直转、画面却先像被憋住，等事件停下后才一次性爆发式冲出去
        （用户 2026-12-16 实测报障，尤其是竖排快速横向滚动）。

        现在的规则：
          ① 目标由自己在每次 wheel 上累加，且夹紧到当前轴的合法范围；
            竖排·横向是 [-最大, 0]，竖排·纵向是 [0, 最大]。
          ② 位移由自研 rAF 指数逼近逐帧推进（不再调用原生 smooth），
            连续滚轮期间每帧都在动，不会攒到最后才冲。
          ③ 每帧记录「实际写进 DOM 后的真实位置」；下一帧若发现真实位置
            与上次写入相差超过容差，说明用户拖了滚动条/触控板等外部滚动 →
            立刻放弃本次目标，不和用户抢。
          ④ 新一轮（距上次滚轮超过 同轮间隔）以真实位置重新对齐。
          ⑤ 看门狗：长时间不产帧（无头/后台标签）时直接写到目标位置兜底。
          ⑥ prefers-reduced-motion：不做缓动，直接到位。
      */
      const 减动 = window.matchMedia('(prefers-reduced-motion: reduce)');
      const 同轮间隔 = 150; // 距上次滚轮不超过这么久 → 算同一轮（目标继续累加）
      const 逼近时间常数 = 65; // ms；约 3 个时间常数（~195ms）走完约 95%
      const 外部偏移容差 = 2.5; // px；真实位置与上次写入差超过它 → 当作外部滚动
      const 到位阈值 = 0.5; // px

      let 目标: number | null = null; // 本轮要滚到的绝对位置
      let 当前值 = 0; // 动画内部维护的浮点位置（不依赖浏览器回读取整）
      let 上次写入实际: number | null = null; // 上一帧写完后 DOM 的真实位置
      let 帧号 = 0;
      let 上次帧时 = 0;
      let 上次滚轮 = 0;
      let 看门狗 = 0;

      function 取消帧(): void {
        if (帧号) {
          window.cancelAnimationFrame(帧号);
          帧号 = 0;
        }
      }

      /* 停掉滚轮动画与状态（切回纵向/切换模式时调用）*/
      function 放弃动画(): void {
        目标 = null;
        上次写入实际 = null;
        取消帧();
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
       * 用户 2026-12-16 再次确认：滑动方向保持现状。
       *
       *   · **横轴（② 横排·横向 与 ④ 竖排·横向）：滚轮向下 → 内容向左移动。**
       *       ② 横排：内容左移 = 视口右移 = 读到**更后面**（与 Firefox 默认横向滚动一致）。
       *       ④ 竖排：内容左移 = 视口右移 = 读到**更前面**（因为竖排里"后面"在左边）。
       *   · **纵轴（③ 竖排·纵向）：滚轮向下 → 视口向下 → 读到更后面**（普通网页手感）。
       */
      function 滚轮换算(像素: number): number {
        // 横轴：两种模式都直接相加 —— scrollLeft 增大 = 视口右移 = 屏幕上的内容向左走
        // 纵轴：直接相加 —— scrollTop 增大 = 视口下移
        return 像素;
      }

      /** 动画推进一帧 */
      function 动画帧(现在: number): void {
        帧号 = 0;
        if (目标 === null) return;
        // 外部滚动检测：如果浏览器真实位置已被别处改动（拖滚动条等），立刻让路
        const 实际前 = 读位置();
        if (上次写入实际 !== null && Math.abs(实际前 - 上次写入实际) > 外部偏移容差) {
          目标 = null;
          上次写入实际 = null;
          return;
        }
        const dt = Math.min(50, Math.max(1, 现在 - (上次帧时 || 现在 - 16.67)));
        上次帧时 = 现在;
        const 差 = 目标 - 当前值;
        if (Math.abs(差) <= 到位阈值) {
          写位置(目标);
          上次写入实际 = 读位置();
          目标 = null;
          return;
        }
        const α = 1 - Math.exp(-dt / 逼近时间常数);
        let 下一值 = 当前值 + 差 * α;
        if (Math.abs(目标 - 下一值) <= 到位阈值) 下一值 = 目标;
        当前值 = 下一值;
        写位置(当前值);
        上次写入实际 = 读位置();
        if (当前值 === 目标) {
          目标 = null;
          return;
        }
        帧号 = window.requestAnimationFrame(动画帧);
      }

      function 开始动画(): void {
        if (!帧号) {
          上次帧时 = performance.now();
          帧号 = window.requestAnimationFrame(动画帧);
        }
      }

      document.addEventListener(
        'wheel',
        (e) => {
          /*
            ⚠️⚠️ 正确的接管条件：**阅读区沿"屏幕上横向"滚动的所有情形**都要接管：
              · 横排 + 横向滚动（②）
              · 竖排 + 任意滚动方向（③④）
            不接管的情形只有「横排 + 纵向滚动（①）」，那时页面自己上下滚。
          */
          /* 翻页模式不接管滚轮（竖排翻页是整页位移）*/
          if (根.dataset.page === 'paged') return;
          const 我该接管 = 根.dataset.scroll === 'horizontal' || 是竖排();
          if (!我该接管) return;

          /*
            ⚠️ 鼠标在**阅读器 UI**（设置面板 / 目录抽屉 / 搜索浮窗）上时，滚轮归它自己。
            否则监听在 document 上且 preventDefault 会把面板自己的滚动吃掉。
          */
          if (e.target instanceof Element && e.target.closest('.阅读器UI')) return;
          // 横向分量为主的事件留给 ReaderUI 的"左右拨"手势
          if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
          const 位移 = 滚轮换算(规整位移(e));
          if (!位移) return;
          e.preventDefault();

          const 现在 = performance.now();
          const 实际 = 读位置();
          // 要求 ③/④：新一轮、或发现真实位置被外部改动 → 以真实位置重新对齐
          if (
            目标 === null ||
            现在 - 上次滚轮 > 同轮间隔 ||
            (上次写入实际 !== null && Math.abs(实际 - 上次写入实际) > 外部偏移容差)
          ) {
            当前值 = 实际;
            目标 = 实际;
          }
          上次滚轮 = 现在;
          上次写入实际 = 实际;

          // 要求 ①：在目标上累加 + 夹紧到当前方向的合法范围
          const [下限, 上限] = 滚动范围();
          目标 = Math.max(下限, Math.min(目标 + 位移, 上限));

          if (减动.matches) {
            取消帧();
            写位置(目标);
            上次写入实际 = 读位置();
            目标 = null;
          } else {
            开始动画();
          }

          // 要求 ⑤：无帧环境兜底（若 rAF 不推进，到点直接到位）
          window.clearTimeout(看门狗);
          看门狗 = window.setTimeout(() => {
            if (目标 !== null) {
              const [lo, hi] = 滚动范围();
              目标 = Math.max(lo, Math.min(目标, hi));
              取消帧();
              写位置(目标);
              上次写入实际 = 读位置();
              目标 = null;
            }
            看门狗 = 0;
          }, 420);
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
