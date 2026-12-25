"""Cut the brush title font (Ma Shan Zheng) down to the characters its games can show.

scripts/font-src/ma-shan-zheng.woff2 (full, 5959 characters) -> public/assets/fonts/ma-shan-zheng.woff2
A character that is missing falls back to another font, so rerun this after adding text to a game that uses the font
(tests/title-font.test.js notices). Traditional characters are not in the full font either.   uv run --no-project --with fonttools --with brotli python scripts/subset-title-font.py
"""
import re
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'scripts' / 'font-src' / 'ma-shan-zheng.woff2'
OUT = ROOT / 'public' / 'assets' / 'fonts' / 'ma-shan-zheng.woff2'
USES = re.compile(r'sanguo|werewolf|monopoly|mahjong|/lang/|server-zh')  # plus every script that names the font

text = set(''.join(chr(c) for c in range(0x20, 0x7f)))
for folder in ('public/js', 'games', 'lang'):
    for f in (ROOT / folder).rglob('*.js'):
        code = f.read_text(encoding='utf8')
        if 'Ma Shan Zheng' in code or USES.search(f.as_posix()[len(ROOT.as_posix()):]):
            text |= set(code)
font = TTFont(SRC)
wanted = [ord(c) for c in text if ord(c) in font.getBestCmap()]
options = subset.Options()
options.flavor = 'woff2'
options.layout_features = ['*']
cutter = subset.Subsetter(options)
cutter.populate(unicodes=wanted)
cutter.subset(font)
font.flavor = 'woff2'
font.save(OUT)
print(f'{len(wanted)} characters, {OUT.stat().st_size / 1024:.0f} KB (full font: {SRC.stat().st_size / 1024:.0f} KB)')
