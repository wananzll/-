# 从 Gemini 动作表（白底、几格）切出单张动作，每张单独裁边
# 用法：python3 切单张.py 图.jpg 输出目录 名1,名2,...（按从上到下、从左到右的顺序）
import sys, numpy as np
from PIL import Image
from scipy import ndimage
src, out, names = sys.argv[1], sys.argv[2], sys.argv[3].split(',')
a = np.asarray(Image.open(src).convert('RGB')).astype(np.float32)
d = 255 - a.min(axis=2)
m0 = ndimage.binary_closing(d > 18, iterations=4)
holes = ndimage.binary_fill_holes(m0) & ~m0                 # 只填浅色毛的洞，白底空隙保持透明
hl, hn = ndimage.label(holes)
hd = ndimage.mean(d, hl, range(1, hn + 1)) if hn else []
mask = m0 | np.isin(hl, [i + 1 for i in range(hn) if hd[i] >= 7])
lab, n = ndimage.label(mask)
objs = ndimage.find_objects(lab)
sizes = ndimage.sum(mask, lab, range(1, n + 1))
big = [(i, objs[i]) for i in range(n) if sizes[i] > 3000]
# 按行再按列排序：纵向中心相差超过 120 像素就算下一行
cy = lambda t: (t[1][0].start + t[1][0].stop) / 2
big.sort(key=cy)
row, last, rows = 0, None, {}
for t in big:
    if last is not None and cy(t) - last > 120: row += 1
    rows[t[0]] = row; last = cy(t)
big.sort(key=lambda t: (rows[t[0]], t[1][1].start))
assert len(big) == len(names), (len(big), len(names))
for (i, sl), nm in zip(big, names):
    y0, y1 = max(0, sl[0].start - 6), sl[0].stop + 6; x0, x1 = max(0, sl[1].start - 6), sl[1].stop + 6
    crop = a[y0:y1, x0:x1]
    m = ndimage.binary_dilation(lab[y0:y1, x0:x1] == i + 1, iterations=2)
    alpha = np.clip((255 - crop.min(axis=2)) / 40.0, 0, 1)
    alpha = np.where(ndimage.binary_erosion(m, iterations=5), 1.0, alpha) * m
    alpha = ndimage.gaussian_filter(alpha, 0.7)
    al = np.clip(alpha, 1e-3, 1)[..., None]
    rgb = np.clip((crop - 255 * (1 - al)) / al, 0, 255)
    Image.fromarray(np.dstack([rgb, alpha * 255]).astype(np.uint8), 'RGBA').save(f'{out}/{nm}.png')
    print(nm, x1 - x0, y1 - y0)
