/*
  ── EPUB 入库（阶段 C，2026-10-22）───────────────────────────────
  把一个 epub 转成站点内容：
    content/posts/<书名>/index.md     正文（HTML）+ frontmatter
    public/epub-assets/<书名>/...     样式与图片
    public/covers/<书名>.png          封面

  ⚠️ 正文直接是 HTML ✓ Markdown 里允许裸 HTML ✓ Astro 会原样输出
  ⚠️ epub 自带的样式不内联 ✗ 存成独立文件 ✓ 由页面按开关决定加载与否
*/
import { mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { 解析EPUB } from './epub解析.mjs';

// ⚠️ 用 fileURLToPath ✗ 别用 URL.pathname —— 中文路径会被百分号编码 ✓
const 站点 = fileURLToPath(new URL('../site/', import.meta.url));

function 清目录(路径) {
  if (existsSync(路径)) rmSync(路径, { recursive: true, force: true });
  mkdirSync(路径, { recursive: true });
}

export function 入库(epub路径, 选项 = {}) {
  const 书 = 解析EPUB(epub路径);
  const 名 = 选项.书名 || 书.标题;
  if (!名) throw new Error('这本书没有书名，无法入库');

  const 内容目录 = join(站点, 'src/content/posts', 名);
  const 资源目录 = join(站点, 'public/epub-assets', 名);
  清目录(内容目录);
  清目录(资源目录);

  // ① 资源（样式、图片）
  /*
    写样式时顺手把 url(...) 改写成站点绝对路径（2026-10-22）
    epub 里是相对路径 ✗ 拷到 public 之后就找不到文件了 ✗
    @font-face 的字体就是靠这个才加载得到
  */
  /*
    ⚠️ 2026-10-23：解析器现在会展开 @import、并把 url() 标成 `__EPUB__<zip 路径>`
       所以这里按新格式改写：去掉标记、再去掉 OPF 根目录前缀 ✓
       （当成普通相对路径拼会变成 .../__EPUB__OEBPS/... ✗）
  */
  const 根 = 书.根目录 || '';
  const 站点路径 = (zip路径) => {
    const 去掉标记 = zip路径.replace(/^__EPUB__/, '');
    const 相对 = 根 && 去掉标记.startsWith(根 + '/') ? 去掉标记.slice(根.length + 1) : 去掉标记;
    return `/epub-assets/${encodeURI(名)}/${相对}`;
  };
  for (const 样 of 书.样式) {
    const 改写 = 样.文本.replace(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g, (全, 相) => {
      if (/^(https?:|data:|\/)/i.test(相)) return 全;
      return `url(${站点路径(相)})`;
    });
    writeFileSync(join(资源目录, 样.文件名), 改写, 'utf8');
  }
  for (const 项 of 书.资源) {
    if (!项.数据) continue;
    const 出 = join(资源目录, 项.相对路径.replace(/^OEBPS\//, ''));
    mkdirSync(dirname(出), { recursive: true });
    writeFileSync(出, 项.数据);
  }

  /*
    ── 资源引用改写（2026-10-23）──────────────────────────────────
    epub 里图片/字体是**相对路径** ✗ 拷到 public 之后按原路径找不到 ✗
    （实测：仓库导入的 epub，正文里的 <img> 全 404；CSS 里的 url() 早先已改过）
    → 统一换成 `/epub-assets/<书名>/<相对 OPF 目录的路径>`
  */
  const 资源URL = (zip路径) => {
    const 相对 = 根 && zip路径.startsWith(根 + '/') ? zip路径.slice(根.length + 1) : zip路径;
    return `/epub-assets/${encodeURI(名)}/${相对}`;
  };
  const 资源表 = new Map();
  for (const 项 of 书.资源) {
    if (项.数据) 资源表.set(项.相对路径, 资源URL(项.相对路径));
  }

  const 改写引用 = (html, 章路径) => {
    const 基 = 章路径 && 章路径.includes('/') ? 章路径.slice(0, 章路径.lastIndexOf('/')) : '';
    return html.replace(/(<img\b[^>]*?\ssrc\s*=\s*["'])([^"']+)(["'])/gi, (全, 前, 相, 后) => {
      if (/^(data:|https?:|\/)/i.test(相)) return 全;
      // 以章所在目录为基准，消掉 ./ 与 ../
      const 段 = (基 ? 基 + '/' + 相 : 相).split('/');
      const 出 = [];
      for (const 部 of 段) {
        if (部 === '..') 出.pop();
        else if (部 !== '.' && 部 !== '') 出.push(部);
      }
      const 全路径 = 出.join('/');
      const 映射 = 资源表.get(全路径);
      if (!映射) return 全;
      return 前 + 映射 + 后;
    });
  };

  // ② 封面
  let 封面 = '';
  if (书.封面数据) {
    封面 = `/covers/${名}.png`;
    mkdirSync(join(站点, 'public/covers'), { recursive: true });
    writeFileSync(join(站点, 'public', 封面), 书.封面数据);
  }

  // ③ 正文：跳过"封面 / 书籍信息"这类没有正文的 spine 项
  const 正文 = 书.章节
    .filter((c) => {
      const 字 = c.html.replace(/<[^>]+>/g, '').trim();
      return 字.length >= 40;
    })
    .map((c) => `<section class="epub-章">\n${改写引用(c.html, c.路径)}\n</section>`)
    /*
      章节之间插一条分隔线（2026-10-22 用户要求）
      epub 里每章是独立文件 ✓ 边界是结构化的 ✓ 拼成一页之后就没有界线了 ✗
      用 <hr class="章界"> 而不是 <hr>：epub 自带的 hr 规则可能把它改样 ✓
      样式写在文章页 ✓ 与 epub 样式开关无关 ✓ 开关关掉也有线 ✓
    */
    .join('\n\n<hr class="章界" />\n\n');

  const 头 = [
    '---',
    `title: ${JSON.stringify(名)}`,
    `date: ${JSON.stringify(new Date().toISOString().slice(0, 10))}`,
    `author: ${JSON.stringify(书.作者 || '')}`,
    `summary: ${JSON.stringify(书.简介 || '')}`,
    `cover: ${JSON.stringify(封面)}`,
    `slug: ${JSON.stringify(名)}`,
    `来源: epub`,
    `epub样式: ${JSON.stringify(`/epub-assets/${名}/${书.样式[0]?.文件名 ?? ''}`)}`,
    '---',
    '',
  ].join('\n');

  writeFileSync(join(内容目录, 'index.md'), 头 + 正文 + '\n', 'utf8');

  return { 名, 章节数: 书.章节.length, 资源: 书.资源.length, 封面 };
}

// 直接跑：node tools/epub入库.mjs <epub路径>
if (process.argv[1] && process.argv[1].endsWith('epub入库.mjs')) {
  const 路径 = process.argv[2];
  if (!路径) {
    console.error('用法：node tools/epub入库.mjs <epub 路径>');
    process.exit(1);
  }
  const 结果 = 入库(路径);
  console.log(`  ✅ ${结果.名}：${结果.章节数} 个 spine 项，封面 ${结果.封面 || '(无)'}`);
}
