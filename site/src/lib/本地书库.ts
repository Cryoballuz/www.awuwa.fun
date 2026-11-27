/*
  ── 本地书库（阶段 E，2026-10-22）─────────────────────────────────
  只服务于「用户从自己设备选文件导入」这一种场景：
    · 这些文件从没进过仓库 ✗ 服务器上没有 ✗ 构建也不会包含 ✗
    · 要让它在刷新后还在，只能存在浏览器本地 ✓

  仓库里的书**不走这里** ✓ 那些是构建期生成的静态页面 ✓

  存储：IndexedDB 库 `awuwa-books`，表 `books`
    一条记录 = 一本书：
      {
        id, 书名, 作者, 简介,
        来源: 'epub' | 'md' | 'txt',
        章节: [{ 标题, html }],     // 与 tools/epub解析.mjs 产出一致
        封面: Blob | null,          // 只有 epub 有
        大小: number,               // 原始文件字节数，用于显示占用
        时间: number,
      }
  单文件上限沿用字体那条：40MB
*/

export const 单本上限 = 40 * 1024 * 1024;

const 库名 = 'awuwa-books';
const 表名 = 'books';

export interface 本地章节 {
  标题: string;
  html: string;
}

export interface 本地书 {
  id: string;
  书名: string;
  作者?: string;
  简介?: string;
  来源: 'epub' | 'md' | 'txt';
  章节: 本地章节[];
  封面?: Blob | null;
  /** epub 自带样式原文（md / txt 没有）；阅读器里加前缀后注入 */
  样式?: string;
  /** epub 的图片与内嵌字体（字节），打开时换成 blob URL */
  资源?: Array<{ 路径: string; 类型: string; 数据: ArrayBuffer }>;
  大小: number;
  时间: number;
  /** 原始文本（只有 md / txt 存；epub 存解析结果即可）*/
  原文?: string;
}

function 开库(): Promise<IDBDatabase> {
  return new Promise((成, 败) => {
    const 请求 = indexedDB.open(库名, 1);
    请求.onupgradeneeded = () => {
      const 库 = 请求.result;
      if (!库.objectStoreNames.contains(表名)) {
        库.createObjectStore(表名, { keyPath: 'id' });
      }
    };
    请求.onsuccess = () => 成(请求.result);
    请求.onerror = () => 败(请求.error);
  });
}

/** 列出全部本地书（只取元信息，不含章节与原文，避免一次拉几十 MB 进内存）*/
export async function 列出本地书(): Promise<
  Array<Omit<本地书, '章节' | '原文' | '封面'> & { 有封面: boolean }>
> {
  const 库 = await 开库();
  return new Promise((成, 败) => {
    const 请求 = 库.transaction(表名, 'readonly').objectStore(表名).getAll();
    请求.onsuccess = () => {
      const 全部 = (请求.result as 本地书[]) || [];
      成(
        全部
          .sort((a, b) => a.时间 - b.时间)
          .map((书) => ({
            id: 书.id,
            书名: 书.书名,
            作者: 书.作者,
            简介: 书.简介,
            来源: 书.来源,
            大小: 书.大小,
            时间: 书.时间,
            有封面: Boolean(书.封面),
          })),
      );
    };
    请求.onerror = () => 败(请求.error);
  });
}

/** 取一整本（含章节）*/
export async function 取本地书(id: string): Promise<本地书 | null> {
  const 库 = await 开库();
  return new Promise((成, 败) => {
    const 请求 = 库.transaction(表名, 'readonly').objectStore(表名).get(id);
    请求.onsuccess = () => 成((请求.result as 本地书) ?? null);
    请求.onerror = () => 败(请求.error);
  });
}

/** 只取封面（书目页要用，不想为此把整本章节拉进内存）*/
export async function 取封面(id: string): Promise<Blob | null> {
  const 库 = await 开库();
  return new Promise((成, 败) => {
    const 请求 = 库.transaction(表名, 'readonly').objectStore(表名).get(id);
    请求.onsuccess = () => 成((请求.result as 本地书 | undefined)?.封面 ?? null);
    请求.onerror = () => 败(请求.error);
  });
}

/** 存入或覆盖一本书 */
export async function 存本地书(书: 本地书): Promise<void> {
  const 库 = await 开库();
  return new Promise((成, 败) => {
    const 事务 = 库.transaction(表名, 'readwrite');
    事务.objectStore(表名).put(书);
    事务.oncomplete = () => 成();
    事务.onerror = () => 败(事务.error);
  });
}

/** 删除一本书 */
export async function 删本地书(id: string): Promise<void> {
  const 库 = await 开库();
  return new Promise((成, 败) => {
    const 事务 = 库.transaction(表名, 'readwrite');
    事务.objectStore(表名).delete(id);
    事务.oncomplete = () => 成();
    事务.onerror = () => 败(事务.error);
  });
}

/** 本地书总占用（字节）*/
export async function 本地占用(): Promise<number> {
  const 全部 = await 列出本地书();
  return 全部.reduce((和, 书) => 和 + (书.大小 || 0), 0);
}

/** 生成一个够用的 id（时间 + 随机，避免同一毫秒撞车）*/
export function 新书id(): string {
  return String(Date.now()) + '-' + Math.random().toString(36).slice(2, 8);
}

/** 字节数转人话 */
export function 字节文(n: number): string {
  if (n >= 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + ' MB';
  return Math.max(1, Math.round(n / 1024)) + ' KB';
}
