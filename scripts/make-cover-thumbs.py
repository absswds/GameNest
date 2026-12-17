"""Small lobby-card versions of the game covers: public/assets/game-covers/<name>.webp -> game-covers/s/<name>.webp

The covers are 1536x1024, which is 6 MB each once decoded: 48 of them cost a phone ~400 MB in the lobby.
Cards are at most ~190 px wide, so 576x384 is still sharp on a 3x screen. Run again after adding or changing a cover.
Needs Pillow:  python scripts/make-cover-thumbs.py
"""
from pathlib import Path
from PIL import Image

SRC = Path(__file__).resolve().parent.parent / 'public' / 'assets' / 'game-covers'
OUT = SRC / 's'
OUT.mkdir(exist_ok=True)
total = 0
for f in sorted(SRC.glob('*.webp')):
    out = OUT / f.name
    Image.open(f).convert('RGB').resize((576, 384), Image.LANCZOS).save(out, 'WEBP', quality=80, method=6)
    total += out.stat().st_size
print(f'{len(list(OUT.glob("*.webp")))} thumbnails, {total / 1024:.0f} KB')
