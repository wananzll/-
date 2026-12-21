"""把气泡要用到的字从完整字体里挑出来，存成很小的 fonts/bubble.woff2。

用法：python3 tools/做气泡字体.py 完整字体.ttf
renderer.js 里的话（夸夸、梦话、天数……）改过后要重跑一次，不然新字会用系统字体显示。
需要：pip install fonttools brotli
"""
import re, sys, pathlib
from fontTools import subset

root = pathlib.Path(__file__).resolve().parent.parent
src = (root / 'renderer.js').read_text('utf-8')
chars = set(re.findall(r'[\u2000-\u2BFF\u3000-\u9FFF\uFF00-\uFFEF]', src))
chars |= set(chr(c) for c in range(0x20, 0x7F))          # 数字、英文、半角标点
chars |= set('，。！？、～…—“”‘’（）：；·♪♥')
opts = subset.Options()
opts.flavor = 'woff2'
opts.layout_features = ['*']
opts.name_IDs = ['*']                                      # 保留版权和 OFL 许可声明
font = subset.load_font(sys.argv[1], opts)
s = subset.Subsetter(opts)
s.populate(text=''.join(sorted(chars)))
s.subset(font)
out = root / 'fonts' / 'bubble.woff2'
subset.save_font(font, str(out), opts)
print(f'{len(chars)} 个字 → {out} ({out.stat().st_size // 1024} KB)')
