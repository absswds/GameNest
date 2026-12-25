"""Small lobby-card versions of the game covers: public/assets/game-covers/<name>.webp -> game-covers/s/<name>.webp

A full-size cover takes several MB of memory once decoded, and the lobby shows about 50. Cards are at most ~260 px wide,
so 576x384 is sharp enough. The big ones are only used at the top of the lobby, up to ~380 px wide: anything wider than
1200 px is scaled down in place first. Run again after adding or changing a cover.
Needs Pillow:  python scripts/make-cover-thumbs.py
"""
from pathlib import Path
from PIL import Image, ImageOps

BIG = 1200
SRC = Path(__file__).resolve().parent.parent / 'public' / 'assets' / 'game-covers'
OUT = SRC / 's'
OUT.mkdir(exist_ok=True)
total = big = 0
for f in sorted(SRC.glob('*.webp')):
    image = Image.open(f).convert('RGB')
    out = OUT / f.name
    # fit = cut to 3:2, not squeezed: some covers are square or 4:3
    ImageOps.fit(image, (576, 384), Image.LANCZOS).save(out, 'WEBP', quality=80, method=6)
    if image.width > BIG:
        image.resize((BIG, round(image.height * BIG / image.width)), Image.LANCZOS).save(f, 'WEBP', quality=74, method=6)
    total += out.stat().st_size
    big += f.stat().st_size
print(f'{len(list(OUT.glob("*.webp")))} thumbnails, {total / 1024:.0f} KB; full size {big / 1024:.0f} KB')
