#!/usr/bin/env node
/**
 * ============================================================================
 *  check-colors.mjs —— 「颜色不许写死」的自动拦截器
 * ============================================================================
 *
 *  规则（来自 docs/02-technical-spec.md §7.1 与 docs/03-design-spec.md §2.5）：
 *    全站所有颜色【只能】来自 site/src/styles/tokens.css。
 *    任何其它文件里出现写死的颜色字面量，一律报错，并指出文件名与行号。
 *
 *  为什么值得写这个脚本：
 *    Kasymas 项目踩过「深色模式下某一块还是白底」的坑，靠肉眼发现太晚。
 *    这里把它变成构建前就能拦住的问题——「深色下有没有浅色残留」不再需要肉眼找。
 *
 *  用法：
 *    node tools/check-colors.mjs          # 检查，有问题则退出码 1
 *    （已挂进 site/package.json 的 prebuild，pnpm build 前会自动跑）
 *
 *  豁免方式：
 *    在确实需要写死颜色的那一行加注释  /* check-colors-allow *\/  即可跳过该行。
 *    ⚠️ 请谨慎使用：每用一次，就少一道防线。
 * ============================================================================
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const 本脚本 = fileURLToPath(import.meta.url);
const 项目根 = join(本脚本, '..', '..');
const 扫描根 = join(项目根, 'site', 'src');

// 唯一允许出现颜色字面量的文件
const 白名单 = [join(项目根, 'site', 'src', 'styles', 'tokens.css')];

// 需要扫描的文本类文件
const 扫描后缀 = new Set(['.css', '.astro', '.js', '.mjs', '.cjs', '.ts', '.mts', '.jsx', '.tsx']);

// 明确跳过的目录
const 跳过目录 = new Set(['node_modules', 'dist', '.astro', '.git', '.pkgcache']);

const 豁免标记 = 'check-colors-allow';

// 颜色字面量：
//   1) #rgb / #rgba / #rrggbb / #rrggbbaa
//   2) rgb() / rgba() / hsl() / hsla()
const 颜色模式 = [
  { 名: '十六进制颜色', 正则: /#[0-9a-fA-F]{8}\b|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{4}\b|#[0-9a-fA-F]{3}\b/g },
  { 名: 'rgb/hsl 颜色', 正则: /\b(?:rgba?|hsla?)\s*\(/g },
];

function 遍历(目录, 结果 = []) {
  for (const 项 of readdirSync(目录)) {
    if (跳过目录.has(项)) continue;
    const 完整 = join(目录, 项);
    const st = statSync(完整);
    if (st.isDirectory()) 遍历(完整, 结果);
    else if (扫描后缀.has(extname(项))) 结果.push(完整);
  }
  return 结果;
}

const 违规 = [];

let 文件列表;
try {
  文件列表 = 遍历(扫描根);
} catch {
  console.error(`\n❌ 找不到要扫描的目录：${扫描根}`);
  console.error('   是不是还没建站？本项目结构见 docs/02-technical-spec.md §2.2\n');
  process.exit(1);
}

for (const 文件 of 文件列表) {
  if (白名单.includes(文件)) continue;

  const 文本 = readFileSync(文件, 'utf8');
  const 行们 = 文本.split('\n');

  行们.forEach((行内容, i) => {
    if (行内容.includes(豁免标记)) return;
    for (const { 名, 正则 } of 颜色模式) {
      正则.lastIndex = 0;
      const 命中 = 行内容.match(正则);
      if (命中) {
        违规.push({
          文件: relative(项目根, 文件).split(sep).join('/'),
          行号: i + 1,
          片段: 命中.join(' '),
          原文: 行内容.trim().slice(0, 100),
          类型: 名,
        });
      }
    }
  });
}

console.log('\n🎨 检查「颜色是否只来自 tokens.css」…');
console.log(`   扫描 ${文件列表.length} 个文件（白名单：1 个）`);

if (违规.length === 0) {
  console.log('   ✅ 通过：没有任何文件写死颜色\n');
  process.exit(0);
}

console.error(`\n   ❌ 发现 ${违规.length} 处写死的颜色：\n`);
for (const v of 违规) {
  console.error(`   ${v.文件}:${v.行号}   ${v.类型}「${v.片段}」`);
  console.error(`      ${v.原文}`);
}
console.error(`
   怎么修：
     1. 把颜色挪进 site/src/styles/tokens.css，定义成一个 --变量；
     2. 在原处改用 var(--变量)。
   规则出处：docs/03-design-spec.md §2.5「颜色不许有第二个来源」。
   确需豁免：在该行加注释 ${豁免标记}
`);
process.exit(1);
