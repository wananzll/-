# 给每个动作生成“贴着轮廓晕开”的米白水彩纸底：dogs/<狗>/halo/<动作>.png
import sys, os, glob, numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage
d = sys.argv[1]; PAD = int(sys.argv[2]) if len(sys.argv) > 2 else 60
SIG = float(sys.argv[3]) if len(sys.argv) > 3 else 22
os.makedirs(os.path.join(d, 'halo'), exist_ok=True)
def noise(h, w, scale, seed):
    r = np.random.default_rng(seed)
    s = r.random((max(2, h // scale), max(2, w // scale)))
    return np.asarray(Image.fromarray((s * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC), np.float32) / 255
for f in sorted(glob.glob(os.path.join(d, '*.png'))):
    name = os.path.basename(f)[:-4]
    im = Image.open(f).convert('RGBA')
    w, h = im.size; W, H = w + 2 * PAD, h + 2 * PAD
    a = np.zeros((H, W), np.float32)
    a[PAD:PAD + h, PAD:PAD + w] = np.asarray(im)[..., 3] / 255.0
    m = a > 0.15
    m = ndimage.binary_closing(m, iterations=6)
    m = ndimage.binary_fill_holes(m)
    m = ndimage.gaussian_filter(m.astype(np.float32), SIG) > 0.12      # 抹圆：不描腿缝，只大致包住
    dist = ndimage.distance_transform_edt(~m).astype(np.float32)   # 离狗身体的距离
    seed = abs(hash(name)) % 1000
    wob = (noise(H, W, 40, seed) - 0.5) * 18 + (noise(H, W, 14, seed + 1) - 0.5) * 3
    R, F = 8, 30                                                     # 外扩、羽化宽度
    t = np.clip((R + F - (dist + wob)) / F, 0, 1)
    alpha = t * t * (3 - 2 * t)
    edge = np.exp(-((dist + wob - R) / 6) ** 2) * 0.10                # 水彩边缘稍浓
    grain = (noise(H, W, 2, seed + 2) - 0.5) * 0.05
    alpha = np.clip(alpha * (0.95 + grain) + edge * alpha, 0, 1)
    base = np.array([250, 247, 240], np.float32); warm = np.array([239, 228, 210], np.float32)
    k = np.clip(edge * 4, 0, 1)[..., None] * 0.6
    rgb = base * (1 - k) + warm * k + ((noise(H, W, 2, seed + 3) - 0.5) * 5)[..., None]
    out = np.dstack([np.clip(rgb, 0, 255), alpha * 255]).astype(np.uint8)
    Image.fromarray(out, 'RGBA').filter(ImageFilter.GaussianBlur(1.5)).save(os.path.join(d, 'halo', name + '.png'))
print('pad', PAD)
