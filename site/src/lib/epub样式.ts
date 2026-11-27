/*
  ── EPUB 样式前缀化（阶段 C 起；2026-10-23 重写为语句/块分离）──────────
  目标：给 epub 的每条**选择器规则**加 `:root[data-epub='on']` 前缀，
        开关一关整段失效。

  ⚠️ CSS 的 @ 规则分两类，必须分别对待（这一版的重点）：
    · **块式**（有大括号）：@media / @supports / @font-face / @page / @keyframes …
    · **语句式**（以分号结尾，没有大括号）：@charset / @import / @namespace
      原来按 `{` 切块，会把语句式和下一条规则**粘成一个选择器** ✗
      → 下一条规则拿不到前缀 ✗ 泄漏到开关外面 ✗

  处理策略：
    · @charset   → 丢弃（对屏幕渲染无作用）
    · @namespace → **收集起来，输出时放最前面** ✓
                    （不声明命名空间的话，`svg|circle` 这类选择器整条作废）
    · @import    → 丢弃（上游解析器已经把被引入的文件**展开**进来了 ✓）
    · @media / @supports → 盒子本身不加前缀，内部规则递归加
    · @font-face → 原样保留（它没有选择器）
    · 其它块式 @（@page / @keyframes / @layer / @counter-style …）→ 原样保留
      （@page 只对打印生效；@keyframes 等交给浏览器，不认识就忽略）
*/

export function 前缀化CSS(css: string, 前缀: string): string {
  const 文 = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const 规则们: string[] = [];
  const 命名空间们: string[] = [];

  let i = 0;
  const 跳过空白 = (): void => {
    while (i < 文.length && /\s/.test(文[i])) i++;
  };

  /** 从 i 开始读一对大括号里的内容，返回 [体, 结束位置] */
  const 读块 = (开: number): [string, number] => {
    let 层 = 1;
    let j = 开 + 1;
    while (j < 文.length && 层 > 0) {
      if (文[j] === '{') 层++;
      else if (文[j] === '}') 层--;
      j++;
    }
    return [文.slice(开 + 1, j - 1), j];
  };

  while (i < 文.length) {
    跳过空白();
    if (i >= 文.length) break;

    // 找这一段的边界：分号（语句式）还是大括号（块式）先出现
    let 分号 = 文.indexOf(';', i);
    const 大括号 = 文.indexOf('{', i);
    if (分号 < 0) 分号 = Infinity;

    // ── 语句式 ──
    if (分号 < 大括号) {
      const 语句 = 文.slice(i, 分号).trim();
      if (/^@namespace\b/i.test(语句)) {
        命名空间们.push(语句 + ';');
      }
      // @charset / @import / 其它语句式一律丢弃
      i = 分号 + 1;
      continue;
    }

    if (大括号 < 0) break;
    const 选择器 = 文.slice(i, 大括号).trim();
    const [体, 结束] = 读块(大括号);
    i = 结束;

    if (!选择器) continue;

    if (/^@(media|supports)\b/i.test(选择器)) {
      规则们.push(`${选择器}{\n${前缀化CSS(体, 前缀)}\n}`);
    } else if (/^@font-face\b/i.test(选择器)) {
      规则们.push(`@font-face{${体}}`);
    } else if (选择器.startsWith('@')) {
      // @page / @keyframes / @layer / @counter-style … 原样保留
      规则们.push(`${选择器}{${体}}`);
    } else {
      /*
        epub 常把正文字体/字号/行距写在 body 或 html 上 ✗
        而我们的正文容器是 `.正文区`，且它自己设了 font-family ✗
        → 把选择器开头的 html / body 映射到 `.正文区` ✓
      */
      const 加 = 选择器
        .split(',')
        .map((x) => {
          const 条 = x.trim().replace(/^(html|body)\b/i, '.正文区').replace(/^\.正文区\s*$/, '.正文区');
          return `${前缀} ${条}`;
        })
        .join(', ');
      规则们.push(`${加}{${体}}`);
    }
  }

  // 命名空间声明必须排在最前面，否则后面用到前缀的选择器会失效
  return [...命名空间们, ...规则们].join('\n');
}
