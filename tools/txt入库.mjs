/*
  ── 本地 txt 入库（阶段 C，2026-10-22）────────────────────────────
  用途：**本地预览**时把一份 txt 直接变成站点内容，不经过仓库
  用法：node tools/txt入库.mjs <txt 路径> [书名]

  产出：site/src/content/posts/<书名>/index.md
  ⚠️ 这只是一个本地测试入口 ✗ 正式上架仍然走仓库（同步脚本）
*/
import { readFileSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { 解码, 纯文本转马克多恩 } from './文本.mjs';

const 站点 = fileURLToPath(new URL('../site/', import.meta.url));

export function 入库(路径, 书名) {
  const 名 = 书名 || basename(路径).replace(/\.[^.]+$/, '');
  const 原文 = 解码(readFileSync(路径));
  const 正文 = 纯文本转马克多恩(原文);

  const 目录 = join(站点, 'src/content/posts', 名);
  if (existsSync(目录)) rmSync(目录, { recursive: true, force: true });
  mkdirSync(目录, { recursive: true });

  const 头 = [
    '---',
    `title: ${JSON.stringify(名)}`,
    `date: ${JSON.stringify(new Date().toISOString().slice(0, 10))}`,
    `slug: ${JSON.stringify(名)}`,
    '---',
    '',
  ].join('\n');
  writeFileSync(join(目录, 'index.md'), 头 + 正文 + '\n', 'utf8');

  const 章节数 = 正文.split('\n').filter((l) => l.startsWith('# ')).length;
  return { 名, 章节数, 字节: 正文.length };
}

if (process.argv[1] && process.argv[1].endsWith('txt入库.mjs')) {
  const 路径 = process.argv[2];
  if (!路径) {
    console.error('用法：node tools/txt入库.mjs <txt 路径> [书名]');
    process.exit(1);
  }
  const 结果 = 入库(路径, process.argv[3]);
  console.log(`  ✅ ${结果.名}：识别 ${结果.章节数} 个章节，正文 ${结果.字节} 字`);
}
