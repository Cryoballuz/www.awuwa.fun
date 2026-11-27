#!/usr/bin/env bash
# ============================================================================
#  awuwa.fun 项目环境脚本
#  —— 所有「安装依赖 / 构建 / 运行」的命令都应先 source 本文件
# ============================================================================
#
#  为什么需要它（2026-10-14 实测踩坑）：
#    DSH 的沙箱是 workspace-write 模式，**只允许写工作区内部**。
#    而 pnpm / npm 默认把缓存与 store 写到 $HOME/.cache，于是直接报：
#      [ENOENT] ENOENT: no such file or directory,
#               mkdir '/home/<user>/.cache/pnpm/dlx/...'
#    解决：把 XDG 缓存 / npm 缓存 / pnpm store 全部指到工作区内部。
#
#  ⚠️ 注意：本脚本**故意不覆盖 HOME**。
#     因为 git 与 ssh 还需要用真实的 HOME（读 ~/.gitconfig、~/.ssh 密钥）。
#     只把「包管理器要写的那几个目录」搬进工作区即可。
#
#  用法：
#    source tools/env.sh
#    cd "$SITE_DIR" && pnpm install
# ============================================================================

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export PROJECT_DIR
export SITE_DIR="$PROJECT_DIR/site"

# 所有缓存类目录集中放在工作区里的一个隐藏目录，方便一次性清理
PKG_CACHE_ROOT="$PROJECT_DIR/.pkgcache"
export PKG_CACHE_ROOT

export XDG_CACHE_HOME="$PKG_CACHE_ROOT/cache"
export XDG_DATA_HOME="$PKG_CACHE_ROOT/data"
export XDG_STATE_HOME="$PKG_CACHE_ROOT/state"
export XDG_CONFIG_HOME="$PKG_CACHE_ROOT/config"
export npm_config_cache="$PKG_CACHE_ROOT/npm"
export npm_config_store_dir="$PKG_CACHE_ROOT/pnpm-store"
export npm_config_state_dir="$PKG_CACHE_ROOT/npm-state"
export PNPM_HOME="$PKG_CACHE_ROOT/pnpm"

# 国内镜像（2026-10-14 实测：比官方源快约 4 倍）
export npm_config_registry="https://registry.npmmirror.com"

# Astro 遥测关闭（不必要的外网请求，且尊重隐私）
export ASTRO_TELEMETRY_DISABLED=1

mkdir -p "$XDG_CACHE_HOME" "$XDG_DATA_HOME" "$XDG_STATE_HOME" "$XDG_CONFIG_HOME" \
         "$npm_config_cache" "$npm_config_store_dir" "$npm_config_state_dir" "$PNPM_HOME"

echo "[env] PROJECT_DIR = $PROJECT_DIR"
echo "[env] 包缓存已指向工作区内：$PKG_CACHE_ROOT"
echo "[env] npm 源        = $npm_config_registry"
