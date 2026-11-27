/**
 * 界面自动收起（用户 2026-10-17 定稿）
 *
 * 规则（用户逐条确认过）：
 *   · **桌面**：**双击阅读区**切换显示/隐藏（双击防误点 ✓）
 *               **F1** 也能切换（给插了键盘的人 ✓）
 *               桌面**翻页不会收起** ✓（翻页模式里不调本模块的收起）
 *   · **手机**：进入时显示 **1.5s** 后收起；
 *               **上下滑动**（哪怕页面其实滚不动）就唤出，
 *               并在最后一次滑动后 **1.5s** 收起；
 *               手机**翻页就收起**（翻页那一步会调 `收起界面()`）
 *   · **永不收起**：面板开着 / 键盘焦点在界面元素上 ✓
 *   · **不做持久化**：每次进阅读页都从默认状态开始 ✓
 *
 * 为什么手机端监听 `touchmove` 而不是 `scroll`：
 *   翻页模式下页面**根本滚不动**（内容被分页了），`scroll` 一次都不会发 ✗
 *   而用户要的是"**无论页面是否可以真的滑动**都要唤出"✓ → 手势本身才是信号 ✓
 */

const 根元素 = document.documentElement;
/*
  ⚠️ 用户 2026-10-17：「人滑动的频率还是很高的，请把手机端显示的 5 秒改成 1.5 秒」✓
  含义：**停止滑动后 1.5 秒**就收起 —— 滑动期间每次 touchmove 都会重置它 ✓
  （所以一直在滑 = 一直显示；手指一停很快就让位给正文 ✓）
*/
const 收起毫秒 = 1500;

let 收起计时 = 0;

/** 当前设备（由 BaseLayout 的引导脚本写在 `<html>` 上） */
export function 是手机(): boolean {
  return 根元素.getAttribute('data-device') === 'mobile';
}

/** 界面现在是显示着的吗 */
export function 界面开着(): boolean {
  return 根元素.getAttribute('data-chrome') !== 'off';
}

/**
 * 现在能不能收起？
 *   · 面板开着（任何一个圆钮 `aria-expanded="true"`）→ 不能 ✗
 *   · 键盘焦点在界面元素里 → 不能 ✗（否则等于把焦点藏起来，无障碍问题）
 */
function 可以收起(): boolean {
  if (document.querySelector('[data-reader-toggle][aria-expanded="true"]')) return false;
  const 焦点 = document.activeElement;
  if (焦点 instanceof Element && 焦点.closest('.圆钮, .阅读器UI, .配色器, .返回键')) return false;
  return true;
}

/** 收起界面（到边界/面板开着时不会收）*/
export function 收起界面(): void {
  if (!可以收起()) return;
  根元素.setAttribute('data-chrome', 'off');
}

/** 手机端：重置 5s 自动收起计时（桌面不自动收 ✓）*/
function 重置收起计时(): void {
  window.clearTimeout(收起计时);
  if (!是手机()) return;
  收起计时 = window.setTimeout(收起界面, 收起毫秒);
}

/** 显示界面 */
export function 显示界面(): void {
  根元素.setAttribute('data-chrome', 'on');
  重置收起计时();
}

/** 显示 ⇄ 收起 */
export function 切换界面(): void {
  if (界面开着()) {
    window.clearTimeout(收起计时);
    收起界面();
  } else {
    显示界面();
  }
}

/** 启动（每个阅读页调用一次）*/
export function 启动界面收起(): void {
  if (是手机()) {
    根元素.setAttribute('data-chrome', 'on');
    重置收起计时();

    window.addEventListener(
      'touchmove',
      () => {
        if (!界面开着()) 显示界面();
        else 重置收起计时();
      },
      { passive: true },
    );
    return;
  }

  // ── 桌面 ────────────────────────────────────────────────
  根元素.setAttribute('data-chrome', 'on');

  document.addEventListener('dblclick', (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    /*
      模式 B（平板触屏）下禁用双击切换（2026-10-22 用户要求）
      平板翻页靠点屏幕两侧，连续两次点击会凑成 dblclick，一翻页就把控件切出来
      模式 B 下控件只由「上下滑动」唤出
    */
    if (document.documentElement.hasAttribute('data-touch')) return;
    /*
      ⚠️ 这些地方的双击有别的含义，不能用来切换界面：
        · 图片 → 双击会开灯箱 ✗
        · 链接 / 按钮 → 会触发跳转 ✗
        · 公式按钮 / KaTeX → 会开公式弹窗 ✗
        · 圆钮 / 面板 / 返回键 → 界面元素自己 ✓
    */
    if (t.closest('.圆钮, .阅读器UI, .配色器, .返回键, a, button, img, .公式按钮, .正文 .katex'))
      return;
    切换界面();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'F1') {
      e.preventDefault(); // 别让浏览器弹帮助页 ✓
      切换界面();
    }
  });
}
