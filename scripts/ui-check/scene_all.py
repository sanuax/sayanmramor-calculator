# scripts/ui-check/scene_all.py
# «Сцена»: every product through every step, on a computer (1440x900) and a
# phone (390x844), in the «Студия» and «Вечер» light; one sheet per product and
# size; console errors listed. Then the edge checks (plan Task 10): a window
# resized 1440 -> 800 -> 1440 on «Размеры» keeps the step and the sizes; no
# WebGL shows the stone backdrop and a price; a passport link opens the result.
# Needs the local server (port 8010) and python playwright.
# Run: python scripts/ui-check/scene_all.py OUT_DIR [product ...]
import io
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image, ImageDraw, ImageFont

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else 'scene-all')
ONLY = sys.argv[2:]
BASE = 'http://localhost:8010/sayanmramor-calculator/sayanmramor-calculator.html'
STONE = 'calacatta-lincoln'
GL = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']
SIZES = [('d', 1440, 900, 0.3), ('p', 390, 844, 0.55)]
LIGHTS = ['studio', 'evening']
# Every empty size field gets a plausible value: its placeholder, else its min, else 1000.
FILL = """() => {
  const sec = document.querySelector('.configurator .step[data-step-id="dimensions"]');
  const set = (i, v) => { i.value = v; i.dispatchEvent(new Event('input', {bubbles: true})); i.dispatchEvent(new Event('change', {bubbles: true})); };
  for (const i of document.querySelectorAll('.configurator input[type="number"]')) {
    if (i.value || !i.offsetParent) continue;
    const v = parseFloat(i.placeholder) || parseFloat(i.min) || (i.closest('#facadeFields, .stair-fields') ? 3 : 1000);
    set(i, String(v));
  }
  const type = document.querySelector('#typeCardGrid .pick-card:not(.selected)');
  if (type && !document.querySelector('#typeCardGrid .pick-card.selected')) type.click();
}"""
font = ImageFont.truetype('C:/Windows/Fonts/segoeuib.ttf', 22)
small = ImageFont.truetype('C:/Windows/Fonts/segoeui.ttf', 16)


def keep_errors(pg, bag):
    pg.on('pageerror', lambda e: bag.append('pageerror: ' + str(e)))
    pg.on('console', lambda m: bag.append('console: ' + m.text) if m.type == 'error' else None)


def open_product(pg, key):
    pg.goto(f'{BASE}?product={key}&stone={STONE}'); pg.wait_for_timeout(4000)
    try: pg.get_by_role('button', name='Принять').click(timeout=800)
    except Exception: pass
    steps = pg.evaluate("() => StepEngine.getSteps(selectedProductKey)")
    for sid in [s for s in steps if s in ('type', 'dimensions')] * 2:  # sizes appear as the type settles
        pg.evaluate("id => goToStep(id)", sid); pg.wait_for_timeout(500)
        pg.evaluate(FILL); pg.wait_for_timeout(400)


def walk(b, key, tag, w, h, scale, bag):
    ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=1, is_mobile=tag == 'p', has_touch=tag == 'p')
    pg = ctx.new_page(); keep_errors(pg, bag)
    open_product(pg, key)
    steps = pg.evaluate("() => StepEngine.getSteps(selectedProductKey)")
    rows = []
    for light in LIGHTS:
        pg.evaluate("r => document.querySelector('[data-room=' + r + ']')?.click()", light); pg.wait_for_timeout(1200)
        shots = []
        for sid in steps:
            pg.evaluate("id => goToStep(id)", sid); pg.wait_for_timeout(1300)
            shots.append(Image.open(io.BytesIO(pg.screenshot())).convert('RGB'))
        rows.append((light, shots))
    price = pg.evaluate("document.getElementById('priceOut').textContent")
    ctx.close()
    sw, sh = int(w * scale), int(h * scale)
    pad, head = 16, 34
    sheet = Image.new('RGB', (pad + len(steps) * (sw + pad), pad + head + len(rows) * (sh + head)), (236, 233, 226))
    d = ImageDraw.Draw(sheet)
    d.text((pad, pad), f'{key} · {w}x{h} · {price}', font=font, fill=(28, 29, 27))
    for r, (light, shots) in enumerate(rows):
        y = pad + head + r * (sh + head)
        for c, im in enumerate(shots):
            x = pad + c * (sw + pad)
            sheet.paste(im.resize((sw, sh), Image.LANCZOS), (x, y))
            d.text((x, y + sh + 4), f'{steps[c]} · {light}', font=small, fill=(90, 92, 88))
    sheet.save(OUT / f'{key}-{tag}.jpg', quality=84)
    return steps, price


def edges(b, nogl, bag):
    out = []
    ctx = b.new_context(viewport={'width': 1440, 'height': 900}); pg = ctx.new_page(); keep_errors(pg, bag)
    open_product(pg, 'stoleshnitsa_kuhnya'); pg.evaluate("id => goToStep(id)", 'dimensions'); pg.wait_for_timeout(800)
    pg.evaluate("document.getElementById('length').value = '3200'; document.getElementById('length').dispatchEvent(new Event('input', {bubbles: true}))")
    for w, h in ((800, 900), (390, 844), (1440, 900)):
        pg.set_viewport_size({'width': w, 'height': h}); pg.wait_for_timeout(900)
    state = pg.evaluate("[currentStepId, document.getElementById('length').value, document.getElementById('width').value]")
    out.append(('resize 1440 -> 800 -> 390 -> 1440 keeps the step and sizes', state[0] == 'dimensions' and state[1] == '3200', state))
    pg.screenshot(path=str(OUT / 'edge-resize.png'))
    link = pg.evaluate("location.pathname + '?' + PassportLink.buildPassportQuery({ productKey: selectedProductKey, stoneId: selectedStoneId, fields: PassportLink.collectFields(passportFieldControls()) })")
    ctx.close()
    ctx = b.new_context(viewport={'width': 1440, 'height': 900}); pg = ctx.new_page(); keep_errors(pg, bag)
    pg.goto('http://localhost:8010' + link); pg.wait_for_timeout(4500)
    state = pg.evaluate("[currentStepId, document.getElementById('length').value, document.getElementById('resultTotal').textContent]")
    out.append(('passport link restores the product and opens the result', state[0] == 'review' and state[1] == '3200', state))
    pg.screenshot(path=str(OUT / 'edge-passport.png'))
    ctx.close()
    ctx = nogl.new_context(viewport={'width': 1440, 'height': 900}); pg = ctx.new_page(); keep_errors(pg, [])
    open_product(pg, 'stoleshnitsa_kuhnya'); pg.evaluate("id => goToStep(id)", 'dimensions'); pg.wait_for_timeout(800)
    state = pg.evaluate("[getComputedStyle(document.getElementById('sceneNoGl')).display, getComputedStyle(document.getElementById('sceneNoGl')).backgroundImage.slice(0, 40), document.getElementById('priceOut').textContent]")
    out.append(('no WebGL: the stone backdrop and a price', state[0] != 'none' and 'url(' in state[1] and '₽' in state[2], state))
    pg.screenshot(path=str(OUT / 'edge-nogl.png'))
    ctx.close()
    return out


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        b = p.chromium.launch(args=GL)
        probe = b.new_page(); probe.goto(BASE); probe.wait_for_timeout(2500)
        keys = ONLY or probe.evaluate("[...document.querySelectorAll('#productGrid input')].map(i => i.value)")
        probe.close()
        for key in keys:
            for tag, w, h, scale in SIZES:
                bag = []
                steps, price = walk(b, key, tag, w, h, scale, bag)
                print(key, tag, len(steps), 'steps', price, 'errors', len(bag), bag[:3])
        if not ONLY:
            bag = []
            nogl = p.chromium.launch(args=['--disable-webgl', '--disable-3d-apis'])
            for name, ok, state in edges(b, nogl, bag):
                print('OK ' if ok else 'FAIL', name, state)
            print('edge errors', len(bag), bag[:3])
        b.close()
