# Uygulama ikonlarını üretir: mavi branda zemin, beyaz karton etiket, içinde su damlası.
# Kaynak: bu betikle çizildi (harici görsel yok).
from PIL import Image, ImageDraw
import os

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'icons')
os.makedirs(OUT, exist_ok=True)
TARP = (31, 79, 163)
WHITE = (255, 255, 255)
HOLE = (238, 240, 243)

def drop(d, cx, cy, h, fill):
    w = h * 0.68
    top = cy - h / 2
    r = w / 2
    by = cy + h / 2 - r
    d.ellipse([cx - r, by - r, cx + r, by + r], fill=fill)
    d.polygon([(cx, top), (cx - r * 0.93, by - r * 0.36), (cx + r * 0.93, by - r * 0.36)], fill=fill)

def icon(size, maskable=False, rounded=False):
    S = size * 4
    img = Image.new('RGBA', (S, S), TARP + (255,))
    d = ImageDraw.Draw(img)
    pad = S * (0.2 if maskable else 0.14)
    x0, y0, x1, y1 = pad, pad * 1.05, S - pad, S - pad * 0.95
    d.rounded_rectangle([x0, y0, x1, y1], radius=S * 0.07, fill=WHITE)
    # zımba deliği
    hr = S * 0.035
    hx, hy = x1 - S * 0.09, y0 + S * 0.09
    d.ellipse([hx - hr, hy - hr, hx + hr, hy + hr], fill=HOLE, outline=(201, 206, 214), width=max(2, int(S * 0.008)))
    drop(d, S / 2, (y0 + y1) / 2 + S * 0.02, (y1 - y0) * 0.56, TARP)
    img = img.resize((size, size), Image.LANCZOS)
    if rounded:
        m = Image.new('L', (size, size), 0)
        ImageDraw.Draw(m).rounded_rectangle([0, 0, size, size], radius=size * 0.22, fill=255)
        img.putalpha(m)
    return img

icon(192).save(os.path.join(OUT, 'icon-192.png'))
icon(512).save(os.path.join(OUT, 'icon-512.png'))
icon(512, maskable=True).save(os.path.join(OUT, 'icon-maskable-512.png'))
icon(180).convert('RGB').save(os.path.join(OUT, 'apple-touch-icon.png'))

# Android bildirim rozeti: tek renk, şeffaf zemin
S = 96 * 4
b = Image.new('RGBA', (S, S), (0, 0, 0, 0))
drop(ImageDraw.Draw(b), S / 2, S / 2, S * 0.7, (255, 255, 255, 255))
b.resize((96, 96), Image.LANCZOS).save(os.path.join(OUT, 'badge-96.png'))
print('icons written')
