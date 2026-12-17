"""Cut the merge-fruit sprites out of two generated sheets (4 x 3 balls on light grey) into one atlas.

usage: python scripts/build-fruit-atlas.py <sheet_1.jpg> <sheet_2.jpg>   (needs Pillow)
Writes public/assets/fruits/fruits.webp: 4 x 3 cells of CELL px, each ball filling its cell as an exact
circle, because the physics body is a circle of the same size.
"""
import sys
from PIL import Image, ImageChops, ImageDraw

CELL = 384
OUT = 'public/assets/fruits/fruits.webp'
sheets = [Image.open(p).convert('RGB') for p in sys.argv[1:3]]
# fruit tier -> (sheet, cell); the last cell (a cut watermelon) is spare
PICK = [(1, 0)] + [(0, i) for i in range(1, 12)]
TRIM = {7: 0.965, 9: 0.985, 10: 0.985}  # pull the cut inside faint outlines


def circle(sheet, cell):
    w, h = sheet.width // 4, sheet.height // 3
    x0, y0 = cell % 4 * w, cell // 4 * h
    tile = sheet.crop((x0, y0, x0 + w, y0 + h))
    diff = ImageChops.difference(tile, Image.new('RGB', tile.size, tile.getpixel((6, 6)))).convert('L')
    mask = diff.point(lambda v: 255 if v > 26 else 0)
    # leaves may stick out at the top, so measure the width below the middle and the bottom edge
    left, _, right, bottom = mask.crop((0, h // 2, w, h)).getbbox()
    bottom += h // 2
    r = (right - left) / 2
    return x0 + (left + right) / 2, y0 + bottom - r, r


atlas = Image.new('RGBA', (CELL * 4, CELL * 3), (0, 0, 0, 0))
big = Image.new('L', (CELL * 4, CELL * 4), 0)
ImageDraw.Draw(big).ellipse((2, 2, CELL * 4 - 3, CELL * 4 - 3), fill=255)
round_mask = big.resize((CELL, CELL), Image.LANCZOS)
for tier, (s, cell) in enumerate(PICK):
    cx, cy, r = circle(sheets[s], cell)
    r *= TRIM.get(tier, 0.99)
    ball = sheets[s].resize((CELL, CELL), Image.LANCZOS, box=(cx - r, cy - r, cx + r, cy + r)).convert('RGBA')
    ball.putalpha(round_mask)
    atlas.paste(ball, (tier % 4 * CELL, tier // 4 * CELL))
    print(tier, round(cx), round(cy), round(r))
atlas.save(OUT, 'WEBP', quality=88, method=6)
