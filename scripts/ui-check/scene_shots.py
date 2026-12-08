# scripts/ui-check/scene_shots.py
# «Сцена» screenshots of the calculator for a look against the concept
# (docs/superpowers/specs/2026-12-08-calculator-scene/concept-a.html).
# Needs the local server (D:/sayanmramor-site/scripts/dev_server.py, port 8010)
# and python playwright. Run: python scripts/ui-check/scene_shots.py OUT_DIR [d|p]
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else '.')
MODE = sys.argv[2] if len(sys.argv) > 2 else 'd'
BASE = 'http://localhost:8010/sayanmramor-calculator/sayanmramor-calculator.html'
SET = ("([s, v]) => { const i = document.querySelector(s); if (!i) return s + ' missing'; i.value = v;"
       " i.dispatchEvent(new Event('input', {bubbles: true})); i.dispatchEvent(new Event('change', {bubbles: true})); return s + '=' + v; }")
SIZES = {'d': [(1440, 900), (1280, 800)], 'p': [(390, 844), (320, 640)]}[MODE]
OUT.mkdir(parents=True, exist_ok=True)

with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    for w, h in SIZES:
        ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1, is_mobile=MODE == 'p', has_touch=MODE == 'p')
        pg = ctx.new_page()
        errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.goto(BASE); pg.wait_for_timeout(2500)
        try: pg.get_by_role('button', name='Принять').click(timeout=1500)
        except Exception: pass
        pg.screenshot(path=str(OUT / f'{MODE}{w}-0-product.png'))
        pg.goto(BASE + '?product=stoleshnitsa_kuhnya&stone=calacatta-lincoln'); pg.wait_for_timeout(5000)
        pg.evaluate("document.querySelector('[data-shape-value=lshape]')?.click()")
        for sel, v in (('#width', '600'), ('#length', '3000'), ('#wing-width', '600'), ('#wing-length', '1800')):
            pg.evaluate(SET, [sel, v])
        pg.evaluate("document.querySelector('[data-room=evening]')?.click()"); pg.wait_for_timeout(3000)
        steps = pg.evaluate("() => [...document.querySelectorAll('.configurator .step[data-step-id]')].map(s => s.dataset.stepId)")
        for i, sid in enumerate(steps):
            pg.evaluate("id => goToStep(id)", sid); pg.wait_for_timeout(1800)
            pg.screenshot(path=str(OUT / f'{MODE}{w}-{i + 1}-{sid}.png'))
        if MODE == 'p':  # Review Focus 3: a size field in focus stands clear of the bottom row
            pg.evaluate("id => goToStep(id)", 'dimensions'); pg.wait_for_timeout(1500)
            pg.focus('#wing-width'); pg.wait_for_timeout(900)
            print('wing-width', pg.evaluate("() => { const f = document.getElementById('wing-width').getBoundingClientRect(), n = document.getElementById('stepNav').getBoundingClientRect(), v = document.getElementById('stepViewport').getBoundingClientRect(); return { field: [Math.round(f.top), Math.round(f.bottom)], nav: Math.round(n.top), view: Math.round(v.top), clear: f.top >= v.top && f.bottom <= n.top }; }"))
            pg.screenshot(path=str(OUT / f'{MODE}{w}-focus.png'))
        print(w, h, 'steps', steps, 'errors', errors)
        ctx.close()
    b.close()
