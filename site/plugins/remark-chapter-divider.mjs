/**
 * ============================================================================
 *  remark-chapter-divider —— 章末分隔线（技术方案 §4.4 / §4.4.1）
 * ============================================================================
 *
 *  做两件事：
 *
 *  ① ⚠️ **检查一个会静默出错的 Markdown 陷阱**
 *     如果某条分隔线（`----` 或 `====`）的**上一行不是空行**，
 *     Markdown 不会把它当分隔线，而是当成 **setext 标题下划线**，
 *     把**上一整段正文变成标题**。
 *     后果：分章逻辑依赖"H1 的数量"，多出来的标题会**静默破坏分章**——
 *     页面看起来正常，只是章节数不对，非常难查。
 *     → 这里直接在**构建期报错并指出行号**，不允许它悄悄过去。
 *
 *  ② **给「后面紧跟 H1 的 `hr`」打上 `chapter-end` 类**
 *     这类 `hr` 是用户有意写的**章末收束线**（不是标题装饰），
 *     所以**内容一个字都不删**，只是打个标记交给 CSS 渲染成
 *     "居中短细线 + 上下大留白"。
 *
 *  ⚠️ 这两条都**只看位置、不看文字内容**——
 *     所以对任何 `.md` 都一视同仁，不会出现"靠猜内容套模板"的误判。
 */

const 分隔线行 = /^[ \t]{0,3}(-{3,}|={3,})[ \t]*$/;

export default function remarkChapterDivider() {
  return (tree, file) => {
    // ── ① 先检查 setext 陷阱 ──────────────────────────────────────────
    const 原文 = String(file.value ?? '');
    if (原文) {
      const 行们 = 原文.split('\n');
      const 问题 = [];
      for (let i = 1; i < 行们.length; i++) {
        if (分隔线行.test(行们[i]) && 行们[i - 1].trim() !== '') {
          问题.push({
            行号: i + 1,
            内容: 行们[i].trim(),
            上一行: 行们[i - 1].trim().slice(0, 40),
          });
        }
      }
      if (问题.length > 0) {
        const 位置 = file.path ?? file.history?.[0] ?? '(未知文件)';
        const 详情 = 问题
          .map((p) => `     第 ${p.行号} 行：${p.内容}   紧跟在「${p.上一行}…」之后`)
          .join('\n');
        throw new Error(
          `\n❌ Markdown 结构问题（会导致分章静默出错）\n` +
            `   文件：${位置}\n` +
            `   有 ${问题.length} 条分隔线的【上一行不是空行】：\n${详情}\n\n` +
            `   这会让它被当成「setext 标题下划线」，把上一段正文变成标题，\n` +
            `   而分章逻辑依赖 H1 的数量 —— 结果会悄悄错掉。\n` +
            `   ✅ 修法：在这条分隔线前面补一个空行。\n`,
        );
      }
    }

    // ── ② 给「后面紧跟 H1 的 hr」打标记 ──────────────────────────────
    //  这里手工遍历而不是用 unist-util-visit：
    //  因为要同时拿到「父节点的 children 与当前下标」，手写更直白。
    const 走 = (节点) => {
      const 孩子们 = 节点?.children;
      if (!Array.isArray(孩子们)) return;
      for (let i = 0; i < 孩子们.length; i++) {
        const 当前 = 孩子们[i];
        if (当前?.type === 'thematicBreak') {
          const 下一个 = 孩子们[i + 1];
          if (下一个?.type === 'heading' && 下一个.depth === 1) {
            当前.data = 当前.data ?? {};
            当前.data.hProperties = 当前.data.hProperties ?? {};
            const 已有 = 当前.data.hProperties.className;
            当前.data.hProperties.className = Array.isArray(已有)
              ? [...已有, 'chapter-end']
              : 已有
                ? [已有, 'chapter-end']
                : ['chapter-end'];
          }
        }
        走(当前);
      }
    };
    走(tree);
  };
}
