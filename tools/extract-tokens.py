#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
============================================================================
 extract-tokens.py —— 从设计规范生成 tokens.css
============================================================================

为什么要有这个脚本（而不是手工维护 tokens.css）：

  1. docs/03-design-spec.md §2.4 是设计令牌的【唯一权威来源】。
     手工抄一份到代码里，两边一定会漂移。
  2. 设计规范里「跟随系统」那一块当初只写了占位注释
     （「这里放与 [data-theme="dark"] 完全相同的一份值」），
     真正实现时必须把深色那一整套值复制进去——
     而复制粘贴是漂移的头号来源。
     本脚本自动完成这次复制：**深色的值只写在文档里一次**。

产物：site/src/styles/tokens.css

用法：
    python3 tools/extract-tokens.py
    （改完 docs/03-design-spec.md §2.4 之后重新跑一次即可）

⚠️ 本脚本产生的文件是【生成物】，请不要直接手改。
============================================================================
"""

import re
import sys
from pathlib import Path

项目根 = Path(__file__).resolve().parent.parent
规范文件 = 项目根 / "docs" / "03-design-spec.md"
输出文件 = 项目根 / "site" / "src" / "styles" / "tokens.css"

文件头 = """/* ============================================================================
   水晶生态站 · 设计令牌（全站唯一视觉参数来源）
   ----------------------------------------------------------------------------
   ⚠️ 本文件是【生成物】，由 tools/extract-tokens.py 从
      docs/03-design-spec.md §2.4 自动生成。请勿直接手改。
      要改外观：改设计规范 → 重新运行 python3 tools/extract-tokens.py
   页面 CSS 里【不许出现第二个颜色来源】，由 tools/check-colors.mjs 自动拦截。
   ============================================================================ */

"""


def 读取规范() -> str:
    if not 规范文件.exists():
        sys.exit(f"❌ 找不到设计规范：{规范文件}")
    全部 = 规范文件.read_text(encoding="utf-8")
    try:
        起 = 全部.index("### 2.4")
        止 = 全部.index("### 2.5")
    except ValueError:
        sys.exit("❌ 在设计规范里找不到 §2.4 或 §2.5 的边界，无法抽取")
    return 全部[起:止]


def 抽取样式块(小节: str) -> str:
    块 = re.findall(r"```css\n(.*?)```", 小节, re.S)
    if not 块:
        sys.exit("❌ §2.4 里没有找到 ```css 代码块")
    return "\n\n".join(b.rstrip() for b in 块)


def 取出块内容(文本: str, 选择器: str) -> str:
    """取出 `选择器 { ... }` 的花括号内容（只支持一层嵌套，够用）。"""
    模式 = re.compile(re.escape(选择器) + r"\s*\{")
    命中 = 模式.search(文本)
    if not 命中:
        return ""
    起 = 命中.end()
    深度 = 1
    i = 起
    while i < len(文本) and 深度:
        if 文本[i] == "{":
            深度 += 1
        elif 文本[i] == "}":
            深度 -= 1
        i += 1
    return 文本[起:i - 1]


def 填充跟随系统(css: str) -> tuple[str, int]:
    """把空着的 [data-theme="auto"] 块填成与 [data-theme="dark"] 完全相同的一份值。"""
    深色 = 取出块内容(css, ':root[data-theme="dark"]')
    if not 深色.strip():
        return css, 0

    # 去掉深色块里的注释行首缩进差异，原样搬运即可
    缩进后的 = []
    for 行 in 深色.rstrip().split("\n"):
        缩进后的.append(行)
    新内容 = "\n" + "\n".join(缩进后的) + "\n  "

    模式 = re.compile(r'(:root\[data-theme="auto"\]\s*\{)(.*?)(\n?\s*\})', re.S)
    命中 = 模式.search(css)
    if not 命中:
        return css, 0

    旧内容 = 命中.group(2)
    注释 = (
        "\n    /* ⚠️ 本节由 tools/extract-tokens.py 自动复制自 "
        '[data-theme="dark"]，请勿手改；\n'
        "       要改深色就改上面那一块，然后重新生成。 */\n"
    )
    新块 = 命中.group(1) + 注释 + 新内容 + 命中.group(3)
    return css[:命中.start()] + 新块 + css[命中.end():], len(缩进后的)


def 处理风扇描边(css: str) -> tuple[str, int]:
    """用户 2026-10-14 决定「不加风扇描边」→ 令牌保留但值置为 none（一行可逆）。"""
    n = len(re.findall(r"--fan-stroke:\s*[^;]+;", css))
    css = re.sub(
        r"--fan-stroke:\s*[^;]+;",
        "--fan-stroke:    none;   /* 2026-10-14 用户决定「不加描边」；"
        "改回 rgba(...) 并在 .fan path 上启用 stroke 即一行可逆 */",
        css,
    )
    return css, n


def main() -> int:
    小节 = 读取规范()
    css = 抽取样式块(小节)

    css, n描边 = 处理风扇描边(css)
    css, n跟随 = 填充跟随系统(css)

    输出文件.parent.mkdir(parents=True, exist_ok=True)
    输出文件.write_text(文件头 + css.rstrip() + "\n", encoding="utf-8")

    相对 = 输出文件.relative_to(项目根)
    行数 = len((文件头 + css).splitlines())
    print("✅ 已生成", 相对)
    print(f"   行数            : {行数}")
    print(f"   主题块          : {len(re.findall(r'data-theme=', css))} 处匹配")
    print(f"   风扇描边令牌    : {n描边} 处置为 none（用户决定不加描边）")
    print(f"   跟随系统自动填充: {n跟随} 行（复制自 dark；文档里只写一次）")
    if n跟随 == 0:
        print("   ⚠️ 没有填充到「跟随系统」块——请检查设计规范里该块的结构")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
