#!/usr/bin/env node
/**
 * ============================================================================
 *  check-scripts.mjs —— 「shell 变量名必须是 ASCII」的自动拦截器
 * ============================================================================
 *
 *  为什么值得写这个脚本（真实教训）：
 *    bash 的变量名只允许 [a-zA-Z_][a-zA-Z0-9_]*。
 *    写  脚本目录="$(pwd)"  时，bash 不会把它当赋值，而是**当成一条命令**去执行，
 *    报错长这样：  tools/手机预览.sh: 行 23: 脚本目录=/…/tools: 没有那个文件或目录
 *    —— 这个报错**完全看不出真正原因**，非常费时间。
 *
 *    本项目在 2026-10-14 一天之内因为这个坑栽了 **4 次**
 *    （`for 名 in …`、`原件=…`、`mv "$目录"`、以及交付给用户的 `手机预览.sh`）。
 *    第 4 次最严重：**脚本交到用户手里才发现跑不起来**。
 *    根因是「只手动验证了机制，没有真正运行过交付物」——
 *    所以这里把它变成构建前必然会被发现的问题。
 *
 *  检查两类写法：
 *    ① 赋值：      中文变量=…
 *    ② 引用：      $中文变量  或  ${中文变量}
 *
 *  用法：
 *    node tools/check-scripts.mjs        # 有问题则退出码 1
 *    （已挂进 site/package.json 的 prebuild）
 *
 *  豁免方式：
 *    在该行加注释  /* check-scripts-allow *\/  即可跳过。
 * ============================================================================
 */

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const 本脚本路径 = fileURLToPath(import.meta.url);
const 项目根 = join(本脚本路径, '..', '..');

/** 递归收集 .sh 文件（跳过 node_modules / .pkgcache / .git） */
function 收集脚本(目录) {
  const 结果 = [];
  let 条目们;
  try {
    条目们 = readdirSync(目录, { withFileTypes: true });
  } catch {
    return 结果;
  }
  for (const 条目 of 条目们) {
    const 全路径 = join(目录, 条目.name);
    if (条目.isDirectory()) {
      if (['node_modules', '.pkgcache', '.git', 'dist', '.astro'].includes(条目.name)) continue;
      结果.push(...收集脚本(全路径));
    } else if (条目.isFile() && extname(条目.name) === '.sh') {
      结果.push(全路径);
    }
  }
  return 结果;
}

const 非ASCII = /[^\x00-\x7F]/;
const 豁免标记 = 'check-scripts-allow';

/**
 * 判断一行里是否有「中文变量名」。
 *
 * ⚠️ 两条必须注意的细节（都来自真实误报）：
 *  ① **shell 赋值等号两边不能有空格**。`名字 = 值` 不是 shell 赋值，
 *     而是**内嵌的 Python/JS 代码**（本项目 `build-fonts.sh` 就内嵌了 Python，
 *     里面 `候选 = [...]` 这类中文变量在 Python 里完全合法）。
 *     所以正则必须是 `^\s*([^\s=]+)=`（等号前不许有空白）。
 *  ② **引号 heredoc 里的内容不做展开**，`$中文` 在那里只是普通文本，
 *     也要跳过（见下面的 heredoc 跟踪）。
 */
function 找问题(行) {
  const 问题 = [];

  // ① 赋值：只认 shell 那种「名字=值」（等号前无空白）
  const 赋值 = 行.match(/^\s*([^\s=]+)=/);
  if (赋值 && 非ASCII.test(赋值[1])) {
    问题.push(`赋值给中文变量「${赋值[1]}」`);
  }

  // ② 引用：$中文  或  ${中文}
  for (const m of 行.matchAll(/\$\{?([^\x00-\x7F\s}]+)/g)) {
    问题.push(`引用了中文变量「$${m[1]}」`);
  }

  return 问题;
}

/** heredoc 起始行：<<EOF / <<'EOF' / <<-"EOF" …；只关心带引号的（内容不展开） */
const HEREDOC起始 = /<<-?\s*(['"])([A-Za-z_][A-Za-z0-9_]*)\1/;

const 脚本们 = [...收集脚本(join(项目根, 'tools')), ...收集脚本(项目根)];
const 去重后 = [...new Set(脚本们)];

console.log('🐚 检查「shell 脚本里的变量名是不是 ASCII」…');
console.log(`   扫描 ${去重后.length} 个 .sh 文件`);

const 全部问题 = [];

for (const 文件 of 去重后) {
  let 内容;
  try {
    内容 = readFileSync(文件, 'utf-8');
  } catch {
    continue;
  }

  let heredoc结束标记 = null; // 非空表示当前处于「引号 heredoc」内部
  let 跳过了多少行 = 0;

  内容.split('\n').forEach((行, 序号) => {
    // 处于引号 heredoc 内部：只找结束标记
    if (heredoc结束标记 !== null) {
      if (行.trim() === heredoc结束标记) heredoc结束标记 = null;
      跳过了多少行++;
      return;
    }
    // 遇到引号 heredoc 起始：记录结束标记，后续内容跳过
    const 起始 = 行.match(HEREDOC起始);
    if (起始) {
      heredoc结束标记 = 起始[2];
      return;
    }
    if (行.includes(豁免标记)) return;
    const 问题 = 找问题(行);
    if (问题.length > 0) {
      全部问题.push({
        文件: relative(项目根, 文件),
        行号: 序号 + 1,
        说明: 问题.join('；'),
        原文: 行.trim().slice(0, 80),
      });
    }
  });

  if (跳过了多少行 > 0) {
    console.log(`   （${relative(项目根, 文件)} 中有 ${跳过了多少行} 行在引号 heredoc 内，已跳过）`);
  }
}

if (全部问题.length === 0) {
  console.log('   ✅ 通过：所有 shell 变量名都是 ASCII');
  process.exit(0);
}

console.log(`\n   ❌ 发现 ${全部问题.length} 处中文变量名（bash 不支持，运行时会报「没有那个文件或目录」）：\n`);
for (const p of 全部问题) {
  console.log(`   ${p.文件}:${p.行号}   ${p.说明}`);
  console.log(`      ${p.原文}`);
}
console.log(`
   怎么修：
     把 shell 变量名改成 ASCII，例如  脚本目录 → SCRIPT_DIR、端口 → PORT。
     （**显示给用户的中文文案不用改**，只有变量名必须是 ASCII。）

   为什么必须改：
     bash 变量名只允许 [a-zA-Z_][a-zA-Z0-9_]*。
     \`脚本目录="…"\` 不会被当成赋值，而是被当成"执行一条名叫『脚本目录=…』的命令"，
     报错是 \`没有那个文件或目录\` —— 完全看不出真正原因。

   确需保留：在该行加注释  ${豁免标记}
`);
process.exit(1);
