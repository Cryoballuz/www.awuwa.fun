/**
 * 站点地图 sitemap（2026-10-17）
 *
 * 产出 `https://www.awuwa.fun/sitemap.xml` ✓
 * 给搜索引擎（Google / Bing / 百度…）看的清单 ✓
 *   → 让它们知道"本站有哪些页面" ✓ 新文章能被**尽快收录** ✓
 *
 * ⚠️ 网址算法必须与 `read/[...slug].astro` 的 `getStaticPaths()` **完全一致** ✗
 *    （RSS 那次就栽在这上 ✗ 生成了死链 ✗ 见 docs/08）
 *
 * 关于 `<priority>` / `<changefreq>`：
 *   主流搜索引擎**早已明确忽略**它们 ✗
 *   → 不写 ✓ 少即是多 ✓
 * 只写 `<lastmod>` ✓ —— 这个它们**真的用** ✓
 */

import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { 生成网址, 去重网址 } from '../lib/网址';
import { 文章可收录 } from '../lib/站点开关';

const 站点 = 'https://www.awuwa.fun';

export const GET: APIRoute = async () => {
  const 全部 = await getCollection('posts', ({ data }) => !data.draft);

  // 与文章页同一套排序 ✓（否则重名后缀可能与实际产物不一致 ✗）
  const 排序后 = [...全部].sort((a, b) => {
    const 差 = b.data.date.valueOf() - a.data.date.valueOf();
    return 差 !== 0 ? 差 : a.id.localeCompare(b.id);
  });

  const 已用 = new Map<string, number>();
  /*
    ⚠️ 测试期（`允许索引 = false`）**不把文章写进 sitemap** ✗
       sitemap 是"主动告诉搜索引擎去抓" ✓ 测试期不该这么做 ✓
       定稿后把 `src/lib/站点开关.ts` 里的开关改成 true ✓ 这里自动恢复 ✓
  */
  const 可收录文章 = 文章可收录 ? 排序后 : [];

  const 文章项 = 可收录文章.map((e) => {
    const 网址 = 去重网址(已用, 生成网址([e.data.slug, e.data.title], e.id));
    const 日 = e.data.date.toISOString().slice(0, 10);
    return [
      '  <url>',
      `    <loc>${站点}/read/${网址}/</loc>`,
      `    <lastmod>${日}</lastmod>`,
      '  </url>',
    ].join('\n');
  });

  /*
    固定页面 ✓
    lastmod 用"最新一篇文章的日期" ✓ —— 列表页会随文章更新而变 ✓
    （首页同理 ✓ 它展示的是最新内容 ✓）
  */
  const 最新日 = (排序后[0]?.data.date ?? new Date()).toISOString().slice(0, 10);
  const 固定项 = ['/', '/read/', '/tools/']
    .map((路径) =>
      ['  <url>', `    <loc>${站点}${路径}</loc>`, `    <lastmod>${最新日}</lastmod>`, '  </url>'].join('\n'),
    )
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${固定项}
${文章项.join('\n')}
</urlset>
`;

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=1800',
    },
  });
};
