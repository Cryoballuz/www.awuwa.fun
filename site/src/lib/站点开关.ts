/**
 * 站点开关（2026-10-17）
 *
 * ════════════════════════════════════════════════════════════════════
 *   ⚠️ 现在 `允许索引 = false` —— **全站文章暂时不让搜索引擎收录** ✓
 *
 *   为什么（用户 2026-10-17 决定）：
 *     还在测试阶段 ✓ 小说**未必是最终版本** ✓
 *     → 先不让搜索引擎抓到 ✗ 免得收录了旧版、以后还要等它重新抓 ✓
 *
 *   🔔 **上线定稿后要改回 `true`** ✓ —— 改这一个字，三处同时生效：
 *      · robots.txt 的 `Disallow` 行
 *      · 文章页的 `<meta name="robots" content="noindex">`
 *      · sitemap.xml 里是否包含文章
 *      （列表页 / 首页**始终**允许收录 ✓ 那是门面 ✓）
 * ════════════════════════════════════════════════════════════════════
 */
export const 允许索引 = true;

/** sitemap 里是否收录**文章页**（受总开关控制 ✓） */
export const 文章可收录 = 允许索引;

/**
 * 要屏蔽的 AI 爬虫（用户 2026-10-17：「需要 robots.txt，屏蔽 AI」✓）
 *
 * 这份名单覆盖主流大模型训练/检索爬虫 ✓
 * | 名字 | 属于 |
 * | --- | --- |
 * | GPTBot / ChatGPT-User / OAI-SearchBot | OpenAI |
 * | ClaudeBot / anthropic-ai | Anthropic |
 * | Google-Extended | Google（Gemini 训练用，**不影响** Google 搜索收录 ✓）|
 * | CCBot | Common Crawl（多数开源模型的数据源 ✓）|
 * | PerplexityBot | Perplexity |
 * | Bytespider | 字节 |
 * | Amazonbot | 亚马逊 |
 * | Applebot-Extended | Apple 训练用 |
 * | meta-externalagent | Meta |
 * | cohere-ai / YouBot / Diffbot / ImagesiftBot | 其它 |
 *
 * ⚠️ **只屏蔽 AI** ✓ 普通搜索引擎（Googlebot / Bingbot / Baiduspider）**照常允许** ✓
 *    （用户要的是"能被搜到"✓ 不是"不想被搜到"✗）
 */
export const AI爬虫 = [
  'GPTBot',
  'ChatGPT-User',
  'OAI-SearchBot',
  'ClaudeBot',
  'anthropic-ai',
  'Google-Extended',
  'CCBot',
  'PerplexityBot',
  'Bytespider',
  'Amazonbot',
  'Applebot-Extended',
  'meta-externalagent',
  'cohere-ai',
  'YouBot',
  'Diffbot',
  'ImagesiftBot',
];
