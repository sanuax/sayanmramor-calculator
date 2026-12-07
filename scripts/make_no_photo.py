"""Draw data/images/no-photo.webp: the picture of a stone we have no photo of.

Run after changing the words or the look:  python scripts/make_no_photo.py
(needs playwright + Pillow, as the scraper does; --font takes the site's Montserrat).

The cards show it square, the stone window and the passport crop it, so everything
that must be read sits in the middle of the square.
"""
import argparse
import base64
import io
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
OUTPUT = PROJECT_ROOT / 'data' / 'images' / 'no-photo.webp'
DEFAULT_FONT = Path('D:/sayanmramor-site/assets/fonts/montserrat-cyrillic-wght-normal.woff2')
SIZE = 1000

# The site's colours: --stone, --surface, --line-strong, --muted.
PAGE = """<!DOCTYPE html><meta charset="utf-8">
<style>
  @font-face {{ font-family: M; src: url(data:font/woff2;base64,{font}) format('woff2'); font-weight: 100 900; }}
  html, body {{ margin: 0; }}
  svg {{ display: block; }}
  text {{ font-family: M; font-weight: 500; fill: #63645b; }}
</style>
<svg width="{size}" height="{size}" viewBox="0 0 1000 1000">
  <defs>
    <radialGradient id="light" cx="42%" cy="36%" r="75%">
      <stop offset="0" stop-color="#f1efe9"/>
      <stop offset="1" stop-color="#e2ded5"/>
    </radialGradient>
  </defs>
  <rect width="1000" height="1000" fill="url(#light)"/>
  <!-- a few quiet veins: a stone, not an empty box -->
  <g fill="none" stroke="#b6b0a4" stroke-linecap="round">
    <path d="M-20 262 C 120 238, 190 176, 322 170 S 520 96, 640 -20" stroke-width="2.4" opacity=".42"/>
    <path d="M196 214 C 236 262, 316 270, 356 330" stroke-width="1.4" opacity=".3"/>
    <path d="M1020 668 C 880 690, 836 774, 690 790 S 468 904, 396 1020" stroke-width="2.4" opacity=".42"/>
    <path d="M776 756 C 742 712, 660 704, 636 650" stroke-width="1.4" opacity=".3"/>
  </g>
  <!-- a slab with its vein -->
  <g fill="none" stroke="#8f8b7f" stroke-width="7" stroke-linecap="round" stroke-linejoin="round">
    <rect x="404" y="340" width="192" height="132" rx="14"/>
    <path d="M406 440 C 446 424, 462 392, 500 398 S 556 366, 594 358" stroke-width="4"/>
  </g>
  <text x="500" y="590" text-anchor="middle" font-size="72" letter-spacing="0.2">Фото пока нет</text>
</svg>
"""


def main(argv=None):
    parser = argparse.ArgumentParser(description='Draw the "no photo" picture of the stone catalogue')
    parser.add_argument('--font', default=str(DEFAULT_FONT))
    parser.add_argument('--output', default=str(OUTPUT))
    args = parser.parse_args(argv)

    from PIL import Image
    from playwright.sync_api import sync_playwright

    font = base64.b64encode(Path(args.font).read_bytes()).decode('ascii')
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={'width': SIZE, 'height': SIZE})
        page.set_content(PAGE.format(font=font, size=SIZE))
        page.evaluate('document.fonts.ready')
        png = page.screenshot()
        browser.close()
    Image.open(io.BytesIO(png)).convert('RGB').save(args.output, 'WEBP', quality=88, method=6)
    print(f'Wrote {args.output}')


if __name__ == '__main__':
    main()
