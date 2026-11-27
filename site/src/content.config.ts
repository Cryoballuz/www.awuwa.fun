/**
 * ============================================================================
 *  内容集合定义（需求 §3.4.1；技术方案 §3.2）
 * ============================================================================
 *
 *  设计要点：
 *
 *  1. **文章 = 一个目录**，目录名进 git 后不再改动 → 它天然就是「稳定 ID」。
 *     目录里放 `index.md`（Typora 打开的）＋ `cover.jpg`（可选）＋ `images/`（可选）。
 *
 *  2. **front-matter 用 zod 校验**：必填项缺失或类型不对 → **构建直接失败并指出文件**，
 *     绝不允许"悄悄生成一个坏页面"。
 *
 *  3. ⚠️ **一视同仁原则（用户 2026-10-14 决定）**：
 *     不识别、不加工任何"看起来像元数据"的正文（例如小说开头的
 *     `作者：` / `书籍ID：` 那几行）——它们**一律当普通正文渲染**。
 *     理由：靠识别内容套模板，将来上传别的 `.md` 迟早误判。
 *     所以下面的 schema 里**没有** `type` / `author` / `status` 这类字段。
 */
import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const 文章 = defineCollection({
  loader: glob({
    // 每个文章目录里的 index.md
    pattern: '**/index.md',
    base: './src/content/posts',
    // 默认生成的 ID 已是「相对 base 的目录名」（如 `2026-10-14-良人美梦最长眠`），
    // 正好就是我们要的**稳定 ID**。网址是另外算的（见 src/lib/网址.ts）。
  }),

  schema: z.object({
    /** 必填：文章标题（用于浏览器标签、列表卡片、以及没写 slug 时的网址） */
    title: z.string().min(1, 'title 不能为空'),

    /** 必填：日期（写成 2026-10-14 这种会被自动解析） */
    date: z.coerce.date(),

    /** 选填：列表页显示的一句话摘要；不写就自动截取正文前若干字 */
    /** 作者（投稿仓库自动从 summaries/ 或正文的「作者：」取）*/
    author: z.string().optional(),
    summary: z.string().optional(),

    /** 选填：封面图文件名（如 cover.jpg）；不写则列表页自动生成占位 */
    cover: z.string().optional(),

    /** 选填：标签（本期不显示筛选页，字段先留着） */
    tags: z.array(z.string()).default([]),

    /** 选填：手填网址片段。**填了之后改标题也不会断链**（需求 §3.4.2 安全网二） */
    slug: z.string().optional(),

    /** 选填：置顶 */
    pinned: z.boolean().default(false),

    /** 选填：草稿。true → 不出现在列表、不进搜索、不进 RSS */
    draft: z.boolean().default(false),

    /*
      EPUB 专有字段（阶段 C，2026-10-22）
      ⚠️ 必须在这里声明 ✗ 否则 zod 会把未声明的字段**丢掉**
         （实测：页面里 `entry.data['来源']` 恒为 undefined，样式一段都没注入）
    */
    /** 来源：只有 epub 的书才写这个字段 */
    来源: z.string().optional(),
    /** epub 样式表在 public 下的路径 */
    epub样式: z.string().optional(),
  }),
});

export const collections = { posts: 文章 };
