"""Draws the TOP TICK app icon: three candles, the last one filled acid yellow, its wick reaching a top tick."""
from pathlib import Path
from PIL import Image, ImageDraw
OUT = Path(__file__).resolve().parent.parent / 'assets' / 'images'
BG, DIM, ACC = (10, 11, 10, 255), (110, 116, 111, 255), (228, 255, 60, 255)
S = 4  # supersample

def mark(size, scale, bg=(0, 0, 0, 0), mono=False):
    im = Image.new('RGBA', (size * S, size * S), bg)
    d = ImageDraw.Draw(im)
    u = size * S * scale / 100            # mark is 100 units wide and tall
    o = (size * S - 100 * u) / 2
    box = lambda x0, y0, x1, y1, c: d.rectangle([o + x0 * u, o + y0 * u, o + x1 * u, o + y1 * u], fill=c)
    dim, acc = ((255,) * 4,) * 2 if mono else (DIM, ACC)
    def hollow(x, top, bot, w=24, t=6):
        box(x, top, x + w, top + t, dim); box(x, bot - t, x + w, bot, dim)
        box(x, top, x + t, bot, dim); box(x + w - t, top, x + w, bot, dim)
    hollow(2, 62, 92); box(11, 52, 17, 62, dim); box(11, 92, 17, 100, dim)
    hollow(36, 44, 78); box(45, 34, 51, 44, dim); box(45, 78, 51, 88, dim)
    box(70, 20, 94, 62, acc); box(79, 4, 85, 74, acc); box(66, 0, 98, 6, acc)
    return im.resize((size, size), Image.LANCZOS)

mark(1024, .60, BG).convert('RGB').save(OUT / 'icon.png')
Image.new('RGB', (512, 512), BG[:3]).save(OUT / 'android-icon-background.png')
mark(512, .42).save(OUT / 'android-icon-foreground.png')
mark(432, .42, mono=True).save(OUT / 'android-icon-monochrome.png')
mark(304, .9).save(OUT / 'splash-icon.png')
