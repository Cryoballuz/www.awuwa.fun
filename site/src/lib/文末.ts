/**
 * 文末收尾（2026-10-29）
 *
 * 用户要求：**所有阅读模式**的书末尾都要有「回到阅读列表」，
 * 而不是让一条章节分隔线（`<hr>`）孤零零地悬在最后 ✗
 *
 * 以前的做法：
 *   `<footer class="文末">` 写死在 `.正文` **外面** ✗
 *   → 连续滚动时它在正文底下（正常）
 *   → 翻页模式被 CSS 隐藏（`:root[data-page='paged'] .文末 { display:none }`）
 *   → 竖排/本地书更是没有
 * 现在的做法：
 *   把 `.文末` 放进 `.正文` **里面**做最后一个块 ✓
 *   → 连续滚动：跟在正文最后 ✓
 *   → 翻页：排进最后一栏 ✓（它本身就是内容的一部分，不会被裁掉）
 *   → 竖排：落到竖向版面的最左侧 ✓
 *   → 本地书：注入章节之后由这里补上 ✓
 *
 * 顺手做第二件事：**剥掉末尾悬空的 `<hr>`**
 *   作者常在每章末尾打 `---`，marked 渲染成 `<hr>`；
 *   本地书还会在最末一章后面插一条 `.章界` 分隔线 ✗
 *   它后面什么都没有 → 看上去就是"一条线悬在最后" ✗
 */
export function 收尾文末(容器: HTMLElement | null): void {
  if (!容器) return;

  // ① 没有就补一条（本地书注入 innerHTML 时会被清掉，所以每次都查）
  let 文末 = 容器.querySelector<HTMLElement>(':scope > .文末');
  if (!文末) {
    文末 = document.createElement('footer');
    文末.className = '文末';
    const 链 = document.createElement('a');
    链.href = '/read/';
    链.textContent = '← 回到阅读列表';
    文末.append(链);
    容器.append(文末);
  }

  // ② 剥掉紧挨着它、又没有任何内容的 <hr>（可能连续好几条）
  let 前 = 文末.previousElementSibling;
  while (前 && 前.tagName === 'HR') {
    const 再前 = 前.previousElementSibling;
    前.remove();
    前 = 再前;
  }
}
