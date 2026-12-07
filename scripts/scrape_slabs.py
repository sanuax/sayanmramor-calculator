import hashlib
import mimetypes
import re
from urllib.parse import urljoin

from bs4 import BeautifulSoup

# Processing-difficulty tier per stone category (URL segment), used to scale
# the work multiplier in the pricing calculator. Values are provisional --
# assigned by category, not yet backed by real order data; expect this
# mapping and the multipliers that key off it (see sayanmramor-calculator.html)
# to be replaced once that data exists. A category not listed here (a new
# stone type not yet seen in the catalog) gets None and the calculator falls
# back to its pre-tier default multiplier.
HARDNESS_CATEGORY_BY_SEGMENT = {
    # 1 - лёгкая
    'marble': 1,
    'oniks': 1,
    'travertin': 1,
    'limestone': 1,
    'soapstone': 1,          # Талькохлорит
    'terrazzo': 1,           # Терраццо -- not seen in the catalog yet
    'pescanik': 1,           # Песчаник
    'artificial-marble': 1,
    'specennyi-kamen': 1,    # Спечённый камень
    # 2 - средняя
    'quartz-agglomerate': 2,
    'granite': 2,
    'quartzite': 2,
    'labradorite': 2,
    'slate': 2,
    'kvarc': 2,
    # 3 - твёрдая
    'agate': 3,
    'amethyst': 3,
    'malaxit': 3,            # Малахит
    'obsidian': 3,
    'jasper': 3,             # Яшма
    'apatite': 3,
    'septariya': 3,          # Септария
    'tigrovyi-glaz': 3,      # Тигровый глаз
    'petrified-wood': 3,
    'aragonit': 3,           # Арагонит
}


def parse_ru_number(s):
    if s is None:
        return None
    s = s.replace('\xa0', '').replace(' ', '').strip()
    if s in ('', '-', '—'):
        return None
    s = re.sub(r'[^0-9,.\-]', '', s)
    s = s.replace(',', '.')
    if s == '':
        return None
    try:
        return float(s)
    except ValueError:
        return None


def stone_id_and_category_from_url(url):
    parts = [p for p in url.split('/') if p and p not in ('https:', 'http:')]
    parts = parts[1:]  # drop domain
    if parts and parts[-1] == 'slabs':
        parts = parts[:-1]
    stone_id = parts[-1] if parts else None
    category = parts[-2] if len(parts) >= 2 else None
    return stone_id, category


# Russian words that show up inside an otherwise-English stone name and have
# a real English equivalent worth keeping (an origin, or -- for polockii, a
# stone with no separate English name at all) -- as opposed to a bare
# category word like "Мрамор"/"Агломерат", which stone_name_from_h1 strips
# outright instead of translating.
RUSSIAN_WORD_TRANSLATIONS = {
    'Сирийский': 'Syrian',
    'Турецкий': 'Turkish',
    'Испанский': 'Spanish',
    'Полоцкий': 'Polotskiy',
}


def translate_russian_words(name):
    return ' '.join(RUSSIAN_WORD_TRANSLATIONS.get(word, word) for word in name.split(' '))


# Category segments whose Russian catalog name is two words rather than one
# ("Кварцевый агломерат", not just "Агломерат") -- stone_name_from_h1 can't
# tell a two-word category name apart from a two-word product name (e.g. an
# origin word plus the stone name) just by looking at the words, so it needs
# to know the word count per category up front. Stripping a fixed one word
# left the category's second word stuck to the actual name for these five
# (e.g. "агломерат Black Mirror" instead of "Black Mirror").
CATEGORY_NAME_WORD_COUNT = {
    'artificial-marble': 2,
    'quartz-agglomerate': 2,
    'specennyi-kamen': 2,
    'tigrovyi-glaz': 2,
    'petrified-wood': 2,
}


def stone_name_from_h1(h1_text, category=None):
    # The leading word(s) are the category name ("Мрамор", "Кварцевый
    # агломерат", ...) -- how many to strip depends on the category (see
    # CATEGORY_NAME_WORD_COUNT). Most category pages' h1 ends with "в
    # слэбах"; that suffix is optional since some don't have it.
    words = h1_text.strip().split()
    prefix_len = CATEGORY_NAME_WORD_COUNT.get(category, 1)
    rest = words[prefix_len:]
    if len(rest) >= 2 and rest[-2:] == ['в', 'слэбах']:
        rest = rest[:-2]
    name = ' '.join(rest) if rest else h1_text.strip()
    return translate_russian_words(name)


def extract_characteristic(soup, label):
    # The label is matched by exact text, not by the surrounding div's CSS
    # classes -- those are Tailwind-generated utility classes that could
    # coincidentally match unrelated elements elsewhere on the page.
    label_div = soup.find(lambda tag: tag.name == 'div'
                           and 'text-blue-gray' in (tag.get('class') or [])
                           and tag.get_text(strip=True) == label)
    if label_div is None:
        return []
    value_cell = label_div.find_next_sibling('div')
    if value_cell is None:
        return []
    results = []
    for link in value_cell.find_all('a', class_='inv-link'):
        href = link.get('href') or ''
        segments = [s for s in href.split('/') if s]
        results.append({'label_ru': link.get_text(strip=True), 'segment': segments[-1] if segments else None})
    return results


def extract_price_from_cell(td):
    divs = td.find_all('div')
    if not divs:
        return None
    return parse_ru_number(divs[-1].get_text())


def extract_main_image_url(soup, source_url):
    # urljoin leaves an already-absolute URL unchanged, so applying it
    # unconditionally (rather than only to the fallback branch, where it's
    # actually needed) makes "always returns an absolute URL or None" an
    # unconditional contract instead of one that relies on the convention
    # that og:image is always absolute holding true.
    og_image = soup.find('meta', property='og:image')
    if og_image and og_image.get('content'):
        return urljoin(source_url, og_image['content'])
    main = soup.find('main')
    if main:
        img = main.find('img')
        if img and img.get('src'):
            return urljoin(source_url, img['src'])
    return None


def content_type_to_extension(content_type):
    if not content_type:
        return None
    content_type = content_type.split(';')[0].strip().lower()
    return mimetypes.guess_extension(content_type)


def replace_stone_image_file(images_dir, stone_id, image_bytes, extension):
    images_dir.mkdir(parents=True, exist_ok=True)
    for existing_file in images_dir.glob(f'{stone_id}.*'):
        existing_file.unlink()
    dest_path = images_dir / f'{stone_id}{extension}'
    dest_path.write_bytes(image_bytes)
    return dest_path


def has_photo(images_dir, stone_id):
    return images_dir.is_dir() and any(images_dir.glob(f'{stone_id}.*'))


def is_supplier_placeholder(body):
    """Is this picture a supplier's own «no photo yet» one (their logo on it)? Compared small, so a
    resized or recompressed copy is still known: that differs by under 0.5, the closest real stone by over 4."""
    import io
    from PIL import Image

    def look(source):
        with Image.open(source) as im:
            return im.convert('RGB').resize((16, 16), Image.BOX).tobytes()

    seen = look(io.BytesIO(body))
    return any(sum(abs(a - b) for a, b in zip(seen, look(path))) / len(seen) < PLACEHOLDER_MAX_DIFFERENCE
               for path in SUPPLIER_PLACEHOLDERS_DIR.iterdir())


class ImageGuard:
    """Refuses a downloaded picture that cannot be a stone's photo, so the old photo stays.

    When the supplier's CDN blocks us it answers HTTP 200 with one and the same picture (or a page)
    for every stone: 2026-11-23 the weekly run overwrote ~960 photos that way and the colour gradient
    lost every stone. So: a body that is not an image is refused, so is a supplier's known «no photo»
    picture, and so is a body identical to one already accepted for ANOTHER stone in this run (at most
    one stone can carry an unknown placeholder)."""

    def __init__(self):
        self._owner = {}

    def __call__(self, stone_id, body):
        if not body:
            raise RuntimeError('image download failed: empty body')
        try:
            import io
            from PIL import Image
        except ImportError:
            pass
        else:
            try:
                with Image.open(io.BytesIO(body)) as im:
                    im.verify()
            except Exception as e:
                raise RuntimeError(f'image download failed: not a readable picture ({e!r})')
            if is_supplier_placeholder(body):
                raise RuntimeError("image download failed: the supplier's own «no photo» picture")
        digest = hashlib.sha256(body).hexdigest()
        owner = self._owner.setdefault(digest, stone_id)
        if owner != stone_id:
            raise RuntimeError(f'image download failed: the same picture as {owner} (a CDN placeholder?)')


def download_stone_image(browser, image_url, images_dir, stone_id, max_attempts=3, retry_delay_s=2.0, accept=None):
    # Downloads through an actual browser page (Chromium's network stack)
    # rather than APIRequestContext (Node's own TLS client): the CDN's WAF
    # fingerprints TLS handshakes and silently drops non-browser clients --
    # APIRequestContext's requests got dropped mid-handshake, which Node
    # surfaced as a misleading "unable to verify the first certificate"
    # even though the actual certificate chain was never the problem.
    #
    # Takes `browser`, not the scrape page's own `page.context`: that context
    # was created by browser.new_page()'s shorthand and only ever holds that
    # one page, so a second new_page() on it raises "Please use
    # browser.new_context()". browser.new_page() instead opens its own fresh
    # context per call and closes that context automatically when the page
    # closes.
    #
    # image_url points at cdn.veneziastone.com's on-the-fly resize endpoint,
    # not a static file -- on a cold cache it can take much longer than a
    # plain page load to generate the resized image. wait_until='commit'
    # (just the response headers, the earliest point response.ok/headers are
    # available) instead of the default 'load' avoids waiting on a "loaded"
    # signal that a bare image response may be slow to fire even after the
    # bytes are ready; response.body() below is what actually waits for the
    # full body. Retrying a few times with a short pause covers the same
    # transient-timeout pattern seen scraping the stone pages themselves
    # rather than treating one slow resize as a permanent failure.
    last_error = None
    for attempt in range(1, max_attempts + 1):
        img_page = browser.new_page()
        try:
            response = img_page.goto(image_url, wait_until='commit', timeout=60000)
            if not response or not response.ok:
                status = response.status if response else 'no response'
                raise RuntimeError(f'image download failed: HTTP {status} for {image_url}')
            extension = content_type_to_extension(response.headers.get('content-type')) or '.jpg'
            body = response.body()
            if accept is not None:
                accept(stone_id, body)
            return replace_stone_image_file(images_dir, stone_id, body, extension)
        except Exception as e:
            last_error = e
            if attempt < max_attempts and retry_delay_s:
                time.sleep(retry_delay_s)
        finally:
            img_page.close()
    raise last_error


def party_number(text):
    match = re.search(r'Партия\s*#(\d+)', text or '')
    return match.group(1) if match else None


def party_tables(soup):
    """(party number, slab rows, cell class) for each party on the page.

    Reads both of the site's markups:
    - since 2026-11: a `.party` block holding its own `.party-title` and
      `table.party-table` (rows `tr.party-tr`, cells `td.party-td`);
    - before it: a `.prt-container` card whose parent holds
      `table.pr-table` (rows `tr.pr-tr`, cells `td.pr-td`).
    """
    for block in soup.select('.party'):
        table = block.find('table', class_='party-table')
        if not table:
            continue
        title = block.select_one('.party-title')
        yield party_number(title.get_text() if title else ''), table.select('tbody tr.party-tr'), 'party-td'

    for card in soup.select('.prt-container'):
        wrapper = card.parent
        table = wrapper.find('table', class_='pr-table') if wrapper else None
        if not table:
            continue
        yield party_number(card.get_text()), table.select('tbody tr.pr-tr'), 'pr-td'


def extract_slabs_from_html(html, source_url):
    soup = BeautifulSoup(html, 'html.parser')
    image_url = extract_main_image_url(soup, source_url)
    h1 = soup.find('h1')
    stone_id, category = stone_id_and_category_from_url(source_url)
    name = stone_name_from_h1(h1.get_text(), category) if h1 else None

    slabs = []
    skipped = []
    for party, rows, cell_class in party_tables(soup):
        for row in rows:
            cells = row.find_all('td', class_=cell_class)
            if len(cells) < 10:
                continue

            article_cell = cells[1]
            article_btn = article_cell.find('button')
            article = article_btn.get_text().strip() if article_btn else None

            # 'product-status' in the site's markup since 2026-11,
            # 'font-bold' before it.
            status_span = article_cell.find('span', class_=['product-status', 'font-bold'])
            status_text = status_span.get_text().strip() if status_span else None

            last_cell = cells[-1]
            request_btn = last_cell.find('button', attrs={'aria-label': 'Заявка'})
            unavailable = bool(status_text) or request_btn is not None

            if unavailable:
                skipped.append({'article': article, 'status': status_text, 'has_request_btn': request_btn is not None})
                continue

            pachka = cells[2].get_text(strip=True)
            city = cells[3].get_text(strip=True)
            size_text = cells[4].get_text(strip=True)
            size_match = re.match(r'([\d,]+)\s*x\s*([\d,]+)', size_text)
            if not size_match:
                skipped.append({'article': article, 'status': 'bad_size', 'has_request_btn': False})
                continue
            width_m = parse_ru_number(size_match.group(1))
            length_m = parse_ru_number(size_match.group(2))

            price_per_m2 = extract_price_from_cell(cells[8])
            price_total = extract_price_from_cell(cells[9])
            if price_total is None and price_per_m2 is not None:
                # Some categories (quartz-agglomerate observed so far) don't
                # show a ready-made total-per-slab price on the site at all
                # -- cells[9] there is the actions cell (cart/menu buttons),
                # one column short of categories that have a dedicated total
                # price column before it. Fall back to computing it from the
                # per-m2 price and the slab's own listed area (cells[6]),
                # which already accounts for any "Вычет" deduction rather
                # than the raw width x length.
                area_m2 = parse_ru_number(cells[6].get_text()) if len(cells) > 6 else None
                if area_m2 is None:
                    area_m2 = width_m * length_m
                price_total = round(price_per_m2 * area_m2, 2)

            slabs.append({
                'article': article,
                'party': party,
                'pachka': pachka,
                'city': city,
                'width_cm': round(width_m * 100),
                'length_cm': round(length_m * 100),
                'price_per_m2_rub': price_per_m2,
                'price_total_rub': price_total,
            })

    stone = {
        'id': stone_id,
        'name': name,
        'category': category,
        'category_label_ru': (extract_characteristic(soup, 'Тип материала') or [{}])[0].get('label_ru'),
        'colors': extract_characteristic(soup, 'Цвет'),
        'countries': extract_characteristic(soup, 'Страна'),
        'hardness_category': HARDNESS_CATEGORY_BY_SEGMENT.get(category),
        'source_url': source_url,
        'slabs': slabs,
    }
    return stone, skipped, image_url


def load_stone_urls(path):
    urls = []
    with open(path, encoding='utf-8') as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith('#'):
                continue
            urls.append(line)
    return urls


AVAILABLE_EMPTY_SCRAPE_THRESHOLD = 2


def merge_stone_into_data(data, stone):
    stones = data.get('stones', [])
    is_empty = not stone.get('slabs')
    existing = next((s for s in stones if s.get('id') == stone.get('id')), None)

    if existing is not None:
        if is_empty:
            # A stone we already have real slab data for came back empty
            # this run -- keep the stale slabs/prices as a reference rather
            # than wiping them, and only flip `available` to False once
            # enough consecutive empty runs rule out a one-off scrape
            # glitch (AVAILABLE_EMPTY_SCRAPE_THRESHOLD).
            updated_existing = dict(existing)
            updated_existing['consecutive_empty_scrapes'] = existing.get('consecutive_empty_scrapes', 0) + 1
            updated_existing['available'] = (
                updated_existing['consecutive_empty_scrapes'] < AVAILABLE_EMPTY_SCRAPE_THRESHOLD
            )
            # A --fetch-images run can download a fresh image for a stone
            # that comes back with zero slabs this run -- the file is
            # already on disk by the time this runs, so apply that one
            # field even though slabs are being preserved untouched.
            if stone.get('image') and stone['image'] != existing.get('image'):
                updated_existing['image'] = stone['image']
            updated_existing['image'] = updated_existing.get('image') or NO_PHOTO_IMAGE
            if not updated_existing['available']:
                # Once a stone is confirmed sold out (not just a one-off
                # scrape blip), its characteristics -- unlike its slabs --
                # describe the stone itself, not its stock, so they're
                # still worth trusting from this fetch. Without this, a
                # permanently out-of-stock stone could never pick up
                # category_label_ru/colors/countries, since every future
                # scrape of it keeps hitting this same empty-slabs branch.
                for field in ('category_label_ru', 'colors', 'countries'):
                    if field in stone:
                        updated_existing[field] = stone[field]
            new_data = dict(data)
            new_data['stones'] = [updated_existing if s.get('id') == stone.get('id') else s
                                   for s in stones]
            return new_data, True
        stone['image'] = stone.get('image') or existing.get('image') or NO_PHOTO_IMAGE
        stone['consecutive_empty_scrapes'] = 0
        stone['available'] = True
        new_stones = [stone if s.get('id') == stone['id'] else s for s in stones]
    else:
        # A stone we've never seen before: keep it even with slabs: [] so
        # the calculator can show it as "out of stock" instead of it simply
        # not existing anywhere in the catalog.
        stone['image'] = stone.get('image') or NO_PHOTO_IMAGE
        stone['consecutive_empty_scrapes'] = 1 if is_empty else 0
        stone['available'] = stone['consecutive_empty_scrapes'] < AVAILABLE_EMPTY_SCRAPE_THRESHOLD
        new_stones = stones + [stone]

    new_data = dict(data)
    new_data['stones'] = new_stones
    return new_data, is_empty


# Party rows (.prt) and, for stones with more than one category/surface
# group, the group itself (e.g. two different "Категория" values) are both
# the same Headless UI Disclosure component, just at different nesting
# depths -- there's no fixed number of levels: a group closed by default
# hides its parties from the DOM entirely (they don't just stay hidden via
# CSS), so a second group's parties can be completely invisible to a
# selector that only ever looks at .prt. This selects any closed disclosure
# button anywhere under <main>, at whatever depth, so a click-and-requery
# loop can open every level without assuming how many there are. Scoped to
# <main> (rather than unscoped) to skip the site's mobile nav drawer and
# footer accordions, which reuse the same component but are permanently
# invisible in a desktop-viewport headless run -- clicking them only wastes
# time across a large batch for no benefit.
CLOSED_DISCLOSURE_SELECTOR = 'main [id^="headlessui-disclosure-button"][aria-expanded="false"]'
EXPAND_MAX_PASSES = 6
EXPAND_ACTION_TIMEOUT_MS = 2000
EXPAND_WALL_CLOCK_BUDGET_S = 20


def dismiss_overlays(page):
    # A `.cbk-window-bgr` callback/chat-widget overlay can appear and
    # intercept pointer events, blocking every click underneath it.
    page.evaluate("document.querySelectorAll('.cbk-window-bgr').forEach(el => el.remove())")


def expand_all_parties(page, debug=False):
    # Only clicks disclosures that are actually closed (aria-expanded
    # "false"). Clicking one that's already open would collapse it and
    # make its slab table disappear from the captured HTML -- this is what
    # silently produced zero slabs for stones whose single party the site
    # already expands by default.
    start = time.monotonic()
    for pass_num in range(1, EXPAND_MAX_PASSES + 1):
        if time.monotonic() - start > EXPAND_WALL_CLOCK_BUDGET_S:
            if debug:
                print(f'  [debug] expand loop: {EXPAND_WALL_CLOCK_BUDGET_S}s wall-clock budget exceeded')
            break

        dismiss_overlays(page)

        closed = page.query_selector_all(CLOSED_DISCLOSURE_SELECTOR)
        if debug:
            print(f'  [debug] expand pass {pass_num}: {len(closed)} closed disclosure(s)')
        if not closed:
            break

        for btn in closed:
            if time.monotonic() - start > EXPAND_WALL_CLOCK_BUDGET_S:
                break
            try:
                btn.scroll_into_view_if_needed(timeout=EXPAND_ACTION_TIMEOUT_MS)
                btn.click(timeout=EXPAND_ACTION_TIMEOUT_MS)
            except Exception as e:
                if debug:
                    print(f'  [debug] expand click failed: {e!r}')
        page.wait_for_timeout(300)


def fetch_rendered_html(page, url, debug=False):
    # `page` is a Playwright page reused across every stone in a run — see
    # main(): opening/closing a whole Chromium instance per stone is wasteful
    # when scraping hundreds of them.
    page.goto(url, wait_until='networkidle')

    expand_all_parties(page, debug=debug)

    # No final networkidle wait here: clicking a disclosure button is a
    # local DOM/CSS toggle, not a network request, and the page keeps
    # firing background analytics traffic that never lets networkidle
    # settle once hundreds of rows are rendered.
    page.wait_for_timeout(1500)
    html = page.content()
    if debug:
        print(f'  [debug] final scrollHeight={page.evaluate("document.body.scrollHeight")}')
    return html


import argparse
import json
import os
import random
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_URLS_PATH = PROJECT_ROOT / 'scripts' / 'stone_urls.txt'
DEFAULT_OUTPUT_PATH = PROJECT_ROOT / 'data' / 'slabs.json'
DEFAULT_FAILED_LOG_PATH = PROJECT_ROOT / 'scripts' / 'failed_urls.txt'
DEFAULT_FAILED_IMAGE_LOG_PATH = PROJECT_ROOT / 'scripts' / 'failed_image_urls.txt'
# The picture of a stone we have no photo of (scripts/make_no_photo.py draws it).
NO_PHOTO_IMAGE = 'images/no-photo.webp'
# Every picture in this folder is refused as a stone's photo; a new supplier's «no photo» one goes here.
SUPPLIER_PLACEHOLDERS_DIR = PROJECT_ROOT / 'scripts' / 'supplier-placeholders'
PLACEHOLDER_MAX_DIFFERENCE = 2.0


def load_existing_data(path):
    if not path.exists():
        return {'updated_at': None, 'stones': []}
    with open(path, encoding='utf-8') as f:
        return json.load(f)


def save_data(data, output_path):
    data = dict(data)
    data['updated_at'] = datetime.now(timezone.utc).astimezone().isoformat(timespec='seconds')
    output_path.parent.mkdir(parents=True, exist_ok=True)
    # Written beside the file and swapped in whole: the weekly job may stop the scraper at its
    # time limit and publish what is on disk.
    tmp_path = output_path.with_name(output_path.name + '.tmp')
    try:
        with open(tmp_path, 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, indent=2)
        os.replace(tmp_path, output_path)
    finally:
        tmp_path.unlink(missing_ok=True)
    return data


def write_url_list(path, urls):
    with open(path, 'w', encoding='utf-8') as f:
        for u in urls:
            f.write(u + '\n')


def log_failed_url(path, url, error):
    # The error goes on its own '#' comment line so failed_urls.txt stays a
    # valid input for --urls on a retry (load_stone_urls already skips '#'
    # lines) -- a url+error glued onto one line would get treated as a
    # single, invalid "url" on the next run.
    with open(path, 'a', encoding='utf-8') as f:
        f.write(f'# {error!r}\n{url}\n')


def main(argv=None):
    parser = argparse.ArgumentParser(description='Scrape veneziastone.com slab pages into slabs.json')
    parser.add_argument('--urls', default=str(DEFAULT_URLS_PATH))
    parser.add_argument('--output', default=str(DEFAULT_OUTPUT_PATH))
    parser.add_argument('--debug', action='store_true')
    parser.add_argument('--images-missing-only', action='store_true',
                         help="with --fetch-images: download a photo only for a stone that has none on disk "
                              "(the weekly GitHub run: the supplier's CDN serves GitHub's servers a placeholder "
                              "instead of the photos, so the photos we have are kept as they are)")
    parser.add_argument('--fetch-images', action='store_true',
                         help="also download each stone's main texture image; run this on its own, less "
                              "frequent schedule than the price scrape (e.g. weekly) since it downloads "
                              "binary files instead of just reading text")
    parser.add_argument('--limit', type=int, default=None,
                         help='process at most N urls this run, leaving the rest queued for next time')
    parser.add_argument('--consume-queue', action='store_true',
                         help='rewrite --urls after each stone to drop it from the file (for large, resumable '
                              'catalog runs); without this flag --urls is left untouched, as for the small '
                              'curated stone_urls.txt list')
    parser.add_argument('--failed-log', default=str(DEFAULT_FAILED_LOG_PATH))
    parser.add_argument('--failed-image-log', default=str(DEFAULT_FAILED_IMAGE_LOG_PATH),
                         help='stones whose image download failed after retries go here (same format as '
                              '--failed-log), so a bad batch can be identified without combing through stderr')
    parser.add_argument('--delay-min', type=float, default=3.0, help='min seconds to wait between stones')
    parser.add_argument('--delay-max', type=float, default=7.0, help='max seconds to wait between stones')
    args = parser.parse_args(argv)

    urls = load_stone_urls(args.urls)
    batch = urls[:args.limit] if args.limit is not None else urls
    output_path = Path(args.output)
    data = load_existing_data(output_path)

    from playwright.sync_api import sync_playwright

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        image_guard = ImageGuard()
        page = browser.new_page()

        for i, url in enumerate(batch):
            print(f'Scraping {url} ...')
            try:
                html = fetch_rendered_html(page, url, debug=args.debug)
                stone, skipped, image_url = extract_slabs_from_html(html, url)
                if stone.get('name') is None:
                    # No <h1> means the site served its ErrorPage / fallback
                    # shell instead of the real stone page (seen under load —
                    # a 200 response with no product data, not a fetch
                    # exception), not a stone that's genuinely out of stock.
                    # Queue it for a retry instead of a silent stderr warning
                    # that's easy to miss across hundreds of stones.
                    print(f'  ERROR: {url} served no <h1> (likely an error/fallback page, not the real stone page)',
                          file=sys.stderr)
                    log_failed_url(Path(args.failed_log), url, 'no <h1> found — likely served an error page')
                else:
                    if args.debug:
                        print(f'  {stone["id"]}: kept {len(stone["slabs"])}, skipped {len(skipped)}')
                        for row in skipped:
                            print('   skipped:', row)
                    if args.fetch_images and image_url and not (
                            args.images_missing_only and has_photo(output_path.parent / 'images', stone['id'])):
                        try:
                            images_dir = output_path.parent / 'images'
                            dest_path = download_stone_image(browser, image_url, images_dir, stone['id'], accept=image_guard)
                            stone['image'] = f'images/{dest_path.name}'
                        except Exception as e:
                            print(f'  ERROR downloading image for {url}: {e!r}', file=sys.stderr)
                            log_failed_url(Path(args.failed_image_log), url, e)
                    data, was_skipped = merge_stone_into_data(data, stone)
                    if was_skipped:
                        print(f'  WARNING: no available slabs found for {url}, keeping previous data for this stone',
                              file=sys.stderr)
            except Exception as e:
                print(f'  ERROR scraping {url}: {e!r}', file=sys.stderr)
                log_failed_url(Path(args.failed_log), url, e)

            # Persist after every single stone (success or failure) so a
            # crash mid-run never loses progress already made.
            data = save_data(data, output_path)
            if args.consume_queue:
                write_url_list(Path(args.urls), urls[i + 1:])

            if i < len(batch) - 1:
                time.sleep(random.uniform(args.delay_min, args.delay_max))

        browser.close()

    print(f'Wrote {output_path}')


if __name__ == '__main__':
    main()
