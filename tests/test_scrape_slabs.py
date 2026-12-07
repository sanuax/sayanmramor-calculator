import sys
import unittest
from pathlib import Path

from bs4 import BeautifulSoup

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / 'scripts'))
import scrape_slabs


class ParseRuNumberTests(unittest.TestCase):
    def test_thousands_with_nbsp_and_currency_symbol(self):
        self.assertEqual(scrape_slabs.parse_ru_number('11\xa0008 ₽'), 11008.0)

    def test_comma_decimal(self):
        self.assertEqual(scrape_slabs.parse_ru_number('0,10'), 0.1)

    def test_dash_is_none(self):
        self.assertIsNone(scrape_slabs.parse_ru_number('—'))

    def test_none_is_none(self):
        self.assertIsNone(scrape_slabs.parse_ru_number(None))

    def test_plain_space_thousands(self):
        self.assertEqual(scrape_slabs.parse_ru_number('12 231 ₽'), 12231.0)


class StoneIdFromUrlTests(unittest.TestCase):
    def test_typical_slabs_url(self):
        stone_id, category = scrape_slabs.stone_id_and_category_from_url(
            'https://veneziastone.com/marble/delicato-brown/slabs/'
        )
        self.assertEqual(stone_id, 'delicato-brown')
        self.assertEqual(category, 'marble')

    def test_url_without_trailing_slash(self):
        stone_id, category = scrape_slabs.stone_id_and_category_from_url(
            'https://veneziastone.com/onyx/white-onyx/slabs'
        )
        self.assertEqual(stone_id, 'white-onyx')
        self.assertEqual(category, 'onyx')


class StoneNameFromH1Tests(unittest.TestCase):
    def test_typical_h1(self):
        self.assertEqual(
            scrape_slabs.stone_name_from_h1('Мрамор Delicato Brown в слэбах'),
            'Delicato Brown'
        )

    def test_falls_back_to_raw_text_on_mismatch(self):
        self.assertEqual(
            scrape_slabs.stone_name_from_h1('  ЕдинственноеСлово  '),
            'ЕдинственноеСлово'
        )

    def test_strips_leading_category_word_without_v_slabah_suffix(self):
        self.assertEqual(
            scrape_slabs.stone_name_from_h1('мрамор Arabescato Vagli'),
            'Arabescato Vagli'
        )

    def test_translates_known_russian_origin_word(self):
        self.assertEqual(
            scrape_slabs.stone_name_from_h1('Мрамор Crema Marfil Сирийский в слэбах'),
            'Crema Marfil Syrian'
        )

    def test_transliterates_polockii_with_no_english_name(self):
        self.assertEqual(
            scrape_slabs.stone_name_from_h1('Мрамор Полоцкий в слэбах'),
            'Polotskiy'
        )

    def test_strips_two_word_category_name_for_quartz_agglomerate(self):
        # "Кварцевый агломерат" is two Russian words; stripping only the
        # first ("Кварцевый") left "агломерат" stuck to every quartz-
        # agglomerate stone's name (e.g. "агломерат Black Mirror").
        self.assertEqual(
            scrape_slabs.stone_name_from_h1('Кварцевый агломерат Black Mirror', category='quartz-agglomerate'),
            'Black Mirror'
        )

    def test_strips_two_word_category_name_for_artificial_marble(self):
        self.assertEqual(
            scrape_slabs.stone_name_from_h1('Искусственный мрамор Calacatta Vagli', category='artificial-marble'),
            'Calacatta Vagli'
        )

    def test_strips_two_word_category_name_with_v_slabah_suffix(self):
        self.assertEqual(
            scrape_slabs.stone_name_from_h1('Окаменелое дерево Petrified Wood Beige в слэбах', category='petrified-wood'),
            'Petrified Wood Beige'
        )

    def test_unknown_category_still_defaults_to_one_word_strip(self):
        self.assertEqual(
            scrape_slabs.stone_name_from_h1('Мрамор Delicato Brown в слэбах', category='marble'),
            'Delicato Brown'
        )


SOURCE_URL_PLACEHOLDER = 'https://veneziastone.com/marble/test-stone/slabs/'


class ExtractMainImageUrlTests(unittest.TestCase):
    def test_prefers_og_image_meta_tag(self):
        html = '''
        <html><head>
          <meta property="og:image" content="https://veneziastone.com/img/hero.jpg">
        </head><body>
          <main><img src="https://veneziastone.com/img/thumb.jpg"></main>
        </body></html>
        '''
        soup = BeautifulSoup(html, 'html.parser')
        self.assertEqual(
            scrape_slabs.extract_main_image_url(soup, SOURCE_URL_PLACEHOLDER),
            'https://veneziastone.com/img/hero.jpg'
        )

    def test_falls_back_to_first_img_in_main_when_no_og_image(self):
        html = '''
        <html><body>
          <main><img src="https://veneziastone.com/img/thumb.jpg"></main>
        </body></html>
        '''
        soup = BeautifulSoup(html, 'html.parser')
        self.assertEqual(
            scrape_slabs.extract_main_image_url(soup, SOURCE_URL_PLACEHOLDER),
            'https://veneziastone.com/img/thumb.jpg'
        )

    def test_resolves_relative_fallback_img_src_against_source_url(self):
        html = '''
        <html><body>
          <main><img src="/img/thumb.jpg"></main>
        </body></html>
        '''
        soup = BeautifulSoup(html, 'html.parser')
        self.assertEqual(
            scrape_slabs.extract_main_image_url(soup, SOURCE_URL_PLACEHOLDER),
            'https://veneziastone.com/img/thumb.jpg'
        )

    def test_none_when_no_image_found_anywhere(self):
        html = '<html><body><main><p>no images here</p></main></body></html>'
        soup = BeautifulSoup(html, 'html.parser')
        self.assertIsNone(scrape_slabs.extract_main_image_url(soup, SOURCE_URL_PLACEHOLDER))


class ExtractCharacteristicTests(unittest.TestCase):
    def _soup(self, label_text, value_html):
        html = f'''
        <html><body><div>
          <div class="flex items-center text-sm md:text-base">
            <div class="text-blue-gray grow border-b border-dotted dark:text-gray-300">{label_text}</div>
            <div class="lg:text-right">{value_html}</div>
          </div>
        </div></body></html>
        '''
        return BeautifulSoup(html, 'html.parser')

    def test_single_link_value(self):
        soup = self._soup('Тип материала', '<a class="inv-link" href="https://veneziastone.com/marble/">Мрамор</a>')
        self.assertEqual(
            scrape_slabs.extract_characteristic(soup, 'Тип материала'),
            [{'label_ru': 'Мрамор', 'segment': 'marble'}]
        )

    def test_link_wrapped_in_span_still_found(self):
        soup = self._soup(
            'Цвет',
            '<span><a class="inv-link inline-flex!" href="https://veneziastone.com/marble/beige/">Бежевый</a></span>'
        )
        self.assertEqual(
            scrape_slabs.extract_characteristic(soup, 'Цвет'),
            [{'label_ru': 'Бежевый', 'segment': 'beige'}]
        )

    def test_multiple_links_returns_multiple_entries(self):
        soup = self._soup(
            'Цвет',
            '<a class="inv-link" href="https://veneziastone.com/marble/beige/">Бежевый</a>'
            '<a class="inv-link" href="https://veneziastone.com/marble/white/">Белый</a>'
        )
        self.assertEqual(
            scrape_slabs.extract_characteristic(soup, 'Цвет'),
            [
                {'label_ru': 'Бежевый', 'segment': 'beige'},
                {'label_ru': 'Белый', 'segment': 'white'},
            ]
        )

    def test_label_not_found_returns_empty_list(self):
        soup = self._soup('Страна', '<a class="inv-link" href="https://veneziastone.com/marble/oman/">Оман</a>')
        self.assertEqual(scrape_slabs.extract_characteristic(soup, 'Тип материала'), [])

    def test_no_characteristics_block_at_all_returns_empty_list(self):
        soup = BeautifulSoup('<html><body><p>nothing here</p></body></html>', 'html.parser')
        self.assertEqual(scrape_slabs.extract_characteristic(soup, 'Цвет'), [])


FIXTURE_PATH = Path(__file__).resolve().parent / 'fixtures' / 'delicato-brown-slabs.html'
FIXTURE_URL = 'https://veneziastone.com/marble/delicato-brown/slabs/'


class ExtractSlabsFromHtmlTests(unittest.TestCase):
    def setUp(self):
        with open(FIXTURE_PATH, encoding='utf-8') as f:
            self.html = f.read()

    def test_stone_metadata(self):
        stone, _, _ = scrape_slabs.extract_slabs_from_html(self.html, FIXTURE_URL)
        self.assertEqual(stone['id'], 'delicato-brown')
        self.assertEqual(stone['category'], 'marble')
        self.assertEqual(stone['hardness_category'], 1)
        self.assertEqual(stone['name'], 'Delicato Brown')
        self.assertEqual(stone['source_url'], FIXTURE_URL)

    def test_stone_characteristics(self):
        stone, _, _ = scrape_slabs.extract_slabs_from_html(self.html, FIXTURE_URL)
        self.assertEqual(stone['category_label_ru'], 'Мрамор')
        self.assertEqual(stone['colors'], [{'label_ru': 'Бежевый', 'segment': 'beige'}])
        self.assertEqual(stone['countries'], [{'label_ru': 'Оман', 'segment': 'oman'}])

    def test_no_characteristics_block_gives_none_and_empty_lists(self):
        html = '''
        <html><body>
        <h1>Мрамор Test Stone в слэбах</h1>
        <div class="prt-container">Партия #1</div>
        </body></html>
        '''
        stone, _, _ = scrape_slabs.extract_slabs_from_html(html, 'https://example.test/marble/test-stone/slabs/')
        self.assertIsNone(stone['category_label_ru'])
        self.assertEqual(stone['colors'], [])
        self.assertEqual(stone['countries'], [])

    def test_hardness_category_by_segment(self):
        cases = [
            ('https://veneziastone.com/granite/absolute-black/slabs/', 2),
            ('https://veneziastone.com/agate/agate-delta/slabs/', 3),
            ('https://veneziastone.com/some-future-stone/x/slabs/', None),
        ]
        for url, expected in cases:
            stone, _, _ = scrape_slabs.extract_slabs_from_html(self.html, url)
            self.assertEqual(stone['hardness_category'], expected, url)

    def test_keeps_available_slabs_with_correct_fields(self):
        stone, _, _ = scrape_slabs.extract_slabs_from_html(self.html, FIXTURE_URL)
        self.assertEqual(len(stone['slabs']), 16)
        by_article = {s['article']: s for s in stone['slabs']}
        self.assertIn('P0444194', by_article)
        slab = by_article['P0444194']
        self.assertEqual(slab['width_cm'], 276)
        self.assertEqual(slab['length_cm'], 177)
        self.assertEqual(slab['price_per_m2_rub'], 11008.0)
        self.assertEqual(slab['price_total_rub'], 52673.0)
        self.assertEqual(slab['party'], '13168')
        self.assertEqual(slab['pachka'], 'BLP02316')
        self.assertEqual(slab['city'], 'Санкт-Петербург')

    def test_excludes_reserved_and_sold_rows(self):
        stone, skipped, _ = scrape_slabs.extract_slabs_from_html(self.html, FIXTURE_URL)
        kept_articles = {s['article'] for s in stone['slabs']}
        self.assertNotIn('P0444195', kept_articles)  # В резерве
        self.assertNotIn('P0517504', kept_articles)  # Продано
        skipped_statuses = {row['status'] for row in skipped}
        self.assertIn('В резерве', skipped_statuses)
        self.assertIn('Продано', skipped_statuses)

    def test_excludes_synthetic_po_zaprosu_row(self):
        html = _make_synthetic_batch_html(
            article='ART1', status_text='По запросу',
            include_request_button=True,
        )
        stone, skipped, _ = scrape_slabs.extract_slabs_from_html(html, 'https://example.test/marble/x/slabs/')
        self.assertEqual(stone['slabs'], [])
        self.assertEqual(skipped[0]['status'], 'По запросу')

    def test_excludes_row_with_only_request_button_no_status_span(self):
        html = _make_synthetic_batch_html(article='ART2', status_text=None, include_request_button=True)
        stone, skipped, _ = scrape_slabs.extract_slabs_from_html(html, 'https://example.test/marble/x/slabs/')
        self.assertEqual(stone['slabs'], [])
        self.assertTrue(skipped[0]['has_request_btn'])

    def test_keeps_row_with_no_status_and_cart_button(self):
        html = _make_synthetic_batch_html(article='ART3', status_text=None, include_request_button=False)
        stone, skipped, _ = scrape_slabs.extract_slabs_from_html(html, 'https://example.test/marble/x/slabs/')
        self.assertEqual(len(stone['slabs']), 1)
        self.assertEqual(stone['slabs'][0]['article'], 'ART3')
        self.assertEqual(skipped, [])

    def test_no_h1_gives_none_name_not_a_fake_empty_stone(self):
        # The site occasionally serves its ErrorPage/fallback shell (HTTP 200,
        # no product data) instead of a real stone page under load. That page
        # has no <h1>, unlike every real stone page -- callers use a None
        # name to tell "error page" apart from "stone genuinely has 0 slabs
        # in stock" (which still has a real <h1>).
        html = '<html><body><div>Товар не найден</div></body></html>'
        stone, skipped, _ = scrape_slabs.extract_slabs_from_html(html, 'https://example.test/agate/x/slabs/')
        self.assertIsNone(stone['name'])
        self.assertEqual(stone['slabs'], [])
        self.assertEqual(skipped, [])

    def test_returns_main_image_url_as_third_value(self):
        _, _, image_url = scrape_slabs.extract_slabs_from_html(self.html, FIXTURE_URL)
        self.assertEqual(
            image_url,
            'https://cdn.veneziastone.com/234dfwer3r/resize:fill:850:500/enlarge:1/'
            'gravity:ce/format:webp/plain/https://storage.yandexcloud.net/'
            'venezia-photo/textures1710/00354.JPG'
        )


def _make_synthetic_batch_html(article, status_text, include_request_button):
    status_span = f'<span class="font-bold">{status_text}</span>' if status_text else ''
    action_btn = (
        '<button aria-label="Заявка">Заявка</button>'
        if include_request_button
        else '<button aria-label="В корзину">В корзину</button>'
    )
    return f'''
    <html><body>
    <h1>Мрамор Test Stone в слэбах</h1>
    <div>
      <div class="prt-container">Партия #1</div>
      <table class="pr-table"><tbody>
        <tr class="pr-tr">
          <td class="pr-td"></td>
          <td class="pr-td"><div><button>{article} </button></div>{status_span}</td>
          <td class="pr-td">PACHKA1</td>
          <td class="pr-td">Москва</td>
          <td class="pr-td">2,00 x 1,00</td>
          <td class="pr-td">—</td>
          <td class="pr-td">2,00</td>
          <td class="pr-td">0%</td>
          <td class="pr-td"><div>10000 ₽</div></td>
          <td class="pr-td"><div>20000 ₽</div></td>
          <td class="pr-td">{action_btn}</td>
        </tr>
      </tbody></table>
    </div>
    </body></html>
    '''


def _make_synthetic_batch_html_without_total_column(article, area_text, price_per_m2_text):
    # quartz-agglomerate's table has no dedicated "total price per slab"
    # column at all -- cells[9] here is the actions cell (cart/menu
    # buttons), one column short of marble/granite's layout where cells[9]
    # holds the ready-made total price and cells[10] holds these buttons.
    return f'''
    <html><body>
    <h1>Кварцевый агломерат Test Stone в слэбах</h1>
    <div>
      <div class="prt-container">Партия #1</div>
      <table class="pr-table"><tbody>
        <tr class="pr-tr">
          <td class="pr-td"></td>
          <td class="pr-td"><div><button>{article} </button></div></td>
          <td class="pr-td">PACHKA1</td>
          <td class="pr-td">Москва</td>
          <td class="pr-td">2,00 x 1,00</td>
          <td class="pr-td">—</td>
          <td class="pr-td">{area_text}</td>
          <td class="pr-td">0%</td>
          <td class="pr-td"><div class="price-sale">65 300 ₽</div><div>{price_per_m2_text}</div></td>
          <td class="pr-td"><button aria-label="В корзину">В корзину</button><button aria-label="Меню">Меню</button></td>
        </tr>
      </tbody></table>
    </div>
    </body></html>
    '''


class ExtractSlabsFromHtmlNoTotalColumnTests(unittest.TestCase):
    def test_computes_total_price_from_area_when_category_has_no_total_column(self):
        html = _make_synthetic_batch_html_without_total_column(
            article='BM1', area_text='2,56', price_per_m2_text='52 240 ₽'
        )
        stone, skipped, _ = scrape_slabs.extract_slabs_from_html(
            html, 'https://veneziastone.com/quartz-agglomerate/black-mirror/slabs/'
        )
        self.assertEqual(len(stone['slabs']), 1)
        slab = stone['slabs'][0]
        self.assertEqual(slab['price_per_m2_rub'], 52240.0)
        self.assertAlmostEqual(slab['price_total_rub'], 133734.4)  # 52240 * 2.56
        self.assertEqual(skipped, [])


import tempfile
import os


class LoadStoneUrlsTests(unittest.TestCase):
    def test_skips_blank_lines_and_comments(self):
        content = "# comment\n\nhttps://veneziastone.com/marble/delicato-brown/slabs/\n  \n# another\nhttps://veneziastone.com/onyx/white/slabs/\n"
        with tempfile.NamedTemporaryFile(mode='w', suffix='.txt', delete=False, encoding='utf-8') as f:
            f.write(content)
            path = f.name
        try:
            urls = scrape_slabs.load_stone_urls(path)
            self.assertEqual(urls, [
                'https://veneziastone.com/marble/delicato-brown/slabs/',
                'https://veneziastone.com/onyx/white/slabs/',
            ])
        finally:
            os.unlink(path)


class LogFailedUrlTests(unittest.TestCase):
    def test_round_trips_cleanly_through_load_stone_urls(self):
        # A url+error glued onto one line (the original bug) would come back
        # out of load_stone_urls as one bogus "url" containing the error
        # text, breaking a retry run built on the same file.
        with tempfile.NamedTemporaryFile(mode='w', suffix='.txt', delete=False, encoding='utf-8') as f:
            path = f.name
        try:
            scrape_slabs.log_failed_url(path, 'https://veneziastone.com/agate/athena/slabs/', TimeoutError('boom'))
            scrape_slabs.log_failed_url(path, 'https://veneziastone.com/agate/aura/slabs/', TimeoutError('boom2'))
            urls = scrape_slabs.load_stone_urls(path)
            self.assertEqual(urls, [
                'https://veneziastone.com/agate/athena/slabs/',
                'https://veneziastone.com/agate/aura/slabs/',
            ])
        finally:
            os.unlink(path)


class MergeStoneIntoDataTests(unittest.TestCase):
    def test_inserts_new_stone(self):
        data = {'updated_at': None, 'stones': []}
        stone = {'id': 'delicato-brown', 'name': 'Delicato Brown', 'slabs': [{'article': 'A1'}]}
        new_data, skipped = scrape_slabs.merge_stone_into_data(data, stone)
        self.assertFalse(skipped)
        self.assertEqual(len(new_data['stones']), 1)
        self.assertEqual(new_data['stones'][0]['id'], 'delicato-brown')

    def test_updates_existing_stone_without_touching_others(self):
        data = {
            'updated_at': None,
            'stones': [
                {'id': 'delicato-brown', 'name': 'Old', 'slabs': [{'article': 'OLD'}]},
                {'id': 'other-stone', 'name': 'Other', 'slabs': [{'article': 'X1'}]},
            ],
        }
        stone = {'id': 'delicato-brown', 'name': 'New', 'slabs': [{'article': 'NEW'}]}
        new_data, skipped = scrape_slabs.merge_stone_into_data(data, stone)
        self.assertFalse(skipped)
        by_id = {s['id']: s for s in new_data['stones']}
        self.assertEqual(by_id['delicato-brown']['name'], 'New')
        self.assertEqual(by_id['other-stone']['slabs'][0]['article'], 'X1')

    def test_first_empty_scrape_keeps_available_true(self):
        data = {
            'updated_at': None,
            'stones': [{'id': 'delicato-brown', 'name': 'Old', 'slabs': [{'article': 'OLD'}]}],
        }
        stone = {'id': 'delicato-brown', 'name': 'New', 'slabs': []}
        new_data, skipped = scrape_slabs.merge_stone_into_data(data, stone)
        self.assertTrue(skipped)
        updated = new_data['stones'][0]
        self.assertTrue(updated['available'])
        self.assertEqual(updated['consecutive_empty_scrapes'], 1)
        self.assertEqual(updated['slabs'], [{'article': 'OLD'}])
        self.assertEqual(updated['name'], 'Old')

    def test_second_consecutive_empty_scrape_marks_unavailable(self):
        data = {
            'updated_at': None,
            'stones': [{
                'id': 'delicato-brown', 'name': 'Old', 'slabs': [{'article': 'OLD'}],
                'available': True, 'consecutive_empty_scrapes': 1,
            }],
        }
        stone = {'id': 'delicato-brown', 'name': 'New', 'slabs': []}
        new_data, skipped = scrape_slabs.merge_stone_into_data(data, stone)
        self.assertTrue(skipped)
        updated = new_data['stones'][0]
        self.assertFalse(updated['available'])
        self.assertEqual(updated['consecutive_empty_scrapes'], 2)
        self.assertEqual(updated['slabs'], [{'article': 'OLD'}])

    def test_second_consecutive_empty_scrape_backfills_characteristics_once_sold_out(self):
        # A backfill run against a stone that's genuinely out of stock (not
        # a one-off glitch) still gets a real page with a characteristics
        # block, even though the slabs table is empty -- those fields
        # describe the stone itself, not its current stock, so once the
        # stone is confirmed sold out they're worth keeping instead of
        # being dropped forever alongside the stale slabs.
        data = {
            'updated_at': None,
            'stones': [{
                'id': 'delicato-brown', 'name': 'Old', 'slabs': [{'article': 'OLD'}],
                'available': True, 'consecutive_empty_scrapes': 1,
            }],
        }
        stone = {
            'id': 'delicato-brown', 'name': 'New', 'slabs': [],
            'category_label_ru': 'Мрамор',
            'colors': [{'label_ru': 'Бежевый', 'segment': 'beige'}],
            'countries': [{'label_ru': 'Оман', 'segment': 'oman'}],
        }
        new_data, skipped = scrape_slabs.merge_stone_into_data(data, stone)
        self.assertTrue(skipped)
        updated = new_data['stones'][0]
        self.assertFalse(updated['available'])
        self.assertEqual(updated['category_label_ru'], 'Мрамор')
        self.assertEqual(updated['colors'], [{'label_ru': 'Бежевый', 'segment': 'beige'}])
        self.assertEqual(updated['countries'], [{'label_ru': 'Оман', 'segment': 'oman'}])

    def test_first_empty_scrape_does_not_backfill_characteristics_while_still_available(self):
        # Still within the grace window -- the stone might just recover on
        # the next scrape, at which point a normal non-empty merge will set
        # these fields correctly. No need to trust a possibly-glitchy fetch
        # yet.
        data = {
            'updated_at': None,
            'stones': [{'id': 'delicato-brown', 'name': 'Old', 'slabs': [{'article': 'OLD'}]}],
        }
        stone = {
            'id': 'delicato-brown', 'name': 'New', 'slabs': [],
            'category_label_ru': 'Мрамор',
            'colors': [{'label_ru': 'Бежевый', 'segment': 'beige'}],
            'countries': [{'label_ru': 'Оман', 'segment': 'oman'}],
        }
        new_data, skipped = scrape_slabs.merge_stone_into_data(data, stone)
        self.assertTrue(skipped)
        updated = new_data['stones'][0]
        self.assertTrue(updated['available'])
        self.assertNotIn('category_label_ru', updated)
        self.assertNotIn('colors', updated)
        self.assertNotIn('countries', updated)

    def test_non_empty_scrape_resets_counter_and_marks_available(self):
        data = {
            'updated_at': None,
            'stones': [{
                'id': 'delicato-brown', 'name': 'Old', 'slabs': [{'article': 'OLD'}],
                'available': False, 'consecutive_empty_scrapes': 2,
            }],
        }
        stone = {'id': 'delicato-brown', 'name': 'New', 'slabs': [{'article': 'NEW'}]}
        new_data, skipped = scrape_slabs.merge_stone_into_data(data, stone)
        self.assertFalse(skipped)
        updated = new_data['stones'][0]
        self.assertTrue(updated['available'])
        self.assertEqual(updated['consecutive_empty_scrapes'], 0)
        self.assertEqual(updated['slabs'], [{'article': 'NEW'}])

    def test_new_stone_empty_on_first_sighting_gets_available_true_and_counter_one(self):
        data = {'updated_at': None, 'stones': []}
        stone = {'id': 'new-stone', 'name': 'New Stone', 'slabs': []}
        new_data, was_empty = scrape_slabs.merge_stone_into_data(data, stone)
        self.assertTrue(was_empty)
        inserted = new_data['stones'][0]
        self.assertTrue(inserted['available'])
        self.assertEqual(inserted['consecutive_empty_scrapes'], 1)

    def test_new_stone_with_slabs_gets_available_true_and_counter_zero(self):
        data = {'updated_at': None, 'stones': []}
        stone = {'id': 'delicato-brown', 'name': 'Delicato Brown', 'slabs': [{'article': 'A1'}]}
        new_data, _ = scrape_slabs.merge_stone_into_data(data, stone)
        inserted = new_data['stones'][0]
        self.assertTrue(inserted['available'])
        self.assertEqual(inserted['consecutive_empty_scrapes'], 0)

    def test_updates_image_when_new_slabs_empty_but_image_changed(self):
        # A --fetch-images run can download a fresh image for a stone that
        # comes back with zero slabs this run (temporarily out of stock).
        # The file is already written to disk by the time this runs, so the
        # image path must be applied even though the (real, non-empty) slabs
        # from the previous run are correctly being preserved untouched.
        data = {
            'updated_at': None,
            'stones': [{
                'id': 'delicato-brown', 'name': 'Old',
                'image': 'images/old.jpg', 'slabs': [{'article': 'OLD'}],
            }],
        }
        stone = {
            'id': 'delicato-brown', 'name': 'New',
            'image': 'images/new.webp', 'slabs': [],
        }
        new_data, skipped = scrape_slabs.merge_stone_into_data(data, stone)
        self.assertTrue(skipped)
        by_id = {s['id']: s for s in new_data['stones']}
        self.assertEqual(by_id['delicato-brown']['image'], 'images/new.webp')
        self.assertEqual(by_id['delicato-brown']['slabs'], [{'article': 'OLD'}])

    def test_inserts_new_stone_with_empty_slabs_instead_of_dropping(self):
        data = {'updated_at': None, 'stones': []}
        stone = {'id': 'new-stone', 'name': 'New Stone', 'slabs': []}
        new_data, was_empty = scrape_slabs.merge_stone_into_data(data, stone)
        self.assertTrue(was_empty)
        self.assertEqual(len(new_data['stones']), 1)
        self.assertEqual(new_data['stones'][0]['id'], 'new-stone')
        self.assertEqual(new_data['stones'][0]['slabs'], [])

    def test_a_new_stone_without_a_photo_gets_our_no_photo_picture(self):
        for slabs in ([{'article': 'A1'}], []):
            stone = {'id': 'delicato-brown', 'name': 'Delicato Brown', 'slabs': slabs}
            new_data, _ = scrape_slabs.merge_stone_into_data({'updated_at': None, 'stones': []}, stone)
            self.assertEqual(new_data['stones'][0]['image'], 'images/no-photo.webp')

    def test_a_known_stone_left_without_a_picture_gets_it_too(self):
        for slabs in ([{'article': 'NEW'}], []):
            data = {'updated_at': None, 'stones': [{'id': 'a', 'name': 'A', 'image': None, 'slabs': [{'article': 'OLD'}]}]}
            new_data, _ = scrape_slabs.merge_stone_into_data(data, {'id': 'a', 'name': 'A', 'slabs': slabs})
            self.assertEqual(new_data['stones'][0]['image'], 'images/no-photo.webp')

    def test_carries_forward_image_when_new_stone_omits_it(self):
        data = {
            'updated_at': None,
            'stones': [{
                'id': 'delicato-brown', 'name': 'Old',
                'image': 'images/delicato-brown.jpg', 'slabs': [{'article': 'OLD'}],
            }],
        }
        stone = {'id': 'delicato-brown', 'name': 'New', 'slabs': [{'article': 'NEW'}]}
        new_data, _ = scrape_slabs.merge_stone_into_data(data, stone)
        self.assertEqual(new_data['stones'][0]['image'], 'images/delicato-brown.jpg')

    def test_keeps_new_image_when_new_stone_sets_it(self):
        data = {
            'updated_at': None,
            'stones': [{
                'id': 'delicato-brown', 'name': 'Old',
                'image': 'images/old.jpg', 'slabs': [{'article': 'OLD'}],
            }],
        }
        stone = {
            'id': 'delicato-brown', 'name': 'New',
            'image': 'images/delicato-brown.jpg', 'slabs': [{'article': 'NEW'}],
        }
        new_data, _ = scrape_slabs.merge_stone_into_data(data, stone)
        self.assertEqual(new_data['stones'][0]['image'], 'images/delicato-brown.jpg')


class ContentTypeToExtensionTests(unittest.TestCase):
    def test_jpeg(self):
        self.assertEqual(scrape_slabs.content_type_to_extension('image/jpeg'), '.jpg')

    def test_webp(self):
        self.assertEqual(scrape_slabs.content_type_to_extension('image/webp'), '.webp')

    def test_strips_charset_suffix(self):
        self.assertEqual(scrape_slabs.content_type_to_extension('image/png; charset=binary'), '.png')

    def test_none_when_missing(self):
        self.assertIsNone(scrape_slabs.content_type_to_extension(None))


class ReplaceStoneImageFileTests(unittest.TestCase):
    def test_writes_new_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            images_dir = Path(tmp)
            dest = scrape_slabs.replace_stone_image_file(images_dir, 'delicato-brown', b'fake-bytes', '.jpg')
            self.assertEqual(dest, images_dir / 'delicato-brown.jpg')
            self.assertEqual(dest.read_bytes(), b'fake-bytes')

    def test_removes_old_extension_before_writing_new_one(self):
        with tempfile.TemporaryDirectory() as tmp:
            images_dir = Path(tmp)
            images_dir.mkdir(parents=True, exist_ok=True)
            (images_dir / 'delicato-brown.jpg').write_bytes(b'old')
            dest = scrape_slabs.replace_stone_image_file(images_dir, 'delicato-brown', b'new-bytes', '.webp')
            self.assertFalse((images_dir / 'delicato-brown.jpg').exists())
            self.assertEqual(dest, images_dir / 'delicato-brown.webp')
            self.assertEqual(dest.read_bytes(), b'new-bytes')

    def test_does_not_touch_other_stones(self):
        with tempfile.TemporaryDirectory() as tmp:
            images_dir = Path(tmp)
            images_dir.mkdir(parents=True, exist_ok=True)
            (images_dir / 'other-stone.jpg').write_bytes(b'other')
            scrape_slabs.replace_stone_image_file(images_dir, 'delicato-brown', b'new-bytes', '.jpg')
            self.assertTrue((images_dir / 'other-stone.jpg').exists())


class ImageGuardTests(unittest.TestCase):
    @staticmethod
    def png(color):
        import io
        from PIL import Image
        buf = io.BytesIO()
        Image.new('RGB', (8, 8), color).save(buf, 'PNG')
        return buf.getvalue()

    def test_accepts_different_pictures(self):
        guard = scrape_slabs.ImageGuard()
        guard('a', self.png((255, 0, 0)))
        guard('b', self.png((0, 255, 0)))

    def test_refuses_a_non_picture_and_an_empty_body(self):
        guard = scrape_slabs.ImageGuard()
        with self.assertRaises(RuntimeError):
            guard('a', b'<html>blocked</html>')
        with self.assertRaises(RuntimeError):
            guard('a', b'')

    def test_refuses_the_same_picture_for_another_stone_but_not_again_for_the_same_one(self):
        guard = scrape_slabs.ImageGuard()
        body = self.png((1, 2, 3))
        guard('a', body)
        guard('a', body)
        with self.assertRaises(RuntimeError):
            guard('b', body)

    def test_refuses_the_suppliers_own_no_photo_pictures_from_the_first_stone_on(self):
        import io
        from PIL import Image
        for name in ('venezia-soon.jpg', 'venezia-logo.png'):
            original = (scrape_slabs.SUPPLIER_PLACEHOLDERS_DIR / name).read_bytes()
            resized = io.BytesIO()   # as a CDN may serve it: smaller, recompressed
            with Image.open(io.BytesIO(original)) as im:
                im.convert('RGB').resize((500, 500)).save(resized, 'WEBP', quality=60)
            for body in (original, resized.getvalue()):
                with self.assertRaisesRegex(RuntimeError, 'supplier'):
                    scrape_slabs.ImageGuard()('a', body)

    def test_a_refused_picture_keeps_the_old_photo(self):
        with tempfile.TemporaryDirectory() as tmp:
            images_dir = Path(tmp)
            (images_dir / 'b.webp').write_bytes(b'old photo')
            guard = scrape_slabs.ImageGuard()
            body = self.png((1, 2, 3))
            guard('a', body)
            browser = FakeBrowser(FakeImageResponse(ok=True, status=200, content_type='image/png', body_bytes=body))
            with self.assertRaises(RuntimeError):
                scrape_slabs.download_stone_image(browser, 'https://example.test/i.png', images_dir, 'b',
                                                  retry_delay_s=0, accept=guard)
            self.assertEqual((images_dir / 'b.webp').read_bytes(), b'old photo')
            self.assertFalse((images_dir / 'b.png').exists())


class HasPhotoTests(unittest.TestCase):
    def test_finds_a_photo_of_any_extension_only_for_that_stone(self):
        with tempfile.TemporaryDirectory() as tmp:
            images_dir = Path(tmp)
            self.assertFalse(scrape_slabs.has_photo(images_dir / 'nope', 'a'))
            (images_dir / 'a.webp').write_bytes(b'x')
            self.assertTrue(scrape_slabs.has_photo(images_dir, 'a'))
            self.assertFalse(scrape_slabs.has_photo(images_dir, 'a-gold'))


class SaveDataTests(unittest.TestCase):
    def test_a_save_cut_short_keeps_the_previous_file_whole(self):
        # The weekly job may stop the scraper at its time limit and publish what is on disk.
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'slabs.json'
            scrape_slabs.save_data({'stones': [{'id': 'a'}]}, path)
            before = path.read_bytes()
            with self.assertRaises(TypeError):
                scrape_slabs.save_data({'stones': [{'id': 'a'}, {'id': object()}]}, path)
            self.assertEqual(path.read_bytes(), before)
            self.assertEqual([p.name for p in Path(tmp).iterdir()], ['slabs.json'])


NEW_MARKUP_FIXTURE_PATH = Path(__file__).resolve().parent / 'fixtures' / 'delicato-brown-slabs-2026-11.html'


class ExtractSlabsFromNewMarkupTests(unittest.TestCase):
    # The site's markup as of 2026-11-06: each party is a `.party` block that
    # holds its own `.party-title` ("Партия #N") and `table.party-table`
    # (rows `tr.party-tr`, cells `td.party-td`), and the "Продано" /
    # "В резерве" status is a `span.product-status`. The fixture is the live
    # Delicato Brown page cut down to its first two parties.
    def setUp(self):
        with open(NEW_MARKUP_FIXTURE_PATH, encoding='utf-8') as f:
            self.html = f.read()

    def test_stone_metadata_and_characteristics(self):
        stone, _, image_url = scrape_slabs.extract_slabs_from_html(self.html, FIXTURE_URL)
        self.assertEqual(stone['name'], 'Delicato Brown')
        self.assertEqual(stone['category_label_ru'], 'Мрамор')
        self.assertEqual(stone['colors'], [{'label_ru': 'Бежевый', 'segment': 'beige'}])
        self.assertEqual(stone['countries'], [{'label_ru': 'Оман', 'segment': 'oman'}])
        self.assertTrue(image_url.endswith('/textures1710/00354.JPG'))

    def test_keeps_available_slabs_with_correct_fields(self):
        stone, _, _ = scrape_slabs.extract_slabs_from_html(self.html, FIXTURE_URL)
        self.assertEqual(len(stone['slabs']), 17)
        by_article = {s['article']: s for s in stone['slabs']}
        slab = by_article['K0449938']
        self.assertEqual(slab['party'], '13163')
        self.assertEqual(slab['pachka'], 'BLK08367')
        self.assertEqual(slab['city'], 'Краснодар')
        self.assertEqual(slab['width_cm'], 288)
        self.assertEqual(slab['length_cm'], 179)
        self.assertEqual(slab['price_per_m2_rub'], 8262.0)
        self.assertEqual(slab['price_total_rub'], 41926.0)
        self.assertEqual(by_article['P0517523']['party'], '14012')

    def test_excludes_reserved_and_sold_rows(self):
        stone, skipped, _ = scrape_slabs.extract_slabs_from_html(self.html, FIXTURE_URL)
        kept_articles = {s['article'] for s in stone['slabs']}
        self.assertNotIn('P0517494', kept_articles)  # В резерве
        self.assertNotIn('P0517504', kept_articles)  # Продано
        self.assertEqual({row['status'] for row in skipped}, {'В резерве', 'Продано'})
        self.assertEqual(len(skipped), 7)

    def test_status_span_alone_marks_a_row_unavailable(self):
        html = '''
        <html><body>
        <h1>Мрамор Test Stone в слэбах</h1>
        <div class="party"><div class="party-title">Партия #7</div>
          <table class="party-table"><tbody>
            <tr class="party-tr">
              <td class="party-td"></td>
              <td class="party-td"><button>ART4</button><span class="product-status">По запросу</span></td>
              <td class="party-td">BLK1</td><td class="party-td">Москва</td>
              <td class="party-td">2,00 x 1,00</td><td class="party-td">—</td>
              <td class="party-td">2,00</td><td class="party-td">—</td>
              <td class="party-td"><div>10000 ₽</div></td>
              <td class="party-td"><div>20000 ₽</div></td>
              <td class="party-td"><button aria-label="В корзину">В корзину</button></td>
            </tr>
          </tbody></table>
        </div>
        </body></html>
        '''
        stone, skipped, _ = scrape_slabs.extract_slabs_from_html(html, 'https://example.test/marble/x/slabs/')
        self.assertEqual(stone['slabs'], [])
        self.assertEqual(skipped[0]['status'], 'По запросу')


class FakeImageResponse:
    def __init__(self, ok, status, content_type, body_bytes):
        self.ok = ok
        self.status = status
        self.headers = {'content-type': content_type} if content_type else {}
        self._body_bytes = body_bytes

    def body(self):
        return self._body_bytes


class FakeImagePage:
    def __init__(self, outcome):
        self._outcome = outcome
        self.closed = False
        self.goto_calls = []

    def goto(self, url, **kwargs):
        self.goto_calls.append({'url': url, **kwargs})
        if isinstance(self._outcome, BaseException):
            raise self._outcome
        return self._outcome

    def close(self):
        self.closed = True


class FakeBrowser:
    def __init__(self, outcomes):
        # A single outcome (a FakeImageResponse) is reused for every
        # new_page() call, as every existing caller of FakeBrowser expects.
        # A list of outcomes (responses and/or exception instances) is
        # consumed one per call instead, to exercise download_stone_image's
        # retry loop, which opens a fresh page per attempt.
        if isinstance(outcomes, (list, tuple)):
            self._sequence = list(outcomes)
            self._single = None
        else:
            self._sequence = None
            self._single = outcomes
        self.pages_created = []

    def new_page(self):
        outcome = self._sequence.pop(0) if self._sequence is not None else self._single
        page = FakeImagePage(outcome)
        self.pages_created.append(page)
        return page

    @property
    def goto_calls(self):
        return [call for page in self.pages_created for call in page.goto_calls]


class DownloadStoneImageTests(unittest.TestCase):
    def test_successful_download_writes_file_and_returns_path(self):
        with tempfile.TemporaryDirectory() as tmp:
            images_dir = Path(tmp)
            browser = FakeBrowser(
                FakeImageResponse(ok=True, status=200, content_type='image/webp', body_bytes=b'image-bytes')
            )
            dest = scrape_slabs.download_stone_image(
                browser, 'https://example.test/img.webp', images_dir, 'delicato-brown'
            )
            self.assertEqual(dest, images_dir / 'delicato-brown.webp')
            self.assertEqual(dest.read_bytes(), b'image-bytes')

    def test_closes_the_page_it_opened(self):
        with tempfile.TemporaryDirectory() as tmp:
            images_dir = Path(tmp)
            browser = FakeBrowser(
                FakeImageResponse(ok=True, status=200, content_type='image/webp', body_bytes=b'image-bytes')
            )
            scrape_slabs.download_stone_image(
                browser, 'https://example.test/img.webp', images_dir, 'delicato-brown'
            )
            self.assertEqual(len(browser.pages_created), 1)
            self.assertTrue(browser.pages_created[0].closed)

    def test_failed_download_raises_and_does_not_write_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            images_dir = Path(tmp)
            browser = FakeBrowser(
                FakeImageResponse(ok=False, status=404, content_type=None, body_bytes=b'')
            )
            with self.assertRaises(RuntimeError):
                scrape_slabs.download_stone_image(
                    browser, 'https://example.test/missing.jpg', images_dir, 'delicato-brown',
                    retry_delay_s=0
                )
            images_dir.mkdir(parents=True, exist_ok=True)
            self.assertEqual(list(images_dir.glob('*')), [])
            # A 404 is retried the same as any other failure (see
            # DownloadStoneImageRetryTests) -- every attempt opens and
            # closes its own page.
            self.assertTrue(all(p.closed for p in browser.pages_created))

    def test_failed_download_does_not_delete_existing_file(self):
        with tempfile.TemporaryDirectory() as tmp:
            images_dir = Path(tmp)
            images_dir.mkdir(parents=True, exist_ok=True)
            (images_dir / 'delicato-brown.jpg').write_bytes(b'old-bytes')
            browser = FakeBrowser(
                FakeImageResponse(ok=False, status=500, content_type=None, body_bytes=b'')
            )
            with self.assertRaises(RuntimeError):
                scrape_slabs.download_stone_image(
                    browser, 'https://example.test/img.jpg', images_dir, 'delicato-brown',
                    retry_delay_s=0
                )
            self.assertEqual((images_dir / 'delicato-brown.jpg').read_bytes(), b'old-bytes')

    def test_unknown_content_type_falls_back_to_jpg_extension(self):
        with tempfile.TemporaryDirectory() as tmp:
            images_dir = Path(tmp)
            browser = FakeBrowser(
                FakeImageResponse(ok=True, status=200, content_type=None, body_bytes=b'bytes')
            )
            dest = scrape_slabs.download_stone_image(
                browser, 'https://example.test/img', images_dir, 'delicato-brown'
            )
            self.assertEqual(dest, images_dir / 'delicato-brown.jpg')

    def test_navigates_with_commit_and_a_60s_timeout(self):
        # cdn.veneziastone.com resizes images on request; waiting for the
        # default 'load' event (rather than just the response headers) and
        # Playwright's default 30s timeout is what produced the timeouts
        # seen scraping quartzite/amethyst and 14 other stones on a cold
        # cache -- see chat for context.
        with tempfile.TemporaryDirectory() as tmp:
            images_dir = Path(tmp)
            browser = FakeBrowser(
                FakeImageResponse(ok=True, status=200, content_type='image/webp', body_bytes=b'bytes')
            )
            scrape_slabs.download_stone_image(
                browser, 'https://example.test/img.webp', images_dir, 'delicato-brown'
            )
            self.assertEqual(browser.goto_calls[0]['wait_until'], 'commit')
            self.assertEqual(browser.goto_calls[0]['timeout'], 60000)


class DownloadStoneImageRetryTests(unittest.TestCase):
    def test_retries_after_a_transient_error_then_succeeds(self):
        with tempfile.TemporaryDirectory() as tmp:
            images_dir = Path(tmp)
            browser = FakeBrowser([
                TimeoutError('Page.goto: Timeout 30000ms exceeded.'),
                FakeImageResponse(ok=True, status=200, content_type='image/webp', body_bytes=b'ok-bytes'),
            ])
            dest = scrape_slabs.download_stone_image(
                browser, 'https://example.test/img.webp', images_dir, 'black-6', retry_delay_s=0
            )
            self.assertEqual(dest.read_bytes(), b'ok-bytes')
            self.assertEqual(len(browser.pages_created), 2)
            self.assertTrue(all(p.closed for p in browser.pages_created))

    def test_gives_up_and_raises_the_last_error_after_max_attempts(self):
        with tempfile.TemporaryDirectory() as tmp:
            images_dir = Path(tmp)
            timeout_error = TimeoutError('Page.goto: Timeout 30000ms exceeded.')
            browser = FakeBrowser([timeout_error, timeout_error, timeout_error])
            with self.assertRaises(TimeoutError):
                scrape_slabs.download_stone_image(
                    browser, 'https://example.test/img.webp', images_dir, 'black-6',
                    max_attempts=3, retry_delay_s=0
                )
            # One fresh page per attempt, all three used up -- not retried
            # forever, and each opened page was closed even on failure.
            self.assertEqual(len(browser.pages_created), 3)
            self.assertTrue(all(p.closed for p in browser.pages_created))

    def test_does_not_sleep_after_the_final_attempt(self):
        with tempfile.TemporaryDirectory() as tmp:
            images_dir = Path(tmp)
            timeout_error = TimeoutError('Page.goto: Timeout 30000ms exceeded.')
            browser = FakeBrowser([timeout_error, timeout_error])
            sleep_calls = []
            original_sleep = scrape_slabs.time.sleep
            scrape_slabs.time.sleep = lambda s: sleep_calls.append(s)
            try:
                with self.assertRaises(TimeoutError):
                    scrape_slabs.download_stone_image(
                        browser, 'https://example.test/img.webp', images_dir, 'black-6',
                        max_attempts=2, retry_delay_s=5
                    )
            finally:
                scrape_slabs.time.sleep = original_sleep
            self.assertEqual(sleep_calls, [5])


if __name__ == '__main__':
    unittest.main()
