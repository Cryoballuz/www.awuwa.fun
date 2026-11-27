// @ts-check
import { defineConfig } from 'astro/config';

import { unified } from '@astrojs/markdown-remark';

import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import rehypeSlug from 'rehype-slug';
import rehypeAutolinkHeadings from 'rehype-autolink-headings';

import remarkChapterDivider from './plugins/remark-chapter-divider.mjs';

export default defineConfig({
  site: 'https://www.awuwa.fun',

  // 关掉 Astro 的「开发工具栏」（pnpm dev 时页面底部那条）。
  // 它只在本地开发时存在，正式构建里本来就没有；
  // 但用户不是开发者，那条东西会造成困扰（用户 2026-10-14 反馈），所以直接关掉。
  devToolbar: { enabled: false },

  // 全部 CSS 内联进 HTML：外链样式表迟到时，Firefox 会先画一版未套版式的页面。
  // 站点体量小，内联后 HTML 增大但换来跳转时不再闪白/闪裸排版。
  build: { inlineStylesheets: 'always' },

  markdown: {
    // 需求 §3.5：**不做代码语法高亮**（保持 Effie 式的安静观感）
    syntaxHighlight: false,

    /*
      ⚠️ Astro 7 换了默认的 Markdown 处理器（叫 "Sätteri"）。
      想继续用 remark/rehype 插件，必须**显式装上 `@astrojs/markdown-remark`
      并通过 `unified()` 传入**——旧的 `markdown.remarkPlugins` 写法已废弃
      （仍能跑，但会打印 deprecation 警告）。

      `gfm` 默认为 true，所以**表格 / 任务列表 / 脚注 / 删除线都由它提供**，
      不需要再显式挂 `remark-gfm`（重复挂会有双重处理的风险）。
    */
    processor: unified({
      /*
        ⚠️⚠️ smartypants **默认是开启的**，它会悄悄改用户的原文：
          · `...`  → `…`（省略号）
          · 直引号 `'` `"` → 弯引号
          · `--` → 短破折号、`---` → 长破折号
        实测在用户的真实小说里它改掉了 **3 处 `...` 和 1 个直引号**
        （都出现在音标写法里，例如 `"[w]..."`）。

        用户 2026-10-14 的明确原则是「**不加工正文、不改原文一个字**」，
        所以这里**关掉**。哪天想要那层排版美化，把 false 改成 true 即可全站生效。
      */
      smartypants: false,

      // 顺序见技术方案 §4.1
      remarkPlugins: [
        remarkMath, // $...$ 与 $$...$$ → math 节点
        remarkChapterDivider, // 自研：章末分隔线打标记 + setext 陷阱检查
      ],

      rehypePlugins: [
        // 构建期就把公式渲染成 HTML（访客不需要下载 KaTeX 引擎）
        [rehypeKatex, { strict: false, throwOnError: false }],
        // 给每个标题加 id（目录、分章、锚点都靠它）
        rehypeSlug,
        // 标题可点击复制链接：只包裹文本、不加可见的 "#" 图标（保持安静）
        [rehypeAutolinkHeadings, { behavior: 'wrap', properties: { className: ['标题锚点'] } }],
      ],
    }),
  },
});
