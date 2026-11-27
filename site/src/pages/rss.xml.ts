/**
 * RSS 订阅源（2026-10-17）
 *
 * 产出 `https://www.awuwa.fun/rss.xml` ✓
 * 内容只有「标题 / 链接 / 日期 / 摘要」✓ —— **不推全文** ✓
 *   → 保持"点进来看"的体验 ✓ 也给页面留下访问 ✓
 *
 * 为什么不用 `@astrojs/rss` 插件：
 *   多一个依赖、多一层黑箱 ✗。RSS 2.0 的 XML 就这么几个标签 ✓
 *   自己写反而**一眼看得懂**、出问题时好改 ✓
 *
 * ⚠️ 草稿（`draft: true`）**不进 RSS** ✓ 与阅读列表的过滤规则一致 ✓
 */

import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { 生成网址, 去重网址 } from '../lib/网址';

const 站点 = 'https://www.awuwa.fun';

/** 最多推最近的多少篇（读者订阅的是"更新"，不是"全站"✓） */
const 最多 = 30;

/** XML 特殊字符转义（少了这一步，标题里有个 `&` 整个源就坏了 ✗） */
function 转义(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export const GET: APIRoute = async () => {
  /*
    ⚠️ 网址必须与 `read/[...slug].astro` 的 `getStaticPaths()` **完全一致** ✗
    那边是：先按「日期倒序 + id」排序 ✓ 再 `生成网址([slug, title], id)` ✓ 再 `去重网址()` ✓
    我第一版用了 `[slug, id]` ✗ → 裂洞生成了 `/read/2026-10-13-良人美梦最长眠/` ✗
    而真实页面是 `/read/裂洞/` ✓ → **RSS 里全是死链** ✗（用户会点开发现 404 ✓）
    这里原样复刻那套算法 ✓ 保证两边算出来的网址一个字都不差 ✓
  */
  const 全部 = await getCollection('posts', ({ data }) => !data.draft);
  const 排序后 = [...全部].sort((a, b) => {
    const 差 = b.data.date.valueOf() - a.data.date.valueOf();
    return 差 !== 0 ? 差 : a.id.localeCompare(b.id);
  });

  const 已用 = new Map<string, number>();
  const 网址表 = new Map<string, string>();
  for (const e of 排序后) {
    网址表.set(e.id, 去重网址(已用, 生成网址([e.data.slug, e.data.title], e.id)));
  }

  const 文章们 = 排序后.slice(0, 最多);

  const 项们 = 文章们
    .map((e) => {
      const 链接 = `${站点}/read/${网址表.get(e.id) ?? e.id}/`;
      const 摘要 = (e.data.summary ?? '').trim();
      const 行 = [
        '    <item>',
        `      <title>${转义(e.data.title)}</title>`,
        `      <link>${链接}</link>`,
        `      <guid isPermaLink="true">${链接}</guid>`,
        `      <pubDate>${e.data.date.toUTCString()}</pubDate>`,
      ];
      if (摘要) 行.push(`      <description>${转义(摘要)}</description>`);
      行.push('    </item>');
      return 行.join('\n');
    })
    .join('\n');

  /*
    最近一次更新时间 = 最新一篇文章的日期 ✓
    （RSS 阅读器用它判断"这个源有没有新东西" ✓ 没有它也能用 ✓ 但有更规范 ✓）
  */
  const 最近 = 文章们[0]?.data.date ?? new Date();

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>水晶生态站</title>
    <link>${站点}/</link>
    <description>呜哇的个人站 —— Wiki / 阅读 / 小工具</description>
    <language>zh-CN</language>
    <lastBuildDate>${最近.toUTCString()}</lastBuildDate>
    <atom:link href="${站点}/rss.xml" rel="self" type="application/rss+xml" />
${项们}
  </channel>
</rss>
`;

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=1800',
    },
  });
};
