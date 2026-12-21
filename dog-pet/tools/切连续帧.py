# 切连续帧并对齐：同一组帧用同样画布，按“头部中心 x / 身体重心 x”+脚底对齐，避免换帧时身体跳
# 用法：python3 切连续帧.py 图.jpg 输出目录 名1,名2,... head|body   （名字写 - 的格子跳过）
import sys, numpy as np
from PIL import Image
from scipy import ndimage
src, out, names, anchor = sys.argv[1], sys.argv[2], sys.argv[3].split(','), sys.argv[4]
a = np.asarray(Image.open(src).convert('RGB')).astype(np.float32)
d = 255 - a.min(axis=2)
m0 = ndimage.binary_closing(d > 18, iterations=4)
# 只填浅色毛的“洞”；腿缝、尾巴和背之间露出的白底保持透明，避免白块
holes = ndimage.binary_fill_holes(m0) & ~m0
hl, hn = ndimage.label(holes)
hd = ndimage.mean(d, hl, range(1, hn + 1))       # 洞里平均“颜色深度”：白底空隙≈4，浅色毛≈10~17
fur = np.isin(hl, [i + 1 for i in range(hn) if hd[i] >= 7])
mask = m0 | fur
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
frames = []
keep = [k for k, nm in enumerate(names) if nm != '-']
big = [big[k] for k in keep]; names = [names[k] for k in keep]
for k, (i, sl) in enumerate(big):
    y0, y1 = sl[0].start - 6, sl[0].stop + 6; x0, x1 = sl[1].start - 6, sl[1].stop + 6
    crop = a[y0:y1, x0:x1]
    m = ndimage.binary_dilation(lab[y0:y1, x0:x1] == i + 1, iterations=2)
    alpha = np.clip((255 - crop.min(axis=2)) / 40.0, 0, 1)
    alpha = np.where(ndimage.binary_erosion(m, iterations=5), 1.0, alpha) * m
    alpha = ndimage.gaussian_filter(alpha, 0.7)
    al = np.clip(alpha, 1e-3, 1)[..., None]
    rgb = np.clip((crop - 255 * (1 - al)) / al, 0, 255)
    img = np.dstack([rgb, alpha * 255]).astype(np.uint8)
    h, w = m.shape
    if anchor == 'head':
        rows = np.where(m.any(1))[0]; top = rows[0]; cut = top + int((rows[-1] - top) * 0.35)
        ax = ndimage.center_of_mass(m[top:cut])[1]
    else:
        ax = ndimage.center_of_mass(m)[1]
    frames.append((img, ax, h, w))
L = max(f[1] for f in frames); R = max(f[3] - f[1] for f in frames); H = max(f[2] for f in frames)
W0 = int(np.ceil(L + R)) + 2
cans = []
for (img, ax, h, w) in frames:
    can = Image.new('RGBA', (W0, H), (0, 0, 0, 0))
    can.paste(Image.fromarray(img, 'RGBA'), (int(round(L - ax)), H - h)); cans.append(can)
# 再整体挪一下：让这组帧身体的平均重心落在画布正中（程序按底边居中摆图）
uni = sum(np.asarray(c)[..., 3].astype(np.float32) for c in cans)
cx = ndimage.center_of_mass(uni)[1]
half = int(np.ceil(max(cx, W0 - cx))) + 1
for c, nm in zip(cans, names):
    out_im = Image.new('RGBA', (2 * half, H), (0, 0, 0, 0))
    out_im.paste(c, (int(round(half - cx)), 0))
    out_im.save(f'{out}/{nm}.png'); print(nm, 2 * half, H)
