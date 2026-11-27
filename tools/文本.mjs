/*
  ── 文本处理（阶段 C，2026-10-22）────────────────────────────────
  从「同步仓库」里抽出来的公共部分，供：
    · tools/同步仓库.mjs   仓库同步时用
    · tools/txt入库.mjs    本地直接把 txt 转成内容时用
*/

/**
 * 解码文本文件
 * 中文 txt 常见 GBK，直接按 utf8 读就是乱码
 * 先按 UTF-8 严格解，失败再按 GBK，再不行退回 utf8 宽松解
 */
export function 解码(buf) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf).replace(/^\uFEFF/, '');
  } catch {
    try {
      return new TextDecoder('gbk').decode(buf).replace(/^\uFEFF/, '');
    } catch {
      return buf.toString('utf8').replace(/^\uFEFF/, '');
    }
  }
}

/*
  纯文本转 Markdown
  阅读器的目录靠 `h1` 生成，所以 txt 必须能认出"章"
  规则尽量保守：宁可少认，也不要误拆
    · `#` 开头 → 标题
    · 短行（≤30 字）且以 序/楔子/引子/尾声/番外/第N章 等开头 → 补成 `# 标题`
    · 其余非空行 = 一段（中文 txt 通常一行一段）
    · 连续空行压成一个
*/
export function 纯文本转马克多恩(文本) {
  const 章头 =
    /^(序[章言]?|楔子|引[子言]|前言|后记|尾声|终章|番外|第\s*[0-9一二三四五六七八九十百千零〇两]+\s*[章节回卷部篇])/;
  const 出 = [];
  for (const 行 of 文本.split(/\r?\n/)) {
    const 干 = 行.trim();
    if (!干) {
      出.push('');
      continue;
    }
    if (/^#{1,6}\s/.test(干)) {
      出.push(干);
      continue;
    }
    if (干.length <= 30 && 章头.test(干)) {
      出.push('# ' + 干);
      continue;
    }
    出.push(干);
  }
  return 出.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
