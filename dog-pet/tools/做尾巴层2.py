# 通用尾巴层：输入“带尾巴坐姿”和“无尾坐姿”（同画布、已对齐），输出 tail.png 并打印建议支点
# 尾巴根部往身体里补一块椭圆形毛色（平时被身体挡住，摆动时不露切口）。尾巴在左边时自动镜像处理。
# 用法：python3 做尾巴层2.py 带尾.png 无尾.png 输出tail.png
import sys, numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage
old = np.asarray(Image.open(sys.argv[1]).convert('RGBA')).astype(float)
body = np.asarray(Image.open(sys.argv[2]).convert('RGBA')).astype(float)
H, W = body.shape[:2]
diff = (old[..., 3] > 60) & (body[..., 3] < 30)
lab, n = ndimage.label(diff); sz = ndimage.sum(diff, lab, range(1, n + 1))
tailm = lab == (np.argmax(sz) + 1)
flip = ndimage.center_of_mass(tailm)[1] < W / 2
if flip:
    old, body, tailm = old[:, ::-1], body[:, ::-1], tailm[:, ::-1]
yy, xx = np.mgrid[:H, :W]
ys, xs = np.where(tailm)
zone = (xx > xs.min() - 45) & (yy > ys.min() - 20) & (yy < ys.max() + 12)
near = ndimage.binary_dilation(body[..., 3] > 30, iterations=5)
core = zone & (old[..., 3] > 30) & ~near
lab, n = ndimage.label(core); sz = ndimage.sum(core, lab, range(1, n + 1)); core = lab == (np.argmax(sz) + 1)
cy, cx = np.where(core); mid = (cy.min() + cy.max()) / 2; half = (cy.max() - cy.min()) / 2
xe = cx[np.abs(cy - mid) < max(2, half * 0.15)].min()
out = np.zeros_like(old); out[core] = old[core]
ext = ~core & zone & (xx < xe + 24) & (((xx - xe - 6) / 38) ** 2 + ((yy - mid) / (half * .84)) ** 2 < 1)
iy, ix = np.where(core & (old[..., 3] > 220))
for y, x in np.argwhere(ext):
    k = np.argsort((iy - y) ** 2 + (ix - x) ** 2)[:25]; out[y, x, :3] = np.median(old[iy[k], ix[k], :3], 0)
out[ext, 3] = 255
a = np.asarray(Image.fromarray(out[..., 3].astype('uint8')).filter(ImageFilter.GaussianBlur(.7))); out[..., 3] = np.where(ext, a, out[..., 3])
px, py = xe - 26, mid + 23
if flip:
    out = out[:, ::-1]; px = W - 1 - px
Image.fromarray(out.clip(0, 255).astype('uint8'), 'RGBA').save(sys.argv[3])
print('flip', flip, 'mid', mid, 'xe', xe, 'core', core.sum(), 'ext', ext.sum(), 'pivot', [round(float(px)), round(float(py))])
