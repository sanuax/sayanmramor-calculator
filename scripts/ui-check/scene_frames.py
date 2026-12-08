# scripts/ui-check/scene_frames.py
# The 3D frame without focus insets, at the old canvas size, against the live
# version (origin/rate-catalog-subcategories, unpacked with git archive into
# a temporary folder): iso, top and front must differ by 0 px.
# Needs the local server on :8010 (sayanmramor-site/scripts/dev_server.py) and
# python playwright. Run: python scripts/ui-check/scene_frames.py
import pathlib, mimetypes, base64, io, subprocess, tempfile, tarfile
from playwright.sync_api import sync_playwright
from PIL import Image, ImageChops
BASE = pathlib.Path(tempfile.gettempdir()) / 'scene-base-calc'
if not BASE.exists():
    BASE.mkdir(parents=True)
    tar = subprocess.run(['git', 'archive', 'origin/rate-catalog-subcategories'], capture_output=True, check=True).stdout
    tarfile.open(fileobj=io.BytesIO(tar)).extractall(BASE)
URL = 'http://localhost:8010/sayanmramor-calculator/sayanmramor-calculator.html?product=stoleshnitsa_kuhnya&stone=calacatta-lincoln'
def from_base(route):
    path = route.request.url.split('/sayanmramor-calculator/', 1)[1].split('?')[0]
    f = BASE / path
    if not f.exists(): return route.fulfill(status=404, body='')
    ct = 'application/javascript' if f.suffix == '.js' else (mimetypes.guess_type(str(f))[0] or 'application/octet-stream')
    route.fulfill(status=200, body=f.read_bytes(), headers={'content-type': ct, 'cache-control': 'no-store'})
def shots(use_base):
    out = []
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        pg = b.new_page(viewport={'width': 1280, 'height': 860})
        if use_base: pg.route('**/sayanmramor-calculator/**', from_base)
        pg.goto(URL); pg.wait_for_timeout(5000)
        if not use_base:  # the 3D itself, without the «Сцена» glass around it
            pg.evaluate("() => { document.body.classList.remove('scene'); window.dispatchEvent(new Event('resize')); }"); pg.wait_for_timeout(1500)
        for sel, v in (('#width', '600'), ('#length', '3000')):
            pg.evaluate("([s, v]) => { const i = document.querySelector(s); i.value = v; i.dispatchEvent(new Event('input', {bubbles: true})); i.dispatchEvent(new Event('change', {bubbles: true})); }", [sel, v])
        pg.evaluate("() => matchMedia('(prefers-reduced-motion: reduce)')")
        for view in ('iso', 'top', 'front'):
            pg.evaluate(f"() => ThreeScene.setView('{view}')"); pg.wait_for_timeout(4000)
            url = pg.evaluate("() => new Promise(r => requestAnimationFrame(() => r(document.getElementById('viewerCanvas').toDataURL('image/png'))))")
            out.append(Image.open(io.BytesIO(base64.b64decode(url.split(',')[1]))).convert('RGB'))
        b.close()
    return out
if __name__ == "__main__":
  a = shots(True); bb = shots(False)
  for i, (x, y) in enumerate(zip(a, bb)):
      d = ImageChops.difference(x, y); print(i, x.size, y.size, 'diff bbox', d.getbbox(), 'max', max(d.getextrema(), key=lambda e: e[1]))
