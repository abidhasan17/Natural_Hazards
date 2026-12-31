"""A square of water that repeats: slopes of the surface from a sum of waves with a wind-sea spectrum, and a slow pattern for calm and ruffled patches."""

import numpy as np, os
from paths import OUT
from PIL import Image

n = 512
r = np.random.default_rng(12)
k = np.fft.fftfreq(n) * n
KX, KY = np.meshgrid(k, k)
K = np.hypot(KX, KY)
K[0, 0] = 1
th = np.arctan2(KY, KX)
w = np.fft.fft2(r.normal(size=(n, n)))
spec = K**-1.65 * np.exp(-((7.0 / K) ** 2)) * np.exp(-((K / 150) ** 2)) * (0.30 + 0.70 * np.cos(th - 0.45) ** 2)
spec[0, 0] = 0
h = w * spec
sx, sy = np.fft.ifft2(1j * KX * h).real, np.fft.ifft2(1j * KY * h).real
sx /= sx.std() * 5.2
sy /= sy.std() * 5.2  # one standard deviation is 0.19 of the range
p = np.fft.ifft2(np.fft.fft2(r.normal(size=(n, n))) * np.where(K < 60, K**-1.7, 0) * (K > 0.5)).real
p = (p - p.mean()) / p.std() / 5 + 0.5
a = np.stack([sx + 0.5, sy + 0.5, p], -1)
Image.fromarray((np.clip(a, 0, 1) * 255 + 0.5).astype("uint8")).save(OUT / "waves.webp", quality=93, method=6)
print("waves", os.path.getsize(OUT / "waves.webp") // 1024, "KB, slopes", sx.std().round(3), sy.std().round(3))
