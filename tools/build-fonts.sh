#!/usr/bin/env bash
# ============================================================================
#  build-fonts.sh —— 中文字体子集化（阶段 0 只验证「工具链能跑通」）
# ============================================================================
#
#  背景（docs/02-technical-spec.md §8）：
#    中文字库天生巨大——系统里的思源宋体 .ttc 有 26 MB（里面打包了 5 个字面）。
#    直接给网页用是灾难，必须「按实际用字做子集」。
#    已实测：整部小说 90,703 字 → 去重只有 2,463 个字符 → 子集后 928 KB WOFF2。
#
#  阶段 0 的目标【只是跑通】：
#    确认「子集化 → 出 .woff2」这条链在本机与服务器上都能走通。
#    真正把它接进网站（unicode-range 分片、@font-face）是阶段 3 的事。
#
#  ⚠️ 两个已实测的坑（都会让命令直接失败或产出错字）：
#    1. 本机 Python 缺 `brotli` 模块 → `pyftsubset --flavor=woff2` 会失败。
#       本脚本改用系统已有的 `woff2_compress` 命令行来压，**不需要 sudo**。
#    2. 思源宋体的 .ttc 里打包了 JP/KR/SC/TC/HK 五个字面，
#       **不指定就会取到日文字面**（汉字写法不对）。
#       本脚本自动按名字探测 SC 的序号，不写死数字。
#
#  用法：
#    bash tools/build-fonts.sh
#    FONT_SRC=/path/to/your.ttf bash tools/build-fonts.sh   # 换字体
# ============================================================================

set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
source tools/env.sh >/dev/null

FONT_SRC="${FONT_SRC:-/usr/share/fonts/noto-cjk/NotoSerifCJK-Regular.ttc}"
FONT_FACE_NAME="${FONT_FACE_NAME:-SC}"
OUT_DIR="${OUT_DIR:-.fontbuild}"

mkdir -p "$OUT_DIR"

echo "=============================================================="
echo " 中文子集化：只验证工具链"
echo "=============================================================="

if [ ! -f "$FONT_SRC" ]; then
  echo "❌ 找不到字体源：$FONT_SRC"
  echo "   可用 FONT_SRC=... 指定别的字体（.ttf/.otf/.ttc 都行）"
  exit 1
fi
printf "字体源        : %s (%s 字节)\n" "$FONT_SRC" "$(stat -c%s "$FONT_SRC")"

# ---------------------------------------------------------------- 1. 收集用字
echo
echo "[1/3] 收集需要用到的字符…"
python3 - "$FONT_SRC" "$FONT_FACE_NAME" "$OUT_DIR/chars.txt" <<'PY'
import sys, unicodedata
from pathlib import Path

font_src, face_want, out_chars = sys.argv[1], sys.argv[2], sys.argv[3]
root = Path('.')

# --- 1a. 如果是 .ttc，先按名字探测目标字面的序号（绝不写死数字）---
if font_src.lower().endswith('.ttc'):
    try:
        from fontTools.ttLib import TTCollection
        c = TTCollection(font_src, lazy=True)
        names = [f["name"].getDebugName(4) or "" for f in c.fonts]
        hit = [i for i, n in enumerate(names) if f"CJK {face_want}" in n]
        if not hit:
            print(f"   ❌ 在这个 .ttc 里找不到含「CJK {face_want}」的字面")
            print(f"      它包含：{names}")
            sys.exit(2)
        idx = hit[0]
        print(f"   .ttc 内含 {len(names)} 个字面，按名字定位到「{names[idx]}」= 第 {idx} 个")
        Path(out_chars + '.index').write_text(str(idx), encoding='utf-8')
    except ImportError:
        print("   ❌ 本机没有 fontTools，无法探测 .ttc 里的字面")
        print("      装它：sudo pacman -S python-fonttools")
        sys.exit(2)
else:
    Path(out_chars + '.index').write_text('', encoding='utf-8')

# --- 1b. 收集正文字符 ---
候选 = [
    root / 'site' / 'src' / 'content',                     # 真正的文章
    root / '素材',                                          # 阶段 0 还没有文章，先用样稿
]
chars = set()
来源 = []
for 目录 in 候选:
    if not 目录.exists():
        continue
    for p in sorted(目录.rglob('*')):
        if p.suffix.lower() in {'.md', '.markdown', '.txt'} and p.is_file():
            chars |= set(p.read_text(encoding='utf-8', errors='ignore'))
            来源.append(p.name)

# 常用 ASCII 与中文标点保底（数字、字母、引号、省略号等）
保底 = ('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
        ' .,:;!?()[]{}<>/\\|-_=+*&^%$#@~`\'"'
        '，。、；：！？（）【】《》“”‘’——…·「」〈〉％＃＠＆＊')
chars |= set(保底)

文本 = ''.join(sorted(chars))
Path(out_chars).write_text(文本, encoding='utf-8')
cjk = sum(1 for c in chars if '\u4e00' <= c <= '\u9fff')
print(f"   扫到 {len(来源)} 个文本文件（例：{', '.join(来源[:3])}{' …' if len(来源) > 3 else ''}）")
print(f"   去重后 {len(chars):,} 个字符，其中汉字 {cjk:,} 个 → 写入 {out_chars}")
PY

INDEX="$(cat "$OUT_DIR/chars.txt.index" 2>/dev/null || echo '')"

# ---------------------------------------------------------------- 2. 子集化
echo
echo "[2/3] pyftsubset 子集化…"
SUBSET_ARGS=(
  --text-file="$OUT_DIR/chars.txt"
  --output-file="$OUT_DIR/subset.ttf"
  --layout-features='*'
  --no-hinting
  --drop-tables+=DSIG
)
# 若源是 .ttc，必须指定字面序号
if [ -n "$INDEX" ]; then
  SUBSET_ARGS+=(--font-number="$INDEX")
fi
if ! pyftsubset "$FONT_SRC" "${SUBSET_ARGS[@]}" 2>"$OUT_DIR/subset.err"; then
  echo "   ❌ pyftsubset 失败，错误如下："; cat "$OUT_DIR/subset.err"; exit 1
fi
SUBSET_SIZE=$(stat -c%s "$OUT_DIR/subset.ttf")

# ---------------------------------------------------------------- 3. 压 woff2
echo "[3/3] 压成 .woff2（用 woff2_compress，绕开缺失的 python brotli）…"
if command -v woff2_compress >/dev/null 2>&1; then
  ( cd "$OUT_DIR" && woff2_compress subset.ttf >/dev/null 2>&1 )
  WOFF2="$OUT_DIR/subset.woff2"
else
  echo "   ⚠️ 没有 woff2_compress。可以装：sudo pacman -S woff2"
  echo "      或者（需要 root）装 python-brotli 后改用 pyftsubset --flavor=woff2"
  WOFF2=""
fi

# ---------------------------------------------------------------- 报告
echo
echo "=============================================================="
echo " 三个数字（阶段 0 要求记录的就是这三个）"
echo "=============================================================="
python3 - "$FONT_SRC" "$SUBSET_SIZE" "${WOFF2:-}" <<'PY'
import os, sys
src, subset, woff2 = sys.argv[1], int(sys.argv[2]), sys.argv[3]
def mb(n): return f"{n:,} 字节 = {n/1024:.0f} KB" + (f" = {n/1024/1024:.2f} MB" if n > 1024*1024 else "")
print(f"  ① 原始字库（含多个字面） : {mb(os.path.getsize(src))}")
print(f"  ② 子集化后（单字面）     : {mb(subset)}")
if woff2 and os.path.exists(woff2):
    w = os.path.getsize(woff2)
    print(f"  ③ 压缩为 .woff2（上网用） : {mb(w)}")
    print(f"     压缩率                : {subset/w:.1f}×")
else:
    print("  ③ 压缩为 .woff2          : ⚠️ 没产出（见上面的提示）")
PY
echo
echo "产物在 $OUT_DIR/（已被 .gitignore 忽略；阶段 3 会改造成分片并放进 site/public/fonts/）"
echo "✅ 工具链跑通。"
