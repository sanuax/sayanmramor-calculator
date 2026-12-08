# scripts/ui-check/scene_prices.py
# «Сцена» must not change a price: for every product, the same choices in the
# published version (origin, see scene_frames.py) and in this worktree give the
# same #priceOut and the same lines of the result (#resultLines, #resultCards).
# Needs the local server (port 8010) and python playwright; run from the worktree.
# Run: python scripts/ui-check/scene_prices.py [product ...]
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).parent))
from scene_frames import from_base  # noqa: E402
from scene_all import FILL, BASE, STONE  # noqa: E402

CHOICES = """() => {
  document.querySelectorAll('#edgeCardGrid .pick-card')[1]?.click();
  ['#opt-measure', '#opt-delivery'].forEach(s => { const b = document.querySelector(s); if (b && b.offsetParent !== null) b.click(); });
}"""


def read(b, key, use_base):
    pg = b.new_page(viewport={'width': 1440, 'height': 900})
    if use_base: pg.route('**/sayanmramor-calculator/**', from_base)
    pg.goto(f'{BASE}?product={key}&stone={STONE}'); pg.wait_for_timeout(3500)
    steps = pg.evaluate("() => StepEngine.getSteps(selectedProductKey)")
    for sid in [s for s in steps if s in ('type', 'dimensions')] * 2:
        pg.evaluate("id => goToStep(id)", sid); pg.wait_for_timeout(400)
        pg.evaluate(FILL); pg.wait_for_timeout(300)
    for sid in ('edge', 'options'):
        if sid in steps:
            pg.evaluate("id => goToStep(id)", sid); pg.wait_for_timeout(900); pg.evaluate(CHOICES); pg.wait_for_timeout(400)
    pg.evaluate("id => goToStep(id)", 'review'); pg.wait_for_timeout(1200)
    got = pg.evaluate("['priceOut', 'resultTotal', 'resultLines', 'resultCards'].map(id => document.getElementById(id).textContent.replace(/\\s+/g, ' ').replace(/Изменить/g, '').trim())")
    pg.close()
    return got


with sync_playwright() as p:
    b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
    probe = b.new_page(); probe.goto(BASE); probe.wait_for_timeout(2500)
    keys = sys.argv[1:] or probe.evaluate("[...document.querySelectorAll('#productGrid input')].map(i => i.value)"); probe.close()
    bad = 0
    for key in keys:
        old, new = read(b, key, True), read(b, key, False)
        same = old == new
        bad += not same
        print('OK  ' if same else 'DIFF', key, new[0])
        if not same:
            for name, o, n in zip(('price', 'total', 'lines', 'cards'), old, new):
                if o != n: print('   ', name, '\n     was:', o[:300], '\n     now:', n[:300])
    print('products', len(keys), 'differ', bad)
    b.close()
