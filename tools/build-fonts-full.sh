#!/usr/bin/env bash
#
# 全量字体构建（2026-10-18）
#
# 为什么不用旧的 build-fonts.sh：
#   旧脚本按**当时的文章正文**裁子集 ✗ 换书就缺字 ✗ → 回退系统字体 ✗
#   用户：「字显示错误是小说阅读的大忌，是不可以敷衍的」✓
#   → 本脚本**不裁字** ✓ 保留 Noto CJK 全部字形 ✓（含生僻字 / 扩展 BCD ✓）
#
# 产出：site/public/fonts/{宋-<w>,黑-<w>}.woff2
# 用法：bash tools/build-fonts-full.sh [all|serif|sans]
#
# ⚠️ 变量名一律 ASCII ✗ —— 项目守卫「check-scripts.mjs」不许 bash 用中文变量 ✓

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT="$ROOT/site/public/fonts"
TMP="$ROOT/.fontbuild-full"
CJK="/usr/share/fonts/noto-cjk"
mkdir -p "$OUT" "$TMP"

SERIF_SPECS=( "宋-200|NotoSerifCJK-ExtraLight.ttc"
              "宋-300|NotoSerifCJK-Light.ttc"
              "宋-400|NotoSerifCJK-Regular.ttc"
              "宋-500|NotoSerifCJK-Medium.ttc"
              "宋-600|NotoSerifCJK-SemiBold.ttc"
              "宋-700|NotoSerifCJK-Bold.ttc"
              "宋-900|NotoSerifCJK-Black.ttc" )
SANS_SPECS=(  "黑-100|NotoSansCJK-Thin.ttc"
              "黑-300|NotoSansCJK-Light.ttc"
              "黑-350|NotoSansCJK-DemiLight.ttc"
              "黑-400|NotoSansCJK-Regular.ttc"
              "黑-500|NotoSansCJK-Medium.ttc"
              "黑-700|NotoSansCJK-Bold.ttc"
              "黑-900|NotoSansCJK-Black.ttc" )

# 找 .ttc 里 SC 字面的序号（实测 Noto Serif CJK = 2 ✓ 但不写死 ✗）
find_sc_index() {
  python3 - "$1" <<'PY'
import sys
from fontTools.ttLib import TTCollection
c = TTCollection(sys.argv[1])
for i, f in enumerate(c.fonts):
    for rec in f['name'].names:
        if rec.nameID == 1:
            try: v = rec.toUnicode()
            except Exception: continue
            # ⚠️ 不能写 `endswith(' SC')` ✗
            #    实测：Regular 那份叫 `Noto Serif CJK SC` ✓ 但 SemiBold 那份叫
            #          `Noto Serif CJK SC SemiBold` ✗ → 以 " SC" 结尾 ✗ 判断失败 ✗
            #    → 改成"含 `CJK SC`" ✓ 两种命名都能认 ✓
            if 'CJK SC' in v: print(i); sys.exit(0)
print(-1)
PY
}

build_one() {
  local outname="$1" src="$2" idx="$3"
  local mid="$TMP/$outname.ttf"
  local dst="$OUT/$outname.woff2"
  if [ -f "$dst" ]; then echo "  SKIP  $outname.woff2"; return 0; fi
  local t0=$(date +%s)
  # ⚠️⚠️ 必须显式传 `--unicodes='*'` ✗
  #    实测：不传 --text / --unicodes 时 pyftsubset **只保留 .notdef** ✗
  #          产出 1.6 KB 的空字体 ✓（看起来"成功"了 ✓ 其实一个字都没有 ✗）
  #    `--unicodes='*'` = 全量保留 ✓（含生僻字 / 扩展 BCD ✓）
  pyftsubset "$src" --font-number="$idx" --output-file="$mid" \
    --unicodes='*' \
    --layout-features='*' --no-hinting --drop-tables+=DSIG \
    >/dev/null 2>"$TMP/$outname.err" || {
      echo "  FAIL  $outname"; cat "$TMP/$outname.err"; return 1; }
  python3 - "$mid" "$dst" <<'PY'
import sys
from fontTools.ttLib import TTFont
f = TTFont(sys.argv[1]); f.flavor = 'woff2'; f.save(sys.argv[2])
PY
  rm -f "$mid"
  local dt=$(( $(date +%s) - t0 ))
  local sz=$(stat -c%s "$dst" 2>/dev/null || echo 0)
  printf "  OK    %-14s %7.1f MB  (%ds)\n" "$outname.woff2" "$(python3 -c "print($sz/1048576)")" "$dt"
}

build_set() {
  local label="$1"; shift
  local specs=("$@")
  echo
  echo "── $label（全量 CJK ✓ 不裁字 ✓）──"
  for spec in "${specs[@]}"; do
    IFS='|' read -r outname srcfile <<< "$spec"
    local src="$CJK/$srcfile"
    [ -f "$src" ] || { echo "  MISS  $src"; continue; }
    local idx=$(find_sc_index "$src")
    [ "$idx" = "-1" ] && { echo "  FAIL  找不到 SC 字面：$src"; continue; }
    build_one "$outname" "$src" "$idx" || true
  done
}

case "${1:-all}" in
  serif) build_set "宋体 Noto Serif CJK SC" "${SERIF_SPECS[@]}" ;;
  sans)  build_set "黑体 Noto Sans CJK SC"  "${SANS_SPECS[@]}" ;;
  all)   build_set "宋体 Noto Serif CJK SC" "${SERIF_SPECS[@]}"
         build_set "黑体 Noto Sans CJK SC"  "${SANS_SPECS[@]}" ;;
  *) echo "用法：$0 [all|serif|sans]"; exit 1 ;;
esac

echo
echo "════════ 汇总 ════════"
ls -lh "$OUT"/*.woff2 2>/dev/null | awk '{printf "  %7s  %s\n", $5, $9}'
echo "总计：$(du -sh "$OUT" | cut -f1)"
