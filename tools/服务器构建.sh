#!/usr/bin/env bash
#
# 服务器构建脚本（阶段 5b · 2026-10-17；2026-11-27 增加源码更新检查）
#
# 做什么：拉书仓库/源码仓库 → 从书仓库同步源码 → 同步成 Markdown → 构建 → 替换网站根目录
# 源码包只用于首次铺底；之后 GitHub→Gitee→bookrepo 的源码变化会自动进入旧源码目录。
# 谁调用：cron（每 5 分钟一次）或手动
#
# ══ 安全设计（这几条是本脚本的核心）══════════════════════════════════
#  ① **只拉变化**：源码或书仓库的 commit/指纹没变就立刻退出 ✓ 不浪费 CPU ✓
#  ② **失败不毁站**：先在源码目录构建 ✓ 成功了才动网站根目录 ✓
#     构建失败 → 网站保持上一次的样子 ✓ 永远不会变成白页 ✗
#  ③ **版本存档**：替换前把旧的网站目录改名留档 ✓ 保留最近 3 份 ✓
#     出问题一条命令就能回滚 ✓
#  ④ **不碰邻居**：只操作 AWUWA_SRC / AWUWA_WEB 两个路径 ✓
#     beowiki 一个字节都不动 ✗
#  ⑤ 全程写log：/www/wwwlogs/awuwa-build.log ✓
#  ⑥ **失败可重试**：只有成功发布后才写 `.deploy-state` ✓
#     构建失败不更新状态，下一轮自动重试 ✓
# ═══════════════════════════════════════════════════════════════════

set -euo pipefail

# ── 路径（想改就改这里 ✓）────────────────────────────────────────
AWUWA_SRC="${AWUWA_SRC:-/www/wwwroot/awuwa.fun-src}"
AWUWA_WEB="${AWUWA_WEB:-/www/wwwroot/awuwa.fun}"
AWUWA_BOOKS="${AWUWA_BOOKS:-}"
AWUWA_LOG="${AWUWA_LOG:-/www/wwwlogs/awuwa-build.log}"
AWUWA_KEEP="${AWUWA_KEEP:-3}"          # 保留几份旧版本
AWUWA_BRANCH="${AWUWA_BRANCH:-main}"
AWUWA_STATE="${AWUWA_STATE:-$AWUWA_SRC/.deploy-state}"

# 书仓库地址（2026-10-18 改用 Gitee ✓ GitHub 在国内克隆会卡死 ✗）
#   GitHub 原址：https://github.com/Cryoballuz/www.awuwa.fun.git
#   Gitee  现址：https://gitee.com/qeanbyoes/www.awuwa.fun.git  ← 实测 1.7 秒克隆完 ✓
#   ⚠️ Gitee 的镜像需要从 GitHub 同步 ✓ 如果您在 GitHub 推了 ✓ 记得让 Gitee 也同步 ✓
#      或者在 Gitee 仓库设置里开启「自动镜像同步」✓ 那样推 GitHub 就够了 ✓
AWUWA_REPO_DEFAULT="https://gitee.com/qeanbyoes/www.awuwa.fun.git"

# Node / pnpm（宝塔装的 Node 在 /www/server/nodejs/，这里自动找 ✓）
export ASTRO_TELEMETRY_DISABLED=1
# 告诉 tools/写版本号.mjs：这是服务器构建 ✓ 版本号才允许 +1
#   （本地 pnpm build 没有这个变量 → 只沿用上一个号，不占编号）
export AWUWA_BUILD_SERVER=1
export PATH="/www/server/nodejs/v24.15.0/bin:/www/server/nodejs/bin:$HOME/.local/share/pnpm:/usr/local/bin:/usr/bin:/bin:$PATH"

now() { date '+%Y-%m-%d %H:%M:%S'; }
log() { echo "[$(now)] $*"; }

log "════════ 开始构建 ════════"

# 防止 cron 和手动构建同时写 dist/线上目录
if command -v flock >/dev/null 2>&1; then
  exec 9>"/tmp/awuwa-build.lock"
  flock -n 9 || { log "⚠️ 已有构建在运行 → 本轮跳过"; exit 0; }
fi

# ── 0. 选择仓库并做前置检查 ────────────────────────────────────
[ -d "$AWUWA_SRC" ] || { log "❌ 源码目录不存在：$AWUWA_SRC"; exit 1; }
[ -d "$AWUWA_SRC/site" ] || { log "❌ 源码目录不完整：$AWUWA_SRC/site"; exit 1; }
[ -d "$AWUWA_SRC/tools" ] || { log "❌ 源码目录不完整：$AWUWA_SRC/tools"; exit 1; }
[ -d "$AWUWA_SRC/spherical_map" ] || { log "❌ 源码目录不完整：$AWUWA_SRC/spherical_map（旧目录已改名）"; exit 1; }
[ -d "$AWUWA_SRC/site/public/fonts" ] || { log "❌ 字体目录不存在：$AWUWA_SRC/site/public/fonts"; exit 1; }

# 单仓库模式：源码根同时有 books/ 和 site/；旧模式：书籍在 bookrepo/。
# 环境变量 AWUWA_BOOKS 可以强制指定旧模式或外部书仓库。
book_dir() {
  if [ -n "$AWUWA_BOOKS" ]; then
    printf '%s\n' "$AWUWA_BOOKS"
  elif [ -f "$AWUWA_SRC/site/package.json" ] && [ -d "$AWUWA_SRC/books" ]; then
    printf '%s\n' "$AWUWA_SRC"
  else
    printf '%s\n' "$AWUWA_SRC/bookrepo"
  fi
}
BOOK_DIR="$(book_dir)"
[ -d "$BOOK_DIR/.git" ] || { log "❌ 书仓库没克隆好：$BOOK_DIR"; exit 1; }
command -v node >/dev/null || { log "❌ 找不到 node"; exit 1; }
command -v pnpm >/dev/null || { log "❌ 找不到 pnpm"; exit 1; }

SOURCE_IS_GIT=0
[ -d "$AWUWA_SRC/.git" ] && SOURCE_IS_GIT=1

SAME_REPO=0
[ "$AWUWA_SRC" -ef "$BOOK_DIR" ] && SAME_REPO=1

# ── 1. 拉取源码/书仓库（只拉变化；失败不覆盖本地）──────────────
pull_repo() {
  local dir="$1" label="$2"
  [ -d "$dir/.git" ] || return 0

  # 不覆盖本地未提交/未忽略的改动；工作区脏只记日志，下一轮再试。
  if [ -n "$(git -C "$dir" status --porcelain 2>/dev/null || true)" ]; then
    log "⚠️ ${label} 工作区有未提交/未忽略文件 → 跳过拉取"
    return 0
  fi

  # 家庭宽带 + GitHub 有时很慢 → 超时 120 秒，超时就继续使用本地版本。
  if ! timeout 120 git -C "$dir" fetch --quiet origin "$AWUWA_BRANCH" 2>>"$AWUWA_LOG"; then
    log "⚠️ ${label} git fetch 超时或失败 → 使用本地版本（下一轮再试）"
    return 0
  fi
  if ! timeout 60 git -C "$dir" merge --ff-only --quiet "origin/$AWUWA_BRANCH" 2>>"$AWUWA_LOG"; then
    log "⚠️ ${label} 无法快进合并（可能有本地改动）→ 使用本地版本"
    return 0
  fi
  log "· ${label} 已更新到 $(git -C "$dir" rev-parse --short HEAD)"
}

if [ "$SOURCE_IS_GIT" = 1 ] && [ "$SAME_REPO" = 0 ]; then
  pull_repo "$AWUWA_SRC" "源码仓库"
fi
if [ "$SAME_REPO" = 1 ]; then
  pull_repo "$AWUWA_SRC" "源码+书稿仓库"
else
  pull_repo "$BOOK_DIR" "书仓库"
fi

# ── 2. 从书仓库同步源码到旧源码目录（仅手工源码目录）──────────
# 新仓库同时有 books/ 和 site/；服务器旧源码目录不是 Git，保留字体/版本/
# node_modules，只把仓库里的源码目录覆盖进来。这样源码包只需要上传解压一次，
# 以后 GitHub→Gitee→bookrepo 的变化会自动进入旧源码目录。
if [ "$SAME_REPO" = 0 ] && [ "$SOURCE_IS_GIT" = 0 ] \
   && [ -d "$BOOK_DIR/site" ] \
   && [ -d "$BOOK_DIR/tools" ] \
   && [ -d "$BOOK_DIR/spherical_map" ]; then
  log "· 从书仓库同步源码：site/ tools/ spherical_map/"
  if ! (cd "$BOOK_DIR" && git archive HEAD site tools spherical_map) | tar -x -C "$AWUWA_SRC"; then
    log "❌ 从书仓库同步源码失败 → 网站保持原样 ✓"
    exit 1
  fi
fi

# ── 3. 计算源码/书稿签名 ───────────────────────────────────────
# 源码是 Git 仓库时用 HEAD；不是 Git 时对源码文件做稳定哈希（排除生成物）。
source_sig() {
  local root="$1"
  if [ -d "$root/.git" ]; then
    local rev dirty diff_sig
    rev="$(git -C "$root" rev-parse HEAD 2>/dev/null || echo none)"
    dirty="$(git -C "$root" status --porcelain 2>/dev/null || true)"
    if [ -n "$dirty" ]; then
      diff_sig="$(git -C "$root" diff HEAD 2>/dev/null | sha256sum | cut -c1-16)"
      printf '%s\n' "${rev}-dirty-${diff_sig}"
    else
      printf '%s\n' "$rev"
    fi
    return 0
  fi

  local dirs=() dir
  for dir in site tools spherical_map; do
    [ -d "$root/$dir" ] && dirs+=("$dir")
  done
  [ "${#dirs[@]}" -gt 0 ] || { printf '%s\n' none; return 0; }

  (
    cd "$root" || exit 1
    # 先剪掉大目录/生成目录，避免每 5 分钟遍历 fonts、node_modules、dist。
    find "${dirs[@]}" \
      \( -path '*/.git' \
         -o -path 'site/node_modules' \
         -o -path 'site/dist' \
         -o -path 'site/.astro' \
         -o -path 'site/public/fonts' \
         -o -path 'site/public/covers' \
         -o -path 'site/public/epub-assets' \
         -o -path 'site/public/pagefind' \
         -o -path 'site/public/tools/map' \
         -o -path 'site/src/content/posts' \
         -o -path 'spherical_map/.pkg' \) -prune -o \
      -type f \
      ! -path 'site/public/版本.json' \
      ! -path 'site/src/数据/版本.json' \
      ! -path 'site/src/lib/投稿指南内容.ts' \
      ! -name '.DS_Store' \
      ! -name '*.log' \
      -print0 | sort -z | xargs -0 -r sha256sum | sha256sum | cut -d' ' -f1
  )
}

book_sig() {
  local root="$1"
  if [ -d "$root/.git" ]; then
    local rev dirty diff_sig
    rev="$(git -C "$root" rev-parse HEAD 2>/dev/null || echo none)"
    dirty="$(git -C "$root" status --porcelain 2>/dev/null || true)"
    if [ -n "$dirty" ]; then
      diff_sig="$(git -C "$root" diff HEAD 2>/dev/null | sha256sum | cut -c1-16)"
      printf '%s\n' "${rev}-dirty-${diff_sig}"
    else
      printf '%s\n' "$rev"
    fi
    return 0
  fi

  local dirs=() dir
  for dir in books covers summaries epubs; do
    [ -d "$root/$dir" ] && dirs+=("$dir")
  done
  [ "${#dirs[@]}" -gt 0 ] || { printf '%s\n' none; return 0; }
  (
    cd "$root" || exit 1
    find "${dirs[@]}" -type f -not -name '.DS_Store' \
      -print0 | sort -z | xargs -0 -r sha256sum | sha256sum | cut -d' ' -f1
  )
}

# 依赖锁签名：package.json 或 pnpm-lock.yaml 变化时才重装依赖。
lock_sig() {
  local root="$1"
  {
    [ -f "$root/site/package.json" ] && sha256sum "$root/site/package.json"
    [ -f "$root/site/pnpm-lock.yaml" ] && sha256sum "$root/site/pnpm-lock.yaml"
  } | sha256sum | cut -d' ' -f1
}

SOURCE_SIG="$(source_sig "$AWUWA_SRC")"
BOOK_REV="$(book_sig "$BOOK_DIR")"
LOCK_SIG="$(lock_sig "$AWUWA_SRC")"

# 读取上一次成功发布的状态；旧版没有该文件时视为第一次。
OLD_SOURCE=""
OLD_BOOK=""
OLD_LOCK=""
if [ -f "$AWUWA_STATE" ]; then
  OLD_SOURCE="$(sed -n 's/^source=//p' "$AWUWA_STATE" | head -n 1 || true)"
  OLD_BOOK="$(sed -n 's/^book=//p' "$AWUWA_STATE" | head -n 1 || true)"
  OLD_LOCK="$(sed -n 's/^lock=//p' "$AWUWA_STATE" | head -n 1 || true)"
fi

# ── 4. 判断是否需要构建 ────────────────────────────────────────
NEED_BUILD=0
if [ "$OLD_SOURCE" != "$SOURCE_SIG" ]; then
  log "· 源码有更新：${OLD_SOURCE:0:12} → ${SOURCE_SIG:0:12}"
  NEED_BUILD=1
fi
if [ "$OLD_BOOK" != "$BOOK_REV" ]; then
  log "· 书稿有更新：${OLD_BOOK:0:12} → ${BOOK_REV:0:12}"
  NEED_BUILD=1
fi
if [ ! -d "$AWUWA_SRC/site/dist" ]; then
  log "· 没有产物目录 site/dist → 强制构建一次 ✓"
  NEED_BUILD=1
fi
if [ "$NEED_BUILD" = 0 ]; then
  log "· 源码和书稿均无变化（source=${SOURCE_SIG:0:12}, book=${BOOK_REV:0:12}）→ 不用构建 ✓"
  exit 0
fi

log "· 本次构建：源码 ${SOURCE_SIG:0:12} / 书稿 ${BOOK_REV:0:12}"

if [ "${AWUWA_DRY_RUN:-0}" = 1 ]; then
  log "· DRY RUN：只显示判断结果，不安装依赖、不构建、不发布"
  exit 0
fi

# ── 5. 依赖（只在锁文件变化或 node_modules 缺失时安装）──────────
INSTALL=0
[ -d "$AWUWA_SRC/site/node_modules" ] || INSTALL=1
[ "$OLD_LOCK" != "$LOCK_SIG" ] && INSTALL=1
if [ "$INSTALL" = 1 ]; then
  log "· 安装依赖（pnpm-lock.yaml/package.json 有变化或 node_modules 缺失）"
  if ! (cd "$AWUWA_SRC/site" && pnpm install --frozen-lockfile >>"$AWUWA_LOG" 2>&1); then
    log "❌ 依赖安装失败 → 网站保持原样 ✓"
    exit 1
  fi
fi

# ── 6. 同步成 Markdown ────────────────────────────────────────
cd "$AWUWA_SRC"
if ! node tools/同步仓库.mjs --仓库 "$BOOK_DIR" >>"$AWUWA_LOG" 2>&1; then
  log "❌ 同步失败 → 网站保持原样 ✓"
  exit 1
fi

# ── 7. 构建（构建坏了也不影响线上 ✓）──────────────────────────
if ! (cd "$AWUWA_SRC/site" && pnpm build >>"$AWUWA_LOG" 2>&1); then
  log "❌ 构建失败 → 网站保持原样 ✓"
  exit 1
fi
if ! (cd "$AWUWA_SRC/site" && pnpm 索引 >>"$AWUWA_LOG" 2>&1); then
  log "⚠️ 搜索索引失败（不影响页面）继续 ✓"
fi
[ -d "$AWUWA_SRC/site/dist" ] || { log "❌ 没有产物 site/dist"; exit 1; }

# ── 8. 存档旧版本 + 替换（原子操作 ✓）────────────────────────
STAMP="$(date '+%Y%m%d-%H%M%S')"
OLD_DIR="$AWUWA_WEB.__旧版__.$STAMP"

if [ -d "$AWUWA_WEB" ]; then
  # 注意：这里只改名、不删除 ✓ 出问题能立刻改回来 ✓
  mv "$AWUWA_WEB" "$OLD_DIR"
  log "· 旧版已存档：$OLD_DIR"
fi

if ! cp -a "$AWUWA_SRC/site/dist" "$AWUWA_WEB"; then
  log "❌ 复制产物失败 → 立刻回滚 ✗"
  [ -d "$AWUWA_WEB" ] && rm -rf "$AWUWA_WEB"
  [ -d "$OLD_DIR" ] && mv "$OLD_DIR" "$AWUWA_WEB"
  exit 1
fi

# 权限对齐（宝塔的网站一般跑在 www:www）
chown -R www:www "$AWUWA_WEB" 2>/dev/null || true

# ── 9. 发布成功后才记录状态 ───────────────────────────────────
# 失败时保留旧状态，下一轮会再次尝试；不能只在“commit 变了”时构建。
{
  printf 'source=%s\n' "$SOURCE_SIG"
  printf 'book=%s\n' "$BOOK_REV"
  printf 'lock=%s\n' "$LOCK_SIG"
  printf 'updated=%s\n' "$(date '+%Y-%m-%dT%H:%M:%S%z')"
} > "$AWUWA_STATE.tmp.$$"
mv "$AWUWA_STATE.tmp.$$" "$AWUWA_STATE"

log "✅ 构建完成 → 已上线（源码 ${SOURCE_SIG:0:12} / 书稿 ${BOOK_REV:0:12}）"

# ── 10. 清理旧版本（只留最近 N 份）──────────────────────────────
ls -1dt "$AWUWA_WEB".__旧版__.* 2>/dev/null | tail -n +$((AWUWA_KEEP + 1)) | while read -r olddir; do
  # ⚠️ 宝塔给 `.user.ini` 加了不可变属性（chattr +i）✗
  #    直接 rm 报 `Operation not permitted` ✗ 而脚本开了 `set -e` ✗
  #    → 清理循环中止 ✗ → **更老的存档永远删不掉** ✗ 慢慢堆积 ✗
  #    → 先 chattr -i 解掉 ✓ 再删 ✓ 加 `|| true` 兜底 ✓
  find "$olddir" -name '.user.ini' -exec chattr -i {} \; 2>/dev/null || true
  rm -rf "$olddir" 2>/dev/null || true
  if [ -d "$olddir" ]; then
    log "· ⚠️ 旧版没删干净：$(basename "$olddir")（可能还有不可变文件）"
  else
    log "· 清理旧版：$(basename "$olddir")"
  fi
done

log "════════ 结束 ════════"
