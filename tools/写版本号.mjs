#!/usr/bin/env node
/**
 * 构建期生成站点版本号（2026-10-29）
 *
 * 用户定的格式：XXXXXXXX.NN
 *   · 前 8 位是日期（亚洲/上海时区的 YYYYMMDD）
 *   · 后 2 位是当天的第几次构建，00 ~ 99（一天最多 100 个版本）
 *
 * 为什么需要它：
 *   本站是 PWA，装到桌面之后页面可以几天不刷新 ✗
 *   部署了新版本，用户手机里跑的还是旧 JS ✗
 *   2026-10-27 就因此出过一次"末页多一页空白"的假故障 ✗（旧版没有 2px 容差）
 *   → 页面里内嵌自己的版本号，运行时比对 /版本.json，不一致就提示刷新 ✓
 *
 * 谁才会让编号 +1：
 *   **只有服务器构建**（tools/服务器构建.sh 里 export AWUWA_BUILD_SERVER=1）✓
 *   本地 `pnpm build` 只**沿用**上一个号，不占用编号 ✓
 *   原因：本地一天要构建几十次，真让它自增，100 个号当天就用完了 ✗（2026-10-29 踩到）
 *
 * 状态存在 site/public/版本.json（服务器上的那份，**不随部署包上传**）：
 *   包里显式排除它 → 上传覆盖不会把服务器上的编号冲回去 ✓
 *   包里的 site/src/数据/版本.json 只是**种子**（新服务器第一次构建时用）✓
 *
 * 用法：
 *   node tools/写版本号.mjs           按身份决定是否自增
 *   node tools/写版本号.mjs --不变    强制沿用（调试用）
 *   AWUWA_BUILD_SERVER=1 node tools/写版本号.mjs   模拟一次服务器构建
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const 根 = join(dirname(fileURLToPath(import.meta.url)), '..');
const 站 = join(根, 'site');
const 公开版 = join(站, 'public', '版本.json');
const 数据目录 = join(站, 'src', '数据');
const 数据版 = join(数据目录, '版本.json');

const 不变 = process.argv.includes('--不变');
/** 只有服务器构建脚本会把这个打开；本地构建不要自增 */
const 服务器构建 = process.env.AWUWA_BUILD_SERVER === '1';

/** 上海时区的今天，YYYYMMDD */
function 今天() {
  const 部 = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const 取 = (型) => 部.find((p) => p.type === 型).value;
  return `${取('year')}${取('month')}${取('day')}`;
}

/** 上海时区的 ISO 时间（带 +08:00），写进 json 便于人看 */
function 此刻() {
  const 偏 = 8 * 60;
  const t = new Date(Date.now() + 偏 * 60 * 1000);
  return t.toISOString().replace('Z', '+08:00');
}

/** 读一个 version json；格式不对或读不到都当没有 */
function 读版本(路径) {
  try {
    const 值 = JSON.parse(readFileSync(路径, 'utf8'));
    if (值 && typeof 值.版本 === 'string' && /^\d{8}\.\d{2}$/.test(值.版本)) return 值;
    return null;
  } catch {
    return null;
  }
}

// 服务器上以 public/版本.json 为准（它不随包上传，是真正的状态）；
// 新服务器上它还不存在 → 退回包里带的种子 src/数据/版本.json
const 公开的 = 读版本(公开版);
const 种子的 = 读版本(数据版);
const 上个 = 公开的 || 种子的;

const 今 = 今天();
let 版本;
let 说明 = '';

if (不变 || !服务器构建) {
  // 本地构建 / 强制沿用：只跟随，不消耗编号
  版本 = 上个 ? 上个.版本 : `${今}.00`;
  说明 = 不变 ? '（沿用）' : '（本地构建，不占编号）';
} else {
  let 序号 = 0;
  if (上个 && 上个.版本.slice(0, 8) === 今) {
    序号 = (parseInt(上个.版本.slice(9), 10) || 0) + 1;
    if (序号 > 99) {
      console.warn(`  ⚠️ 今天（${今}）已经构建 100 次，版本号停在 ${今}.99 —— 请换个日期或清理 public/版本.json`);
      序号 = 99;
    }
  }
  版本 = `${今}.${String(序号).padStart(2, '0')}`;
  说明 = '（服务器构建）';
}

const 内容 = {
  版本,
  构建时间: 此刻(),
};

mkdirSync(数据目录, { recursive: true });
mkdirSync(dirname(公开版), { recursive: true });
const 文本 = JSON.stringify(内容, null, 2) + '\n';
writeFileSync(公开版, 文本, 'utf8');
writeFileSync(数据版, 文本, 'utf8');

console.log(`  ✓ 站点版本号 ${版本}${说明}`);
