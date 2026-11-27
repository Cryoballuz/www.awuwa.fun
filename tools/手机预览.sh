#!/usr/bin/env bash
# ============================================================================
#  手机预览 —— 把本地开发服务器开成「同一个 Wi-Fi 下的手机也能访问」
# ============================================================================
#
#  背景（2026-10-14 实测）：
#    `pnpm dev` 默认**只绑本机回环**（监听在 [::1]:4321），
#    所以手机输电脑的 IP 是**连不上**的 —— 这不是网络问题，是服务器没对外开。
#    加 `--host` 才会绑到 0.0.0.0（所有网卡）。
#
#  用法：
#      bash tools/手机预览.sh
#  换端口：
#      PREVIEW_PORT=4322 bash tools/手机预览.sh
#
#  ⚠️⚠️ 本脚本的所有 shell 变量名**必须是 ASCII**。
#     bash 的变量名只允许 [a-zA-Z_][a-zA-Z0-9_]*；
#     写 `脚本目录=...` 会被 bash 当成"执行一条名叫『脚本目录=...』的命令"，
#     报错是 `没有那个文件或目录`（非常难看懂）。
#     仓库已有自动守卫：tools/check-scripts.mjs（挂在 pnpm build 的 prebuild 上）。

set -euo pipefail

# 解析本脚本所在目录与项目根（变量名全 ASCII）
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"

# 载入项目环境（它会把各种缓存重定向进 .pkgcache/）
# shellcheck source=/dev/null
source "$SCRIPT_DIR/env.sh" >/dev/null

PREVIEW_PORT="${PREVIEW_PORT:-4321}"

echo "=============================================================="
echo " 手机预览"
echo "=============================================================="

# 取本机局域网 IP（排除回环）
IP="$(ip -4 -o addr show scope global 2>/dev/null | awk '{print $4}' | cut -d/ -f1 | head -1 || true)"

if [ -z "$IP" ]; then
  echo "  ❌ 找不到局域网 IP。请确认电脑已连上路由器（网线或 Wi-Fi 都行）。"
  exit 1
fi

echo "  本机局域网 IP：$IP"
echo "  端口：$PREVIEW_PORT"
echo

# 端口被占用 → **自动清掉**（多半是上次没关干净的 dev 服务器）
# 2026-10-15 改：原来是"提醒您自己去关"，现在直接清，省一步。
if ss -ltn 2>/dev/null | grep -q ":$PREVIEW_PORT "; then
  echo "  ⚠️ 端口 $PREVIEW_PORT 已被占用，正在清掉旧进程…"
  if fuser -k "$PREVIEW_PORT/tcp" >/dev/null 2>&1; then
    sleep 1
    if ss -ltn 2>/dev/null | grep -q ":$PREVIEW_PORT "; then
      echo "  ❌ 清完还是被占着。请手动处理，或换端口："
      echo "         PREVIEW_PORT=4322 bash tools/手机预览.sh"
      exit 1
    fi
    echo "  ✅ 旧进程已清掉，端口空出来了"
  else
    echo "  ❌ 清不掉 —— 那个进程不属于当前用户（fuser 看不见它）。"
    echo "     请在开它的那个终端按 Ctrl+C，或换端口："
    echo "         PREVIEW_PORT=4322 bash tools/手机预览.sh"
    exit 1
  fi
  echo
fi

echo "--------------------------------------------------------------"
echo " 手机上打开这三个地址（手机要和电脑连同一个路由器）："
echo
echo "     首页：    http://$IP:$PREVIEW_PORT/"
echo "     阅读列表：http://$IP:$PREVIEW_PORT/read/"
echo "     文章页：  http://$IP:$PREVIEW_PORT/read/良人美梦最长眠/"
echo
echo " 只在自己电脑上看手机版？不用手机也行："
echo "     浏览器里按 Ctrl+Shift+M（开发者工具的设备工具栏）切成手机尺寸"
echo "     ⚠️ 但它测不出真机的滚动流畅度（用的还是电脑的 CPU/GPU）"
echo "--------------------------------------------------------------"
echo
echo " 连不上就按顺序查：同路由器？→ 路由器「AP 隔离」关了吗？→ 防火墙？"
echo " 按 Ctrl+C 停止服务器。"
echo "=============================================================="
echo

cd "$PROJECT_ROOT/site"
exec pnpm dev --host --port "$PREVIEW_PORT"
