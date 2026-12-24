// tests/calculator-markup.test.js
//
// The single-object countertop extras (sink, cooktop cut-out, holes) and the
// edge profile are choices, not user-typed numbers: the fields
// constructor-state.js reads stay, but only as hidden 1/empty flags.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, '..', 'sayanmramor-calculator.html'), 'utf8');
const inputTags = id => html.match(new RegExp('<input[^>]*id="' + id + '"[^>]*>', 'g')) || [];

test('sink, cooktop and hole counts are hidden flags, never a visible quantity input', () => {
  ['cut-sink-overlay', 'cut-sink-undermount', 'cut-sink-integrated', 'cut-cooktop', 'hole-mixer', 'hole-socket', 'hole-dispenser'].forEach(id => {
    const tags = inputTags(id);
    assert.equal(tags.length, 1, id);
    assert.match(tags[0], /type="hidden"/, id);
  });
  assert.doesNotMatch(html, /Количество - /);
});

test('cooktop and each hole are toggle cards bound to their field', () => {
  ['cut-cooktop', 'hole-mixer', 'hole-socket', 'hole-dispenser'].forEach(id => {
    assert.match(html, new RegExp('data-toggle-field="' + id + '"'), id);
  });
});

test('edge: a hidden profile field, no edge-length input', () => {
  assert.match(inputTags('edge-type')[0], /type="hidden"/);
  assert.equal(inputTags('edge-length-shared').length, 0);
  assert.doesNotMatch(html, /Длина кромки/);
});

test('Back/Next carry SVG arrows, not text glyphs', () => {
  assert.match(html, /id="stepBackBtn"><svg class="step-nav-arrow"[^]*?<span>Назад<\/span><\/button>/);
  // «Сцена» (2026-12-08): «: <next step>» after «Далее», the arrow still an SVG
  assert.match(html, /id="stepNextBtn"><span>Далее<\/span><span class="scene-next-to" id="sceneNextTo"><\/span><svg class="step-nav-arrow"/);
  assert.doesNotMatch(html, /← Назад|Далее →/);
});

test('cooktop: the row itself is the switch -- no nested single-option card', () => {
  assert.match(html, /<button type="button" class="work-item-head" data-toggle-field="cut-cooktop"/);
  assert.doesNotMatch(html, /Вырез под панель/);
});

test('type cards: client-facing names only -- no rate-catalog suffixes or riser combinations', () => {
  const block = html.slice(html.indexOf('const TYPE_CARDS = {'), html.indexOf('const RISER_CARDS'));
  // Facade cards are built from facade-model.js (their one source of names).
  const titles = [...block.matchAll(/title: '([^']+)'/g)].map(m => m[1])
    .concat(require('../facade-model.js').FACADE_TYPES.map(t => t.title));
  assert.ok(titles.length >= 30, 'every product type has a card');
  titles.forEach(t => assert.doesNotMatch(t, /тандартн| - |подступен/i, t));   // « - »: a «name - suffix» separator, not the hyphen of «Г-образная»
});

test('every TYPE_CARDS id is a catalog row of the same product, and every pickable catalog row has its card (exact-id mapping)', () => {
  const RateCatalog = require('../rate-catalog.js');
  const { PRODUCTS } = require('../product-types.js');
  const block = html.slice(html.indexOf('const TYPE_CARDS = {'), html.indexOf('const RISER_CARDS'));
  // Static cards: «key: [ ... { ids: ['ID'] ... } ... ]»; fasad / kaminy cards come from their models.
  const cardIds = {
    fasad: require('../facade-model.js').FACADE_TYPES.map(t => t.id),
    kaminy: require('../fireplace-model.js').FIREPLACE_TYPES.map(t => t.id),
  };
  let key = null;
  block.split(/\r?\n/).forEach(line => {
    const head = line.match(/^ {4}([a-z_]+): /);
    if (head) key = head[1];
    const ids = line.match(/\{ ids: \['([A-Z]+-\d+)'\]/);
    if (ids && key) (cardIds[key] = cardIds[key] || []).push(ids[1]);
  });
  assert.deepEqual(Object.keys(cardIds).sort(), ['fasad', 'kaminy', 'lestnitsa', 'panno', 'podokonnik', 'pol', 'stena', 'stupeni']);
  Object.keys(cardIds).forEach(productKey => {
    const rows = RateCatalog.getSubcategoriesForProduct(PRODUCTS[productKey].label);
    assert.ok(cardIds[productKey].length > 0, productKey);
    cardIds[productKey].forEach(id => assert.ok(rows.some(r => r.id === id), productKey + ': card id ' + id + ' is a catalog row of this product'));
    // The other way round: only the rates of a part of a product have no card -- the stair
    // landing (STAIR-11) and the fireplace's podium (FIREPLACE-03, an option since 2026-12-07).
    rows.forEach(r => assert.ok(cardIds[productKey].includes(r.id) || r.id === 'STAIR-11' || r.id === 'FIREPLACE-03', productKey + ': catalog row ' + r.id + ' has no card'));
  });
  // Kitchen and bath countertops pick their row by the form, not by a card.
  ['stoleshnitsa_kuhnya', 'stoleshnitsa_vannaya'].forEach(productKey => {
    assert.ok(PRODUCTS[productKey].hideVariantStep, productKey);
    assert.ok(!(productKey in cardIds), productKey);
  });
});

test('countertop shape offers П-образная', () => {
  assert.match(html, /<option value="ushape">П-образная<\/option>/);
});

test('step count sits with the sizes (dimensions step), not on the type step', () => {
  const dims = html.slice(html.indexOf('data-step-id="dimensions"'), html.indexOf('data-step-id="shape"'));
  assert.match(dims, /id="stepCountInput"/);
  assert.match(dims, /id="step-count"/);
  const type = html.slice(html.indexOf('data-step-id="type"'), html.indexOf('data-step-id="material"'));
  assert.doesNotMatch(type, /stepCountInput/);
});

const TEXTURE_NOTE = 'Рисунок камня на изделии примерный: раскладку согласуем в проекте.';
const sectionOf = stepId => {
  const start = html.indexOf('data-step-id="' + stepId + '"');
  return html.slice(start, html.indexOf('</section>', start));
};

test('the stone texture note: one wording, under the material choice and once on the result screen', () => {
  assert.doesNotMatch(html, /Текстура камня носит ориентированный характер/, 'the old wording is gone');
  assert.equal(html.split(TEXTURE_NOTE).length - 1, 2, 'exactly two places, no variant');
  assert.equal(sectionOf('material').split(TEXTURE_NOTE).length - 1, 1);
  const review = sectionOf('review');
  assert.equal(review.split(TEXTURE_NOTE).length - 1, 1);
  // Variant B (2026-10-20, the owner): last on the Result, under what was built.
  const at = review.indexOf(TEXTURE_NOTE);
  assert.ok(review.indexOf('id="resultCards"') < at && review.indexOf('id="leadArea"') < at);
});

test('the stone gallery names the supplier once, with a link to Venezia Stone in a new tab', () => {
  const overlay = html.slice(html.indexOf('id="pickerOverlay"'), html.indexOf('id="lightboxOverlay"'));
  assert.equal(overlay.split('Камень в нашей коллекции закупается у Venezia Stone').length - 1, 1);
  const links = overlay.match(/<a [^>]*href="https:\/\/veneziastone\.com\/"[^>]*>([^<]*)<\/a>/g) || [];
  assert.equal(links.length, 1);
  assert.match(links[0], /target="_blank"/);
  assert.match(links[0], /rel="noopener"/);
  assert.match(links[0], />Подробнее о коллекции и материалах - на сайте Venezia Stone</);
  assert.equal(html.split('veneziastone.com').length - 1, 1, 'nowhere else in the calculator');
  assert.doesNotMatch(html, /взят с сайта/);
});

test('the 3D/price panel waits for a product: hidden until the first choice, shown by the product change handler', () => {
  assert.match(html, /\.configurator-columns:not\(\.has-product\) \.configurator-side \{ display: none; \}/);
  const handler = html.slice(html.indexOf("input.addEventListener('change', () => {\n      selectedProductKey = key;"));
  assert.match(handler.slice(0, 400), /classList\.add\('has-product'\)/);
  // The markup itself does not pre-set it: with no product the panel is hidden.
  assert.doesNotMatch(html, /class="configurator-columns has-product"/);
});

// The site's header (2026-10-10, the owner's request): the same capsule and menu
// as on the site, drawn by the site's own css/header.css and js/header.js, without
// «Заказать» and «Создать изделие» (this page is where they lead). The menu itself
// is compared with the site's by tests/site.test.js in sayanmramor-site.
test('the site header: the capsule from the site, its menu, no actions; the sticky side panel stays clear of it', () => {
  const header = html.slice(html.indexOf('<header class="site-header">'), html.indexOf('</header>') + 9);
  assert.ok(header.length > 1000, 'the header is there');
  assert.ok(html.indexOf('<header class="site-header">') < html.indexOf('<div class="wrap">'), 'above the page, not inside it');
  assert.match(header, /<a class="site-logo" href="\/sayanmramor-site\/index\.html">Саянмрамор studio<\/a>/);   // «studio» only here, not on the site (the owner, 2026-10-20)
  assert.match(header, /<nav class="site-nav" id="siteNav" aria-label="Основное меню">/);
  assert.doesNotMatch(header, /site-header-actions|Заказать|Создать изделие|aria-current/);
  assert.doesNotMatch(html, /class="brand-mark"/, 'the old name-only mark is gone');
  const head = html.slice(0, html.indexOf('</head>'));
  const flag = head.indexOf("document.documentElement.classList.add('js')");
  const sheet = head.indexOf('<link rel="stylesheet" href="/sayanmramor-site/css/header.css">');
  assert.ok(flag > 0 && sheet > flag, 'the «js» flag, then the header stylesheet');
  assert.ok(sheet < head.indexOf('<style>'), 'before the page\'s own styles, so they win where they speak');
  assert.ok(head.includes('<script src="/sayanmramor-site/js/header.js" defer></script>'));
  assert.match(html, /\.configurator-side \{ position: sticky; top: var\(--below-header\); \}/);
});

// The step track (2026-10-10, the owner's choice: concept A of
// sayanmramor-site/.claude/concepts/steps.html): all the steps in one capsule
// of glass that sticks under the site's header, so the stones of the picker
// pass under it; the current step is a verde lens that travels to the step
// you go to. Where the steps do not fit, only the current one keeps its name.
test('the step track: a sticky glass capsule under the header, a travelling lens, compact when it does not fit; calm when less motion or transparency is asked', () => {
  const css = html.slice(html.indexOf('<style>'), html.indexOf('</style>'));
  const rule = sel => { const i = css.indexOf('\n  ' + sel + ' {'); return i < 0 ? '' : css.slice(i, css.indexOf('}', i)); };
  assert.match(rule('.step-progress'), /position: sticky; top: var\(--track-top\);/);
  assert.match(css, /--track-top: 80px;/, 'under the desktop header (12 + 60 px)');
  assert.match(css, /@media \(max-width: 1000px\) \{\s*:root \{ --track-top: 72px; \}/, 'under the phone header (8 + 56 px)');
  const track = rule('.step-progress-list');
  assert.match(track, /border-radius: 999px;/);
  assert.match(track, /-webkit-backdrop-filter: blur\(12px\) saturate\(1\.7\); backdrop-filter: blur\(12px\) saturate\(1\.7\);/);
  assert.match(track, /overflow-x: auto;/);
  assert.match(css, /\.glass-bend \.step-progress-list \{ backdrop-filter: url\(#lg-bend\) blur\(12px\) saturate\(1\.7\); \}/);
  const lens = rule('.step-progress-lens');
  assert.match(lens, /background: var\(--accent\);/);
  assert.match(lens, /transition: transform 0\.26s var\(--ease-move\), width 0\.26s var\(--ease-move\);/);
  assert.match(css, /\.step-progress-list\.is-compact \.step-progress-item:not\(\.active\) \.step-progress-label \{/);
  assert.match(css, /@media \(min-width: 981px\) \{\s*\.step-progress-list \{ max-width: min\(820px, calc\(100% - 536px\)\); \}/, 'never over the 3D column');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.step-progress-lens \{ transition: none; \}/);
  assert.match(css, /@media \(prefers-reduced-transparency: reduce\) \{\s*\.step-progress-list, \.glass-bend \.step-progress-list \{ background: var\(--card\); -webkit-backdrop-filter: none; backdrop-filter: none; \}/);
  // The script: the lens is one aria-hidden item after the steps; the steps keep their indexes.
  const js = html.slice(html.indexOf('function renderStepProgress'), html.indexOf('function applyStep('));
  assert.match(js, /lens\.className = 'step-progress-lens';[\s\S]*lens\.setAttribute\('aria-hidden', 'true'\);/);
  assert.match(js, /list\.classList\.toggle\('is-compact'/);
  assert.match(js, /list\.scrollTo\(/, 'the current step scrolled into the capsule, never the page');
  assert.doesNotMatch(js, /scrollIntoView/);
});

// The stone picker in glass (2026-10-10, the owner's request: more liquid glass in
// the configurator, the icons and the 3D untouched). The picker's chrome -- search,
// filters, the count, the sort -- is one pane of glass and the stones scroll under
// it; the filter panels are glass over the stones; the zoomed stone lies over the
// picker blurred, not over black.
test('the stone picker in glass: the chrome over the scrolling stones, the filter panels, the sort, the zoomed stone; solid where less transparency is asked', () => {
  const css = html.slice(html.indexOf('<style>'), html.indexOf('</style>'));
  const rule = sel => { const i = css.indexOf('\n  ' + sel + ' {'); return i < 0 ? '' : css.slice(i, css.indexOf('}', i)); };
  const overlay = html.slice(html.indexOf('id="pickerOverlay"'), html.indexOf('id="lightboxOverlay"'));
  const chrome = overlay.slice(overlay.indexOf('<div class="picker-chrome" id="pickerChrome">'), overlay.indexOf('<div class="picker-results"'));
  ['class="picker-header"', 'id="pickerFilters"', 'class="picker-meta-row"', 'id="pickerSort"'].forEach(part =>
    assert.ok(chrome.includes(part), part + ' sits in the glass chrome'));
  assert.ok(!chrome.includes('id="pickerGrid"'), 'the stones are not in it');
  assert.match(rule('.picker-chrome'), /position: absolute; top: 0; left: 0; right: 0; z-index: 2;/);
  // The glass on its own layer, not on the chrome: a filter panel inside the chrome must still see the stones under it.
  const glass = rule('.picker-chrome::before');
  assert.match(glass, /-webkit-backdrop-filter: blur\(18px\) saturate\(1\.6\); backdrop-filter: blur\(18px\) saturate\(1\.6\);/);
  assert.match(css, /\.glass-bend \.picker-chrome::before \{ backdrop-filter: url\(#lg-bend\) blur\(18px\) saturate\(1\.6\); \}/);
  assert.match(rule('.picker-results'), /position: absolute; inset: 0;[^}]*padding: calc\(var\(--picker-chrome-h, 160px\) \+ 20px\) 20px 56px;/, 'the stones start under the chrome and scroll beneath it');
  assert.match(rule('.filter-dropdown-panel'), /backdrop-filter: blur\(16px\) saturate\(1\.6\);/);
  assert.match(rule('.lightbox-overlay'), /backdrop-filter: blur\(24px\) saturate\(1\.3\);/);
  assert.match(rule('#lightboxClose'), /backdrop-filter: blur\(12px\) saturate\(1\.6\);/);
  const calm = css.slice(css.indexOf('@media (prefers-reduced-transparency: reduce) {\n    .picker-chrome::before'));
  assert.ok(calm.length > 0, 'one block for less transparency');
  assert.match(calm.slice(0, calm.indexOf('\n  }\n')), /\.picker-chrome::before, \.glass-bend \.picker-chrome::before \{ background: #fff; -webkit-backdrop-filter: none; backdrop-filter: none; \}/);
  // The script measures the chrome (it wraps to more rows on a phone) for the stones' first row.
  const picker = fs.readFileSync(path.join(__dirname, '..', 'material-picker.js'), 'utf8');
  assert.match(picker, /getElementById\('pickerChrome'\)/);
  assert.match(picker, /style\.setProperty\('--picker-chrome-h', /);
  assert.match(picker, /new ResizeObserver\(/);
});

// The result column, variant B (2026-10-20, the owner: «цена как будто должна быть сверху всего»):
// the chosen stone with the price on it, the actions, what the price is made of, then what was
// built -- one card per step, each with its own «Изменить» -- and the texture note last.
test("the result column: the price on the stone first, then the actions, the price's make-up, the cards and the texture note", () => {
  const review = html.slice(html.indexOf('<section class="step" data-step-id="review"'), html.indexOf('</section>', html.indexOf('data-step-id="review"')));
  const order = ['id="resultHero"', 'id="resultTotal"', 'id="resultPriceNote"', 'id="resultSlabNote"', 'id="leadArea"', 'id="resultCtaBtn"', 'class="lead-note"', 'id="passportBtn"', 'id="resultShowroomLink"',
    'class="result-price-parts"', 'id="resultLines"', 'class="result-built-title">Что вы собрали', 'id="resultCards"', 'id="resultScopeNote"',
    'class="stone-texture-note result-texture-note"'].map(part => {
    const at = review.indexOf(part);
    assert.ok(at > 0, part);
    return at;
  });
  order.reduce((prev, at) => { assert.ok(prev < at, 'in this order'); return at; });
  ['Конфигурация готова', 'Изменить конфигурацию', 'result-eyebrow', 'id="resultSpecs"', 'id="resultEditActions"'].forEach(old => assert.ok(!review.includes(old), old));
});

test('every result card links back to its own step, and the cards come from ResultModel.buildResultCards', () => {
  const fn = html.slice(html.indexOf('function renderResult('), html.indexOf('function renderResult(') + 6000);
  assert.match(fn, /ResultModel\.buildResultCards\(/);
  assert.match(fn, /goToStep\(card\.stepId\)/);
});

test('the glass leaves the icons and the 3D alone: the product, type and extras icons and the 3D panel keep their own rules', () => {
  const css = html.slice(html.indexOf('<style>'), html.indexOf('</style>'));
  const glassy = [...css.matchAll(/([^{}]+)\{[^}]*backdrop-filter/g)].map(m => m[1].replace(/\/\*[\s\S]*?\*\//g, ''));
  glassy.forEach(sel => assert.doesNotMatch(sel, /product-card|product-grid|card-grid|pick-card|icon|shape-card|option-card|toggle-card|work-item|viewer-|configurator-side|summary-block|canvas/, sel.trim()));
});

// On a phone (2026-10-14, the owner: «всё скачет, в лишний раз открывается клавиатура
// - при расчёте и каталоге камня»): a step change brings the new step's start into view
// under the step strip and closes the keyboard of the step left behind; the stone picker
// and the request form open without putting the cursor in a field on a touch screen, so
// the keyboard comes up only when a field is tapped. With a mouse, as before.
test('phone: steps scroll to their start, no keyboard unless a field is tapped', () => {
  const picker = fs.readFileSync(path.join(__dirname, '..', 'material-picker.js'), 'utf8');
  const open = picker.slice(picker.indexOf('function open()'), picker.indexOf('return { open, close };'));
  assert.match(open, /if \(finePointer\(\)\) searchInput\.focus\(\);\s*else overlay\.focus\(\{ preventScroll: true \}\);/);
  assert.match(picker, /matchMedia\('\(hover: hover\) and \(pointer: fine\)'\)/);
  assert.match(html, /<div class="picker-overlay" id="pickerOverlay" hidden role="dialog" aria-modal="true" aria-label="Выбор камня" tabindex="-1">/);

  const apply = html.slice(html.indexOf('function applyStep('), html.indexOf('function updateStepUI('));
  assert.match(apply, /if \(transitionDirection\) \{\s*releaseFieldIn\(fromEl\);\s*if \(!enteringResult\) bringStepIntoView\(\);/, 'the Result keeps its own scroll to the columns');
  const helpers = html.slice(html.indexOf('function releaseFieldIn('), html.indexOf('function applyStep('));
  assert.match(helpers, /document\.activeElement\.blur\(\)/);
  assert.match(helpers, /const strip = stepProgressEl\.getBoundingClientRect\(\);[\s\S]*strip\.bottom/, 'under the sticky step strip');
  assert.match(helpers, /window\.scrollBy\(\{ top: [^,]+, behavior: reducedMotion\.matches \? 'auto' : 'smooth' \}\)/);
});

// The tab icon is the site's (the old site's favicon, 2026-10-14), from the site on the same host.
test('the configurator wears the site\'s tab icon', () => {
  assert.match(html, /<\/title>\r?\n<link rel="icon" href="\/sayanmramor-site\/assets\/brand\/favicon\.ico">/);
});

// Phone (2026-10-15, the owner: «при вводе размеров всё двигается вправо-влево», «открывается вся
// клавиатура»): iPhone Safari zooms into any field whose text is under 16 px and stays zoomed, so
// the page slides sideways; and a type="number" field without inputmode gets the full keyboard.
test('phone: every number field asks for the digit keypad (inputmode="numeric")', () => {
  const visible = (html.match(/<input [^>]*type="number"[^>]*>/g) || []).filter(tag => !/\shidden[\s>]/.test(tag));
  assert.ok(visible.length > 20, 'the size fields are found');
  visible.forEach(tag => assert.match(tag, /inputmode="numeric"/, tag));
});

test('phone: on a touch screen every field is at least 16 px, so focusing it never zooms the page', () => {
  assert.match(html, /@media \(pointer: coarse\) \{\s*input:not\(\[type="checkbox"\]\):not\(\[type="radio"\]\), select, textarea \{ font-size: 16px !important; \}\s*\}/);
});

test('the tab: «Конфигуратор изделий из камня - Саянмрамор» (2026-10-15, the owner)', () => {
  assert.match(html, /<title>Конфигуратор изделий из камня - Саянмрамор<\/title>/);
});

test('the size step shows no formula: no «Формула: …» line under the fireplace or facade sizes (2026-10-15, the owner)', () => {
  assert.doesNotMatch(html, /'Формула: '/);
});

test('the wing drawing only for a product with the «Форма» step (the countertops), not for the steps after a countertop was Г/П-shaped (2026-10-20, the owner; the drawing itself since 2026-11-14)', () => {
  const fn = html.slice(html.indexOf('function updateWingVisibility()'), html.indexOf('function svgIcon('));
  assert.match(fn, /const hasShape = !!\(product && product\.supportsShapeSelection\);/);
  const pick = html.slice(html.indexOf('function currentWingShape()'), html.indexOf('function drawWingDiagram('));
  assert.match(pick, /product && product\.supportsShapeSelection && \(shape === 'lshape' \|\| shape === 'ushape'\) \? shape : null;/);
});

test('size fields: label over the field, «мм» centred on the field itself, fields in a row on one line however their labels wrap (2026-10-20, the owner)', () => {
  assert.match(html, /\.field-unit \{ min-width: 0; display: grid;[^}]*align-content: end; \}/);
  assert.match(html, /\.field-unit \.unit \{ grid-row: 2; grid-column: 1; justify-self: end; align-self: center;/);
});

test('the size step\'s notes stand in the fields\' column, from its left edge, not centred across the card (2026-10-20, the owner)', () => {
  assert.match(html, /\.dim-note \{ max-width: var\(--dim-col\); margin: 12px auto 0;[^}]*text-align: left; line-height: 1\.45; \}/);
  assert.doesNotMatch(html, /#facadeAreaNote, #fireplaceAreaNote \{[^}]*max-width/, 'the area notes take the same column');
});

test('no long dash anywhere a client reads in the configurator, only « - » (2026-10-20, the owner)', () => {
  const root = path.join(__dirname, '..');
  const js = dir => fs.readdirSync(path.join(root, dir)).filter(f => f.endsWith('.js')).map(f => path.join(dir, f));
  ['sayanmramor-calculator.html', ...js('.'), ...js('visualizer')]
    .forEach(f => assert.doesNotMatch(fs.readFileSync(path.join(__dirname, '..', f), 'utf8'), /[–—]/, f));
});

test('the size step says no more than asked (2026-10-20, the owner): what a size means is behind the «?» of its label, what the calculator works out is one line of figures, only what the client must fix is written out', () => {
  // The «?»: a label gets it by setTip; a tap shows «Название: …» under its block, a second tap hides it.
  assert.match(html, /function setTip\(el, text\) \{/);
  assert.match(html, /slot\.textContent = el\.textContent\.trim\(\) \+ ': ' \+ el\.dataset\.tip;/);
  assert.match(html, /\.has-tip::after \{[^}]*content: '\?' \/ '';/);
  // No paragraph in the markup of the size step: the march and riser notes are tips on their titles.
  const sizes = html.slice(html.indexOf('<section class="step" data-step-id="dimensions"'), html.indexOf('<section class="step" id="shapeField"'));
  assert.doesNotMatch(sizes, /Марш - |Подступенок - /);
  assert.match(html, /setTip\(document\.getElementById\('riserHeightTitle'\), /);
  // The windowsill and radius-wall sizes: one tip per field, no paragraph.
  const labels = html.slice(html.indexOf('const TYPE_DIMENSION_LABELS = {'), html.indexOf('const MISSING_SIZE_HINTS'));
  assert.doesNotMatch(labels, /note: /);
  ['WALL-04', 'SILL-02', 'SILL-03', 'SILL-04'].forEach(id => assert.match(labels, new RegExp("'" + id + "'[^\\n]*\\n[^\\n]*\\n\\s+tips: \\{"), id));
  // A stair: the figures under the count, the tread depth with them; only «Длины не хватает» written out.
  const hint = html.slice(html.indexOf('function updateDimHint('), html.indexOf("const priceOut = document.getElementById('priceOut');"));
  assert.match(hint, /figures\.push\('глубина ступени ' \+ depthMm \+ ' мм'\)/);
  assert.match(hint, /stepCountNoteEl\.textContent = figures\.join\(' · '\);/);
  assert.match(hint, /warn = 'Длины не хватает/);
  // Facades and fireplaces: the area in figures; what the price covers is said by the price, on the result screen.
  assert.doesNotMatch(html, /facade-area-scope/);
  // The countertop diagram draws its wings, so it needs no words under it (2026-11-14).
  assert.doesNotMatch(html, /dimShapeNote/);
  assert.ok(html.indexOf('id="facadeAreaNote"') > html.indexOf('id="facadeQtyField"'));
});

test('the size column: 400 px, two fields side by side with every label on one line, one per row where two do not fit (2026-10-20, the owner)', () => {
  assert.match(html, /--dim-col: 400px;/);
  assert.match(html, /\.dim-fields \{ display: grid; grid-template-columns: repeat\(auto-fit, minmax\(180px, 1fr\)\); gap: 12px; max-width: var\(--dim-col\);/);
  assert.doesNotMatch(html, /max-width: 320px/);
});

// ---- The passport link (2026-10-20, the owner): the link reopens the same product ----
test('the page loads passport-link.js next to url-bootstrap.js', () => {
  assert.match(html.replace(/\?v=[0-9a-f]{8}"/g, '"'), /<script src="url-bootstrap\.js"><\/script>\s*<script src="passport-link\.js"><\/script>/);
});

test('a passport link whose stone left the catalog: one hidden line in the material step, in the owner\'s words', () => {
  const step = html.slice(html.indexOf('data-step-id="material"'), html.indexOf('data-step-id="dimensions"'));
  const note = step.match(/<p[^>]*id="stoneGoneNote"[^>]*>([^<]*)<\/p>/);
  assert.ok(note, '#stoneGoneNote in the material step');
  assert.match(note[0], /\shidden[\s>]/);
  assert.equal(note[1], 'Камень из паспорта больше не в каталоге - выберите другой');
});

test('every edge card carries its profile, so a link can pick it the way a click does', () => {
  assert.match(html, /card\.dataset\.edgeType = edgeDef\.type;/);
});

// ---- The passport download (2026-10-20, the owner): on the Result, no contacts needed ----
test('«Скачать паспорт» sits in the lead area beside «Получить расчёт», outside the contact form, styled like its neighbours', () => {
  const area = html.slice(html.indexOf('<div class="lead" id="leadArea">'), html.indexOf('<details class="result-price-parts"'));
  assert.match(area, /<button type="button" class="lead-secondary-btn passport-btn" id="passportBtn">Скачать паспорт<\/button>/);
});

test('the passport modules load with the page; the PDF / QR libraries only on the click', () => {
  assert.match(html.replace(/\?v=[0-9a-f]{8}"/g, '"'), /<script src="passport-link\.js"><\/script>\s*<script src="passport-model\.js"><\/script>\s*<script src="passport-pdf\.js"><\/script>/);
  assert.doesNotMatch(html, /<script[^>]+vendor\/(jspdf|qrcode)\//);
  assert.match(html, /'vendor\/jspdf\/jspdf\.umd\.min\.js'/);
  assert.match(html, /'vendor\/qrcode\/qrcode\.js'/);
});

test('the price snapshot keeps what the passport\'s table needs: the rates, the area and the complex-shape choice', () => {
  assert.match(html, /return \{ state: constructorState, outcome: \{ kind: 'ok', result, message \}, pricingInputs: \{ rates, mainAreaM2: job\.mainAreaM2, complexEnabled \}, edgeLengthM \};/);
  // The measured open-edge length goes to the Result's edge row.
  assert.match(html, /edgeLengthM: snap\.edgeLengthM \|\| 0,/);
});

// ---- One request (2026-10-26, the owner): the site's «Получить расчёт» is where contacts are left ----
// docs/superpowers/specs/2026-10-26-offer-calculator-link-design.md in the site's repository.
test('«Получить расчёт» takes the piece and its passport into the site\'s request; the calculator has no form of its own', () => {
  assert.match(html, /<script src="\/sayanmramor-site\/js\/offer-handoff\.js"><\/script>/);
  assert.ok(html.indexOf('offer-handoff.js') < html.indexOf('function currentResultData('), 'loaded before the page\'s own script');
  ['id="leadForm"', 'id="leadSuccess"', 'lead-payload.js', 'function applyLeadMode', 'function submitLead', 'getLastLeadPayload', '.lead-form'].forEach(gone => assert.ok(!html.includes(gone), gone));
  const area = html.slice(html.indexOf('<div class="lead" id="leadArea">'), html.indexOf('<details class="result-price-parts"'));
  assert.match(area, /<button type="button" class="cta-btn" id="resultCtaBtn">Получить расчёт<\/button>\s*<p class="lead-note">Откроется заявка на расчёт, изделие уже будет в ней\.<\/p>/);
  assert.match(area, /id="passportBtn">Скачать паспорт</);
  assert.match(area, /id="resultShowroomLink"/);
  const send = html.slice(html.indexOf('function sendToRequest('), html.indexOf('function sendToRequest(') + 2600);
  assert.match(send, /buildPassportFile\(\)/);
  assert.match(send, /OfferHandoff\.blobs\.put\('passport', \{ query, file/, 'the PDF of this very configuration');
  assert.match(send, /OfferHandoff\.blobs\.put\('passport-preview', \{ query, image/);
  assert.match(send, /OfferHandoff\.putCalcPiece\(webStore\('localStorage'\)/);
  assert.match(send, /location\.assign\(OfferHandoff\.returnUrl\(webStore\('sessionStorage'\), query\)\)/);
  assert.match(send, /Готовим паспорт\.\.\./);
  assert.match(send, /\.catch\(/, 'a passport that fails does not stop the way to the request');
  assert.match(html, /resultCtaBtn\.addEventListener\('click', sendToRequest\)/);
  // «Скачать паспорт» and the request make the PDF the same way.
  const download = html.slice(html.indexOf('function downloadPassport('), html.indexOf('function downloadPassport(') + 1500);
  assert.match(download, /buildPassportFile\(\)/);
});

// ---- Final review fixes (2026-10-20) ----
test("a passport link restores the steps' riser choice through its card, so the card shows it", () => {
  const fn = html.slice(html.indexOf('function restorePassportChoices('), html.indexOf('function openPassportStep('));
  assert.match(fn, /id === 'stupeni-riser'/);
  assert.match(fn, /selectedProductKey === 'stupeni'\) stairRiserGrid/);
});

test('the link leaves out the hidden mirrors of the visible count fields (shorter link, smaller QR)', () => {
  const fn = html.slice(html.indexOf('const PASSPORT_MIRRORS'), html.indexOf('const passportInitial'));
  assert.match(fn, /\.filter\(el => !PASSPORT_MIRRORS\.includes\(el\.id\)\)/);
  assert.match(fn, /step-count/);
  assert.match(fn, /facade-quantity/);
});

test('the passport button never sticks: everything after it turns busy runs inside the promise chain', () => {
  // The PDF is made by buildPassportFile (2026-10-26: «Скачать паспорт» and «Получить расчёт» share it).
  const fn = html.slice(html.indexOf('function downloadPassport('), html.indexOf("passportBtn.addEventListener('click', downloadPassport);"));
  const busy = fn.indexOf("passportBtn.textContent = 'Готовим паспорт...';");
  assert.ok(busy > 0 && fn.indexOf('buildPassportFile()') > busy, 'the chain starts after the busy state');
  assert.match(fn, /\.catch\([\s\S]*\.finally\(/);
  const build = html.slice(html.indexOf('function buildPassportFile('), html.indexOf('function downloadPassport('));
  const chain = build.indexOf('Promise.resolve().then(');
  assert.ok(chain > 0, 'one chain');
  assert.ok(build.indexOf('PassportModel.buildPassport') > chain, 'buildPassport inside it');
  assert.ok(build.indexOf('ThreeScene.capture') > chain, 'the shots inside it');
});

test('a stone photo that never loads or loads empty gives the placeholder, not a failed passport', () => {
  const fn = html.slice(html.indexOf('function passportStonePhoto('), html.indexOf('function downloadPassport('));
  assert.match(fn, /naturalWidth/);
  assert.match(fn, /setTimeout\(/);
});

test('the stone photo is cropped to the shape of the views beside it (PassportPdf.SMALL_RATIO), not to a square', () => {
  const fn = html.slice(html.indexOf('function passportStonePhoto('), html.indexOf('function downloadPassport('));
  assert.match(fn, /PassportPdf\.SMALL_RATIO/);
});

// ---- The page holds still on a phone (2026-10-20, the owner): as on the site ----
test('the calculator\'s viewport is fixed at the phone\'s width, and the page only scrolls up and down', () => {
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1\.0, maximum-scale=1\.0, user-scalable=no">/);
  assert.match(html, /\n {2}html \{ touch-action: pan-y; \}/);
  assert.match(html, /\n {2}body \{[^}]*overflow-x: clip;/);
});

// ---- The passport on an iPhone (2026-10-20, the owner: nothing was saved) ----
// WebKit saves a file only from a tap itself; the passport is ready a moment after the tap
// (fonts, shots, the PDF), when that tap no longer counts. So on an iPhone / iPad the first
// tap prepares the passport and the button turns into «Сохранить паспорт»; the second tap
// hands the file over at once -- the share sheet («Сохранить в Файлы», messengers), or a
// download where there is none. Elsewhere one tap still downloads.
const passportCode = () => html.slice(html.indexOf('// ---- The product passport'), html.indexOf("passportBtn.addEventListener('click', downloadPassport);"));

test('passport on an iPhone: the first tap prepares, the second saves within the tap itself', () => {
  const code = passportCode();
  assert.match(code, /function appleTouch\(\)/);
  assert.match(code, /'Сохранить паспорт'/);
  const handler = code.slice(code.indexOf('function downloadPassport('));
  const save = handler.indexOf('savePassportFile(preparedPassport.file)');
  assert.ok(save > 0, 'a prepared passport is saved straight from the tap');
  assert.ok(save < handler.indexOf('buildPassportFile()'), 'before anything waits');
});

test('passport saving: the share sheet with the file where there is one, a download otherwise', () => {
  const fn = passportCode().slice(passportCode().indexOf('function savePassportFile('));
  assert.match(fn, /navigator\.canShare && navigator\.canShare\(\{ files: \[file\] \}\)/);
  assert.match(fn, /navigator\.share\(\{ files: \[file\]/);
  assert.match(fn, /downloadPassportFile\(file\)/);
});

test('a prepared passport is dropped as soon as the product changes', () => {
  const fn = html.slice(html.indexOf('function renderResult('), html.indexOf('function renderResult(') + 9000);
  assert.match(fn, /preparedPassport = null;/);
});

// ---- The «?» line under its own field (2026-10-21, the owner: on a phone the line about
// «Ширина у стены» showed under «Выступ в комнату») ----
test('a size\'s «?» line goes right under the row of its own field (one field a row on a phone), across the row', () => {
  const fn = html.slice(html.indexOf('function placeTip('), html.indexOf('function setTip('));
  assert.match(fn, /placeTip\(slot, el, block\);/);
  assert.match(fn, /el\.closest\('\.field-unit'\)/, 'the field the label belongs to');
  assert.match(fn, /offsetTop/, 'the fields of the same row');
  assert.match(html, /\.dim-fields > \.dim-tip \{ grid-column: 1 \/ -1;/);
});

test('result cards: a long value with its explanation wraps inside the card, never past its edge', () => {
  const rule = html.match(/\.result-card-rows li span \{[^}]*\}/)[0];
  assert.doesNotMatch(rule, /flex: none/);
  assert.match(rule, /min-width: 0;/);
  assert.match(rule, /text-align: right;/);
});

test('the fireplace sizes carry their «?» like every other product\'s', () => {
  const fn = html.slice(html.indexOf('function syncFireplaceFields('), html.indexOf('function fireplaceSizeError('));
  assert.match(fn, /setTip\(row\.querySelector\('\.unit-label'\), param\.tip\)/);
});

// The owner, 2026-10-22: «в firefox иконки изделий дрожат», then the stone photos too. Filmed in a
// real Firefox window at 60 frames a second: a product scene growing on hover was redrawn in jumps of
// 170-670 pixels, a stone photo stepped back against its motion. A 3D transform that changes nothing
// (perspective(2000px), as on the site's photos) makes both move on smoothly -- only while hovered:
// at rest the photo would be softer with it and the scene would settle half a pixel off.
test('Firefox: product scenes and stone photos grow smoothly on hover, at rest they are untouched', () => {
  const at = html.indexOf('@supports (-moz-appearance: none) {\n    @media (prefers-reduced-motion: no-preference) {\n      .product-card:hover');
  assert.ok(at > 0);
  // after the flat hover rules it overrides (the same selectors), or it would lose to them
  assert.ok(at > html.indexOf('.stone-card:hover .stone-card-image img { transform: scale(1.06); }'));
  const flat = html.indexOf('.product-card:hover .product-card-scene svg, .product-card:hover .product-card-scene > img { transform: scale(1.035); }');
  assert.ok(flat > 0 && at > flat);
  const block = html.slice(at, html.indexOf('\n  }\n', at));
  assert.match(block, /\.product-card:hover \.product-card-scene > svg, \.product-card:hover \.product-card-scene > img \{ transform: scale\(1\.035\) perspective\(2000px\); \}/);
  assert.match(block, /\.stone-card:hover \.stone-card-image img \{ transform: scale\(1\.06\) perspective\(2000px\); \}/);
  // nothing at rest: no perspective outside the hover rules
  assert.doesNotMatch(html, /\.product-card-scene > (svg|img) \{ transform: perspective/);
  assert.doesNotMatch(html, /\.stone-card-image img \{ transform: perspective/);
  // the other browsers keep their flat scale
  assert.match(html, /\.product-card:hover \.product-card-scene svg, \.product-card:hover \.product-card-scene > img \{ transform: scale\(1\.035\); \}/);
  assert.match(html, /\.stone-card:hover \.stone-card-image img \{ transform: scale\(1\.06\); \}/);
});

// Final review (2026-10-26): the way to the request never hangs, never dies on a missing hand-off,
// never shows an older passport.
test('«Получить расчёт» waits for the passport at most a few seconds, then goes on without it', () => {
  const send = html.slice(html.indexOf('function sendToRequest('), html.indexOf('function sendToRequest(') + 2600);
  assert.match(send, /Promise\.race\(\[/);
  assert.match(html, /const PASSPORT_WAIT_MS = \d{4,5};/);
});
test('«Получить расчёт» without the site\'s hand-off file still opens the request', () => {
  const send = html.slice(html.indexOf('function sendToRequest('), html.indexOf('function sendToRequest(') + 2600);
  assert.match(send, /typeof OfferHandoff === 'undefined'\) \{\s*location\.assign\('\/sayanmramor-site\/index\.html#offer'\);/);
});
test('«Получить расчёт» drops the passport left from before, so a failed one never shows an older one', () => {
  const send = html.slice(html.indexOf('function sendToRequest('), html.indexOf('function sendToRequest(') + 2600);
  const drop = send.indexOf("OfferHandoff.blobs.remove('passport')");
  assert.ok(drop > 0 && drop < send.indexOf('buildPassportFile()'), 'removed before the new one is built');
  assert.match(send, /OfferHandoff\.blobs\.remove\('passport-preview'\)/);
});

test('the product cards carry their names only, no second line (the owner, 2026-10-26)', () => {
  ['PRODUCT_HINTS', 'product-card-hint', 'Раковина, отверстия, бортик', 'Мойка, варочная панель, остров'].forEach(gone => assert.ok(!html.includes(gone), gone));
});

test('stair risers are the hidden #stair-risers box, not a second id on the type cards', () => {
  const tags = inputTags('stair-risers');
  assert.equal(tags.length, 1);
  assert.match(tags[0], /type="checkbox"/);
  assert.match(tags[0], /\bhidden\b/);
  [['STAIR-01'], ['STAIR-03'], ['STAIR-05'], ['STAIR-07']].forEach(([id]) => assert.ok(html.includes("{ ids: ['" + id + "'],"), id));
  assert.doesNotMatch(html, /ids: \['STAIR-0\d', 'STAIR-0\d'\]/);
  assert.doesNotMatch(html, /STAIR_WITH_RISERS|ids\[stairRisers/);
});

test('the «Опции» step has rows for polish and lighting with ids', () => {
  const step = html.slice(html.indexOf('data-step-id="options"'));
  const section = step.slice(0, step.indexOf('</section>'));
  assert.match(section, /<label class="checkbox-row" id="opt-polish-row">\s*<input type="checkbox" id="opt-polish">/);
  assert.match(section, /<label class="checkbox-row" id="opt-light-row">\s*<input type="checkbox" id="opt-light"> Подсветка камня/);
  assert.match(html, /\.checkbox-row\[hidden\]\s*\{\s*display:\s*none/);
});

test('measure and delivery: among the options, before the installation, one set of ids, for every product (2026-11-12, the owner)', () => {
  ['opt-measure', 'opt-delivery'].forEach(id => {
    const tags = inputTags(id);
    assert.equal(tags.length, 1, id);
    assert.match(tags[0], /type="checkbox"/, id);
  });
  const step = html.slice(html.indexOf('data-step-id="options"'));
  const section = step.slice(0, step.indexOf('</section>'));
  const order = [...section.matchAll(/<input type="checkbox" id="(opt-[a-z]+)">/g)].map(m => m[1]);
  assert.deepEqual(order, ['opt-complex', 'opt-polish', 'opt-light', 'opt-measure', 'opt-delivery', 'opt-install']);
  assert.match(section, /<label class="checkbox-row">\s*<input type="checkbox" id="opt-measure"> Замер на объекте\s*<\/label>/);
  assert.match(section, /<label class="checkbox-row">\s*<input type="checkbox" id="opt-delivery"> Доставка\s*<\/label>/);
  // No separate block and no mover any more: a countertop's «Доп. работы» does not carry them.
  assert.doesNotMatch(html, /service-options|placeServiceOptions/);
  const extras = html.slice(html.indexOf('id="countertopExtras"'), html.indexOf('data-step-id="options"'));
  assert.doesNotMatch(extras, /opt-measure|opt-delivery/);
});

test('the Moscow note sits under the price, the asterisk on the price itself', () => {
  assert.equal((html.match(/id="priceRegionNote"/g) || []).length, 1);
  assert.match(html, /<p class="price-note" id="priceRegionNote">\* Расчёт указан для объектов, находящихся в Москве и Московской области<\/p>/);
  assert.equal((html.match(/id="resultRegionNote"/g) || []).length, 1);
  assert.match(html, /<p class="price-note" id="resultRegionNote">\* Расчёт указан для объектов, находящихся в Москве и Московской области<\/p>/);
  assert.match(html, /'≈ ' \+ formatRub\(result\.total\) \+ '\*'/);
  assert.match(html, /'≈ ' \+ ResultModel\.formatRub\(pricing\.total\) \+ '\*'/);
});

test('stone card: a tap on the photo chooses the stone; the photo opens large only by the corner button', () => {
  const picker = fs.readFileSync(path.join(__dirname, '..', 'material-picker.js'), 'utf8');
  // The photo itself has no click of its own (the card's click chooses the stone).
  assert.doesNotMatch(picker, /img\.addEventListener\('click'/);
  // The button never reaches the card (stopPropagation), so it chooses nothing. It opens the site's own stone
  // window (js/stone-view.js), as the site's galleries do (the owner, 2026-11-15); the bare photo only without it.
  const at = picker.indexOf("open.className = 'stone-card-open'");
  assert.ok(at > 0, 'the corner button');
  const block = picker.slice(at, at + 900);
  assert.match(block, /e\.stopPropagation\(\);\s*if \(openStone\(stone, e\.detail === 0\)\) return;\s*lightboxImg\.src = img\.src;\s*lightboxOverlay\.hidden = false;/);
  assert.match(block, /aria-label', 'Открыть крупно: ' \+ stone\.name/);
  // The window turns through the stones as the picker shows them; its button chooses, as a press on the card does.
  assert.match(picker, /StoneView\.create\(\{\s*list: \(\) => \(viewList \? viewList\(\) : filteredList\)\.map\(forView\),\s*action: \{ label: 'Выбрать этот камень', choose: s => \{ stoneView\.close\(\); onSelect\(s\.id\); close\(\); \} \},\s*offer: false,/);
  assert.match(picker, /if \(stoneView && stoneView\.isOpen\(\)\) return;/, 'Esc closes the stone window, not the picker under it');
  assert.match(html, /<link rel="stylesheet" href="\/sayanmramor-site\/css\/stone-view\.css">/);
  assert.match(html, /<script src="\/sayanmramor-site\/js\/stone-view\.js"><\/script>\s*<script src="material-picker\.js/);
  // Top left, as the site's catalogue (the heart is top right), 40 px and 36 px on phones.
  assert.match(html, /\.stone-card-open \{[^}]*top: 4px; left: 4px;[^}]*width: 40px; height: 40px;/);
  assert.match(html, /\.stone-card-image \.stone-card-open \{ top: 0; left: 0; width: 36px; height: 36px; \}/);
});

// «Примерить на фото» (2026-12-07, the owner): a button by the AR one; the window's code
// (visualizer/photo-fit*.js) comes down only on the tap, and the photo is never put in a store.
test('«Примерить на фото» sits by the AR button, hidden by default, and its code is not loaded before a tap', () => {
  assert.match(html, /<button[^>]*id="viewerPhoto"[^>]*hidden/);
  assert.ok(html.indexOf('id="viewerPhoto"') > html.indexOf('id="viewerAr"'));
  assert.doesNotMatch(html, /<script[^>]*photo-fit/);
  const scene = fs.readFileSync(path.join(__dirname, '..', 'visualizer', 'three-scene.js'), 'utf8');
  assert.doesNotMatch(scene, /^import .*photo-fit/m);
  assert.match(html, /import\(['"]\.\/visualizer\/photo-fit\.js['"]\)/);
});

test('the page shows the button by the same rule as the fitting (products, a stone with a photo)', () => {
  const PhotoFitMath = require('../visualizer/photo-fit-math.js');
  const list = html.match(/const PHOTO_FIT_PRODUCTS = (\[[^\]]*\]);/);
  assert.ok(list, 'PHOTO_FIT_PRODUCTS in the page');
  assert.deepEqual(JSON.parse(list[1].replace(/'/g, '"')), PhotoFitMath.PRODUCTS);
  assert.match(html, /images\/no-photo\.webp/);
});

test('the photo is never put in a store, an address or the passport', () => {
  const read = f => fs.readFileSync(path.join(__dirname, '..', 'visualizer', f), 'utf8');
  const src = read('photo-fit.js') + read('photo-fit-render.js');
  assert.doesNotMatch(src, /localStorage|sessionStorage|indexedDB|OfferHandoff\.blobs|history\.(push|replace)State|location\.(hash|search)\s*=/);
});

// Every shape (2026-12-08): the stone is drawn piece by piece, in plan millimetres.
test('the renderer draws pieces: setPieces, one matrix per piece, no fixed count of quads', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'visualizer', 'photo-fit-render.js'), 'utf8');
  assert.doesNotMatch(src, /MAX_QUADS/);
  assert.doesNotMatch(src, /setParts/);
  assert.match(src, /setPieces\(/);
  assert.match(src, /uniform mat3 uInv;/);
  assert.match(src, /uniform vec4 uSeam;/);
  assert.match(src, /PF\.triangulate\(/);
  assert.match(src, /PF\.quadToQuad\(/);
});

test('the window sets points by the shape: a handle per point, the hints of the shapes, no free parts', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'visualizer', 'photo-fit.js'), 'utf8');
  assert.match(src, /PF\.shapeFor\(/);
  assert.match(src, /PF\.initialPoints\(/);
  assert.match(src, /PF\.piecesFor\(/);
  assert.match(src, /PF\.shapeProblems\(/);
  assert.match(src, /renderer\.setPieces\(/);
  assert.match(src, /'data-point'/);
  assert.match(src, /две у стены, две у края/);
  assert.match(src, /Поставьте точки на все углы столешницы, которые видно/);
  assert.match(src, /Поставьте точки на все углы подоконника, которые видно/);
  assert.match(src, /Размеры не сходятся с фото: проверьте длину крыла/);
  assert.match(src, /shape\.note/);
  assert.match(src, /Math\.max\(0\.6,/);           // the view draws back to 0.6: the field around the photo
  assert.doesNotMatch(src, /addPart|\+ ещё часть|setParts|newPart/);
  assert.doesNotMatch(src, /Math\.min\(photo\.w/);  // a point may go past the photo's edge
});

test('walls, floors and panno: four corners of the area, the radius wall by its two arc middles', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'visualizer', 'photo-fit.js'), 'utf8');
  assert.match(src, /Поставьте точки на четыре угла участка\./);
  assert.match(src, /Поставьте точки на четыре угла панно\./);
  assert.match(src, /Ромбы - середины дуг сверху и снизу\./);
  assert.match(src, /curve\.top/);
  assert.match(src, /curve\.bottom/);
});

test('the renderer lays the type chosen: joints by the module, border, medallion, light, a panno frame, inlay and glow', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'visualizer', 'photo-fit-render.js'), 'utf8');
  assert.match(src, /setLook\(look\)/);
  ['uLayout', 'uModule', 'uMotif', 'uGlow', 'uPanel', 'uExtent'].forEach(u => assert.match(src, new RegExp('uniform (float|vec4) ' + u + ';'), u));
  assert.match(src, /JOINT_MM = 2\b/);
  assert.match(src, /BORDER_MM = 150\b/);
  assert.match(src, /FRAME_MM = 60\b/);
  assert.match(src, /MEDALLION_K = 0\.2\b/);
  const win = fs.readFileSync(path.join(__dirname, '..', 'visualizer', 'photo-fit.js'), 'utf8');
  assert.match(win, /renderer\.setLook\(shape\.look\)/);
});

test('the extra parts: a button for each one the order has, its own points, a second tap takes it away', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'visualizer', 'photo-fit.js'), 'utf8');
  assert.match(src, /PF\.extrasFor\(input\.model\)/);
  assert.match(src, /PF\.extraPoints\(/);
  assert.match(src, /delete active\[/);
  assert.match(src, /Части из заказа/);
  assert.match(src, /class: 'pfit-extras[^']*', hidden: true/);
  assert.match(src, /'data-point': tag \? tag \+ ':' \+ p\.id : p\.id/);
});

test('the fitting window says where the photo goes, and lets it go on closing', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'visualizer', 'photo-fit.js'), 'utf8');
  assert.match(src, /Фото обрабатывается на вашем устройстве и никуда не загружается\. Лучше снимать без людей в кадре\./);
  assert.match(src, /Закрыть\? Фото не сохранится/);
  assert.match(src, /Углы перепутаны: передвиньте точки/);
  assert.match(src, /Рисунок по типичным размерам/);
  assert.match(src, /\.close\(\)/);          // the ImageBitmap
  assert.match(src, /revokeObjectURL/);
  assert.match(src, /dispose\(\)/);
  assert.doesNotMatch(src, /—/);
});

// «Отправить мастерам» (2026-12-07): the request leaves the fitting window straight for the handler
// (sayanmramor.ru/lead.php) with the piece and its passport; the site's request code comes down only then.
test('the send block: the box «Приложить фото к заявке» on, the consent off and required, the texts as agreed', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'visualizer', 'photo-fit.js'), 'utf8');
  assert.match(src, /Приложить фото к заявке/);
  assert.match(src, /Его увидят только наши мастера, чтобы точнее посчитать изделие\. Фото не публикуется и не передаётся третьим лицам\./);
  assert.match(src, /soglasie\.html/);
  assert.match(src, /Заявка отправлена\. Фото удалено с этой страницы\./);
  assert.match(src, /name: 'website'/, 'the trap for bots');
  assert.match(src, /attach = el\('input', \{ type: 'checkbox', checked: true/);
  assert.match(src, /consent = el\('input', \{ type: 'checkbox', checked: false/);
  // the policy and the consent open beside, so the photo in the window stays
  (src.match(/<a|el\('a', \{[^}]*\}/g) || []).filter(a => /soglasie|privacy/.test(a)).forEach(a => assert.match(a, /target: '_blank'/, a));
});

test('the page sends from the fitting by the site\'s own code, loaded on demand, and keeps nothing', () => {
  assert.equal((html.match(/data-offer-form/g) || []).length, 0, 'OfferForm.mountAll finds nothing to mount here');
  assert.doesNotMatch(html, /<script[^>]*sayanmramor-site\/js\/(offer-form|phone-field|jpeg-clean)\.js/);
  const start = html.indexOf('function photoFitSend(');
  assert.ok(start > 0, 'photoFitSend in the page');
  const body = html.slice(start, html.indexOf('\n  }\n', start));
  ['phone-field.js', 'jpeg-clean.js', 'offer-form.js'].forEach(f => assert.ok(body.includes(f), f));
  assert.match(body, /PASSPORT_WAIT_MS/);
  assert.match(body, /leadFields\(/);
  assert.match(body, /sendLead\(/);
  assert.match(body, /sendFiles\(/);
  assert.doesNotMatch(body, /OfferHandoff\.blobs|localStorage|sessionStorage|indexedDB/);
  assert.match(html, /openPhotoFit\(\{ input: window\.ThreeScene\.photoFitInput\(\), send: photoFitSend\(\), label: photoFitLabel\(\) \}\)/);
});

// «Студия» (2026-12-08, the owner's pick of three mockups): the photo is the result, so it takes
// the whole window and the controls sit on frosted glass over it.
test('the fitting window in the «Студия» look: glass over a full photo, the stone named, a round «i»', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'visualizer', 'photo-fit.js'), 'utf8');
  const rule = sel => { const i = src.indexOf('\n' + sel + ' {'); return i < 0 ? '' : src.slice(i, src.indexOf('}', i)); };
  // the owner: the circle behind «i» stays round on a phone, not squeezed
  const mark = rule('.pfit-i');
  assert.match(mark, /flex: none/);
  const w = (mark.match(/width: (\d+)px/) || [])[1], h = (mark.match(/height: (\d+)px/) || [])[1];
  assert.ok(w && w === h, 'the mark is as wide as it is tall: ' + mark);
  assert.match(mark, /border-radius: 50%/);
  // the top: the stone and the piece, «Другое фото» and the close
  assert.match(src, /opts\.label/);
  assert.match(src, /class: 'pfit-chip/);
  assert.match(src, /el\('div', \{ class: 'pfit-top' \}, \[[^\]]*againLabel/);
  assert.match(rule('.pfit-glass'), /backdrop-filter: blur\(/);
  // the photo fits between the top and the dock, and goes under the glass when zoomed
  assert.match(src, /function safeBox\(/);
  // the points: a dark underlay under every white line, the dragged one marked
  assert.match(src, /pfit-under/);
  assert.match(src, /pfit-dot is-on/);
  // details: the display font, a press, the reduced motion, the phone's sheet
  assert.match(src, /var\(--font-display/);
  assert.match(src, /scale\(0\.97\)/);
  assert.match(src, /prefers-reduced-motion: reduce/);
  assert.match(src, /@media \(max-width: 900px\)/);
});

test('the page names the stone and the piece for the fitting window', () => {
  const start = html.indexOf('function photoFitLabel(');
  assert.ok(start > 0, 'photoFitLabel in the page');
  const body = html.slice(start, html.indexOf('\n  }\n', start));
  assert.match(body, /STONES_BY_ID\[selectedStoneId\]/);
  assert.match(body, /PRODUCTS\[selectedProductKey\]/);
});

// «Сцена» (2026-12-08, the owner's pick «А «Сцена»», spec
// docs/superpowers/specs/2026-12-08-calculator-scene-design.md): the 3D fills the
// screen, the steps, the price and the views lie on it as glass.
const sceneCss = () => html.slice(html.indexOf('/* ===== «Сцена»'), html.lastIndexOf('</style>'));
const sceneRule = sel => { const css = sceneCss(); const i = css.indexOf('\n  ' + sel + ' {'); return i < 0 ? '' : css.slice(i, css.indexOf('}', i)); };
const inside = (openTag, ids) => {
  const start = html.indexOf(openTag);
  assert.ok(start > 0, openTag);
  const tag = openTag.match(/^<(\w+)/)[1];
  let depth = 0, at = start, end = -1;
  const re = new RegExp('<(/?)' + tag + '\b', 'g');
  re.lastIndex = start;
  for (let m; (m = re.exec(html));) { depth += m[1] ? -1 : 1; if (!depth) { end = m.index; break; } at = m.index; }
  const part = html.slice(start, end);
  ids.forEach(id => assert.ok(part.includes(id), id + ' inside ' + openTag));
};

test('«Сцена»: every piece stands inside its glass, the page keeps its h1 for search and screen readers', () => {
  assert.match(html, /<body class="scene">/);
  inside('<div class="scene-top"', ['id="sceneProductChip"', 'id="sceneStoneChip"', 'id="sceneMenuBtn"', 'id="sceneMenu"', 'САЯНМРАМОР']);
  inside('<div class="configurator-main scene-panel scene-glass"', ['id="stepProgress"', 'id="stepViewport"', 'id="stepNav"']);
  inside('<div class="summary-info scene-cost scene-glass"', ['id="priceOut"', 'id="warningOut"', 'id="sceneCostToggle"', 'id="breakdown"', 'id="remainderOut"', 'id="infoBlock"', 'id="priceRegionNote"', 'id="updatedAtOut"', 'id="ctaBtn"']);
  inside('<div class="scene-dock scene-glass"', ['data-view="iso"', 'id="viewerEdge"', 'id="viewerDims"', 'id="viewerReset"', 'data-room="studio"', 'data-room="evening"', 'id="viewerFacades"']);
  inside('<div class="scene-actions"', ['id="viewerAr"', 'id="viewerPhoto"']);
  assert.match(html, /<h1[^>]*>/);
  assert.match(sceneCss(), /body\.scene \.wrap > h1[^{]*\{[^}]*clip-path: inset\(50%\)/);
});

test('«Сцена»: the 3D is fixed under everything, the glass is the photo window\'s, the panel 404px', () => {
  const stage = sceneRule('body.scene .configurator-columns .viewer-canvas-wrap');
  assert.match(stage, /position: fixed/);
  assert.match(stage, /inset: 0/);
  assert.match(sceneRule('body.scene .viewer-panel[hidden]'), /display: none/);
  assert.match(sceneRule('.scene-glass'), /backdrop-filter: blur\(22px\) saturate\(1\.5\)/);
  assert.match(sceneCss(), /--scene-panel-w: 404px/);
  assert.match(sceneRule('body.scene .configurator-main.scene-panel'), /width: var\(--scene-panel-w\)/);
  assert.match(sceneRule('body.scene .configurator-columns.is-result .scene-cost'), /display: none/);
  assert.match(sceneCss(), /prefers-reduced-transparency: reduce/);
  assert.match(sceneCss(), /scale\(0\.97\)/);
});

test('«Сцена»: the 3D frames the part the glass leaves free, and follows the panel\'s size', () => {
  const start = html.indexOf('function updateSceneInsets(');
  assert.ok(start > 0);
  const body = html.slice(start, html.indexOf('\n  }\n', start));
  assert.match(body, /ThreeScene\.setFocusInsets\(/);
  assert.match(html, /new ResizeObserver\(\(\) => updateSceneInsets\(\)\)/);
  assert.match(html, /sceneRo\.observe\(document\.querySelector\('\.configurator-main'\)\)/);
});

test('«Сцена»: no WebGL shows the stone photo and says so; the hint goes after the first touch', () => {
  assert.match(html, /<div class="scene-nogl" id="sceneNoGl"><p>3D недоступно на этом устройстве<\/p><\/div>/);
  assert.match(html, /document\.body\.classList\.add\('scene-no-3d'\)/);
  assert.match(html, /Крутите изделие пальцем или мышью, колесо приближает/);
  assert.match(html, /addEventListener\('pointerdown', \(\) => \{ sceneHint\.hidden = true; \}, \{ once: true \}\)/);
});

test('«Сцена»: the new copy keeps the short dash only', () => {
  const blocks = [sceneCss()].concat(['scene-top', 'scene-cost', 'scene-dock', 'scene-hint', 'scene-nogl'].map(c => {
    const i = html.indexOf('class="' + c); return html.slice(i, i + 1500);
  }));
  blocks.forEach(b => assert.ok(!b.includes(' — '), 'a long dash in the scene copy'));
});

// «Сцена», stage 2, Task 4: the step rail, the view's step names, «Форма» and «Тип» as rows.
const sceneFn = name => { const i = html.indexOf('function ' + name + '('); assert.ok(i > 0, name); return html.slice(i, html.indexOf('\n  }\n', i)); };

test('«Сцена» rail: one segment per step of the product, a counter, «Далее: <шаг>», the same rules as the strip', () => {
  const StepEngine = require('../step-engine.js');
  assert.equal(StepEngine.getSteps('podokonnik').length, 6);
  assert.equal(StepEngine.getSteps('stoleshnitsa_kuhnya').length, 7);
  assert.equal(StepEngine.STEP_LABELS.material, 'Материал', 'the engine keeps its labels');
  const rail = sceneFn('renderSceneRail');
  assert.doesNotMatch(rail, /\b7\b/, 'no step count written in');
  assert.match(rail, /progress\.length/);
  assert.match(rail, /'Шаг ' \+ active\.position \+ ' из ' \+ progress\.length/);
  assert.match(rail, /'Далее: ' \+ sceneStepLabel\(next\)/);
  assert.match(rail, /setAttribute\('aria-label', sceneStepLabel\(step\)\)/);
  assert.match(rail, /setAttribute\('aria-current', 'step'\)/);
  assert.match(rail, /\.disabled = !step\.reachable/);
  assert.match(rail, /goToStep\(step\.id\)/);
  assert.match(html, /const SCENE_STEP_LABELS = \{ material: 'Камень' \}/);
  assert.match(html, /renderStepProgress\(progress\);\n\s*renderSceneRail\(progress\);/);
  assert.match(html, /<div class="scene-rail-wrap" id="sceneRail"/);
});

test('«Сцена» rows: «Форма» and «Тип» cards are rows with the top view in the stone and a round choice', () => {
  ['shapeCardGrid', 'typeCardGrid', 'stairRiserGrid', 'facadeFormGrid'].forEach(id =>
    assert.match(html, new RegExp('<div class="card-grid scene-rows" id="' + id + '"'), id));
  assert.match(html, /card\.className = 'pick-card scene-row';\n\s*card\.dataset\.shapeValue = shapeDef\.value;/);
  assert.match(sceneFn('choiceCard'), /card\.className = 'pick-card scene-row'/);
  assert.match(html, /<pattern id="sceneStonePat"[^>]*><rect [^>]*fill="#d8d3c8"\/>\s*<image id="sceneStonePatImg"/, 'a light stone until one is chosen');
  assert.match(sceneRule('body.scene .scene-rows'), /--stone: url\(#sceneStonePat\)/);
  const row = sceneRule('body.scene .scene-rows .scene-row');
  assert.match(row, /display: grid/);
  assert.match(sceneRule('body.scene .scene-rows .scene-row .pc-check'), /border-radius: 50%/);
  assert.match(sceneFn('updateSceneChips'), /sceneStonePatImg/);
});

// «Сцена», Task 6: the part on the size diagram in the chosen stone, fields with +/-, edge cards.
test('«Сцена» sizes: the part on the diagram is filled with the chosen stone and a shine on top', () => {
  assert.match(html, /<pattern id="sceneDimPat" patternUnits="userSpaceOnUse" width="260" height="190">[\s\S]*?<image id="sceneDimPatImg"[\s\S]*?fill="url\(#sceneDimShine\)"/);
  assert.match(html, /<linearGradient id="sceneDimShine"/);
  assert.match(sceneRule('body.scene #dimDiagram'), /--stone: url\(#sceneDimPat\)/);
  assert.match(sceneFn('updateSceneChips'), /sceneDimPatImg/);
  assert.match(sceneRule('body.scene #dimSvg text'), /fill: var\(--scene-accent\)/);
});

test('«Сцена» sizes: every number field gets − and + that type for the client (input and change), 10 mm or 1 piece', () => {
  const fn = sceneFn('enhanceSceneFields');
  assert.match(fn, /querySelectorAll\('\.field-unit'\)/);
  assert.match(fn, /classList\.add\('scene-field'\)/);
  assert.match(fn, /'Меньше на '/);
  assert.match(fn, /'Больше на '/);
  assert.match(fn, /dispatchEvent\(new Event\('input', \{ bubbles: true \}\)\)/);
  assert.match(fn, /dispatchEvent\(new Event\('change', \{ bubbles: true \}\)\)/);
  assert.match(fn, /=== 'мм' \? 10 : 1/);
  assert.match(html, /enhanceSceneFields\(\);/);
  assert.match(sceneRule('body.scene .scene-field input[type="number"]'), /font-variant-numeric: tabular-nums/);
});

test('«Сцена» sizes: the wing fields carry their own group title', () => {
  assert.match(sceneFn('drawWingDiagram'), /wingField\.dataset\.title = two \? 'Крылья' : 'Крыло'/);
  assert.match(sceneCss(), /#wingField::before \{[^}]*content: attr\(data-title\)/);
});

test('«Сцена» edge: two cards in a row, the same EDGE_TYPES profiles, a round choice', () => {
  assert.match(html, /<div class="card-grid scene-edges" id="edgeCardGrid"/);
  assert.match(html, /card\.className = 'pick-card scene-edge';\n\s*card\.setAttribute\('role', 'button'\);\n\s*card\.setAttribute\('tabindex', '0'\);\n\s*card\.dataset\.edgeType = edgeDef\.type;/);
  assert.match(sceneRule('body.scene .scene-edges'), /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(sceneRule('body.scene .scene-edges .scene-edge .pc-check'), /border-radius: 50%/);
});

// «Сцена», Task 7: extras show «добавлено» on the row, options are switches.
test('«Сцена» extras: every row carries an «added» mark, lit by the same signs as today\'s choice', () => {
  const fn = sceneFn('markSceneAdded');
  assert.match(fn, /querySelectorAll\('#countertopExtras \.work-item'\)/);
  assert.match(fn, /'\.work-item-head\.selected, \.pick-card\.selected, \.reveal-row\.filled, input\[type="checkbox"\]:checked'/);
  assert.match(fn, /classList\.toggle\('is-added'/);
  assert.match(html, /mark\.className = 'scene-added';/);
  assert.match(html, /requestAnimationFrame\(markSceneAdded\)/);
  assert.match(sceneRule('body.scene .work-item.is-added .scene-added'), /opacity: 1/);
});

test('«Сцена» options: the same checkboxes, drawn as switches', () => {
  assert.match(html, /querySelectorAll\('\.configurator \.step\[data-step-id="options"\] \.checkboxes input\[type="checkbox"\]'\)\.forEach\(box => box\.classList\.add\('scene-switch'\)\)/);
  assert.match(sceneRule('body.scene .scene-switch'), /appearance: none/);
  assert.match(sceneRule('body.scene .scene-switch:checked'), /background: var\(--scene-accent\)/);
});

test('«Сцена» result: the stone card in the panel, the price in Unbounded 32, no footer and no price card on the result', () => {
  const review = html.slice(html.indexOf('<section class="step" data-step-id="review"'), html.indexOf('</section>', html.indexOf('<section class="step" data-step-id="review"')));
  assert.match(review, /<div class="result-hero" id="resultHero">\s*<img class="result-hero-img" id="resultHeroImg"/);
  assert.match(sceneRule('body.scene .result-total'), /font: 500 32px\/1\.1 var\(--font-display\)/);
  assert.match(sceneRule('body.scene .configurator-columns.is-result .scene-cost'), /display: none/);
  assert.match(sceneRule('body.scene .configurator-columns.is-result .step-nav'), /display: none/);
  assert.match(sceneRule('body.scene .result-cards'), /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
});

test('«Сцена» price card: the area under the price, ≈ and * in the accent, the warning warm and seen on a phone too', () => {
  assert.match(html, /<div class="result-price placeholder" id="priceOut">[^<]*<\/div>\s*<div class="scene-area" id="sceneArea" hidden><\/div>\s*<div class="warning-box" id="warningOut"/);
  assert.match(html, /sceneArea\.textContent = decimal2\(sceneAreaM2\) \+ ' м² · Москва и область';/);
  assert.match(sceneFn('setPriceValue'), /scene-approx/);
  assert.match(sceneRule('body.scene .scene-cost .warning-box'), /color: var\(--scene-warm\)/);
  assert.match(sceneCss(), /--scene-warm: #f0a77f;/);
  const phone = sceneCss().slice(sceneCss().indexOf('@media (max-width: 900px) {'));
  assert.doesNotMatch(phone, /\.scene-cost \.warning-box \{ display: none; \}/, 'the warning is not hidden on a phone');
  assert.match(phone, /\n    body\.scene \.scene-cost \.warning-box \{[^}]*position: fixed;/);
});

test('«Сцена» products: a glass window with «Что будем считать?», five in a row, two on a phone, closed by ×, the veil or Escape', () => {
  const win = html.slice(html.indexOf('<section class="step scene-products scene-glass">'), html.indexOf('</section>', html.indexOf('<section class="step scene-products scene-glass">')));
  assert.match(win, /<h2 class="scene-products-title">Что будем считать\?<\/h2>/);
  assert.match(win, /<button type="button" class="scene-products-close" id="sceneProductsClose" aria-label="Закрыть"/);
  assert.match(win, /<div class="product-grid" id="productGrid"/);
  assert.match(html, /<div class="scene-veil" id="sceneProductsVeil"><\/div>\s*<section class="step scene-products scene-glass">/);
  assert.match(sceneRule('body.scene .scene-products .product-grid'), /grid-template-columns: repeat\(5, minmax\(0, 1fr\)\)/);
  const phone = sceneCss().slice(sceneCss().indexOf('@media (max-width: 900px) {'));
  assert.match(phone, /\n    body\.scene \.scene-products \.product-grid \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(sceneRule('body.scene.scene-products-open .configurator:has(.configurator-columns.has-product) > .scene-veil'), /display: block/);
  assert.match(html, /sceneProductsClose\.addEventListener\('click', closeSceneProducts\);/);
  assert.match(html, /document\.getElementById\('sceneProductsVeil'\)\.addEventListener\('click', closeSceneProducts\);/);
  assert.match(html, /scene-products-open'\) && selectedProductKey\) closeSceneProducts\(\);/, 'Escape closes it once a product is chosen');
});

test('«Сцена» phone dock: the light stays whole, the views scroll when the screen is narrow', () => {
  const phone = sceneCss().slice(sceneCss().indexOf('@media (max-width: 900px) {'));
  assert.match(phone, /\n    body\.scene \.scene-dock \.viewer-controls \{[^}]*flex: 0 1 auto; min-width: 0; overflow-x: auto;/);
  assert.match(phone, /\n    body\.scene \.scene-dock \.viewer-room \{[^}]*flex: none;/);
  assert.match(phone, /\n    body\.scene \.scene-dock \.viewer-controls button \{[^}]*width: 36px; min-width: 36px; height: 36px;/);
});

test('«Сцена»: a hidden element stays hidden whatever the new look gives it (the lighting row on a panel showed and could not be ticked)', () => {
  assert.match(sceneRule('body.scene [hidden]'), /display: none !important/);
});

test('«Сцена»: number fields have no browser arrows (− and + do that)', () => {
  assert.match(sceneRule('body.scene input[type="number"]'), /appearance: textfield/);
  assert.match(sceneCss(), /body\.scene input\[type="number"\]::-webkit-inner-spin-button, body\.scene input\[type="number"\]::-webkit-outer-spin-button \{ -webkit-appearance: none; margin: 0; \}/);
});

test('«Сцена» dock: view icons as a cube with the seen face lit, names in a quick tooltip, no slow system title', () => {
  const dock = html.slice(html.indexOf('<div class="scene-dock scene-glass" id="sceneDock">'), html.indexOf('<!-- /.scene-dock -->'));
  ['top', 'front', 'side', 'iso'].forEach(v => assert.match(dock, new RegExp('<button type="button" data-view="' + v + '" aria-label="[^"]+"><svg class="scene-ico"[^>]*>[^]*?class="scene-face"'), v));
  assert.doesNotMatch(dock, /<button[^>]* title="/, 'the name comes from the tooltip');
  const tip = sceneRule('body.scene .scene-dock .scene-tb-label');
  assert.match(tip, /position: absolute/);
  assert.match(tip, /opacity: 0/);
  assert.match(sceneCss(), /body\.scene \.scene-dock button:hover \.scene-tb-label, body\.scene \.scene-dock button:focus-visible \.scene-tb-label \{ opacity: 1;/);
});

test('«Сцена»: the stone window (the site\'s) gets its own dark colours here, so its text reads', () => {
  const win = sceneRule('body.scene .stone-view');
  ['--surface: ', '--surface-sunk: ', '--ink: ', '--muted: ', '--ink-soft: ', '--line: ', '--line-strong: '].forEach(v => assert.match(win, new RegExp(v), v));
  assert.match(win, /--surface: #1/, 'a dark surface');
  assert.match(sceneRule('body.scene .stone-view .stone-view-step'), /background: rgba\(14, 17, 15/);
});

test('«Сцена» step change: the panel keeps its size, the old step leaves, the new one slides in from its side, the rail fills', () => {
  const fn = sceneFn('sceneStepSwap');
  assert.match(fn, /fromEl\.animate\(/);
  assert.match(fn, /toEl\.animate\(/);
  assert.match(fn, /stepViewportEl\.scrollTop = 0/);
  assert.match(fn, /reducedMotion\.matches/);
  assert.match(fn, /setTimeout\(finish, 700\)/, 'never stuck waiting for an animation');
  assert.match(sceneFn('applyStep'), /document\.body\.classList\.contains\('scene'\)\) \{\n\s*stepTransitionInFlight = true;\n\s*sceneStepSwap\(fromEl, activeSection, transitionDirection/);
  assert.match(sceneRule('.scene-rail-seg::after'), /transform: scaleX\(0\)/);
  assert.match(sceneRule('.scene-rail-item.is-active .scene-rail-seg::after'), /transform: scaleX\(1\)/);
  assert.match(fn, /out\.onfinish = \(\) => \{\n?\s*if \(ended\) return;/, 'a late fade-out does not start a slide after the change is over');
});

test('«Сцена»: windows and panels come in softly, not with a jump (products, the veil, «Из чего цена»)', () => {
  assert.match(sceneRule('body.scene.scene-products-open .configurator > .scene-products'), /animation: scene-window-in 240ms var\(--scene-ease\)/);
  assert.match(sceneCss(), /@keyframes scene-window-in \{ from \{ opacity: 0; transform: translateX\(-50%\) translateY\(10px\) scale\(0\.98\); \} \}/);
  assert.match(sceneRule('body.scene.scene-products-open .configurator:has(.configurator-columns.has-product) > .scene-veil'), /animation: scene-fade-in 200ms ease/);
  assert.match(sceneRule('.scene-cost-more:not([hidden])'), /animation: scene-rise-in 200ms var\(--scene-ease\)/);
  const calm = sceneCss().slice(sceneCss().indexOf('@media (prefers-reduced-motion: reduce) {\n    .scene-pill'));
  assert.match(calm.slice(0, 400), /\.scene-products, \.scene-veil, \.scene-cost-more \{ animation: none !important; \}/);
});

test('«Сцена» «Из чего цена»: each row is a name and its value under it, not values floating right into each other', () => {
  assert.match(sceneRule('body.scene .scene-cost .result-breakdown span'), /float: none; display: block;/);
  assert.match(sceneRule('body.scene .scene-cost .result-breakdown br'), /display: none/);
});

test('«Сцена» «Дополнительные позиции»: a card name stays whole («Интегрированная» broke with a hyphen)', () => {
  assert.match(sceneRule('body.scene #countertopExtras .pick-card .pc-title'), /font-size: 13\.5px; font-weight: 600; hyphens: manual; overflow-wrap: break-word;/);
});

test('«Сцена» dock: the cabinet colours show their colour (the dock button look had made them empty squares)', () => {
  const sw = sceneRule('body.scene .scene-dock .viewer-controls button.viewer-swatch, body.scene .scene-dock .viewer-controls button.viewer-swatch:hover, body.scene .scene-dock .viewer-controls button.viewer-swatch[aria-pressed="true"]');
  assert.match(sw, /background: var\(--swatch\);/);
  assert.match(sw, /border-radius: 50%;/);
  assert.match(sceneRule('body.scene .scene-dock .viewer-controls button.viewer-swatch[aria-pressed="true"]'), /0 0 0 3\.5px var\(--scene-accent\)/);
});

test('«Сцена» «Камень»: the row of kinds fades out at the panel edge, not cut by it', () => {
  assert.match(sceneRule('.scene-stone-kinds'), /mask-image: linear-gradient\(to right, transparent 0, #000 24px, #000 calc\(100% - 44px\), transparent\);/);
});

test('«Сцена» «Размеры»: the drawing fills its box instead of sitting small in the middle', () => {
  assert.match(sceneRule('body.scene #dimSvg'), /width: 100%; height: auto;/);
});

test('«Сцена» on an iPhone: the strips under the clock and round the address bar are dark like the page, not white', () => {
  assert.match(html, /<meta name="theme-color" content="#0c0f0d">/);
  assert.match(sceneRule('body.scene'), /background-color: #0c0f0d;/, 'Safari takes the strip colour from the body; a gradient alone leaves it white');
  assert.match(sceneRule('html:has(> body.scene)'), /background-color: #0c0f0d;/);
});

test('«Сцена» on a phone: the page never zooms and never moves sideways', () => {
  assert.match(sceneRule(':where(body.scene, body.scene *:not(.pfit-stage, .pfit-stage *))'), /touch-action: pan-x pan-y;/, 'no pinch or double-tap zoom anywhere; the 3D keeps its own none');
  assert.match(sceneRule('body.scene .step-viewport'), /overflow-x: hidden;/, 'the row of stone kinds is wider than the panel');
  assert.match(html, /\['gesturestart', 'gesturechange'\]\.forEach\(type => document\.addEventListener\(type, e => e\.preventDefault\(\), \{ passive: false \}\)\);/, 'iOS pinches whatever the viewport says');
});

test('«Сцена» price card: on a low screen with «Из чего цена» open the card scrolls, the price is not squeezed under the area line', () => {
  assert.match(sceneRule('body.scene .configurator-columns .scene-cost > *'), /flex-shrink: 0;/);
});

test('«Сцена» on an iPhone: a long touch on the 3D does not select the page like text; fields still do', () => {
  assert.match(sceneRule('body.scene'), /-webkit-user-select: none; user-select: none; -webkit-touch-callout: none;/);
  assert.match(sceneRule('body.scene input, body.scene textarea'), /-webkit-user-select: text; user-select: text;/);
});

test('«Сцена» phone sheet: the whole head drags it (handle, step count, strip), not only the thin handle; a tap on the strip still opens a step', () => {
  const drag = html.slice(html.indexOf('(function sceneSheetDrag() {'), html.indexOf("sceneSheetEl.addEventListener('transitionend'"));
  assert.match(drag, /\[grab, document\.getElementById\('sceneRail'\)\]\.forEach\(zone => \{/);
  assert.match(drag, /if \(!dragging && Math\.abs\(e\.clientY - startY\) < 6\) return;/, 'a drag starts only after a real pull');
  assert.match(drag, /justDragged/, 'the click after a drag does not open a step');
  assert.match(html, /\n    body\.scene \.scene-rail-wrap \{ touch-action: none; \}/);
});

test('«Сцена»: a new price fades in softly; the same price and the calm-motion setting do not move', () => {
  const fn = sceneFn('setPriceValue');
  assert.match(fn, /const changed = !priceOut\.classList\.contains\('placeholder'\) && priceOut\.textContent !== text;/);
  assert.match(fn, /if \(changed && !reducedMotion\.matches && priceOut\.animate\) priceOut\.animate\(/);
});

test('the price is for the whole slab, and the company\'s offcuts cost less (2026-12-24, the owner): on the Result under a price, and in «Из чего цена»', () => {
  assert.match(html, /id="resultSlabNote" hidden>\s*<p class="result-slab-title">Расчёт ведётся за <span data-slab-words>целый слэб<\/span><\/p>\s*<p>Вы можете приехать к нам на производство и выбрать камень из коммерческих остатков: это существенно снизит стоимость изделия\.<\/p>/);
  assert.match(html, /id="infoBlock">Расчёт ведётся за <span data-slab-words>целый слэб<\/span>: [^<]*коммерческих остатков/);
  assert.match(html, /getElementById\('resultSlabNote'\)\.hidden = !priced;/, 'nothing about a price where there is none');
});
