/**
 * robots.txt（2026-10-17）
 *
 * 生成 `https://www.awuwa.fun/robots.txt` ✓
 * 内容由 `src/lib/站点开关.ts` 决定 ✓ —— 改那一个开关，这里自动跟着变 ✓
 *
 * 两类规则：
 *   ① **AI 爬虫全部拒绝** ✓（用户 2026-10-17 明确要求）
 *   ② **普通搜索引擎**：测试期禁止收录文章 ✗，定稿后放开 ✓
 */

import type { APIRoute } from 'astro';
import { 允许索引, AI爬虫 } from '../lib/站点开关';

const 站点 = 'https://www.awuwa.fun';

export const GET: APIRoute = () => {
  const 行: string[] = [];

  // ① AI 爬虫：一个个单独写 ✓（robots.txt 不支持通配多个名字 ✓）
  for (const 名 of AI爬虫) {
    行.push(`User-agent: ${名}`, 'Disallow: /', '');
  }

  // ② 普通搜索引擎
  行.push('User-agent: *');
  行.push('Allow: /');
  行.push('Disallow: /pagefind/');
  if (!允许索引) {
    // 测试期：文章页、RSS、sitemap 都不让抓 ✓（RSS/sitemap 会暴露全部文章标题 ✗）
    行.push('Disallow: /read/');
    行.push('Disallow: /rss.xml');
    行.push('Disallow: /sitemap.xml');
  }
  行.push('');
  行.push(`Sitemap: ${站点}/sitemap.xml`);
  行.push('');

  return new Response(行.join('\n'), {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=600',
    },
  });
};
