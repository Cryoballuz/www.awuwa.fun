/**
 * 守卫：注释里不许出现注释定界符
 * ============================================================================
 *
 * 为什么需要这个守卫（2026-10-15 立的）：
 *   我在同一天里**犯了三次**同一个错 —— 在注释里把注释定界符当例子写出来，
 *   结果里面的结束定界符**把注释提前闭合**了，后面的说明文字变成了**代码** →
 *   语法错误、构建失败。
 *
 *   三次分别是：
 *     1. Astro 模板里的 JSX 注释写法
 *     2. 一个 `.astro` 文件里的 HTML 注释
 *     3. `src/lib/全站搜索.ts` 里解释 vite ignore 注释的那段
 *
 *   光靠"记住"没用 —— 所以做成自动检查。
 *
 * 判据：把每个 `/* … 结束定界符` 注释块取出来，看**去掉最外层定界符之后**
 *       还有没有注释定界符。
 *
 * ⚠️ 这个文件自己的注释里也不能写真定界符，所以上面全用文字描述 ——
 *    否则它自己就会被自己拦下来。
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, relative, resolve } from 'node:path';

const 这里 = dirname(fileURLToPath(import.meta.url));
const 站点 = resolve(这里, '../site');
const 起点 = join(站点, 'src');
const 关注后缀 = ['.ts', '.astro', '.css', '.js', '.mjs'];

/** 递归收集文件 */
function 收集(目录, 出 = []) {
  let 项们 = [];
  try {
    项们 = readdirSync(目录);
  } catch {
    return 出;
  }
  for (const 名 of 项们) {
    const 全 = join(目录, 名);
    let 信;
    try {
      信 = statSync(全);
    } catch {
      continue;
    }
    if (信.isDirectory()) 收集(全, 出);
    else if (关注后缀.some((x) => 名.endsWith(x))) 出.push(全);
  }
  return 出;
}

console.log('💬 检查「注释里有没有嵌套的注释定界符」…');

const 名单 = 收集(起点);
const 问题 = [];
const 开 = '/' + '*';
const 闭 = '*' + '/';

for (const 绝对 of 名单) {
  const 文 = readFileSync(绝对, 'utf8');
  // 逐个注释块取出（非贪婪，够用）
  const 正则 = new RegExp('/\\*[\\s\\S]*?\\*/', 'g');
  let m;
  while ((m = 正则.exec(文)) !== null) {
    const 内 = m[0].slice(2, -2);
    if (内.includes(开) || 内.includes(闭)) {
      const 行 = 文.slice(0, m.index).split('\n').length;
      问题.push(`${relative(站点, 绝对)}:${行}`);
      break; // 一个文件报一次就够
    }
  }
}

console.log(`   扫描 ${名单.length} 个文件`);

if (问题.length > 0) {
  console.error('   ❌ 这些文件的注释里出现了注释定界符（会让注释提前闭合）：');
  for (const p of 问题) console.error(`        ${p}`);
  console.error('      改法：把定界符换成文字描述（例如「斜杠星号」），或用零宽字符断开。');
  process.exit(1);
}

console.log('   ✅ 通过：注释里没有嵌套的定界符');
