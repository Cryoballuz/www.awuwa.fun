#!/usr/bin/env node
/**
 * 同步投稿仓库 → 网站内容（阶段 5 · 2026-10-17）
 *
 * 用法：
 *   node tools/同步仓库.mjs                # 读默认路径
 *   node tools/同步仓库.mjs --仓库 <路径>   # 指定别的路径
 *   node tools/同步仓库.mjs --检查          # 只看报告，不写任何文件
 *
 * 规范见 `docs/10-投稿仓库规范.md` ✓ 一句话就是：
 *   **books / covers / summaries 三个文件夹里，同名 = 同一本书** ✓
 *
 * 设计原则：
 *   · **只读仓库** ✓ 作者的原始文件一个字都不改 ✓
 *   · 孤儿文件（没有对应正文的封面/简介）**只警告、不报错** ✓
 *   · 生成物可随时删了重建 ✓（`site/src/content/posts/` 视为产物 ✓）
 *   · 输出一份**人话报告** ✓（收了几本 / 忽略了什么 / 哪里对不上）
 */

import { 解码, 纯文本转马克多恩 } from './文本.mjs';
import { 解析EPUB } from './epub解析.mjs';
import { 入库 as epub入库 } from './epub入库.mjs';
import { readdirSync, readFileSync, writeFileSync, mkdirSync, rmSync, copyFileSync, existsSync } from 'node:fs';
import { join, extname, basename, resolve, dirname } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const 本文件目录 = dirname(fileURLToPath(import.meta.url));
const 项目根 = resolve(本文件目录, '..');
const 站点内容 = join(项目根, 'site', 'src', 'content', 'posts');
const 封面目录 = join(项目根, 'site', 'public', 'covers');

/** 默认的仓库路径（用户 2026-10-17 建立的） */
const 默认仓库 = '/home/yuan_msa/文档/www.awuwa.fun';

// ── 命令行参数 ────────────────────────────────────────────────
const 参数 = process.argv.slice(2);
function 取值(名, 兜底) {
  const i = 参数.indexOf(名);
  return i >= 0 && 参数[i + 1] ? 参数[i + 1] : 兜底;
}
const 仓库 = resolve(取值('--仓库', 默认仓库));
const 只检查 = 参数.includes('--检查');

const 支持封面 = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const 支持正文 = new Set(['.md', '.markdown', '.txt']);

// ── 小工具 ────────────────────────────────────────────────────
const 报告 = { 收录: [], 忽略: [], 警告: [], 错误: [] };

/** 去掉扩展名、统一小写 → 用作"配对键" */
function 配对键(文件名) {
  return basename(文件名, extname(文件名)).trim().toLowerCase();
}

/** 默认忽略：以 . 开头的文件（.gitkeep / .DS_Store 等） */
function 该忽略(文件名) {
  return 文件名.startsWith('.');
}



/** 读某个目录里的文件（按扩展名过滤） */
function 读目录(子目录, 允许扩展名) {
  const 目录 = join(仓库, 子目录);
  if (!existsSync(目录)) return new Map();
  const 表 = new Map();
  for (const 名 of readdirSync(目录)) {
    if (该忽略(名)) continue;
    const 路径 = join(目录, 名);
    const 扩展 = extname(名).toLowerCase();
    if (!允许扩展名.has(扩展)) {
      报告.警告.push(`${子目录}/${名}：扩展名 ${扩展 || '（无）'} 不认识，已跳过`);
      continue;
    }
    表.set(配对键(名), { 名, 路径 });
  }
  return 表;
}

/** 取文件的 git 最后提交时间（拿不到返回 null） */
function git时间(路径) {
  try {
    const 出 = execFileSync('git', ['log', '-1', '--format=%cI', '--', 路径], {
      cwd: 仓库,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    return 出 || null;
  } catch {
    return null;
  }
}

/**
 * 从一段 markdown 里解析"键：值"头（**全角冒号优先**，半角也认）
 * 返回 { 键值, 余下正文 }
 */
function 解析头部(文本) {
  const 行们 = 文本.replace(/^\uFEFF/, '').split(/\r?\n/);
  const 键值 = {};
  let 游标 = 0;
  for (; 游标 < 行们.length; 游标++) {
    const 行 = 行们[游标].trim();
    if (!行) {
      /*
        ⚠️ **空行不终止头部** ✗ —— 用户 2026-10-17 的简介文件每个键值之间都有空行 ✓
           一遇空行就停 ✗ 只能读到第一个键 ✗（实测踩过 ✓）
        → 空行**跳过** ✓ 真正的结束标志是"遇到第一行不是键值的东西" ✓

        ⚠️⚠️ 这里**绝对不能写 `游标++`** ✗
           因为 `for (; 游标 < n; 游标++)` 自己会加 ✗ 再加一次就是**双重自增** ✗
           → 每遇一个空行就**多跳一行** ✗ 实测症状：
             简介里 `作者` 和 `连载状态` 之间有空行 → 直接跳过 `连载状态` ✗
             结果只读到 `作者` 一个键、简介正文全空 ✗
      */
      continue;
    }
    /*
      用 indexOf 找冒号 ✓ **不用正则的 `$`** ✗
      （2026-10-17 踩过：正则 `(.+)$` 没加 `m` 标志时 `$` 是"整个字符串末尾" ✗
        多行文本永远匹配不上 ✗ 结果只读到第一行 ✗）
    */
    let 冒号位置 = 行.indexOf('：');
    if (冒号位置 < 0) 冒号位置 = 行.indexOf(':');
    if (冒号位置 <= 0 || 冒号位置 > 12) break; // 不像键值行 → 头部结束 ✓

    const 键 = 行.slice(0, 冒号位置).trim();
    const 值 = 行.slice(冒号位置 + 1).trim();
    if (!键 || !值) break;
    键值[键] = 值;
  }
  return { 键值, 余下正文: 行们.slice(游标).join('\n') };
}

/**
 * 从正文取书名：**只看第一个非空行** ✓ 不全文扫描 ✗
 *
 * 为什么：本站**章节也是 h1** ✓（用户 2026-10-17 指出 ✓）
 * 全文扫描会把第一个章节（如 `# 0 引子`）当成书名 ✗ —— 实测踩过 ✗
 * 只有"第一行就是 `# xxx`"才可能是书名 ✓ 否则返回 null ✓ 由文件名兜底 ✓
 */
function 找标题(正文) {
  for (const 行 of 正文.split(/\r?\n/)) {
    const t = 行.trim();
    if (!t) continue;
    const m = t.match(/^#\s+(.+?)\s*$/);
    return m ? m[1].trim() : null;
  }
  return null;
}

/** 截取摘要：去掉 markdown 记号，取前 N 字 */
function 截摘要(文本, N = 160) {
  const 干净 = 文本
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[*_`>~]/g, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return 干净.length > N ? 干净.slice(0, N).trim() + '…' : 干净;
}

/** 把日期规范成 YYYY-MM-DD 能解析的形式 */
function 规范日期(原文) {
  if (!原文) return null;
  const s = 原文.trim().replace(/[年/.]/g, '-').replace(/月/g, '-').replace(/日/g, '');
  const t = Date.parse(s);
  if (Number.isNaN(t)) return null;
  return new Date(t).toISOString().slice(0, 10);
}

// ── 主流程 ────────────────────────────────────────────────────
function 主() {
  if (!existsSync(仓库)) {
    console.error(`❌ 找不到仓库：${仓库}`);
    process.exit(1);
  }

  console.log(`📚 同步仓库：${仓库}`);
  console.log(`   ${只检查 ? '【只检查模式：不写任何文件】' : '【正式同步】'}\n`);

  const 正文表 = 读目录('books', 支持正文);
  const 封面表 = 读目录('covers', 支持封面);
  const 简介表 = 读目录('summaries', 支持正文);

  // 孤儿：有封面/简介，但没有同名正文 ✗
  for (const [键, v] of 封面表) {
    if (!正文表.has(键)) {
      报告.忽略.push(`covers/${v.名}（没有同名的正文，不显示）`);
      封面表.delete(键);
    }
  }
  for (const [键, v] of 简介表) {
    if (!正文表.has(键)) {
      报告.忽略.push(`summaries/${v.名}（没有同名的正文，不显示）`);
      简介表.delete(键);
    }
  }

  const 结果 = [];

  for (const [键, 正文项] of 正文表) {
    const 正文扩展 = extname(正文项.名).toLowerCase();
    let 原文 = 解码(readFileSync(正文项.路径));
    if (正文扩展 === '.txt') 原文 = 纯文本转马克多恩(原文);
    const 简介项 = 简介表.get(键) ?? null;
    const 封面项 = 封面表.get(键) ?? null;

    const 正文头 = 解析头部(原文);
    const 简介头 = 简介项 ? 解析头部(解码(readFileSync(简介项.路径))) : { 键值: {}, 余下正文: '' };

    // 书名：简介 → 正文 `# 标题` → 文件名
    /*
      书名：① 简介里写 `书名：` ② 正文里写 `书名：` ③ **文件名** ✓
      ⚠️ **不再**从正文的 `# ` 猜 ✗ —— 本站章节也是 h1 ✗ 会猜成"0 引子" ✗（实测踩过 ✓）
    */
    const 书名 = 简介头.键值['书名'] ?? 正文头.键值['书名'] ?? 配对键(正文项.名);

    // 作者：简介 → 正文 → 无
    const 作者 = 简介头.键值['作者'] ?? 正文头.键值['作者'] ?? '';

    // 日期：简介 → 正文 → git
    const 日期 =
      规范日期(简介头.键值['日期']) ??
      规范日期(正文头.键值['日期']) ??
      规范日期(git时间(正文项.路径)?.slice(0, 10)) ??
      new Date().toISOString().slice(0, 10);

    // 简介文本：简介文件的"余下正文"，没有就从正文截
    // 简介正文：去掉「【简介】」这类小标题 ✓（用户文件里用方括号分段 ✓）
    const 简介原始 = 简介头.余下正文.replace(/^[【\[][^】\]]{1,10}[】\]]\s*$/gm, '').trim();
    /*
      ⚠️ 这里存**全文** ✓ 不截断 ✗
      用户 2026-10-17：「既然把书名加载到了阅读器，不妨把简介也加载进去」
      → 文章页要显示**完整简介** ✓
      列表卡片那边**自己**会截（`取摘要(..., 160)` ✓ 在 Astro 里 ✓）
    */
    const 简介文本 = (简介原始 || 正文头.余下正文).replace(/\s+/g, ' ').trim();

    // 标签
    const 标签原文 = 简介头.键值['标签'] ?? 正文头.键值['标签'] ?? '';
    const 标签 = 标签原文
      ? 标签原文
          .split(/[,，、\s]+/)
          .map((x) => x.trim())
          .filter(Boolean)
      : [];

    // 封面：拷到 public/covers/<键>.<扩展名>
    let 封面地址 = null;
    if (封面项) {
      const 扩展 = extname(封面项.名).toLowerCase();
      封面地址 = `/covers/${键}${扩展}`;
      if (!只检查) {
        mkdirSync(封面目录, { recursive: true });
        copyFileSync(封面项.路径, join(封面目录, `${键}${扩展}`));
      }
    }

    结果.push({ 键, 书名, 作者, 日期, 简介文本, 标签, 封面地址, 正文项, 正文头 });
  }

  // ── 护栏：仓库里一本书都没有时，**绝不**清空站内现有内容 ✗ ──
  //    （2026-10-17 实测踩过 ✗：仓库还是空的就跑正式同步 → 把 4 篇文章全清了 ✗）
  // ⚠️ 也要数 epubs/（阶段 C）：只有 epub 的仓库不能算空 ✓
  const epub目录 = join(仓库, 'epubs');
  const epub数量 = existsSync(epub目录)
    ? readdirSync(epub目录).filter((n) => extname(n).toLowerCase() === '.epub').length
    : 0;
  if (结果.length === 0 && epub数量 === 0 && !参数.includes('--强制')) {
    console.error('\n🛑 仓库里一本书都没有 —— 拒绝执行 ✗');
    console.error('   如果确实想把站内清空，请加 --强制 ✓');
    console.error('   （现有内容原样保留 ✓ 没有动任何文件 ✓）');
    process.exit(2);
  }

  // ── 写内容文件 ─────────────────────────────────────────────
  if (!只检查) {
    rmSync(站点内容, { recursive: true, force: true });
    mkdirSync(站点内容, { recursive: true });
  }

  for (const r of 结果) {
    /*
      ⚠️ **保留** `# 书名` 那一行 ✓ 不要删 ✗
      用户 2026-10-17 指出：本站**一直用一级标题当章节** ✓
        · `ReaderUI.astro:1135`：目录 = `querySelectorAll('.正文 h1')`
          注释原话「本书 45 个 h1 = 书名 + 44 章」→ **书名也算目录的一项** ✓
        · `src/lib/摘要.ts` 的 `正文自带标题()`：正文以 `# ` 开头时，
          文章页**自动跳过**它 ✓ 不会出现两个标题 ✓
      → 所以由站点自己处理 ✓ 脚本**原样保留** ✓
    */
    let 正文 = r.正文头.余下正文.trim();

    /*
      ⚠️⚠️ 必须在开头补回 `# 书名` ✗ 否则会**吞掉第一章** ✗
      站点的 `src/lib/摘要.ts` 里：
          export function 正文自带标题(正文) { return 正文.startsWith('# '); }
      它为 true 时，文章页会**跳过正文的第一个 h1** ✓（本来是跳过"书名"那一行 ✓）
      但用户 2026-10-17 把书名从正文里删掉了 ✗
      → 第一个 h1 变成了 `# 0 引子` ✗ → **引子整章会被隐藏** ✗
      所以这里统一补一行 `# 书名` ✓ 保证被跳过的永远是书名 ✓
      （标题已在 frontmatter 里 ✓ 页面自己会画 ✓ 这一行只当"占位"用 ✓）
    */
    // 只有当"第一个非空行就是 `# 书名`"时才不补 ✓ 否则一律补 ✗
    //（用户 2026-10-17 把书名从正文里删掉了 ✓ 正文以 `# 0 引子` 开头 ✗
    //  如果只判断 `/^#\s+/` ✗ 会被章节标题"骗"过去 ✗ → 引子被吞 ✗ 书名也没了 ✗）
    const 首行 = 正文.split(/\r?\n/).find((l) => l.trim()) ?? '';
    const 首行就是书名 = /^#\s+/.test(首行) && 首行.replace(/^#\s+/, '').trim() === r.书名;
    if (!首行就是书名) {
      正文 = `# ${r.书名}\n\n${正文}`;
    }

    /*
      ── 简介的**位置**（用户 2026-10-18）─────────────────────────
      用户要的顺序是：
          书名
          简介
          ---（分隔线，作者自己打的）
      而 `.文首`（放简介的地方）在正文**之前** ✗
      只有把简介插进**正文内部**、紧跟书名之后 ✓ 顺序才对 ✓
      → 所以：
        · 简介写进正文 ✓（页面那边有"正文已含简介就不再显示"的判断 ✓ 不会重复 ✓）
        · 页面不再自己画简介 ✗
    */
    {
      const 行们2 = 正文.split(/\r?\n/);
      const 首标题位置 = 行们2.findIndex((l) => /^#\s+/.test(l));
      if (首标题位置 >= 0) {
        // 顺序：书名 → 简介 → 日期 → 正文 ✓（用户 2026-10-18 要的顺序 ✓）
        const 插入 = [];
        if (r.简介文本) 插入.push('', r.简介文本);
        if (r.日期) 插入.push('', `<time datetime="${r.日期}">${r.日期}</time>`);
        /*
          ── 分隔线（用户 2026-10-19）──────────────────────────────
          「书名和书籍简介是自动加载到阅读器的，
            而我希望书籍简介和正文之间有一个分隔线 ---」
          → 简介 + 日期之后 ✓ 正文之前 ✗ 插一条 `---` ✓（markdown 分隔线 ✓）
          注意：作者自己打的 `---` **不冲突** ✓ 这条是"元信息区"与"正文"的界 ✓
        */
        if (插入.length) 插入.push('', '---');
        if (插入.length) {
          行们2.splice(首标题位置 + 1, 0, ...插入);
          正文 = 行们2.join('\n');
        }
      }
    }

    // frontmatter 里的字符串要转义引号
    const 引 = (s) => JSON.stringify(String(s));

    const 头 = [
      '---',
      `title: ${引(r.书名)}`,
      `date: ${r.日期}`,
      r.作者 ? `author: ${引(r.作者)}` : null,
      r.简介文本 ? `summary: ${引(r.简介文本)}` : null,
      r.封面地址 ? `cover: ${引(r.封面地址)}` : null,
      r.标签.length ? `tags: [${r.标签.map(引).join(', ')}]` : null,
      `slug: ${引(r.键)}`,
      '---',
      '',
    ]
      .filter((x) => x !== null)
      .join('\n');

    if (!只检查) {
      const 目录 = join(站点内容, r.键);
      mkdirSync(目录, { recursive: true });
      writeFileSync(join(目录, 'index.md'), 头 + 正文 + '\n', 'utf8');
    }

    报告.收录.push(
      `${r.书名}${r.作者 ? '（' + r.作者 + '）' : ''} · ${r.日期} · ${r.正文项.名}` +
        (r.封面地址 ? ' · 有封面' : ' · 无封面') +
        (r.简介文本 ? '' : ' · 无简介'),
    );
  }

  // ── 报告 ──────────────────────────────────────────────────
  /*
    ── EPUB 入库（阶段 C，2026-10-22）────────────────────────────
    目录：仓库根下的 `epubs/`
    用户定：**有 epub 就优先用 epub**
      · 同名 md 先处理，epub 后处理并覆盖 → 效果就是 epub 优先
      · 封面、简介也以 epub 自带为准
    `--检查` 模式下只解析、不写盘
  */
  {
    const epub目录 = join(仓库, 'epubs');
    if (existsSync(epub目录)) {
      for (const 名 of readdirSync(epub目录)) {
        if (该忽略(名)) continue;
        if (extname(名).toLowerCase() !== '.epub') {
          报告.警告.push(`epubs/${名}：不是 .epub 文件，已跳过`);
          continue;
        }
        const 键 = 配对键(名);
        try {
          if (只检查) {
            const 书 = 解析EPUB(join(epub目录, 名));
            报告.收录.push(`${键}（${书.作者 || '佚名'}） · epub · ${书.章节.length} 章`);
          } else {
            const 结果 = epub入库(join(epub目录, 名), { 书名: 键 });
            报告.收录.push(`${键}（epub） · ${结果.章节数} 章`);
          }
        } catch (错) {
          报告.警告.push(`epubs/${名}：解析失败（${错 instanceof Error ? 错.message : 错}）`);
        }
      }
    }
  }

  console.log(`✅ 收录 ${报告.收录.length} 本：`);
  for (const 行 of 报告.收录) console.log(`   · ${行}`);

  if (报告.忽略.length) {
    console.log(`\n⏭  忽略 ${报告.忽略.length} 个（没有对应正文 ✓ 正常现象 ✓）：`);
    for (const 行 of 报告.忽略) console.log(`   · ${行}`);
  }
  if (报告.警告.length) {
    console.log(`\n⚠️  警告 ${报告.警告.length} 条：`);
    for (const 行 of 报告.警告) console.log(`   · ${行}`);
  }
  if (报告.错误.length) {
    console.log(`\n❌ 错误 ${报告.错误.length} 条：`);
    for (const 行 of 报告.错误) console.log(`   · ${行}`);
  }

  console.log(`\n${只检查 ? '（只检查模式，未写入任何文件）' : `已写入 ${站点内容}`}`);
  if (报告.错误.length) process.exit(1);
}

主();
