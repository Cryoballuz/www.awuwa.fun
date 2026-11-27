#!/usr/bin/env node
/**
 * 把 `docs/11-投稿指南.md` 转成一段 HTML，供阅读页的「?」浮窗使用。
 *
 * 为什么这样：用户改指南只改 `.md` ✓ 构建时自动同步 ✓ 不用碰代码 ✓
 * 不用第三方 markdown 库 ✗ —— 这份指南只用得到**段落 / 代码块** ✓
 * 自己写个小转换器 60 行就够 ✓ 也方便加中文标点这类定制 ✓
 *
 * 输出：`site/src/lib/投稿指南内容.ts`（导出 `投稿指南HTML`）
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const 根 = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const 源 = resolve(根, 'docs/11-投稿指南.md');
const 目标 = resolve(根, 'site/src/lib/投稿指南内容.ts');

const 原文 = readFileSync(源, 'utf8').replace(/^\uFEFF/, '');

function 转义(s) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** 行内：只处理 `代码` 和 **粗体** ✓（这份指南只用到这两个）*/
function 行内(s) {
  let t = 转义(s);
  t = t.replace(/`([^`]+)`/g, '<code>$1</code>');
  t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  return t;
}

const 行们 = 原文.split(/\r?\n/);
const 输出 = [];
let i = 0;

while (i < 行们.length) {
  const 行 = 行们[i];

  // 代码块 ``` ... ```
  if (/^```/.test(行)) {
    const 内容 = [];
    i++;
    while (i < 行们.length && !/^```/.test(行们[i])) {
      内容.push(转义(行们[i]));
      i++;
    }
    i++; // 跳过结束的 ```
    输出.push(`<pre><code>${内容.join('\n')}</code></pre>`);
    continue;
  }

  // 空行
  if (!行.trim()) { i++; continue; }

  // 标题（# 开头）
  const 标题 = 行.match(/^(#{1,6})\s+(.*)$/);
  if (标题) {
    const 级 = Math.min(标题[1].length + 2, 6); // 浮窗里从 h3 起 ✓
    输出.push(`<h${级}>${行内(标题[2])}</h${级}>`);
    i++;
    continue;
  }

  // 段落：连续的非空、非特殊行合并 ✓
  const 段 = [];
  while (i < 行们.length && 行们[i].trim() && !/^```/.test(行们[i]) && !/^#{1,6}\s/.test(行们[i])) {
    段.push(行内(行们[i]));
    i++;
  }
  输出.push(`<p>${段.join('')}</p>`);
}

const HTML = 输出.join('\n');
const TS = `/**
 * 投稿指南内容（**自动生成** ✗ 别手改 ✗）
 *
 * 来源：\`docs/11-投稿指南.md\`
 * 生成：\`node tools/生成投稿指南.mjs\`（构建前会自动跑 ✓）
 *
 * 改指南 → 改那个 .md 文件 ✓ 这里会自动更新 ✓
 */
export const 投稿指南HTML = ${JSON.stringify(HTML)};
`;

writeFileSync(目标, TS, 'utf8');
console.log(`✅ 已生成 ${目标.replace(根 + '/', '')}（${HTML.length} 字节）`);
