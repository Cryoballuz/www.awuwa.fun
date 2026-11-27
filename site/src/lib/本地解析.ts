/*
  ── 本地书解析（阶段 E，2026-10-22）─────────────────────────────
  把用户选的文件解析成统一结构：{ 书名, 作者, 简介, 章节[{标题,html}], 封面 }

  ⚠️ 与仓库端保持一致的规则：
     · md  → `#` 标题分章，其余非空行一段
     · txt → 与 tools/文本.mjs 的章节识别规则**完全相同**
             （短行 + 序/楔子/引子/尾声/番外/第N章 开头 → 标题）
     · epub→ spine 顺序，一章一个 <section>，跳过没有正文的 spine 项

  ⚠️ epub 的 zip 解压在浏览器里用原生 `DecompressionStream('deflate-raw')`
     （Node 那边用的是 zlib.inflateRawSync；两边的解压算法是同一个 ✓）
*/

import { marked } from 'marked';

export interface 解析章节 {
  标题: string;
  html: string;
}

export interface 解析结果 {
  书名: string;
  作者?: string;
  简介?: string;
  来源: 'epub' | 'md' | 'txt';
  章节: 解析章节[];
  封面?: Blob | null;
  /**
   * epub 里的其它资源（图片、内嵌字体）。
   * ⚠️ 本地书不能像在线阅读那样把资源放服务器 ✗
   *    只能用 `URL.createObjectURL` 给内存字节造临时 URL ✓
   *    所以这里把字节原样带出来，存进 IndexedDB，打开时再换成 URL
   */
  资源?: Array<{ 路径: string; 类型: string; 数据: ArrayBuffer }>;
  /** epub 自带的 CSS 原文（多份合并）；md / txt 没有 */
  样式?: string;
  原文?: string;
}

const 转义 = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const 去标签 = (s: string): string =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();

/* ── 纯文本 ───────────────────────────────────────────── */

const 章头正则 =
  /^(序[章言]?|楔子|引[子言]|前言|后记|尾声|终章|番外|第\s*[0-9一二三四五六七八九十百千零〇两]+\s*[章节回卷部篇])/;

/** 纯文本 → 章节（规则与 tools/文本.mjs 完全一致）*/
export function 解析纯文本(文本: string): 解析章节[] {
  const 行们 = 文本.split(/\r?\n/);
  const 章节: 解析章节[] = [];
  let 当前标题 = '';
  let 缓冲: string[] = [];

  const 收尾 = (): void => {
    if (!缓冲.length && !当前标题) return;
    章节.push({
      标题: 当前标题,
      html: 缓冲.filter(Boolean).map((段) => `<p>${转义(段)}</p>`).join('\n'),
    });
    缓冲 = [];
  };

  for (const 行 of 行们) {
    const 干 = 行.trim();
    if (!干) continue;

    const 是井号 = /^#\s+/.test(干);
    const 是章头 = 干.length <= 30 && 章头正则.test(干);

    if (是井号 || 是章头) {
      收尾();
      当前标题 = 干.replace(/^#\s+/, '').trim();
      continue;
    }
    缓冲.push(干);
  }
  收尾();

  return 章节.filter((c) => c.html || c.标题);
}

/* ── Markdown（只处理标题与段落，够读就行）────────────── */

export function 解析马克当恩(文本: string): 解析章节[] {
  /*
    ⚠️ 2026-10-22 改：原来只处理"标题 + 段落"，其余语法一律当纯文本转义 ✗
      用户实测："markdown 内部的语法也没有渲染，这个阅读器似乎仍是纯文本的"
    → 改用 `marked` 完整渲染（粗体、列表、引用、代码块、表格、链接都支持）
      再按 <h1> 切章 —— 因为阅读器的目录是靠 h1 生成的 ✓
  */
  const 全文 = marked.parse(文本, { async: false }) as string;

  // 以每个 <h1> 作为一章的起点切开
  const 段们 = 全文.split(/(?=<h1[\s>])/i).filter((x) => x.trim());
  if (!段们.length) {
    return [{ 标题: '', html: 全文 }];
  }

  const 章节: 解析章节[] = [];
  for (const 段 of 段们) {
    const 题 = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(段);
    章节.push({ 标题: 题 ? 去标签(题[1]).trim() : '', html: 段.trim() });
  }

  /*
    第一段可能没有 h1（书一开头就是正文）✓ 保留它，标题留空
    —— 阅读器会把空标题的 h1 跳过，目录里不会出现空项 ✓
  */
  return 章节;
}

/* ── ZIP（浏览器版）────────────────────────────────────── */

interface 条目 {
  起: number;
  压缩后: number;
  方式: number;
}

function 读目录(buf: ArrayBuffer): Map<string, 条目> {
  const 视 = new DataView(buf);
  const 字节 = new Uint8Array(buf);
  let eocd = -1;
  for (let i = 字节.length - 22; i >= Math.max(0, 字节.length - 66000); i--) {
    if (视.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('不是有效的 zip');

  const 数量 = 视.getUint16(eocd + 10, true);
  let 指针 = 视.getUint32(eocd + 16, true);
  const 表 = new Map<string, 条目>();

  for (let i = 0; i < 数量; i++) {
    if (视.getUint32(指针, true) !== 0x02014b50) break;
    const 方式 = 视.getUint16(指针 + 10, true);
    const 压缩后 = 视.getUint32(指针 + 20, true);
    const 名长 = 视.getUint16(指针 + 28, true);
    const 额外长 = 视.getUint16(指针 + 30, true);
    const 注释长 = 视.getUint16(指针 + 32, true);
    const 本地偏移 = 视.getUint32(指针 + 42, true);
    const 名 = new TextDecoder('utf-8').decode(字节.subarray(指针 + 46, 指针 + 46 + 名长));
    指针 += 46 + 名长 + 额外长 + 注释长;

    const 本名长 = 视.getUint16(本地偏移 + 26, true);
    const 本额外长 = 视.getUint16(本地偏移 + 28, true);
    表.set(名, { 起: 本地偏移 + 30 + 本名长 + 本额外长, 压缩后, 方式 });
  }
  return 表;
}

async function 取出(buf: ArrayBuffer, 项: 条目): Promise<Uint8Array> {
  const 数据 = new Uint8Array(buf, 项.起, 项.压缩后);
  if (项.方式 === 0) return 数据.slice();
  const 流 = new Blob([数据]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(流).arrayBuffer());
}

/* ── EPUB（浏览器版）──────────────────────────────────── */

const 属性 = (串: string, 名: string): string => {
  const m = new RegExp(`${名}\\s*=\\s*"([^"]*)"|${名}\\s*=\\s*'([^']*)'`, 'i').exec(串);
  return m ? (m[1] ?? m[2] ?? '') : '';
};

function 标签(文本: string, 名: string): Array<{ 属性串: string; 内容: string }> {
  const 出: Array<{ 属性串: string; 内容: string }> = [];
  const 正则 = new RegExp(`<${名}\\b([^>]*)>([\\s\\S]*?)</${名}>|<${名}\\b([^>]*)/>`, 'gi');
  let m: RegExpExecArray | null;
  while ((m = 正则.exec(文本))) 出.push({ 属性串: m[1] || m[3] || '', 内容: m[2] || '' });
  return 出;
}

/** 解析 epub（ArrayBuffer）*/
export async function 解析EPUB(数据: ArrayBuffer): Promise<解析结果> {
  const 表 = 读目录(数据);
  const 读 = async (名: string): Promise<string> => {
    const 项 = 表.get(名);
    if (!项) return '';
    return new TextDecoder('utf-8').decode(await 取出(数据, 项));
  };

  const container = await 读('META-INF/container.xml');
  const 根 = 标签(container, 'rootfile')[0];
  const opf路径 = 根 ? 属性(根.属性串, 'full-path') : '';
  if (!opf路径) throw new Error('epub 里找不到 content.opf');

  const 目录 = opf路径.includes('/') ? opf路径.slice(0, opf路径.lastIndexOf('/')) : '';
  const 拼路径 = (href: string): string => {
    if (!目录) return href;
    const 段 = (目录 + '/' + href).split('/');
    const 出: string[] = [];
    for (const 部 of 段) {
      if (部 === '..') 出.pop();
      else if (部 !== '.' && 部 !== '') 出.push(部);
    }
    return 出.join('/');
  };

  /*
    ⚠️ 归一 ≠ 拼路径（2026-10-23 踩到）
    `拼路径` 是给 manifest 里的相对 href 用的，会自动补上 OPF 目录前缀 ✗
    而资源引用（CSS 里的 url、正文里的 img src）解析出来**已经是完整路径**了，
    再走一遍 `拼路径` 就会变成 `OEBPS/OEBPS/fonts/cn.ttf` ✗
    → 这里只需要消掉 `..` / `.` / 多余斜杠 ✓
  */
  const 归一 = (p: string): string => {
    const 出: string[] = [];
    for (const 部 of p.split('/')) {
      if (部 === '..') 出.pop();
      else if (部 !== '.' && 部 !== '') 出.push(部);
    }
    return 出.join('/');
  };

  const opf = await 读(opf路径);
  const 元 = (名: string): string => {
    const t = 标签(opf, `dc:${名}`)[0];
    return t ? 去标签(t.内容) : '';
  };

  const 图 = new Map<string, { href: string; 类型: string; 特性: string }>();
  for (const 项 of 标签(opf, 'item')) {
    const id = 属性(项.属性串, 'id');
    if (!id) continue;
    图.set(id, {
      href: 属性(项.属性串, 'href'),
      类型: 属性(项.属性串, 'media-type'),
      特性: 属性(项.属性串, 'properties'),
    });
  }

  const spine = 标签(opf, 'itemref')
    .map((x) => 属性(x.属性串, 'idref'))
    .filter(Boolean);

  // 封面
  let 封面: Blob | null = null;
  for (const [, 项] of 图) {
    if (项.特性.includes('cover-image')) {
      const 条目 = 表.get(拼路径(项.href));
      if (条目) 封面 = new Blob([await 取出(数据, 条目)], { type: 项.类型 });
      break;
    }
  }

  /*
    ── 资源与样式（阶段 E，2026-10-23）────────────────────────────
    本地书没法把资源放服务器，只能把字节带出来、运行时换成 blob URL。
    为了让运行时替换简单，这里先把引用**改写成带标记的绝对路径**：
        url(fonts/x.woff2)  →  url("__EPUB__OEBPS/fonts/x.woff2")
        <img src="images/a.png"> → <img src="__EPUB__OEBPS/images/a.png">
    打开书时，把 `__EPUB__<路径>` 逐个换成 createObjectURL 造出来的地址 ✓
  */
  const 标记 = '__EPUB__';
  const 资源: Array<{ 路径: string; 类型: string; 数据: ArrayBuffer }> = [];

  /*
    ── @import 展开（2026-10-23）────────────────────────────────
    与 Node 解析器同一套规则：递归拼入被引入的 CSS，
    深度上限 5、环检测、缺文件跳过 ✓
    这样下游的前缀化只会遇到"块式"规则 ✓ 不会被语句式污染 ✗
  */
  const 读CSS = async (路径: string, 深度 = 0, 已访问 = new Set<string>()): Promise<string> => {
    if (深度 > 5 || 已访问.has(路径)) return '';
    已访问.add(路径);
    const 条 = 表.get(路径);
    if (!条) return '';
    const 基 = 路径.includes('/') ? 路径.slice(0, 路径.lastIndexOf('/')) : '';
    const 原文 = new TextDecoder('utf-8').decode(await 取出(数据, 条));
    /*
      ⚠️ 先展开 @import，再标记 url()（2026-10-23 踩到）
      反过来的话 `@import url("base.css")` 里的 url 会被当成资源标记掉 ✗
      随后展开时找不到文件，整段被替换成空串 ✗
    */
    let 出 = '';
    let 上 = 0;
    const 正则 = /@import\s+(?:url\(\s*)?['"]?([^'")\s;]+)['"]?\s*\)?[^;]*;/gi;
    let m: RegExpExecArray | null;
    while ((m = 正则.exec(原文))) {
      出 += 原文.slice(上, m.index);
      出 += await 读CSS(归一(基 ? 基 + '/' + m[1] : m[1]), 深度 + 1, 已访问);
      上 = m.index + m[0].length;
    }
    出 += 原文.slice(上);
    return 出.replace(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g, (全匹配, 相: string) => {
      if (/^(data:|https?:|__EPUB__)/i.test(相)) return 全匹配;
      return `url("${标记}${归一(基 ? 基 + '/' + 相 : 相)}")`;
    });
  };

  let 样式文本 = '';
  for (const [, 项] of 图) {
    if (!/^text\/css$/i.test(项.类型)) continue;
    const 全 = 拼路径(项.href);
    if (!表.get(全)) continue;
    样式文本 += '\n' + (await 读CSS(全));
  }

  // 图片与字体：字节带出来（封面单独处理，不重复收）
  for (const [, 项] of 图) {
    const 是图 = /^image\//i.test(项.类型);
    const 是字 = /font|opentype|truetype/i.test(项.类型) || /\.(woff2?|ttf|otf)$/i.test(项.href);
    if (!是图 && !是字) continue;
    const 全 = 拼路径(项.href);
    if (全 === 封面) continue;
    const 条 = 表.get(全);
    if (!条) continue;
    const 字节 = await 取出(数据, 条);
    资源.push({ 路径: 全, 类型: 项.类型, 数据: 字节.buffer.slice(字节.byteOffset, 字节.byteOffset + 字节.byteLength) as ArrayBuffer });
  }

  const 章节: 解析章节[] = [];
  for (const id of spine) {
    const 项 = 图.get(id);
    if (!项 || !/xhtml|html/i.test(项.类型)) continue;
    const 全 = await 读(拼路径(项.href));
    if (!全) continue;
    const 体 = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(全)?.[1] ?? 全;
    const 章全 = 拼路径(项.href);
    const 章基 = 章全.includes('/') ? 章全.slice(0, 章全.lastIndexOf('/')) : '';
    const 净 = 体
      // 图片路径改成带标记的绝对路径，运行时换成 blob URL
      .replace(/(<img\b[^>]*?\ssrc\s*=\s*["'])([^"']+)(["'])/gi, (全匹配, 前: string, 相: string, 后: string) => {
        if (/^(data:|https?:)/i.test(相)) return 全匹配;
        return 前 + 标记 + 归一(章基 ? 章基 + '/' + 相 : 相) + 后;
      })
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/\son\w+\s*=\s*"[^"]*"/gi, '')
      .replace(/\son\w+\s*=\s*'[^']*'/gi, '')
      .trim();
    if (!净) continue;
    if (净.replace(/<[^>]+>/g, '').trim().length < 40) continue; // 封面页、信息页
    const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(净);
    章节.push({ 标题: h1 ? 去标签(h1[1]) : '', html: 净 });
  }

  return {
    书名: 元('title') || '未命名',
    作者: 元('creator'),
    简介: 元('description'),
    来源: 'epub',
    章节,
    封面,
    样式: 样式文本.trim() || undefined,
    资源: 资源.length ? 资源 : undefined,
  };
}

/* ── 统一入口 ─────────────────────────────────────────── */

export async function 解析文件(文件: File): Promise<解析结果> {
  const 名 = 文件.name.replace(/\.[^.]+$/, '');
  const 扩展 = (文件.name.match(/\.[^.]+$/)?.[0] ?? '').toLowerCase();

  if (扩展 === '.epub') {
    const 结果 = await 解析EPUB(await 文件.arrayBuffer());
    if (!结果.书名 || 结果.书名 === '未命名') 结果.书名 = 名;
    return 结果;
  }

  const 文本 = await 文件.text();
  if (扩展 === '.md' || 扩展 === '.markdown') {
    return { 书名: 名, 来源: 'md', 章节: 解析马克当恩(文本), 原文: 文本 };
  }
  if (扩展 === '.txt') {
    return { 书名: 名, 来源: 'txt', 章节: 解析纯文本(文本), 原文: 文本 };
  }
  throw new Error(`不认识的文件类型：${扩展 || '（无扩展名）'}`);
}
