#!/usr/bin/env node
/**
 * 把仓库根的 spherical_map/ 运行文件同步到 site/public/tools/map/。
 * 站点构建只认 site/public，根目录 spherical_map 不会被自动带走。
 */
import { cpSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const 这里 = dirname(fileURLToPath(import.meta.url));
const 根 = resolve(这里, '..');
const 源 = join(根, 'spherical_map');
const 目标 = join(根, 'site', 'public', 'tools', 'map');
const 运行项 = ['index.html', 'css', 'js', 'vendor', '样例'];

rmSync(目标, { recursive: true, force: true });
mkdirSync(目标, { recursive: true });
for (const 项 of 运行项) cpSync(join(源, 项), join(目标, 项), { recursive: true });
console.log('已同步 spherical_map → site/public/tools/map');
