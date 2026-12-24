"""満点のスタンプ (public/kokona-stamp.png) から、赤いインクだけの大きい絵を作る。

元の絵は 128px で、白い丸の上に赤い印が載っている。白でない所に置くと丸の縁が
見え、大きく出すとぼやける。作り直した画面では白い板の上に押すので、白を外し、
輪郭をなめらかに引き伸ばす。Pillow と numpy が要る。

    python tools/build-stamp.py
"""

from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
INK = (255, 80, 77)
SIZE = 384  # 96px で出すときの、3 倍の画面の大きさ
WORK = 768

source = Image.open(ROOT / 'public/kokona-stamp.png').convert('RGBA')
pixels = np.asarray(source).astype(float)
# 白が混ざるほど緑が増えるので、緑の少なさがインクの濃さになる
ink = (255 - pixels[..., 1]) * pixels[..., 3] / 255 / (255 - INK[1])
ink = Image.fromarray((ink.clip(0, 1) * 255).astype('uint8'))
ink = ink.resize((WORK, WORK), Image.LANCZOS).filter(ImageFilter.GaussianBlur(2))
# ぼけた縁を立てる。口や髪の細い線が残るよう、薄めの所から拾う
edge = ((np.asarray(ink) / 255 - 0.24) / 0.3).clip(0, 1)
alpha = Image.fromarray((edge * edge * (3 - 2 * edge) * 255).round().astype('uint8'))

stamp = Image.new('RGBA', (SIZE, SIZE), INK)
stamp.putalpha(alpha.resize((SIZE, SIZE), Image.LANCZOS))
target = ROOT / 'src/screens/perfect-stamp.webp'
stamp.save(target, quality=90, alpha_quality=90, method=6, exact=True)
print(f'{target.relative_to(ROOT)}: {target.stat().st_size:,} bytes')
