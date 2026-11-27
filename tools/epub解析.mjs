/*
  ── EPUB 解析（阶段 C，2026-10-22）─────────────────────────────────
  不引第三方依赖：EPUB 就是个 zip，Node 自带 zlib 能解 deflate。

  产出结构：
    {
      标题, 作者, 简介, 封面路径,
      章节: [{ 标题, html }],
      资源: [{ 相对路径, 数据 }],   // 图片、字体等，需要拷到 public
      样式: [{ 文件名, 文本 }],     // css 原文
    }

  ⚠️ 只做"把书拆开"，不做任何美化/清洗判断 ✓
     样式保不保留由阅读器的开关决定 ✓
*/
import { readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { posix } from 'node:path';

/** 读 zip 的中央目录，返回 Map<路径, () => Buffer> */
function 读zip(buf) {
  // 从尾部找 EOCD（0x06054b50）
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 66000); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('不是有效的 zip（找不到 EOCD）');

  const 条目数 = buf.readUInt16LE(eocd + 10);
  let 指针 = buf.readUInt32LE(eocd + 16);
  const 表 = new Map();

  for (let i = 0; i < 条目数; i++) {
    if (buf.readUInt32LE(指针) !== 0x02014b50) break;
    const 方式 = buf.readUInt16LE(指针 + 10);
    const 压缩后 = buf.readUInt32LE(指针 + 20);
    const 名长 = buf.readUInt16LE(指针 + 28);
    const 额外长 = buf.readUInt16LE(指针 + 30);
    const 注释长 = buf.readUInt16LE(指针 + 32);
    const 本地偏移 = buf.readUInt32LE(指针 + 42);
    const 名 = buf.toString('utf8', 指针 + 46, 指针 + 46 + 名长);
    指针 += 46 + 名长 + 额外长 + 注释长;

    表.set(名, () => {
      // 本地头里也有自己的名长/额外长，必须重新读
      const 本名长 = buf.readUInt16LE(本地偏移 + 26);
      const 本额外长 = buf.readUInt16LE(本地偏移 + 28);
      const 起 = 本地偏移 + 30 + 本名长 + 本额外长;
      const 数据 = buf.subarray(起, 起 + 压缩后);
      return 方式 === 0 ? Buffer.from(数据) : inflateRawSync(数据);
    });
  }
  return 表;
}

const 取文本 = (表, 名) => (表.has(名) ? 表.get(名)().toString('utf8') : '');

/** 很浅的 XML 取值：够用就好，不追求通用 */
function 标签(文本, 名) {
  const 出 = [];
  const 正则 = new RegExp(`<${名}\\b([^>]*)>([\\s\\S]*?)</${名}>|<${名}\\b([^>]*)/>`, 'gi');
  let m;
  while ((m = 正则.exec(文本))) {
    出.push({ 属性: m[1] || m[3] || '', 内容: m[2] || '' });
  }
  return 出;
}

function 属性(串, 名) {
  const m = new RegExp(`${名}\\s*=\\s*"([^"]*)"|${名}\\s*=\\s*'([^']*)'`, 'i').exec(串);
  return m ? (m[1] ?? m[2] ?? '') : '';
}

const 去标签 = (s) =>
  s
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();

/**
 * 解析一个 epub 文件
 * @param {string} 路径
 */
export function 解析EPUB(路径) {
  const buf = readFileSync(路径);
  const 表 = 读zip(buf);

  // ① container.xml → opf 路径
  const container = 取文本(表, 'META-INF/container.xml');
  const 根 = 标签(container, 'rootfile')[0];
  const opf路径 = 根 ? 属性(根.属性, 'full-path') : '';
  if (!opf路径) throw new Error('epub 里找不到 content.opf');
  const opf目录 = posix.dirname(opf路径);
  const opf = 取文本(表, opf路径);

  // ② 元数据
  const 元 = (名) => {
    const t = 标签(opf, `dc:${名}`)[0];
    return t ? 去标签(t.内容) : '';
  };
  const 标题 = 元('title');
  const 作者 = 元('creator');
  const 简介 = 元('description');

  // ③ manifest / spine
  const 清单 = new Map();
  for (const 项 of 标签(opf, 'item')) {
    清单.set(属性(项.属性, 'id'), {
      href: 属性(项.属性, 'href'),
      类型: 属性(项.属性, 'media-type'),
      特性: 属性(项.属性, 'properties'),
    });
  }
  const spine = 标签(opf, 'itemref')
    .map((x) => 属性(x.属性, 'idref'))
    .filter(Boolean);

  const 全路径 = (href) => posix.normalize(posix.join(opf目录, href));

  // ④ 封面：先看 properties="cover-image"，再看 <meta name="cover">
  let 封面 = '';
  for (const [, 项] of 清单) {
    if (项.特性.includes('cover-image')) {
      封面 = 全路径(项.href);
      break;
    }
  }

  // ⑤ 逐章取正文
  const 章节 = [];
  for (const id of spine) {
    const 项 = 清单.get(id);
    if (!项) continue;
    if (!/xhtml|html/i.test(项.类型)) continue;
    const 全文 = 取文本(表, 全路径(项.href));
    if (!全文) continue;
    const bodym = /<body[^>]*>([\s\S]*?)<\/body>/i.exec(全文);
    const 体 = bodym ? bodym[1] : 全文;
    // 去掉脚本与内联事件（安全）
    const 干净 = 体
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/\son\w+\s*=\s*"[^"]*"/gi, '')
      .replace(/\son\w+\s*=\s*'[^']*'/gi, '');
    const h1 = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(干净);
    const 标题文 = h1 ? 去标签(h1[1]) : (标签(全文, 'title')[0]?.内容 ?? '').trim();
    if (!干净.trim()) continue;
    章节.push({ 标题: 标题文, html: 干净.trim(), 路径: 全路径(项.href) });
  }

  // ⑥ 资源：图片 / 字体 / 样式
  /*
    ── @import 展开（2026-10-23）────────────────────────────────
    有些 epub 把样式拆成多个文件，用 `@import "base.css";` 串起来。
    阅读器那边是按选择器加前缀的，语句式的 @import 会污染下一条规则 ✗
    → 这里**在解析阶段就把被引入的文件拼进来** ✓ 语义等价、下游干净 ✓
    防护：深度上限 5、环检测、文件缺失就跳过（返回空串）
  */
  const 归一 = (p) => {
    const 段 = p.split('/');
    const 出 = [];
    for (const 部 of 段) {
      if (部 === '..') 出.pop();
      else if (部 !== '.' && 部 !== '') 出.push(部);
    }
    return 出.join('/');
  };

  const 读CSS = (路径, 深度 = 0, 已访问 = new Set()) => {
    if (深度 > 5 || 已访问.has(路径)) return '';
    已访问.add(路径);
    const 文本 = 取文本(表, 路径);
    if (!文本) return '';
    const 基 = 路径.includes('/') ? 路径.slice(0, 路径.lastIndexOf('/')) : '';
    /*
      ⚠️ 顺序很重要（2026-10-23 踩到）
      先展开 @import、再标记 url() ✗ 反过来的话，
      `@import url("base.css")` 里的 url 会被当成资源标记掉 ✗
      → 随后展开时找不到 base.css，整段被替换成空串 ✗
    */
    const 展开 = 文本.replace(
      /@import\s+(?:url\(\s*)?['"]?([^'")\s;]+)['"]?\s*\)?[^;]*;/gi,
      (全, 相) => 读CSS(归一(基 ? 基 + '/' + 相 : 相), 深度 + 1, 已访问),
    );
    return 展开.replace(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g, (全, 相) => {
      if (/^(data:|https?:|__EPUB__)/i.test(相)) return 全;
      return `url("__EPUB__${归一(基 ? 基 + '/' + 相 : 相)}")`;
    });
  };

  const 资源 = [];
  const 样式 = [];
  for (const [, 项] of 清单) {
    if (/^text\/css$/i.test(项.类型)) {
      样式.push({ 文件名: posix.basename(项.href), 文本: 读CSS(全路径(项.href)) });
    } else if (
      /^image\//i.test(项.类型) ||
      /font|opentype|truetype/i.test(项.类型) ||
      /\.(woff2?|ttf|otf)$/i.test(项.href)
    ) {
      /*
        @font-face 引用的字体文件也要拷（2026-10-22 补）
        原来只认 image/* ✗ 嵌了字体的 epub 会掉字 ✗
      */
      const 名 = 全路径(项.href);
      if (名 === 封面) continue; // 封面单独处理
      资源.push({ 相对路径: 名, 数据: 表.get(名)?.() });
    }
  }

  return {
    标题,
    作者,
    简介,
    封面路径: 封面,
    封面数据: 封面 && 表.has(封面) ? 表.get(封面)() : null,
    章节,
    资源,
    样式,
    /** OPF 所在目录，入库时用来把资源路径换算成站点 URL */
    根目录: opf目录,
  };
}
