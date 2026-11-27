/**
 * 图片灯箱（阶段 3.12）
 * ============================================================================
 *
 * 用户 2026-10-16 定的形态：
 *   · **桌面端**（移动端暂不考虑）→ 缩放**不做双指**，改用**鼠标滚轮**
 *   · 缩放的**锚点在鼠标当前位置**，而且**鼠标必须放在图片上**才生效
 *   · 多图用**键盘**切换
 *   · 打开时**锁住页面滚动**
 *   · 竖排下**按原图方向**显示（灯箱在竖排流之外，天然如此 ✓）
 *
 * ── 几个实现要点 ──────────────────────────────────────────────────────
 *
 * 1. **滚轮用 `window` 捕获阶段**：阅读器的滚轮处理器挂在 `document` 上，
 *    捕获阶段能保证我们在**所有人之前**拿到事件，再 `stopPropagation`
 *    就不会有人跟着一起动 ✓（灯箱关着时立刻 return，零干扰 ✓）
 *
 * 2. **变换用 `translate + scale` + `transform-origin: 0 0`** 自己算，
 *    不用 `transform-origin` 做锚点 —— 因为锚点要跟着鼠标跑，只有手算才精确 ✓
 *
 * 3. **锚点公式**（保持鼠标底下那个点在缩放前后不动）：
 *      x' = px - (px - x) * k      （k = 新缩放 / 旧缩放）
 *      y' = py - (py - y) * k
 *
 * 4. **区分"点击"与"拖动"**：拖动超过 ~5px 就不算点击，
 *    否则一拖就顺手把灯箱关掉了 ✗
 *
 * 5. `deltaMode` 必须规整：不同浏览器/设备的 deltaY 单位不同
 *    （像素 / 行 / 页）—— 这个坑在做滚轮阅读时踩过一次，这里直接用上 ✓
 */

/** 缩放的上下限（相对原图 1:1）*/
const 最小缩放 = 0.05;
const 最大缩放 = 20;
/** 判定"这是拖动而不是点击"的位移阈值（屏幕像素）*/
const 拖动阈值 = 5;
/** 滚轮灵敏度：指数缩放，手感比线性均匀 */
const 滚轮灵敏度 = 0.0015;

let 已启动 = false;

export function 启动灯箱(): void {
  if (已启动) return;
  已启动 = true;

  const 灯箱 = document.querySelector<HTMLElement>('[data-lightbox]');
  const 舞台 = document.querySelector<HTMLElement>('[data-lightbox-stage]');
  const 图 = document.querySelector<HTMLImageElement>('[data-lightbox-img]');
  const 计数 = document.querySelector<HTMLElement>('[data-lightbox-count]');
  const 提示 = document.querySelector<HTMLElement>('[data-lightbox-hint]');
  const 关钮 = document.querySelector<HTMLElement>('[data-lightbox-close]');
  const 原图链接 = document.querySelector<HTMLAnchorElement>('[data-lightbox-original]');
  const 正文 = document.querySelector<HTMLElement>('.正文');
  if (!灯箱 || !舞台 || !图 || !计数 || !关钮 || !正文) return;

  /** 正文里所有可点的图（按文档顺序）*/
  const 图们 = Array.from(正文.querySelectorAll<HTMLImageElement>('img'));

  let 序号 = -1;
  /** 当前缩放（1 = 原图 1:1）与平移（屏幕像素）*/
  let 缩放 = 1;
  let x = 0;
  let y = 0;
  /** 打开前焦点在哪（关闭后要还回去）*/
  let 原焦点: HTMLElement | null = null;
  /** 拖动状态 */
  let 拖拽中 = false;
  let 起x = 0;
  let 起y = 0;
  let 按下x = 0;
  let 按下y = 0;
  let 动过 = false;
  let 提示计时 = 0;

  /*
    ── 多指（捏合缩放）状态 ────────────────────────────────────────
    用户 2026-10-16 选了 B 方案：「做 B 和 C，手指缩放和浏览器兜底」
    （他说拿触屏设备试过，确实没法放大缩小 —— 所以这条必须补上 ✓）

    用 `PointerEvent` 统一处理，而不是单独的 TouchEvent ✓
    这样鼠标、触摸、触控笔走同一套代码，不必写两份 ✗
  */
  const 活跃指针 = new Map<number, { x: number; y: number }>();
  let 捏合中 = false;
  let 捏起距 = 1;
  let 捏起中点 = { x: 0, y: 0 };
  let 捏起缩放 = 1;
  let 捏起x = 0;
  let 捏起y = 0;

  const 当前图 = (): HTMLImageElement | null => (序号 >= 0 ? 图们[序号] ?? null : null);

  // ── 变换 ────────────────────────────────────────────────────────

  function 应用(): void {
    图!.style.transform = `translate(${x}px, ${y}px) scale(${缩放})`;
  }

  /** 让这张图"完整放进屏幕"所需的缩放 */
  function 适应缩放(源: HTMLImageElement): number {
    const w = 源.naturalWidth || 源.width || 1;
    const h = 源.naturalHeight || 源.height || 1;
    return Math.min(window.innerWidth / w, window.innerHeight / h) * 0.94;
  }

  /** 回到"适应屏幕 + 居中" */
  function 复位(): void {
    const 源 = 当前图();
    if (!源) return;
    缩放 = 适应缩放(源);
    const w = 源.naturalWidth || 源.width || 1;
    const h = 源.naturalHeight || 源.height || 1;
    x = (window.innerWidth - w * 缩放) / 2;
    y = (window.innerHeight - h * 缩放) / 2;
    应用();
  }

  // ── 开关 ────────────────────────────────────────────────────────

  function 开(第几个: number): void {
    if (第几个 < 0 || 第几个 >= 图们.length) return;
    序号 = 第几个;
    const 源 = 图们[序号];
    原焦点 = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    // 先藏起来、等真正加载完再显示，避免"啪"地跳一下
    图!.removeAttribute('data-就绪');
    图!.alt = 源.alt || '';
    图!.src = 源.currentSrc || 源.src;

    /*
      ⚠️⚠️ 顺序很重要：**先把上一张的缩放/平移清掉，再让它"适应屏幕"**。
      我一开始写反了 —— 先调 复位()（算好适应缩放 + 居中），
      后面又补了一句 `缩放=1; x=0; y=0` 把它**覆盖掉** ✗
      症状：打开时图片不居中、而且不是"适应屏幕"的大小（测试抓出来的）。
    */
    缩放 = 1;
    x = 0;
    y = 0;
    计数.textContent = 图们.length > 1 ? `${序号 + 1} / ${图们.length}` : '';
    // C 方案：每次都把「打开原图」的地址换成当前这张 ✓
    原图链接?.setAttribute('href', 图!.src);
    灯箱!.hidden = false;
    /*
      显隐标记**同步**加，不用 requestAnimationFrame ——
      rAF 依赖浏览器产出帧，在无头环境里可能压根不触发（淡入就永远停在透明 ✗）。
      同步加只是少了"从 0 到 1"的过渡，功能上完全可靠 ✓
    */
    灯箱!.setAttribute('data-显示', '1');

    const 就绪 = () => {
      图!.setAttribute('data-就绪', '1');
      复位();
    };
    if (图!.complete && 图!.naturalWidth > 0) 就绪();
    else 图!.addEventListener('load', 就绪, { once: true });

    document.documentElement.style.overflow = 'hidden'; // 锁滚动（用户要求）
    关钮!.focus({ preventScroll: true });
    显示提示();
  }

  function 关(): void {
    灯箱!.removeAttribute('data-显示');
    灯箱!.hidden = true;
    序号 = -1;
    活跃指针.clear();
    捏合中 = false;
    拖拽中 = false;
    document.documentElement.style.overflow = '';
    // 焦点还给"原来那张图"（设计规范 §6.4 要求）
    if (原焦点 && document.contains(原焦点)) 原焦点.focus({ preventScroll: true });
    原焦点 = null;
  }

  function 在开着(): boolean {
    return !灯箱!.hidden;
  }

  // ── 提示气泡：不抢戏，鼠标一动就淡出 ────────────────────────────

  function 显示提示(): void {
    if (!提示) return;
    提示.removeAttribute('data-淡');
    window.clearTimeout(提示计时);
    提示计时 = window.setTimeout(() => 提示.setAttribute('data-淡', '1'), 2600);
  }

  function 淡出提示(): void {
    if (!提示) return;
    提示.setAttribute('data-淡', '1');
  }

  // ── 滚轮缩放（window 捕获阶段，抢在所有人之前）──────────────────

  window.addEventListener(
    'wheel',
    (e) => {
      if (!在开着()) return; // 关着时零干扰
      // 先一律吃掉：不让页面/阅读区跟着滚（用户要求"打开时锁住页面滚动"）
      e.preventDefault();
      e.stopPropagation();

      const 源 = 当前图();
      if (!源) return;

      // 用户明确要求：**鼠标必须放在图片上**才缩放
      const 盒 = 图!.getBoundingClientRect();
      if (e.clientX < 盒.left || e.clientX > 盒.right || e.clientY < 盒.top || e.clientY > 盒.bottom) {
        return;
      }

      // deltaMode 规整：0=像素 1=行 2=页
      const 单位 = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
      const k = Math.exp(-e.deltaY * 单位 * 滚轮灵敏度);
      const 新 = Math.min(最大缩放, Math.max(最小缩放, 缩放 * k));
      const 实际 = 新 / 缩放;
      if (实际 === 1) return;

      // 锚点：让鼠标底下那个点在缩放前后**停在原地**
      x = e.clientX - (e.clientX - x) * 实际;
      y = e.clientY - (e.clientY - y) * 实际;
      缩放 = 新;
      应用();
      淡出提示();
    },
    { passive: false, capture: true },
  );

  // ── 拖动平移 ────────────────────────────────────────────────────

  /** 两个指针之间的距离与中点 */
  function 两点测(): { 距: number; 中: { x: number; y: number } } {
    const [a, b] = [...活跃指针.values()];
    return {
      距: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      中: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    };
  }

  舞台.addEventListener('pointerdown', (e) => {
    // 只认主键；触摸的 button 也是 0 ✓
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    活跃指针.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (活跃指针.size >= 2) {
      // ── 进入捏合：以**两指中点**为锚点 ──
      捏合中 = true;
      拖拽中 = false;
      动过 = true; // 捏合过就不算"点背景"，松手不能关 ✗
      const { 距, 中 } = 两点测();
      捏起距 = 距;
      捏起中点 = 中;
      捏起缩放 = 缩放;
      捏起x = x;
      捏起y = y;
      灯箱!.removeAttribute('data-拖拽');
      return;
    }

    // ── 单指/鼠标：拖动平移 ──
    拖拽中 = true;
    动过 = false;
    起x = x;
    起y = y;
    按下x = e.clientX;
    按下y = e.clientY;
    灯箱!.setAttribute('data-拖拽', '1');
    // ⚠️ 要 try：没有真实指针时（例如合成事件、或指针已失效）会抛 NotFoundError，
    //    而这一句抛了，后面的逻辑就全断了 ✗
    try {
      舞台.setPointerCapture?.(e.pointerId);
    } catch {
      /* 忽略：捕获失败不影响拖动（事件照样冒泡到舞台） */
    }
  });

  舞台.addEventListener('pointermove', (e) => {
    if (!活跃指针.has(e.pointerId)) return;
    活跃指针.set(e.pointerId, { x: e.clientX, y: e.clientY });

    // ── 捏合缩放（两指）──
    if (捏合中 && 活跃指针.size >= 2) {
      const { 距, 中 } = 两点测();
      const k = 距 / 捏起距;
      const 新 = Math.min(最大缩放, Math.max(最小缩放, 捏起缩放 * k));
      const 实际 = 新 / 捏起缩放;
      /*
        锚点 = **两指中点**：
          ① 先按"中点不动"做缩放
          ② 再把"中点的位移"加上去 —— 这样**捏合的同时还能拖动** ✓
             （只用双指平移时 k≈1，就等于纯拖动 ✓）
      */
      x = 捏起中点.x - (捏起中点.x - 捏起x) * 实际 + (中.x - 捏起中点.x);
      y = 捏起中点.y - (捏起中点.y - 捏起y) * 实际 + (中.y - 捏起中点.y);
      缩放 = 新;
      应用();
      淡出提示();
      return;
    }

    // ── 单指/鼠标拖动 ──
    if (!拖拽中) return;
    const dx = e.clientX - 按下x;
    const dy = e.clientY - 按下y;
    if (Math.abs(dx) > 拖动阈值 || Math.abs(dy) > 拖动阈值) 动过 = true;
    x = 起x + dx;
    y = 起y + dy;
    应用();
  });

  function 结束指针(e: PointerEvent): void {
    活跃指针.delete(e.pointerId);

    // 捏合中松开一根 → 结束捏合（避免"剩下那根"突然变成拖动而跳一下）
    if (捏合中) {
      if (活跃指针.size < 2) 捏合中 = false;
      灯箱!.removeAttribute('data-拖拽');
      try {
        舞台.releasePointerCapture?.(e.pointerId);
      } catch {
        /* 忽略 */
      }
      return; // ⚠️ 捏合之后**直接返回**，绝不走下面"点背景就关"的逻辑 ✗
    }

    if (!拖拽中) return;
    拖拽中 = false;
    灯箱!.removeAttribute('data-拖拽');
    /*
      ⚠️⚠️ 这里**必须 try**：`releasePointerCapture` 在指针不存在时会抛
      `NotFoundError` ✗ —— 我一开始没包，结果它一抛，
      **下面那句"点背景就关闭"根本没机会执行** ✗
      （症状：点背景关不掉，但拖动又是好的 —— 很难一眼看出是这里。）
    */
    try {
      舞台.releasePointerCapture?.(e.pointerId);
    } catch {
      /* 忽略 */
    }
    /*
      关键：**只有"没动过"才算点击背景**。
      否则用户拖着图平移一下，一松手灯箱就被关掉了 ✗（这个坑要避开）
    */
    if (!动过 && e.target === 舞台) 关();
  }
  舞台.addEventListener('pointerup', 结束指针);
  舞台.addEventListener('pointercancel', 结束指针);

  // 双击复位
  舞台.addEventListener('dblclick', () => 复位());

  // ── 键盘 ────────────────────────────────────────────────────────

  document.addEventListener('keydown', (e) => {
    if (!在开着()) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      关();
      return;
    }

    // 多图切换（键盘，用户要求）；到头回卷
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      开((序号 + 1 + 图们.length) % 图们.length);
      return;
    }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      开((序号 - 1 + 图们.length) % 图们.length);
      return;
    }

    // 缩放的键盘等价操作（顺手的补充）
    const 源 = 当前图();
    if (!源) return;
    if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      const 新 = Math.min(最大缩放, 缩放 * 1.25);
      const 实际 = 新 / 缩放;
      const cx = window.innerWidth / 2;
      const cy = window.innerHeight / 2;
      x = cx - (cx - x) * 实际;
      y = cy - (cy - y) * 实际;
      缩放 = 新;
      应用();
    } else if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      const 新 = Math.max(最小缩放, 缩放 / 1.25);
      const 实际 = 新 / 缩放;
      const cx = window.innerWidth / 2;
      const cy = window.innerHeight / 2;
      x = cx - (cx - x) * 实际;
      y = cy - (cy - y) * 实际;
      缩放 = 新;
      应用();
    } else if (e.key === '0') {
      e.preventDefault();
      复位();
    }
  });

  关钮.addEventListener('click', 关);

  // 窗口尺寸变化 → 重新适应（否则会"跑到屏幕外"）
  window.addEventListener('resize', () => {
    if (在开着()) 复位();
  });

  // ── 让正文图片可点、可键盘操作 ──────────────────────────────────

  图们.forEach((图元素, i) => {
    // 键盘用户也要能用：img 默认不可聚焦，所以给它 tabindex + 语义
    图元素.tabIndex = 0;
    图元素.setAttribute('role', 'button');
    图元素.setAttribute('aria-label', `查看图片${图元素.alt ? '：' + 图元素.alt : ''}`);
    图元素.addEventListener('click', () => 开(i));
    图元素.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        开(i);
      }
    });
  });
}
