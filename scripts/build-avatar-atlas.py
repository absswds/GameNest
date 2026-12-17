"""Cut the 24 round avatars out of two generated sheets (4 x 3 badges on light grey) into one atlas.

usage: python scripts/build-avatar-atlas.py scripts/avatar-src/sheet_1.jpg scripts/avatar-src/sheet_2.jpg   (needs Pillow)
Writes public/assets/avatars/avatars.webp: 6 x 4 cells of 192 px. Cells 1-20 = a01..a20, 21-24 = b01..b04 (robots).
"""
import sys
from PIL import Image, ImageChops, ImageDraw

CELL, COLS = 192, 6


def bands(flags):
    """Runs of True, longest ones only (specks dropped)."""
    out, start = [], None
    for i, f in enumerate(list(flags) + [False]):
        if f and start is None:
            start = i
        elif not f and start is not None:
            if i - start > 100:
                out.append((start, i))
            start = None
    return out


def badges(path):
    im = Image.open(path).convert('RGB')
    r, g, b = ImageChops.difference(im, Image.new('RGB', im.size, im.getpixel((8, 8)))).split()
    mask = ImageChops.lighter(ImageChops.lighter(r, g), b).point(lambda v: 255 if v > 20 else 0)
    w, h = mask.size
    cols = bands(v > 4 for v in mask.resize((w, 1), Image.BOX).getdata())
    rows = bands(v > 4 for v in mask.resize((1, h), Image.BOX).getdata())
    assert len(cols) == 4 and len(rows) == 3, (cols, rows)
    size = min(min(b - a for a, b in cols), min(b - a for a, b in rows)) / 2 - 4
    return [(im, (c[0] + c[1]) / 2, (r_[0] + r_[1]) / 2, size) for r_ in rows for c in cols]


big = Image.new('L', (CELL * 4, CELL * 4), 0)
ImageDraw.Draw(big).ellipse((2, 2, CELL * 4 - 3, CELL * 4 - 3), fill=255)
disc = big.resize((CELL, CELL), Image.LANCZOS)
atlas = Image.new('RGBA', (CELL * COLS, CELL * 4), (0, 0, 0, 0))
for i, (im, x, y, r) in enumerate(badges(sys.argv[1]) + badges(sys.argv[2])):
    face = im.resize((CELL, CELL), Image.LANCZOS, box=(x - r, y - r, x + r, y + r)).convert('RGBA')
    face.putalpha(disc)
    atlas.paste(face, (i % COLS * CELL, i // COLS * CELL))
atlas.save('public/assets/avatars/avatars.webp', 'WEBP', quality=88, method=6)
