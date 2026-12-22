"""Draws the site icon as PNG files: favicon.png (192 px) and apple-touch-icon.png (180 px, square corners).

Google Search shows a site's icon only from a crawlable bitmap file (PNG, ICO, ...), not from an inline
SVG: https://developers.google.com/search/docs/appearance/favicon-in-search. Same drawing as the header's
SVG (24 x 24 units). Run from the repo root: python3 scripts/icons.py (needs Pillow).
"""
from PIL import Image, ImageDraw

INK, SCALE = (0x1C, 0x20, 0x24, 255), 40  # drawn at 960 px, then reduced
LINES = [((6, 17), (10, 7)), ((18, 17), (14, 7)), ((12, 8), (12, 10)), ((12, 12), (12, 14)), ((12, 16), (12, 17))]


def draw(size, radius):
    s = SCALE
    img = Image.new('RGBA', (24 * s, 24 * s), INK[:3] + (0,))
    d = ImageDraw.Draw(img)
    r, e = radius * s, 24 * s - 1
    d.rectangle([r, 0, e - r, e], fill=INK)
    d.rectangle([0, r, e, e - r], fill=INK)
    for x in (0, e - 2 * r):
        for y in (0, e - 2 * r):
            d.ellipse([x, y, x + 2 * r, y + 2 * r], fill=INK)
    w = 1.8 * s
    for a, b in LINES:
        (ax, ay), (bx, by) = [(p[0] * s, p[1] * s) for p in (a, b)]
        d.line([ax, ay, bx, by], fill='white', width=round(w))
        for x, y in ((ax, ay), (bx, by)):
            d.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill='white')
    return img.resize((size, size), Image.LANCZOS)


draw(192, 6).save('favicon.png', optimize=True)
draw(180, 0).convert('RGB').save('apple-touch-icon.png', optimize=True)
