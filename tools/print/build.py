#!/usr/bin/env python3
"""Builds the print templates and glyph outlines used by the CRM print requests.

  crm/print/sign-sale.pdf, sign-rent.pdf   window sign 120x80 cm (vector, fonts embedded), without phone and name
  crm/print/card-front.pdf, card-back.pdf  business card 94x54 mm (90x50 + 2 mm bleed), back without name/title/phone
  crm/print/*.png                          the same templates as pictures for the on-screen preview
  crm/print/glyphs.json                    outlines of the characters the variable fields may use

Run from the repo root:  python3 tools/print/build.py   (needs playwright + google-chrome, fontTools, uharfbuzz)
Variable text positions live in crm/print-layout.js; the static ones are here."""
import json, re, pathlib, itertools
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
import uharfbuzz as hb
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
FONTS = ROOT / 'tools/print/fonts'
OUT = ROOT / 'crm/print'
OUT.mkdir(parents=True, exist_ok=True)

icon = (ROOT / 'img/brand/kings-icon.svg').read_text()
CROWN_PATHS = ''.join(re.findall(r'<path[^>]*/>', icon)).replace('url(#fg)', 'url(#kg)')
def crown(extra=''):
    return f'''<svg viewBox="270 100 1280 830" xmlns="http://www.w3.org/2000/svg" {extra}><defs><linearGradient id="kg" x1="0" y1="110" x2="0" y2="930" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#8b7744"/><stop offset=".55" stop-color="#b8974f"/><stop offset="1" stop-color="#e3c374"/></linearGradient></defs>{CROWN_PATHS}</svg>'''

FACES = ''.join(f"@font-face{{font-family:'{fam}';font-weight:{w};src:url('file://{FONTS}/{f}.ttf')}}" for fam, w, f in [
    ('Oswald', 700, 'Oswald_700Bold'), ('Montserrat', 800, 'Montserrat_800ExtraBold'), ('Montserrat', 600, 'Montserrat_600SemiBold'),
    ('Heebo', 700, 'Heebo_700Bold'), ('Heebo', 500, 'Heebo_500Medium'), ('Heebo', 400, 'Heebo_400Regular'), ('Heebo', 300, 'Heebo_300Light'),
    ('Exo2', 500, 'Exo2_500Medium'), ('Exo2', 600, 'Exo2_600SemiBold'), ('Frank', 400, 'FrankRuhlLibre_400Regular')])

def page(w, h, body, css=''):
    return f'''<!doctype html><html><head><meta charset="utf-8"><style>{FACES}
@page{{size:{w}mm {h}mm;margin:0}}*{{margin:0;padding:0;box-sizing:border-box}}
html,body{{width:{w}mm;height:{h}mm;overflow:hidden;-webkit-print-color-adjust:exact;print-color-adjust:exact}}
.a{{position:absolute}}.fit{{white-space:nowrap}}{css}</style></head><body>{body}
<script>/* shrink text marked .fit to its box width */
document.fonts.ready.then(()=>{{for(const e of document.querySelectorAll('.fit')){{const max=parseFloat(e.dataset.w);let fs=parseFloat(getComputedStyle(e).fontSize);while(e.scrollWidth>max&&fs>4){{fs*=.98;e.style.fontSize=fs+'px'}}}}document.body.dataset.ok=1}});</script></body></html>'''

RED = '#E8282B'
def sign(word):
    W, H = 1200, 800
    return page(W, H, f'''
<div class="a" style="inset:0;background:{RED}"></div>
<div class="a" style="left:14mm;top:14mm;width:1172mm;height:572mm;background:#fff"></div>
<div class="a" style="left:66mm;top:36mm;width:236mm">{crown('style="width:236mm;display:block"')}
  <div style="font:400 47mm/1 Heebo;letter-spacing:.14em;text-indent:.14em;color:#1d1d1d;text-align:center;margin-top:5mm">KINGS</div></div>
<div class="a" style="left:392mm;top:84mm;width:740mm;height:114mm;border-radius:57mm;background:#F7C917;display:flex;align-items:center;justify-content:center">
  <span class="fit" data-w="2560" style="font:800 46mm/1 Montserrat;letter-spacing:.13em;margin-left:.13em;color:#111">JERUSALEM REAL ESTATE</span></div>
<div class="a" style="right:30mm;top:24mm;font:700 19mm/1 Heebo;color:#111" dir="rtl">בס״ד</div>
<div class="a" style="left:0;right:0;top:536mm;text-align:center;font:700 27mm/1 Heebo;color:#111" dir="rtl">
  <span>המלך ג׳ורג׳ 52, ירושלים</span><span style="margin:0 16mm">|</span><span dir="ltr">02-9998228</span><span style="margin:0 16mm">|</span><span dir="ltr">www.kings-jerusalem.com</span></div>
<div class="a" style="left:0;right:0;top:586mm;height:214mm;display:flex;align-items:center;justify-content:center">
  <span class="fit" data-w="4120" style="font:800 216mm/1 Montserrat;letter-spacing:.09em;margin-left:.09em;color:#fff;transform:translateY(4mm)">{word}</span></div>
''')

NAVY, GOLD = '#0a1c33', '#b8974f'
def card_front():
    return page(94, 54, f'''
<div class="a" style="inset:0;background:{NAVY}"></div>
<div class="a" style="left:31mm;top:9.5mm;width:32mm">{crown('style="width:32mm;display:block"')}</div>
<div class="a" style="left:0;right:0;top:33.2mm;text-align:center;font:600 6.4mm/1 Montserrat;letter-spacing:.42em;text-indent:.42em;color:#f3ead2">KINGS</div>
<div class="a" style="left:0;right:0;top:41.6mm;text-align:center;font:600 1.95mm/1 Montserrat;letter-spacing:.34em;text-indent:.34em;color:{GOLD}">JERUSALEM · LUXURY REAL ESTATE</div>
''')

def card_back():
    rows = [('נייד', None), ('משרד', '02-9998228'), ('כתובת', 'המלך ג׳ורג׳ 52, ירושלים'), ('אתר', 'kings-jerusalem.com')]
    ys = [31.4, 36.0, 40.6, 45.2]
    lab = ''.join(f'<div class="a" style="right:8mm;top:{y-2.05:.2f}mm;font:400 2.35mm/1 Heebo;color:{GOLD}" dir="rtl">{l}</div>' for (l, _), y in zip(rows, ys))
    val = ''.join(f'<div class="a" style="right:16.4mm;top:{y-2.62:.2f}mm;font:400 2.95mm/1 Heebo;color:{NAVY}" dir="{"ltr" if re.match(r"[0-9a-z]", v) else "rtl"}">{v}</div>' for (_, v), y in zip(rows, ys) if v)
    return page(94, 54, f'''
<div class="a" style="inset:0;background:#fff"></div>
<div class="a" style="left:0;top:0;bottom:0;width:4.6mm;background:{NAVY}"></div>
<div class="a" style="left:10.5mm;top:17mm;width:19mm">{crown('style="width:19mm;display:block"')}
  <div style="font:600 3.1mm/1 Montserrat;letter-spacing:.3em;text-indent:.3em;color:{NAVY};text-align:center;margin-top:1.6mm">KINGS</div>
  <div style="font:600 1.15mm/1 Montserrat;letter-spacing:.22em;text-indent:.22em;color:{GOLD};text-align:center;margin-top:1mm;white-space:nowrap">JERUSALEM</div></div>
<div class="a" style="left:36mm;right:8mm;top:26.2mm;height:.28mm;background:{GOLD}"></div>
{lab}{val}
''')

# The office's existing card (photo of the 2026 order): side 1 white/slate split, side 2 slate with gold lines.
SL, CG = '#283041', '#c9a04a'
def cardc_1():
    return page(94, 54, f'''
<div class="a" style="inset:0;background:#fff"></div>
<div class="a" style="left:54.6mm;top:0;right:0;bottom:0;background:{SL}"></div>
<div class="a" style="left:51.2mm;top:0;bottom:0;width:.62mm;background:{CG}"></div>
<div class="a" style="left:0;width:54.6mm;top:21.3mm;height:.48mm;background:{CG}"></div>
<div class="a" style="left:7.6mm;top:17.1mm;font:500 1.72mm/1 Exo2;letter-spacing:.34em;color:#7a7a7a">REAL ESTATE BROKER</div>
<div class="a" style="right:5.6mm;top:4.3mm;font:400 1.5mm/1 Heebo;color:{CG}" dir="rtl">בס״ד</div>
<div class="a" style="left:65.1mm;top:9.6mm;width:17mm">{crown('style="width:17mm;display:block"')}</div>
<div class="a" style="left:54.6mm;right:0;top:21.6mm;text-align:center;font:600 4.3mm/1 Exo2;letter-spacing:.05em;text-indent:.05em;color:#fff">KINGS</div>
<div class="a" style="left:54.6mm;right:0;top:26.6mm;text-align:center;font:600 1.3mm/1 Exo2;letter-spacing:.08em;color:#fff">LUXURY<span style="font-weight:500;color:#9aa1ad;letter-spacing:.14em">REAL ESTATE</span></div>
''')

def cardc_2():
    return page(94, 54, f'''
<div class="a" style="inset:0;background:{SL}"></div>
<div class="a" style="left:48.1mm;top:0;bottom:0;width:.34mm;background:{CG}"></div>
<div class="a" style="left:50.3mm;top:0;bottom:0;width:.34mm;background:{CG}"></div>
<div class="a" style="left:42.4mm;top:6.4mm;width:9.2mm">{crown('style="width:9.2mm;display:block"')}</div>
<div class="a" style="left:0;right:0;top:13.3mm;text-align:center"><span style="display:inline-block;background:{SL};padding:.5mm 1.2mm;font:500 1.75mm/1 Exo2;letter-spacing:.14em;text-indent:.14em;color:#c7c9cf">KINGS</span></div>
''')

TEMPLATES = {
    'cardc-1': (94, 54, cardc_1()),
    'cardc-2': (94, 54, cardc_2()),
    'sign-sale': (1200, 800, sign('FOR SALE')),
    'sign-rent': (1200, 800, sign('FOR RENT')),
    'card-front': (94, 54, card_front()),
    'card-back': (94, 54, card_back()),
}

def render():
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path='/usr/bin/google-chrome')
        for name, (w, h, html) in TEMPLATES.items():
            f = OUT / f'.{name}.html'; f.write_text(html)
            pg = b.new_page()
            pg.goto(f'file://{f}'); pg.wait_for_selector('body[data-ok]')
            pg.pdf(path=str(OUT / f'{name}.pdf'), width=f'{w}mm', height=f'{h}mm', print_background=True, prefer_css_page_size=True)
            # preview picture: 1 px per mm for signs, 10 px per mm for cards
            scale = 1 if w > 500 else 10
            pg2 = b.new_page(viewport={'width': round(w * 96 / 25.4), 'height': round(h * 96 / 25.4)}, device_scale_factor=scale * 25.4 / 96)
            pg2.goto(f'file://{f}'); pg2.wait_for_selector('body[data-ok]')
            pg2.screenshot(path=str(OUT / f'{name}.jpg'), type='jpeg', quality=88)
            pg.close(); pg2.close(); f.unlink()
        b.close()

LATIN = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
HEB = 'אבגדהוזחטיכךלמםנןסעפףצץקרשת'
SETS = {
    'osw': ('Oswald_700Bold', '0123456789-+'),
    'mont': ('Montserrat_800ExtraBold', LATIN + "'-.&"),
    'mont6': ('Montserrat_600SemiBold', LATIN + "'-.&"),
    'heb7': ('Heebo_700Bold', HEB + '׳״\'"-.0123456789' + LATIN),
    'heb4': ('Heebo_400Regular', HEB + '׳״\'"-.,&/0123456789' + LATIN),
    'heb3': ('Heebo_300Light', HEB + '׳״\'"-.'),
    'exo5': ('Exo2_500Medium', LATIN + '0123456789@._-+\'&'),
    'exo6': ('Exo2_600SemiBold', 'ID'),
    'frank': ('FrankRuhlLibre_400Regular', LATIN + "'-.&"),
}

def glyphs():
    out = {}
    for key, (fname, chars) in SETS.items():
        path = FONTS / f'{fname}.ttf'; tt = TTFont(path); gs = tt.getGlyphSet(); cmap = tt.getBestCmap()
        upm = tt['head'].unitsPerEm
        g = {}
        for ch in chars:
            gn = cmap.get(ord(ch))
            if not gn: continue
            pen = SVGPathPen(gs, ntos=lambda v: str(round(v)))
            gs[gn].draw(TransformPen(pen, (1, 0, 0, -1, 0, 0)))
            g[ch] = [gs[gn].width, pen.getCommands()]
        # pair kerning (as HarfBuzz applies it) for every pair of drawable characters
        face = hb.Face(path.read_bytes()); font = hb.Font(face)
        def adv(s):
            buf = hb.Buffer(); buf.add_str(s); buf.guess_segment_properties(); buf.direction = 'ltr'
            hb.shape(font, buf, {'liga': False, 'calt': False}); return sum(p.x_advance for p in buf.glyph_positions)
        kern = {}
        latin = [c for c in g if c not in HEB and c not in '׳״'] if len(g) < 140 else []
        for a, c in itertools.product(latin, latin):
            d = adv(a + c) - g[a][0] - g[c][0]
            if d: kern[a + c] = d
        out[key] = {'upm': upm, 'cap': tt['OS/2'].sCapHeight, 'space': gs[cmap[32]].width, 'g': g, 'k': kern}
    (OUT / 'glyphs.json').write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')))

if __name__ == '__main__':
    render(); glyphs()
    for f in sorted(OUT.iterdir()): print(f.name, f.stat().st_size)
