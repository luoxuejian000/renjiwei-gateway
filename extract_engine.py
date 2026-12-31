#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""从交付物 你的笔迹.html 抽出判定引擎，写成 engine.js。

为什么抽而不另写：另写一份副本，改一处忘一处，页面和网关判出来的东西就不一样。
这里按源码里的注释标记定位，不按行号——HTML 改了行号也不会抽错。

抽三段纯函数，都不含 DOM 引用：
  1. 词表 + 文本工具 + 门槛 + analyze
  2. compareRows + headline
  3. buildSpec

改判定逻辑的顺序：改 你的笔迹.html → 跑本脚本 → 跑 build_page.py → 跑 selftest.js

注意：本脚本需要 你的笔迹.html 才能重抽。独立拿到本仓库时没有那个文件，
      engine.js 已经是抽好的快照，跑网关不需要重抽；只有要改判定口径时才需要。
"""
import os, pathlib, sys

d = pathlib.Path(__file__).resolve().parent

# 源头 HTML 在哪：命令行 > 环境变量 > 同目录 > 上级目录
# （独立成仓库后上级目录没有 你的笔迹.html，所以必须支持显式指定）
cands = []
for i, a in enumerate(sys.argv):
    if a == '--src' and i + 1 < len(sys.argv):
        cands.append(pathlib.Path(sys.argv[i + 1]))
if os.environ.get('NIDEBIJI_HTML'):
    cands.append(pathlib.Path(os.environ['NIDEBIJI_HTML']))
cands += [d / '你的笔迹.html', d.parent / '你的笔迹.html']
html_path = next((p for p in cands if p.exists()), None)

if html_path is None:
    sys.exit('找不到 你的笔迹.html。三种给法任选一种：\n'
             '  1) python3 extract_engine.py --src /路径/你的笔迹.html\n'
             '  2) 设置环境变量 NIDEBIJI_HTML=/路径/你的笔迹.html\n'
             '  3) 把 你的笔迹.html 放到本目录\n'
             '（engine.js 是已抽好的快照，只想跑网关的话不需要这一步）')

src = html_path.read_text(encoding='utf-8').split('\n')


def find(pat, start=0):
    for i in range(start, len(src)):
        if pat in src[i]:
            return i
    raise SystemExit('抽不到这个标记：' + pat)


# 1) 词表 … 到「输入接线」之前，这里正好把 DOM 相关代码排除在外
s = find('/* ---------- 词表 ---------- */')
e = find('/* ---------- 输入接线', s)
core = '\n'.join(src[s:e])

# 2) compareRows + headline，停在「节奏曲线」注释之前
a = find('function compareRows(mine,th){')
b = find('/* 节奏曲线', a)
cmp_ = '\n'.join(src[a:b])

# 3) buildSpec，从函数头到第一个顶格右花括号
c = find('function buildSpec(fp){')
stop = next((i for i in range(c + 1, len(src)) if src[i] == '}'), None)
if stop is None:
    sys.exit('buildSpec 找不到结束处')
spec = '\n'.join(src[c:stop + 1])

for name, txt in (('core', core), ('compareRows', cmp_)):
    if 'document' in txt:
        sys.exit(name + ' 段里含 DOM 引用，抽出来的引擎在 node 里会崩，先检查 HTML 结构')
for need in ('function analyze', 'function compareRows', 'function buildSpec'):
    if need not in (core + cmp_ + spec):
        sys.exit('缺函数：' + need)

out = """/* 引擎：从交付物 你的笔迹.html 里按标记抽出来的，不另写副本，避免两份漂移。
   抽的是纯函数：词表 / 分词分句 / analyze / compareRows / headline / buildSpec。
   不含任何 DOM 引用。要改请改 你的笔迹.html，再跑 extract_engine.py 重新抽。 */

""" + core + "\n\n" + cmp_ + "\n\n" + spec + """

module.exports = { analyze, compareRows, headline, buildSpec,
  countChars, splitSentences, splitClauses, emptyAnalysis,
  MIN_SAMPLE, MIN_TARGET, canAnalyzeSample, canAnalyzeTarget, pct, mean, sd };
"""

(d / 'engine.js').write_text(out, encoding='utf-8')
print('抽出 engine.js：' + str(len(out)) + ' 字符')
