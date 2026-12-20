# 生成狗狗身后那块米白水彩椭圆纸底：paper.png（程序里会按动作拉伸大小）
import numpy as np
from PIL import Image, ImageFilter
W, H = 600, 440
def noise(scale, seed):
    r = np.random.default_rng(seed)
    s = r.random((max(2, H // scale), max(2, W // scale)))
    return np.asarray(Image.fromarray((s * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC), np.float32) / 255
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
dx = (xx - W / 2) / (W / 2); dy = (yy - H / 2) / (H / 2)
r = np.sqrt(dx * dx + dy * dy)
ang = np.arctan2(dy, dx)
r = r * (1 + 0.018 * np.sin(2 * ang + 1.0) + 0.012 * np.sin(3 * ang + 2.3)) + (noise(80, 1) - 0.5) * 0.04
t = np.clip((0.98 - r) / 0.42, 0, 1)            # 外圈 0.56~0.98 慢慢淡出
alpha = t * t * (3 - 2 * t)
edge = np.exp(-((r - 0.80) / 0.09) ** 2) * 0.06  # 水彩晕开的边稍浓一点点
alpha = np.clip(alpha * (0.96 + (noise(3, 2) - 0.5) * 0.04) + edge * alpha, 0, 1) * 0.97
base = np.array([250, 248, 242], np.float32)     # #faf8f2
warm = np.array([241, 233, 218], np.float32)
k = np.clip(edge * 6, 0, 1)[..., None] * 0.5
rgb = base * (1 - k) + warm * k + ((noise(2, 3) - 0.5) * 4)[..., None]
out = np.dstack([np.clip(rgb, 0, 255), alpha * 255]).astype(np.uint8)
Image.fromarray(out, 'RGBA').filter(ImageFilter.GaussianBlur(1)).save('paper.png')
