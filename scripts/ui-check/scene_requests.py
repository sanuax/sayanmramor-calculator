# scripts/ui-check/scene_requests.py
# Requests a first visit makes before any tap, the live branch (origin) against this
# worktree, both through the local server. Run: python scripts/ui-check/scene_requests.py
import sys
sys.path.insert(0, __import__('os').path.dirname(__file__))
from scene_frames import from_base
from playwright.sync_api import sync_playwright

PAGES = ['http://localhost:8010/sayanmramor-calculator/sayanmramor-calculator.html',
         'http://localhost:8010/sayanmramor-calculator/sayanmramor-calculator.html?product=stoleshnitsa_kuhnya&stone=calacatta-lincoln']

def requests(url, use_base, size):
    with sync_playwright() as p:
        b = p.chromium.launch(args=['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])
        pg = b.new_page(viewport=size)
        if use_base: pg.route('**/sayanmramor-calculator/**', from_base)
        seen = []
        pg.on('request', lambda r: seen.append(r.url.split('?')[0].split('/sayanmramor-calculator/')[-1]))
        pg.goto(url); pg.wait_for_timeout(6000)
        b.close()
    return seen

for url in PAGES:
    for size in ({'width': 1440, 'height': 900}, {'width': 390, 'height': 844}):
        base, now = requests(url, True, size), requests(url, False, size)
        print(url.split('?')[-1][:40], size['width'], 'origin', len(base), 'now', len(now),
              'added', sorted(set(now) - set(base)), 'gone', sorted(set(base) - set(now)))
