#!/usr/bin/env bash
# ============================================================================
#  make-favicon.sh —— 生成浏览器标签图标
# ============================================================================
#
#  为什么不能直接拿 素材/awuwa.svg 当图标（阶段 0 之前已渲染取证）：
#    ① 图形只占画布 84%（四周各留约 8% 空白）
#    ② 中心空洞占外径 47%，有墨的部分本来就很薄
#    两者叠加 → 16×16 下糊成一团彩色马赛克（见 素材/预览/favicon-compare.png）
#
#  本脚本做三件事：
#    ① **紧凑裁切**：把 viewBox 收到图形的外接框上，让风车填满画布
#    ② **中心补一个小圆点**：给 16px 下一个视觉锚点
#       （⚠️ 用户 2026-10-14 决定「不给叶片加描边」，所以这里**不加描边**，
#         只补中心点；是否够清楚要**看渲染结果**再定）
#    ③ 同时产出**浅色 / 深色两版**：深色标签栏上不能只有深色叶片
#
#  产物（都放进 site/public/，Astro 会原样拷贝到 dist/）：
#    favicon.svg        浅色标签栏用
#    favicon-dark.svg   深色标签栏用（由 <link media="(prefers-color-scheme: dark)"> 引用）
#    favicon.ico        16/32/48 三尺寸兜底（老浏览器、书签栏）
#    apple-touch-icon.png  180×180（iOS 加到主屏）
#
#  用法：bash tools/make-favicon.sh
# ============================================================================

set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

SRC="素材/awuwa.svg"
OUT="site/public"
WORK=".pkgcache/favicon"

[ -f "$SRC" ] || { echo "❌ 找不到 $SRC"; exit 1; }
mkdir -p "$OUT" "$WORK"

echo "=============================================================="
echo " 生成 favicon（紧凑裁切 + 中心圆点 + 浅/深两版）"
echo "=============================================================="

python3 - "$SRC" "$WORK" <<'PY'
import sys, pathlib, re
src, work = sys.argv[1], pathlib.Path(sys.argv[2])
s = pathlib.Path(src).read_text(encoding='utf-8')

# ---- ① 计算图形真实外接框（从 d 属性里取所有坐标，不靠猜）----
pts = []
for d in re.findall(r'd="([^"]+)"', s):
    pts += [(float(a), float(b)) for a, b in re.findall(r'([-\d.]+)[ ,]+([-\d.]+)', d)]
xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
minx, maxx, miny, maxy = min(xs), max(xs), min(ys), max(ys)
cx, cy = (minx + maxx) / 2, (miny + maxy) / 2
half = max(maxx - minx, maxy - miny) / 2
print(f"  图形外接框: x {minx:.0f}~{maxx:.0f}  y {miny:.0f}~{maxy:.0f}")
print(f"  紧凑裁切 viewBox = {cx-half:.0f} {cy-half:.0f} {half*2:.0f} {half*2:.0f}")

# ---- ② 重写 viewBox、去掉写死的宽高 ----
s = re.sub(r'viewBox="[^"]*"', f'viewBox="{cx-half:.0f} {cy-half:.0f} {half*2:.0f} {half*2:.0f}"', s, count=1)
s = s.replace(' width="2000" height="2000"', '')
s = s.replace('<title>11-blade rainbow fan</title>', '<title>水晶生态站</title>')

def 加中心点(svg, 色, 半径=150):
    dot = f'<circle cx="{cx:.0f}" cy="{cy:.0f}" r="{半径}" fill="{色}"/>'
    return svg.replace('</svg>', '  ' + dot + '\n</svg>')

# ---- ③ 浅色版 / 深色版 ----
# ⚠️ 用户 2026-10-14 明确要求：**不要中心那个点**。
#    所以正式产物**不加点**；但仍然生成一份「加点版」放进工作目录，
#    供人眼对比 16px 下的清晰度（脚本末尾会给出对比图路径）。
亮 = s                       # 不加点
暗 = s
(work / 'favicon.svg').write_text(亮, encoding='utf-8')
(work / 'favicon-dark.svg').write_text(暗, encoding='utf-8')
(work / 'favicon-加点版.svg').write_text(加中心点(s, '#1a1a1a'), encoding='utf-8')
(work / 'favicon-dark-加点版.svg').write_text(加中心点(s, '#e8e8e8'), encoding='utf-8')
print("  已写 favicon.svg（浅色版）与 favicon-dark.svg（深色版）—— 按要求**不含中心点**")
print("  另存了一份「加点版」仅供对比，不会进入站点")
PY

# ---- ④ 渲染栅格版 ----
echo
echo "  渲染栅格版本…"
for size in 16 32 48; do
  rsvg-convert -w "$size" -h "$size" -b none "$WORK/favicon.svg" -o "$WORK/f$size.png"
done
# ⚠️ apple-touch-icon 这里**必须用透明底（-b none）**，不能给白色背景。
#
#   原来写的是 `-b '#FAFAF8'`（暖白实心底），理由是"iOS 加到主屏时实心底更好看"。
#   但 2026-10-14 用户报了一个真实的 bug：
#     **深色标签栏下 favicon 中心有一个白色小圈。**
#   根因就是这里：Firefox 在标签页上会挑**分辨率最高**的那个图标，
#   而这个 180×180、暖白实心底的 PNG 正好被挑中。
#   风扇几乎填满整个方块，于是在 16px 的标签栏里，**唯一看得见的白色就是中心那个洞**。
#   （诊断依据：favicon.svg / favicon.ico 三帧 / 浏览器渲染器读出的像素，
#     中心和四角全是 rgba(0,0,0,0) 全透明；只有这一个文件是不透明白底。）
#
#   代价与取舍：透明底在 iOS 主屏上会露出壁纸（iOS 的圆角遮罩保留 alpha），
#   这是可以接受的；而"标签页出现白圈"是**每天都会看到**的问题，优先级更高。
#   若哪天想给 iOS 单独做一版实心底，**要另起文件名、不要占用 apple-touch-icon**。
rsvg-convert -w 180 -h 180 -b none "$WORK/favicon.svg" -o "$WORK/apple-touch-icon.png"

# 多尺寸 ico（老浏览器与书签栏都用它）
magick "$WORK/f16.png" "$WORK/f32.png" "$WORK/f48.png" "$WORK/favicon.ico"

cp "$WORK/favicon.svg"       "$OUT/favicon.svg"
cp "$WORK/favicon-dark.svg"  "$OUT/favicon-dark.svg"
cp "$WORK/favicon.ico"       "$OUT/favicon.ico"
cp "$WORK/apple-touch-icon.png" "$OUT/apple-touch-icon.png"

echo
echo "=============================================================="
echo " 产物"
echo "=============================================================="
for f in favicon.svg favicon-dark.svg favicon.ico apple-touch-icon.png; do
  printf "  %-22s %8s 字节\n" "$f" "$(stat -c%s "$OUT/$f")"
done

# ---- ⑤ 自检：真实 16/32/48px 各放大到 256px，并把「不加点 / 加点」并排 ----
#   ⚠️ 这一段是给**人眼**看的：图标清不清楚，量对比度是量不出来的。
渲染放大() {   # $1=svg $2=前缀
  for size in 16 32 48; do
    rsvg-convert -w "$size" -h "$size" -b none "$1" -o "$WORK/$2-$size.png"
    magick "$WORK/$2-$size.png" -background '#9aa0ab' -alpha remove -alpha off \
           -filter point -resize 256x256 "$WORK/$2-up$size.png"
  done
  magick "$WORK/$2-up16.png" "$WORK/$2-up32.png" "$WORK/$2-up48.png" +append "$WORK/$2-一排.png"
}
渲染放大 "$WORK/favicon.svg"          不加点
渲染放大 "$WORK/favicon-加点版.svg"    加点
magick "$WORK/不加点-一排.png" "$WORK/加点-一排.png" -append \
  -background '#3b3f4a' -splice 0x24 \
  "$WORK/自检-不加点vs加点.png"

# 正式产物的自检图（只含不加点版）
cp "$WORK/不加点-一排.png" "$WORK/自检-放大对比.png"

echo
echo "  自检图（上=不加点 / 下=加点；每组左起真实 16 / 32 / 48px，各自放大）:"
echo "    $WORK/自检-不加点vs加点.png"
echo "  ⚠️ 请打开它看一眼——图标清不清楚只能靠眼睛定。"
echo "✅ 完成。"
