// tests/fireplace-product.test.js
//
// «Камины» as a registered product: its PRODUCTS entry, steps, catalog rows
// and (null) rates, how ConstructorState reads it, and -- the point of this
// stage -- what the price is with no company rate: the stone is priced, the
// work and the total are left to the manager, never a free «0 ₽» work.
// Offered in the configurator: its card, the type step and its own size
// fields with the shelf and the podium as options (2026-12-07 reference rework).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createFakeDoc } = require('./helpers/fake-dom.js');
const FireplaceModel = require('../fireplace-model.js');
const ProductTypes = require('../product-types.js');
const StepEngine = require('../step-engine.js');
const RateCatalog = require('../rate-catalog.js');
const ConstructorState = require('../constructor-state.js');
const Pricing = require('../pricing.js');
const GeometryModel = require('../visualizer/geometry-model.js');

const { PRODUCTS, hasAdditionalWork } = ProductTypes;
const { PARAM_FIELDS, OPTION_FIELDS } = FireplaceModel;
const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, (msg || '') + ': ' + a + ' vs ' + b);

const portal = FireplaceModel.getTypeByKey('portal');
const cladding = FireplaceModel.getTypeByKey('cladding');
const PORTAL = { width: 1500, height: 1200, depth: 450, openingWidth: 700, openingHeight: 550, openingBottom: 150, shelfProjection: 60 };
const SHELF = { shelf: true };

// Everything another product might have left on the page: generic sizes, a
// quantity, a shape, extras, cuts, edges and every option ticked.
const LEFTOVERS = {
  width: { value: '650' }, length: { value: '2400' }, subcategoryQty: { value: '7' },
  productShape: { value: 'lshape' }, 'wing-width': { value: '600' }, 'wing-length': { value: '1200' },
  'extra-bortik': { value: '3000' }, 'extra-fartuk-width': { value: '600' }, 'extra-fartuk-length': { value: '2400' },
  'cut-sink-overlay': { value: '1' }, 'cut-cooktop': { value: '1' }, 'hole-mixer': { value: '2' },
  'edge-type': { value: 'straight' },
  'opt-complex': { checked: true }, 'opt-polish': { checked: true }, 'opt-install': { checked: true },
};

// The page's fields of a fireplace: the kind, its option boxes (the kind's
// defaults unless given) and the sizes in mm.
function fireplaceFields(type, options, sizesMm) {
  const o = Object.assign({}, type.defaults, options || {});
  const v = { productSubcategory: { value: type.id } };
  Object.entries(OPTION_FIELDS).forEach(([k, id]) => { v[id] = { checked: !!o[k] }; });
  Object.entries(sizesMm).forEach(([k, mm]) => { v[PARAM_FIELDS[k]] = { value: String(mm) }; });
  return v;
}

function stateFor(key, values) {
  const doc = createFakeDoc(values);
  return ConstructorState.readConstructorState({ doc, selectedProductKey: key, product: PRODUCTS[key], stone: null, hasAdditionalWork });
}

// None of the shared option boxes ticked.
const NO_OPTIONS = { 'opt-complex': { checked: false }, 'opt-polish': { checked: false }, 'opt-install': { checked: false } };
const portalState = extra => stateFor('kaminy', Object.assign({}, LEFTOVERS, fireplaceFields(portal, SHELF, PORTAL), extra || {}));

function inputsFor(state) {
  return ConstructorState.buildPricingInputs(state, { catalog: RateCatalog });
}

const SLABS = Array.from({ length: 12 }, (_, i) => ({ article: 'S' + i, width_cm: 200, length_cm: 320, price_total_rub: 60000 + i }));
const STONE = { id: 'test-stone', slabs: SLABS };
const NULL_RATES = { fabricationRatePerM2: null, installationRatePerM2: null, polishRatePerM2: null };

function priceOf(state) {
  const { rates, extraLineItems, job, groupRates } = inputsFor(state);
  return Pricing.calculatePrice({
    stone: STONE, widthM: state.dimensions.widthM, lengthM: state.dimensions.lengthM,
    productType: state.product.type, rates, extraLineItems, job, groupRates,
    installEnabled: state.options.installEnabled, polishEnabled: state.options.polishEnabled, complexEnabled: state.options.complexEnabled,
    marginCm: ProductTypes.SAW_MARGIN_CM, usageLimit: ProductTypes.SLAB_USAGE_LIMIT,
  });
}

// ---- PRODUCTS --------------------------------------------------------------------

test('PRODUCTS.kaminy: «Камины», cut as pieces, its own camera angle', () => {
  const k = PRODUCTS.kaminy;
  assert.ok(k);
  assert.equal(k.label, 'Камины');
  assert.equal(k.type, 'A');
  assert.equal(k.cameraPreset, 'front');
  assert.notEqual(k.allowSeam, false);
});

test('«Камины» are two kinds: портал and облицовка короба; the shelf and the podium are options', () => {
  assert.deepEqual(FireplaceModel.FIREPLACE_TYPES.map(t => [t.id, t.key, t.title]), [
    ['FIREPLACE-01', 'portal', 'Каминный портал'],
    ['FIREPLACE-02', 'cladding', 'Облицовка каминного короба'],
  ]);
  assert.deepEqual(FireplaceModel.OPTIONS.map(o => o.label), ['Каминная полка', 'Подиум']);
  // The catalog keeps FIREPLACE-03: the podium's own rate, no card of its own.
  assert.deepEqual(RateCatalog.getSubcategoriesForProduct(PRODUCTS.kaminy.label).map(r => r.id), ['FIREPLACE-01', 'FIREPLACE-02', 'FIREPLACE-03']);
  assert.equal(FireplaceModel.PODIUM_RATE_ID, 'FIREPLACE-03');
});

test('«Камины» get none of another product\'s capabilities: no edge, countertop extras or shape -- but the shared options', () => {
  const k = PRODUCTS.kaminy;
  ['supportsEdgeWork', 'supportsCountertopExtras', 'supportsShapeSelection'].forEach(f => assert.ok(!k[f], f));
  assert.equal(k.additionalWorks, undefined);
  ['sinkCutout', 'cooktopCutout', 'holes', 'curb', 'backsplash', 'wallPanel', 'island', 'barCounter']
    .forEach(c => assert.equal(hasAdditionalWork(k, c), false, c));
  // The options every product has (stage 7.3): no product opts out of them.
  Object.entries(PRODUCTS).forEach(([key, p]) => assert.notEqual(p.supportsOptions, false, key));
});

test('no quantity for a fireplace: always one piece, no field for it', () => {
  FireplaceModel.FIREPLACE_TYPES.forEach(t => assert.equal(t.quantity, undefined, t.key));
  assert.ok(!Object.values(PARAM_FIELDS).some(id => /quantity|qty/i.test(id)));
  assert.equal(portalState().subcategory.qty, 0, 'the generic «Количество, шт.» never reaches it');
});

// ---- the configurator page (stage 7.1) -------------------------------------------

const html = fs.readFileSync(path.join(__dirname, '..', 'sayanmramor-calculator.html'), 'utf8');
const UrlBootstrap = require('../url-bootstrap.js');
const htmlBetween = (from, to) => {
  const start = html.indexOf(from);
  assert.ok(start >= 0, from);
  return html.slice(start, html.indexOf(to, start));
};

test('«Камины» are offered: the tenth product card, no showroom link', () => {
  assert.ok(!PRODUCTS.kaminy.configuratorHidden);
  assert.equal(PRODUCTS.kaminy.showroom, false);
  Object.entries(PRODUCTS).filter(([key]) => key !== 'kaminy').forEach(([key, p]) => assert.notEqual(p.showroom, false, key + ' is in the showroom'));
  // The page builds one card per offered product, with the same generator.
  assert.match(html, /Object\.entries\(PRODUCTS\)\.filter\(\(\[, val\]\) => !val\.configuratorHidden\)\.forEach/);
  const offered = Object.entries(PRODUCTS).filter(([, p]) => !p.configuratorHidden);
  assert.equal(offered.length, 10);
  assert.deepEqual(offered[offered.length - 1], ['kaminy', PRODUCTS.kaminy]);
  assert.equal(offered.filter(([, p]) => p.label === 'Камины').length, 1);
  // Its card picture is drawn with the others' (product-icons.js), in the same system.
  assert.ok(require('../product-icons.js').keys.includes('kaminy'));
});

test('?product=kaminy selects the fireplace through its card', () => {
  assert.equal(UrlBootstrap.resolveInitialProductKey('kaminy', PRODUCTS), 'kaminy');
  // The bootstrap picks a product by its card's radio -- the fireplace has one.
  assert.match(html, /productGrid\.querySelector\('input\[value="' \+ initialProductKey \+ '"\]'\)/);
  // fireplace-model.js is loaded before the modules that read it and the page script.
  const at = src => html.replace(/\?v=[0-9a-f]{8}"/g, '"').indexOf('<script src="' + src + '"></script>');
  assert.ok(at('fireplace-model.js') > 0);
  ['constructor-state.js', 'visualizer/geometry-model.js', 'product-parts.js'].forEach(src => assert.ok(at('fireplace-model.js') < at(src), src));
  // Everything the synchronous bootstrap reaches is declared before it (TDZ).
  const bootstrap = html.indexOf('const initialProductKey');
  ['const FIREPLACE_TYPE_ICONS', 'const fireplaceSizesByType', 'const fireplaceTicksByType', 'const fireplaceFieldsOwner', 'const TYPE_CARDS', 'const TYPE_STEP_TITLES']
    .forEach(decl => assert.ok(html.indexOf(decl) >= 0 && html.indexOf(decl) < bootstrap, decl));
});

test('the type step: «Тип камина», one card per fireplace type, into #productSubcategory', () => {
  assert.match(htmlBetween('const TYPE_STEP_TITLES = {', '};'), /kaminy: 'Тип камина'/);
  assert.match(html, /kaminy: FireplaceModel\.FIREPLACE_TYPES\.map\(t => \(\{ ids: \[t\.id\], title: t\.title, desc: t\.desc, icon: typeIcon\(FIREPLACE_TYPE_ICONS\[t\.id\] \|\| ''\) \}\)\)/);
  assert.deepEqual(FireplaceModel.FIREPLACE_TYPES.map(t => t.title), ['Каминный портал', 'Облицовка каминного короба']);
  const icons = htmlBetween('const FIREPLACE_TYPE_ICONS = {', '};');
  FireplaceModel.FIREPLACE_TYPES.forEach(t => assert.match(icons, new RegExp("'" + t.id + "':"), t.id));
  // Each card's catalog row is what the state keeps -- no parallel «fireplaceType».
  assert.doesNotMatch(html, /fireplaceType\b/);
  FireplaceModel.FIREPLACE_TYPES.forEach(t => {
    const state = stateFor('kaminy', { productSubcategory: { value: t.id } });
    assert.equal(state.product.key, 'kaminy');
    assert.equal(state.subcategory.id, t.id);
    assert.equal(state.productConfig.kaminy.typeId, t.id);
    assert.equal(state.productConfig.kaminy.type, t.key);
  });
});

test('no form cards any more: the shelf and the podium are boxes on the size step, each kind with its own defaults', () => {
  const typeStep = htmlBetween('data-step-id="type"', '</section>');
  assert.doesNotMatch(typeStep, /fireplaceFormField|fireplace-form/);
  assert.doesNotMatch(html, /renderFireplaceForms|FIREPLACE_FORM_ICONS|'FIREPLACE-03':/);
  const block = htmlBetween('<div class="dim-fields" id="fireplaceFields" hidden>', '<div class="dim-note" id="fireplaceAreaNote"');
  assert.match(block, /<label class="checkbox-row fireplace-option" data-fireplace-option="shelf"><input type="checkbox" id="fireplace-shelf"> Каминная полка<\/label>/);
  assert.match(block, /<label class="checkbox-row fireplace-option" data-fireplace-option="podium"><input type="checkbox" id="fireplace-podium"> Подиум<\/label>/);
  // Each box stands right before its own sizes.
  assert.ok(block.indexOf('id="fireplace-shelf"') < block.indexOf('id="fireplace-shelf-projection"'));
  assert.ok(block.indexOf('id="fireplace-podium"') < block.indexOf('id="fireplace-podium-width"'));
  // A kind seen for the first time starts with its own options; a box shows its sizes.
  assert.match(fireplaceUi(), /const options = fireplaceTicksByType\[type\.id\] \|\| type\.defaults;/);
  assert.match(html, /Object\.values\(FireplaceModel\.OPTION_FIELDS\)\.forEach\(id => \{\s*document\.getElementById\(id\)\.addEventListener\('change', \(\) => \{\s*syncFireplaceFields\(\);\s*updateDimDiagram\(\);\s*calculate\(\);/);
  // The state reads the boxes.
  assert.deepEqual(stateFor('kaminy', fireplaceFields(portal, { shelf: false, podium: true }, {})).productConfig.kaminy.options, { shelf: false, podium: true });
  assert.deepEqual(stateFor('kaminy', fireplaceFields(cladding, null, {})).productConfig.kaminy.options, { shelf: false, podium: false });
});

test('no quantity and no countertop extras on a fireplace\'s steps', () => {
  // The generic «Количество, шт.» shows only for a piece row -- a fireplace's rows are м².
  assert.match(html, /subcategoryQtyInput\.style\.display = row && row\.unit === 'шт\.'/);
  RateCatalog.getSubcategoriesForProduct(PRODUCTS.kaminy.label).forEach(r => assert.notEqual(r.unit, 'шт.', r.id));
  // No shape (island, bar counter), edge or extras (sink, cooktop, curb,
  // backsplash, bookmatch) step.
  const steps = StepEngine.PRODUCT_STEPS.kaminy;
  ['shape', 'edge', 'additionalWorks', 'riser'].forEach(s => assert.ok(!steps.includes(s), s));
  const state = stateFor('kaminy', Object.assign({}, LEFTOVERS, { productSubcategory: { value: portal.id } }));
  assert.equal(state.subcategory.qty, 0);
});

// ---- the size step (stage 7.2) ------------------------------------------------------

const SceneLayout = require('../visualizer/scene-layout.js');
const ProductParts = require('../product-parts.js');
const ResultModel = require('../result-model.js');
const LeadPayload = require('../lead-payload.js');

const CLADDING = { width: 1600, height: 2600, depth: 500, openingWidth: 700, openingHeight: 550, openingBottom: 500 };
const PODIUM = { podiumWidth: 1900, podiumProjection: 400, podiumHeight: 100 };
const VARIANTS = [
  { name: 'портал с полкой', type: portal, options: { shelf: true }, sizes: Object.assign({}, PORTAL), area: 3.3212, podiumArea: 0 },
  { name: 'портал без полки', type: portal, options: { shelf: false }, sizes: Object.assign({}, PORTAL), area: 3.17, podiumArea: 0 },
  { name: 'облицовка короба', type: cladding, options: {}, sizes: CLADDING, area: 7.175, podiumArea: 0 },
  { name: 'портал с полкой и подиумом', type: portal, options: { shelf: true, podium: true }, sizes: Object.assign({}, PORTAL, PODIUM), area: 3.3212, podiumArea: 1.975 },
];
const variantState = (v, overridesMm, extra) =>
  stateFor('kaminy', Object.assign({}, fireplaceFields(v.type, v.options, Object.assign({}, v.sizes, overridesMm || {})), extra || {}));
// The page script's fireplace block: from the type lookup to the facade's size step.
const fireplaceUi = () => htmlBetween('function currentFireplaceType()', '  // The size step for a facade:');

test('the size fields: one «мм» number field per model size, named by the model, in measuring order', () => {
  const block = htmlBetween('<div class="dim-fields" id="fireplaceFields" hidden>', '<div class="dim-note" id="fireplaceAreaNote"');
  const order = [...block.matchAll(/data-fireplace-param="([a-zA-Z]+)"/g)].map(m => m[1]);
  assert.deepEqual(order, FireplaceModel.ALL_PARAMS.map(p => p.key));
  Object.entries(PARAM_FIELDS).forEach(([key, id]) => {
    const row = block.match(new RegExp('<div class="field-unit" data-fireplace-param="' + key + '">[^\\n]*'));
    assert.ok(row, key);
    assert.match(row[0], new RegExp('<input type="number" id="' + id + '" min="' + (key === 'openingBottom' ? 0 : 1) + '" step="1" inputmode="numeric">'), key);
    assert.match(row[0], /<span class="unit">мм<\/span>/, key);
    assert.match(row[0], /<span class="unit-label"><\/span>/, key);
  });
  assert.match(fireplaceUi(), /row\.querySelector\('\.unit-label'\)\.textContent = param\.label;/);
  assert.match(fireplaceUi(), /row\.querySelector\('input'\)\.placeholder = String\(type\.placeholders\[param\.key\]\);/);
  assert.match(fireplaceUi(), /row\.hidden = !active\.has\(param\.key\);/);
  assert.deepEqual(FireplaceModel.BASE_PARAMS.map(p => p.label), ['Ширина', 'Высота', 'Глубина', 'Ширина проёма', 'Высота проёма', 'От низа до проёма']);
  // The generic «Длина / Ширина» give way to these.
  assert.match(fireplaceUi(), /if \(fireplace\) document\.getElementById\('dimGenericFields'\)\.hidden = true;/);
});

test('the size diagram: a fireplace draws its own front and side view, from the entered sizes or their names', () => {
  assert.match(html, /<g id="dimFireplaceG" style="display:none"><\/g>/);
  const update = htmlBetween('function updateDimDiagram()', '\n  }\n');
  assert.match(update, /const fireplaceKind = currentFireplaceType\(\);[^]*drawFireplaceDiagram\(fireplaceKind\);\s*return;/);
  const draw = htmlBetween('function drawFireplaceDiagram(type)', '\n  }\n');
  ['width', 'height', 'depth', 'openingWidth', 'openingHeight', 'openingBottom', 'shelfProjection', 'podiumWidth', 'podiumProjection', 'podiumHeight']
    .forEach(key => assert.match(draw, new RegExp("label\\('" + key + "'\\)"), key));
  // Until a size is entered its name stands for the number (as a facade's).
  assert.match(draw, /FireplaceModel\.ALL_PARAMS\.find\(p => p\.key === key\)\.label/);
  assert.match(draw, /if \(options\.shelf\)/);
  assert.match(draw, /if \(options\.podium\)/);
  // The diagram is no longer hidden for a fireplace.
  assert.doesNotMatch(html, /getElementById\('dimDiagram'\)\.style\.display = fireplace/);
  // Every size input redraws it.
  assert.match(html, /Object\.values\(FireplaceModel\.PARAM_FIELDS\)\.forEach\(id => \{\s*document\.getElementById\(id\)\.addEventListener\('input', \(\) => \{\s*dimsTouched = true;\s*updateFireplaceAreaNote\(\);\s*updateDimDiagram\(\);/);
});

test('millimetres in the fields -> metres in state.productConfig.kaminy, only the sizes of the kind and its ticked options', () => {
  const everything = {};
  Object.values(PARAM_FIELDS).forEach(id => { everything[id] = { value: '777' }; });
  VARIANTS.forEach(v => {
    const cfg = variantState(v, null, Object.assign({}, everything, fireplaceFields(v.type, v.options, v.sizes))).productConfig.kaminy;
    const active = FireplaceModel.activeParams(v.type, cfg.options);
    assert.deepEqual(Object.keys(cfg.params), active.map(p => p.key), v.name);
    active.forEach(p => close(cfg.params[p.key], v.sizes[p.key] / 1000, v.name + ' ' + p.key));
    assert.equal(cfg.complete, true, v.name);
    close(cfg.areaM2, v.area, v.name);
    close(cfg.podiumAreaM2, v.podiumArea, v.name + ' podium');
  });
  // A shelf left in its field is no part of a fireplace without one.
  const bare = variantState(VARIANTS[1], { shelfProjection: 60 }).productConfig.kaminy;
  assert.equal('shelfProjection' in bare.params, false);
});

test('the page keeps each kind\'s own sizes and options', () => {
  const ui = fireplaceUi();
  assert.match(ui, /if \(fireplaceFieldsOwner\.typeId !== type\.id\) \{/);
  assert.match(ui, /fireplaceSizesByType\[fireplaceFieldsOwner\.typeId\] = saved;/);
  assert.match(ui, /fireplaceTicksByType\[fireplaceFieldsOwner\.typeId\] = FireplaceModel\.readOptions\(document\);/);
  assert.match(ui, /const own = fireplaceSizesByType\[type\.id\] \|\| \{\};/);
  // Back/Next never clear a field: nothing in the step navigation touches them.
  assert.doesNotMatch(htmlBetween('stepBackBtn.addEventListener', 'function renderSubcategoryOptions'), /fireplace/i);
  // Unticking the shelf keeps its value for when it comes back.
  const fields = fireplaceFields(portal, { shelf: false }, PORTAL);
  const doc = createFakeDoc(fields);
  assert.equal(FireplaceModel.readFireplaceConfig(doc, portal.id).complete, true);
  fields[OPTION_FIELDS.shelf].checked = true;
  close(FireplaceModel.readFireplaceConfig(doc, portal.id).params.shelfProjection, 0.06);
});

test('incomplete or wrong sizes: missing, not a number, zero, negative -- from the model, never judged in the page', () => {
  const cfgOf = (v, overrides) => variantState(v, null, overrides).productConfig.kaminy;
  const openingWidth = { [PARAM_FIELDS.openingWidth]: { value: '' } };
  assert.deepEqual(cfgOf(VARIANTS[0], openingWidth).missing, ['openingWidth']);
  assert.deepEqual(cfgOf(VARIANTS[0], { [PARAM_FIELDS.openingWidth]: { value: 'abc' } }).missing, ['openingWidth'], 'not a number = not entered');
  assert.deepEqual(cfgOf(VARIANTS[0], { [PARAM_FIELDS.openingWidth]: { value: '0' } }).violations.map(x => x.rule), ['positive']);
  assert.deepEqual(cfgOf(VARIANTS[0], { [PARAM_FIELDS.openingWidth]: { value: '-900' } }).violations.map(x => x.rule), ['positive']);
  // «От низа до проёма» may be 0 -- not below.
  assert.equal(cfgOf(VARIANTS[2], { [PARAM_FIELDS.openingBottom]: { value: '0' } }).complete, true);
  assert.deepEqual(cfgOf(VARIANTS[2], { [PARAM_FIELDS.openingBottom]: { value: '-1' } }).violations.map(x => x.rule), ['nonNegative']);
  const job = ProductParts.buildJob(variantState(VARIANTS[0], null, openingWidth));
  assert.deepEqual([job.pieces.length, job.missing], [0, ['fireplace:openingWidth']]);
  // The page shows the model's own words: the missing sizes by name, then every broken rule.
  const ui = fireplaceUi();
  assert.match(ui, /FireplaceModel\.readFireplaceConfig\(document, type\.id\)/);
  assert.match(ui, /cfg\.violations\.map\(v => v\.message\)/);
  assert.match(ui, /cfg\.missing\.map\(k => '«' \+ active\.find\(p => p\.key === k\)\.label \+ '»'\)/);
  assert.doesNotMatch(ui, /0\.03|PLATE_THICKNESS|holds\(/);
  assert.match(html, /if \(selectedProductKey === 'kaminy'\) dimError\.textContent = fireplaceError;/);
});

test('the model\'s constraints reach the page: opening, stone beside and above it, depth, podium', () => {
  const rulesOf = (v, overrides) => variantState(v, overrides).productConfig.kaminy.violations.map(x => x.rule);
  assert.deepEqual(rulesOf(VARIANTS[0], { openingWidth: 1500 }), ['openingWidth']);
  assert.deepEqual(rulesOf(VARIANTS[0], { openingWidth: 1450 }), ['pierWidth']);
  assert.deepEqual(rulesOf(VARIANTS[0], { openingHeight: 1020 }), ['lintelHeight']);
  assert.deepEqual(rulesOf(VARIANTS[0], { depth: 250 }), ['depth']);
  assert.deepEqual(rulesOf(VARIANTS[0], { shelfProjection: 0 }), ['positive']);
  assert.deepEqual(rulesOf(VARIANTS[3], { podiumWidth: 1400 }), ['podiumWidth']);
  assert.deepEqual(rulesOf(VARIANTS[3], { podiumHeight: 30 }), ['podiumHeight']);
  assert.equal(variantState(VARIANTS[0], { depth: 250 }).productConfig.kaminy.violations[0].message,
    'Глубина меньше 300 мм: в камин не поместится топка.');
});

test('«Далее» on the size step: only a complete, valid fireplace goes on -- to «Опции» (the stone comes before the sizes since 2026-11-15)', () => {
  assert.match(htmlBetween('function isCurrentStepDataValid(stepId)', '\n  }\n'), /if \(selectedProductKey === 'kaminy'\) return fireplaceSizesComplete\(\);/);
  assert.match(htmlBetween('function fireplaceSizesComplete()', '\n  }\n'), /FireplaceModel\.readFireplaceConfig\(document, type\.id\)\.complete/);
  assert.equal(StepEngine.nextStep('kaminy', 'dimensions'), 'options');
  assert.equal(StepEngine.canAdvance('kaminy', 'dimensions', false), false);
  assert.equal(StepEngine.canAdvance('kaminy', 'dimensions', true), true);
  VARIANTS.forEach(v => assert.equal(variantState(v).productConfig.kaminy.complete, true, v.name));
  assert.equal(variantState(VARIANTS[0], { openingWidth: 1450 }).productConfig.kaminy.complete, false);
});

test('the 3D gets the entered sizes: state -> buildGeometryModel -> buildSceneLayout', () => {
  const T = FireplaceModel.PLATE_THICKNESS_M;
  const EXPECTED = {
    'портал с полкой': { widthM: 1.5 + 0.12, heightM: 1.2 + T, depthM: 0.45 + 0.06 },
    'портал без полки': { widthM: 1.5, heightM: 1.2, depthM: 0.45 },
    'облицовка короба': { widthM: 1.6, heightM: 2.6, depthM: 0.5 },
    'портал с полкой и подиумом': { widthM: 1.9, heightM: 0.1 + 1.2 + T, depthM: 0.85 },
  };
  VARIANTS.forEach(v => {
    const model = GeometryModel.buildGeometryModel(variantState(v));
    const plan = model.fireplace.plan;
    assert.equal(plan.ok, true, v.name);
    Object.entries(EXPECTED[v.name]).forEach(([k, m]) => close(plan.extent[k], m, v.name + ' ' + k));
    close(plan.areaM2, v.area, v.name);
    close(plan.podiumAreaM2, v.podiumArea, v.name);
    assert.equal(model.cameraPreset, 'front', v.name);
    const parts = SceneLayout.buildSceneLayout(model).parts;
    parts.filter(p => p.role === 'stone').forEach(p => close(Math.min(...p.size), T, v.name + ' ' + p.name));
    assert.equal(parts.filter(p => p.role === 'stone').length, plan.plates.length, v.name);
    parts.filter(p => p.role !== 'stone').forEach(p => assert.ok(p.visualOnly || p.role === 'context', v.name + ' ' + p.name));
    assert.ok(!parts.some(p => /countertop|sink|cooktop|backsplash|island|edge/i.test(p.name || '')), v.name);
  });
  const wider = GeometryModel.buildGeometryModel(variantState(VARIANTS[1], { width: 1700 })).fireplace.plan.extent;
  close(wider.widthM, 1.7);
});

test('the area, the pieces and the price of each variant: the fireplace at its kind\'s rate, the podium at FIREPLACE-03', () => {
  VARIANTS.forEach(v => {
    const state = variantState(v);
    const job = ProductParts.buildJob(state);
    close(job.pieces.reduce((s, p) => s + p.areaM2 * p.count, 0), v.area + v.podiumArea, v.name + ' pieces');
    const r = priceOf(state);
    assert.equal(r.ok, true, v.name);
    close(r.material.productAreaM2, v.area + v.podiumArea, v.name + ' priced area');
    assert.ok(r.subtotal > 0, v.name);
    close(r.fabrication, RateCatalog.getProductRates(v.type.id).fabricationRatePerM2 * v.area +
      RateCatalog.getProductRates('FIREPLACE-03').fabricationRatePerM2 * v.podiumArea, v.name + ' fabrication');
    assert.deepEqual(r.unpriced, [], v.name);
    close(r.total, r.subtotal + r.work, v.name + ' total');
  });
  const branch = htmlBetween('if (result.total === null) {', '\n    }\n');
  assert.match(branch, /'Камень: ≈ ' \+ formatRub\(result\.subtotal\) \+ '\. ' \+ result\.workNote/);
  assert.match(branch, /outcome: \{ kind: 'manual', reason: 'unpriced_work', message: warningOut\.textContent \}/);
  assert.match(html, /setPriceValue\(result\.total === null \? 'Нужно уточнить у менеджера' : '≈ ' \+ formatRub\(result\.total\) \+ '\*'\);/);
});

test('the Result and the request carry the fireplace with its options -- never a «0 × 0 мм» size', () => {
  const state = variantState(VARIANTS[3]);
  const configuration = ResultModel.buildConfiguration({ state, productLabel: PRODUCTS.kaminy.label, subcategory: { id: portal.id, label: portal.title, unit: 'м²' }, edgeTitles: {} });
  assert.equal(configuration.dimensions, null);
  assert.deepEqual(configuration.fireplace, FireplaceModel.describeFireplace(state.productConfig.kaminy));
  const view = ResultModel.buildResultView(configuration);
  assert.deepEqual(view.specs.map(s => s.key), ['type', 'fireplace.options', 'fireplace.width', 'fireplace.height', 'fireplace.depth',
    'fireplace.openingWidth', 'fireplace.openingHeight', 'fireplace.openingBottom', 'fireplace.shelfProjection',
    'fireplace.podiumWidth', 'fireplace.podiumProjection', 'fireplace.podiumHeight', 'fireplace.area', 'fireplace.podiumArea']);
  assert.equal(view.specs.find(s => s.key === 'fireplace.options').value, 'Каминная полка, Подиум');
  assert.equal(view.specs.find(s => s.key === 'fireplace.area').value, '3,32 м²');
  assert.equal(view.specs.find(s => s.key === 'fireplace.podiumArea').value, '1,98 м²');
  assert.equal(view.note, 'Стоимость указана за каменный портал с подиумом.');
  // Without options: no options row, no podium row.
  const plain = ResultModel.buildResultView(ResultModel.buildConfiguration({ state: variantState(VARIANTS[2]), productLabel: PRODUCTS.kaminy.label, subcategory: null, edgeTitles: {} }));
  assert.ok(!plain.specs.some(s => s.key === 'fireplace.options' || s.key === 'fireplace.podiumArea'));
  const lead = LeadPayload.buildLeadPayload({ configuration, pricing: ResultModel.summarizePricing({ kind: 'manual', reason: 'unpriced_work', message: 'x' }, null), contact: { name: 'Имя', phone: '+7', comment: '' }, createdAt: null });
  assert.equal(lead.configuration.fireplace.typeId, portal.id);
  assert.deepEqual(lead.configuration.fireplace.options, { shelf: true, podium: true });
  assert.equal(lead.configuration.dimensions, null);
});

test('an old passport link in today\'s terms: a «Подиум камина» is a portal on a podium, the form is the shelf', () => {
  const fn = htmlBetween('function passportFireplaceFields(fields)', '\n  }\n');
  assert.match(htmlBetween('function restorePassportChoices(fields)', '\n    if (fields.productSubcategory'), /if \(selectedProductKey === 'kaminy'\) fields = passportFireplaceFields\(fields\);/);
  // Run the page's own function on old and new links.
  const passportFireplaceFields = new Function('FireplaceModel', fn + '\n  }\n  return passportFireplaceFields;')(FireplaceModel);
  assert.deepEqual(passportFireplaceFields({ productSubcategory: 'FIREPLACE-03', 'fireplace-height': '150', 'fireplace-length': '1800', 'fireplace-depth': '450' }),
    { productSubcategory: 'FIREPLACE-01', 'fireplace-podium-width': '1800', 'fireplace-podium-height': '150', 'fireplace-shelf': '0', 'fireplace-podium': '1' });
  assert.deepEqual(passportFireplaceFields({ productSubcategory: 'FIREPLACE-01', 'fireplace-form': 'with-shelf' }),
    { productSubcategory: 'FIREPLACE-01', 'fireplace-shelf': '1', 'fireplace-podium': '0' });
  // A new link names a ticked box; one it does not name was off.
  assert.deepEqual(passportFireplaceFields({ productSubcategory: 'FIREPLACE-02', 'fireplace-podium': '1', 'fireplace-width': '1600' }),
    { productSubcategory: 'FIREPLACE-02', 'fireplace-podium': '1', 'fireplace-width': '1600', 'fireplace-shelf': '0' });
});

test('the other 9 products: no fireplace in their configuration, their sizes as before', () => {
  Object.keys(PRODUCTS).filter(k => k !== 'kaminy').forEach(key => {
    const state = stateFor(key, Object.assign({ width: { value: '600' }, length: { value: '2400' } }, fireplaceFields(portal, SHELF, PORTAL)));
    assert.equal(state.productConfig.kaminy, null, key);
    const configuration = ResultModel.buildConfiguration({ state, productLabel: PRODUCTS[key].label, subcategory: null, edgeTitles: {} });
    assert.equal(configuration.fireplace, null, key);
    if (key !== 'fasad') assert.equal(configuration.dimensions.lengthMm, 2400, key);
  });
  // A kitchen countertop 2400 × 600 is priced as before.
  const kitchen = priceOf(stateFor('stoleshnitsa_kuhnya', { width: { value: '600' }, length: { value: '2400' } }));
  assert.equal(kitchen.ok, true);
  close(kitchen.fabrication, RateCatalog.getProductRates('KITCHEN-11').fabricationRatePerM2 * 0.6 * 2.4);
  assert.equal(kitchen.total, kitchen.subtotal + kitchen.work);
});

// ---- steps --------------------------------------------------------------------------

test('PRODUCT_STEPS.kaminy: type, stone, sizes, the shared options, result', () => {
  assert.deepEqual(StepEngine.PRODUCT_STEPS.kaminy, ['type', 'material', 'dimensions', 'options', 'review']);
  assert.equal(StepEngine.nextStep('kaminy', 'material'), 'dimensions');
  assert.equal(StepEngine.nextStep('kaminy', 'options'), 'review');
  assert.equal(StepEngine.previousStep('kaminy', 'review'), 'options');
  assert.equal(StepEngine.previousStep('kaminy', 'options'), 'dimensions');
  assert.equal(StepEngine.firstStep('kaminy'), 'type');
  assert.equal(StepEngine.lastStep('kaminy'), 'review');
});

// ---- the catalog ----------------------------------------------------------------

test('a fireplace is priced at the row of its own type in the catalog -- never at another product rate', () => {
  [[portal, PORTAL], [cladding, CLADDING]].forEach(([type, sizes]) => {
    const { rates } = inputsFor(stateFor('kaminy', fireplaceFields(type, null, sizes)));
    const row = RateCatalog.getProductRates(type.id);
    // No stone chosen: the coefficient is x1.
    assert.deepEqual([rates.fabricationRatePerM2, rates.installationRatePerM2, rates.polishRatePerM2],
      [row.fabricationRatePerM2, row.installationRatePerM2, row.polishRatePerM2], type.id);
  });
});

test('the catalog: FIREPLACE-01/02 by m² of stone, FIREPLACE-03 the podium\'s, with the company rates (table v2)', () => {
  const rows = RateCatalog.PRODUCT_SUBCATEGORIES.filter(r => r.categoryLabel === 'Камины');
  assert.deepEqual(rows.map(r => [r.id, r.shape, r.unit, r.fabricationRatePerM2, r.installationRatePerM2, r.polishRatePerM2]), [
    ['FIREPLACE-01', 'Портал', 'м²', 40000, 60000, 30000],
    ['FIREPLACE-02', 'Облицовка короба', 'м²', 40000, 60000, 30000],
    ['FIREPLACE-03', 'Подиум', 'м²', 25000, 30000, 20000],
  ]);
  // The catalog ids are the model's type ids; FIREPLACE-03 (an old link) opens a portal.
  rows.forEach(r => assert.ok(FireplaceModel.getType(r.id), r.id));
  assert.equal(FireplaceModel.getType('FIREPLACE-03'), portal);
  // No additional works were added for fireplaces.
  assert.ok(!RateCatalog.ADDITIONAL_WORKS.some(r => /камин/i.test(r.operation + r.variant)));
});

// ---- ConstructorState ----------------------------------------------------------------------

test('ConstructorState reads a fireplace through fireplace-model: kind, options, sizes, area', () => {
  const state = portalState();
  const cfg = state.productConfig.kaminy;
  assert.equal(cfg.typeId, 'FIREPLACE-01');
  assert.equal(cfg.type, 'portal');
  assert.equal(cfg.form, 'portal');
  assert.deepEqual(cfg.options, { shelf: true, podium: false });
  Object.entries(PORTAL).forEach(([k, mm]) => close(cfg.params[k], mm / 1000, k));
  assert.equal(cfg.complete, true);
  close(cfg.areaM2, 3.3212);
  assert.deepEqual(cfg, FireplaceModel.readFireplaceConfig(createFakeDoc(Object.assign({}, LEFTOVERS, fireplaceFields(portal, SHELF, PORTAL))), 'FIREPLACE-01'));
  const clad = stateFor('kaminy', fireplaceFields(cladding, null, Object.assign({}, CLADDING, { openingBottom: 0 }))).productConfig.kaminy;
  assert.deepEqual([clad.type, clad.form, clad.params.openingBottom, clad.complete], ['cladding', 'cladding', 0, true]);
  const bare = stateFor('kaminy', fireplaceFields(portal, { shelf: false }, PORTAL)).productConfig.kaminy;
  assert.deepEqual([bare.options.shelf, 'shelfProjection' in bare.params], [false, false]);
});

test('nothing another product left on the page reaches a fireplace: sizes, quantity, shape, extras, edges', () => {
  const state = portalState();
  assert.deepEqual([state.dimensions.widthM, state.dimensions.lengthM], [0, 0]);
  assert.equal(state.subcategory.qty, 0);
  assert.equal(state.shape, 'straight');
  assert.deepEqual(state.wing, { widthM: 0, lengthM: 0 });
  assert.equal(state.curbLengthM, 0);
  assert.deepEqual(state.backsplash, { widthM: 0, lengthM: 0 });
  assert.equal(state.cooktopCount, 0);
  assert.deepEqual(state.holeCounts, { mixer: 0, socket: 0, dispenser: 0 });
  // The options are the shared checkboxes -- read as for every product.
  assert.deepEqual(state.options, { complexEnabled: true, polishEnabled: true, installEnabled: true, lightEnabled: false, measureEnabled: false, deliveryEnabled: false });
  const { extraLineItems } = inputsFor(state);
  assert.deepEqual(extraLineItems, [], 'no edge, cut or extra is priced');
});

test('switching products: the fireplace is only in a fireplace\'s state, and the other product is read as before', () => {
  const values = Object.assign({}, LEFTOVERS, fireplaceFields(portal, SHELF, PORTAL));
  const countertop = stateFor('stoleshnitsa_kuhnya', values);
  assert.equal(countertop.productConfig.kaminy, null);
  assert.deepEqual([countertop.dimensions.widthM, countertop.dimensions.lengthM], [0.65, 2.4], 'its own sizes, as before');
  assert.equal(countertop.options.installEnabled, true, 'its options, as before');
  const fireplace = stateFor('kaminy', values);
  assert.deepEqual([fireplace.dimensions.widthM, fireplace.options.installEnabled], [0, true], 'the shared options, as for every product');
  Object.keys(PRODUCTS).filter(k => k !== 'kaminy').forEach(k => assert.equal(stateFor(k, values).productConfig.kaminy, null, k));
});

test('buildPricingInputs for a fireplace: its plates as the job, no extras', () => {
  const state = portalState();
  const { job, areaM2, groupRates } = inputsFor(state);
  const plan = GeometryModel.fireplacePlan(portal, portal.forms[0], state.productConfig.kaminy.params, state.productConfig.kaminy.options);
  assert.deepEqual(job.pieces.map(p => p.key), plan.plates.map(p => p.key));
  close(job.mainAreaM2, plan.areaM2);
  assert.equal(areaM2, null, 'no width x length / facade area override -- the job is the area');
  assert.ok(Array.isArray(groupRates));
});

// ---- pricing with no rate ---------------------------------------------------------------------

test('a fireplace with no rate: the stone is priced; the work and the total are left to the manager', () => {
  const r = priceWithRates(portalState(NO_OPTIONS), NULL_RATES);
  assert.equal(r.ok, true);
  // The stone: laid out, priced.
  assert.ok(Number.isFinite(r.subtotal) && r.subtotal > 0);
  assert.ok(r.nSlabs >= 1);
  close(r.material.productAreaM2, 3.3212, 'the fireplace\'s stone');
  // The work is not «0 ₽» -- it is unknown.
  assert.equal(r.fabrication, null);
  assert.equal(r.work, null);
  assert.notEqual(r.work, 0);
  // No total that looks final.
  assert.equal(r.total, null);
  assert.deepEqual(r.unpriced, ['fabrication']);
  assert.equal(r.workNote, 'Стоимость изготовления уточнит менеджер.');
});

test('the same for every kind of fireplace, the podium too', () => {
  [
    stateFor('kaminy', fireplaceFields(cladding, null, CLADDING)),
    stateFor('kaminy', fireplaceFields(portal, { shelf: true, podium: true }, Object.assign({}, PORTAL, PODIUM))),
    stateFor('kaminy', fireplaceFields(portal, { shelf: false }, PORTAL)),
  ].forEach(state => {
    const r = priceWithRates(state, NULL_RATES);
    assert.equal(r.ok, true, state.productConfig.kaminy.type);
    assert.ok(r.subtotal > 0);
    assert.deepEqual([r.work, r.total, r.unpriced], [null, null, ['fabrication']]);
  });
});

test('the mechanism is the missing rate, not the product: any product with a null rate is treated the same', () => {
  const state = stateFor('pol', { width: { value: '2000' }, length: { value: '3000' } });
  const { job } = inputsFor(state);
  const priced = Pricing.calculatePrice({
    stone: STONE, widthM: 2, lengthM: 3, productType: 'B', job,
    rates: Object.assign({}, RateCatalog.getProductRates('FLOOR-01'), { complexShapeMultiplier: 1.5 }),
    marginCm: ProductTypes.SAW_MARGIN_CM, usageLimit: ProductTypes.SLAB_USAGE_LIMIT,
  });
  const unset = Pricing.calculatePrice({
    stone: STONE, widthM: 2, lengthM: 3, productType: 'B', job,
    rates: { fabricationRatePerM2: null, installationRatePerM2: null, polishRatePerM2: null, complexShapeMultiplier: 1.5 },
    marginCm: ProductTypes.SAW_MARGIN_CM, usageLimit: ProductTypes.SLAB_USAGE_LIMIT,
  });
  assert.equal(priced.subtotal, unset.subtotal, 'the same stone either way');
  assert.deepEqual([unset.work, unset.total, unset.unpriced], [null, null, ['fabrication']]);
  assert.deepEqual(priced.unpriced, []);
  assert.equal(priced.total, priced.subtotal + priced.work);
  // pricing.js names no product in this rule.
  const src = fs.readFileSync(path.join(__dirname, '..', 'pricing.js'), 'utf8');
  assert.doesNotMatch(src, /kaminy|fireplace/i);
});

test('computeWorkAndTotal: a null rate is never 0 -- only the work asked for is checked', () => {
  const NULL = { fabricationRatePerM2: null, installationRatePerM2: null, polishRatePerM2: null, complexShapeMultiplier: 1.5 };
  const off = Pricing.computeWorkAndTotal(100000, 2, NULL, { installEnabled: false, polishEnabled: false, complexEnabled: true });
  assert.deepEqual([off.fabrication, off.installation, off.polish, off.work, off.total, off.unpriced], [null, 0, 0, null, null, ['fabrication']]);
  const all = Pricing.computeWorkAndTotal(100000, 2, NULL, { installEnabled: true, polishEnabled: true, complexEnabled: false });
  assert.deepEqual(all.unpriced, ['fabrication', 'installation', 'polish']);
  assert.deepEqual([all.installation, all.polish], [null, null]);
  // A set fabrication rate with no installation rate: the install asked for is the gap.
  const partial = Pricing.computeWorkAndTotal(100000, 2, Object.assign({}, NULL, { fabricationRatePerM2: 30000 }), { installEnabled: true, polishEnabled: false, complexEnabled: false });
  assert.deepEqual([partial.fabrication, partial.installation, partial.work, partial.total, partial.unpriced], [60000, null, null, null, ['installation']]);
  // Not asked for: no gap.
  const noInstall = Pricing.computeWorkAndTotal(100000, 2, Object.assign({}, NULL, { fabricationRatePerM2: 30000 }), { installEnabled: false, polishEnabled: false, complexEnabled: false });
  assert.deepEqual([noInstall.work, noInstall.total, noInstall.unpriced], [60000, 160000, []]);
});

test('the note names exactly the work the manager prices', () => {
  assert.equal(Pricing.unpricedWorkNote(['fabrication']), 'Стоимость изготовления уточнит менеджер.');
  assert.equal(Pricing.unpricedWorkNote(['fabrication', 'installation']), 'Стоимость изготовления и монтажа уточнит менеджер.');
  assert.equal(Pricing.unpricedWorkNote(['fabrication', 'installation', 'polish']), 'Стоимость изготовления, монтажа и полировки уточнит менеджер.');
  assert.equal(Pricing.unpricedWorkNote([]), null);
  assert.equal(Pricing.isRateSet(0), true, 'a real zero rate is a rate');
  assert.equal(Pricing.isRateSet(null), false);
  assert.equal(Pricing.isRateSet(undefined), false);
  assert.equal(Pricing.isRateSet(NaN), false);
});

test('a product with set rates is priced exactly as before', () => {
  const state = stateFor('stoleshnitsa_kuhnya', { width: { value: '600' }, length: { value: '2400' } });
  const r = priceOf(state);
  assert.equal(r.ok, true);
  assert.deepEqual(r.unpriced, []);
  assert.equal(r.workNote, null);
  close(r.fabrication, RateCatalog.getProductRates('KITCHEN-11').fabricationRatePerM2 * 0.6 * 2.4);
  close(r.total, r.subtotal + r.work);
});

// ---- the «Опции» step (stage 7.3) --------------------------------------------------

const OPTION_BOXES = { complex: 'opt-complex', polish: 'opt-polish', install: 'opt-install' };
const ticked = (...keys) => {
  const v = {};
  Object.entries(OPTION_BOXES).forEach(([k, id]) => { v[id] = { checked: keys.includes(k) }; });
  return v;
};
const portalWith = (...keys) => variantState(VARIANTS[0], null, ticked(...keys));

// The same fireplace priced with the rates given for its type: a catalog
// whose FIREPLACE-xx rows carry these rates (NULL_RATES: no company rate).
function priceWithRates(state, productRates) {
  const catalog = Object.assign({}, RateCatalog, {
    getProductRates: id => (/^FIREPLACE-/.test(id) ? Object.assign({}, productRates) : RateCatalog.getProductRates(id)),
  });
  const { rates, extraLineItems, job, groupRates } = ConstructorState.buildPricingInputs(state, { catalog });
  return Pricing.calculatePrice({
    stone: STONE, widthM: state.dimensions.widthM, lengthM: state.dimensions.lengthM,
    productType: state.product.type, rates, extraLineItems, job, groupRates,
    installEnabled: state.options.installEnabled, polishEnabled: state.options.polishEnabled, complexEnabled: state.options.complexEnabled,
    marginCm: ProductTypes.SAW_MARGIN_CM, usageLimit: ProductTypes.SLAB_USAGE_LIMIT,
  });
}

test('«Опции»: the one shared step -- its boxes, in their order, for a fireplace too', () => {
  assert.equal(PRODUCTS.kaminy.supportsOptions, undefined, 'no opt-out: the default every product has');
  assert.ok(StepEngine.getSteps('kaminy').includes('options'));
  const wholeStep = htmlBetween('data-step-id="options"', '</section>');
  // Замер и доставка stand among the boxes, before the installation, for every product (2026-11-12, the owner).
  assert.doesNotMatch(wholeStep, /service-options/);
  const step = wholeStep;
  const boxes = [...step.matchAll(/<input type="checkbox" id="([^"]+)"> ([^\n]+)/g)].map(m => [m[1], m[2].trim()]);
  assert.deepEqual(boxes, [
    ['opt-complex', 'Сложная форма / фигурный рез'],
    ['opt-polish', 'Дополнительная полировка'],
    // Shown by the page only on a kitchen or bath countertop (updateOptionRows).
    ['opt-light', 'Подсветка камня'],
    ['opt-measure', 'Замер на объекте'],
    ['opt-delivery', 'Доставка'],
    ['opt-install', 'Монтаж на объекте'],
  ]);
  // No fireplace list of its own anywhere on the page or in the state.
  assert.doesNotMatch(step, /kaminy|fireplace/i);
  assert.doesNotMatch(html, /fireplaceOptions/);
});

test('a ticked option is in the fireplace\'s state, as for every product; step navigation never clears a box', () => {
  assert.deepEqual(portalWith().options, { complexEnabled: false, polishEnabled: false, installEnabled: false, lightEnabled: false, measureEnabled: false, deliveryEnabled: false });
  assert.deepEqual(portalWith('complex').options, { complexEnabled: true, polishEnabled: false, installEnabled: false, lightEnabled: false, measureEnabled: false, deliveryEnabled: false });
  assert.deepEqual(portalWith('polish').options, { complexEnabled: false, polishEnabled: true, installEnabled: false, lightEnabled: false, measureEnabled: false, deliveryEnabled: false });
  assert.deepEqual(portalWith('install').options, { complexEnabled: false, polishEnabled: false, installEnabled: true, lightEnabled: false, measureEnabled: false, deliveryEnabled: false });
  // Назад / Далее / the progress strip only switch the step shown.
  const nav = htmlBetween('function updateStepUI(productKey)', 'function renderSubcategoryOptions');
  assert.doesNotMatch(nav, /opt-(complex|polish|install)|\.checked\s*=/);
});

test('no company rate: a ticked option is the manager\'s too -- never «0 ₽», never counted twice', () => {
  const none = priceWithRates(portalWith(), NULL_RATES);
  const all = priceWithRates(portalWith('complex', 'polish', 'install'), NULL_RATES);
  assert.deepEqual([all.fabrication, all.installation, all.polish, all.work, all.total], [null, null, null, null, null]);
  assert.deepEqual(all.unpriced, ['fabrication', 'installation', 'polish']);
  assert.equal(all.workNote, 'Стоимость изготовления, монтажа и полировки уточнит менеджер.');
  assert.equal(priceWithRates(portalWith('install'), NULL_RATES).workNote, 'Стоимость изготовления и монтажа уточнит менеджер.');
  // The stone is the same with or without options -- they are work, not stone.
  assert.equal(all.subtotal, none.subtotal);
  // Монтаж is only the option: no additional work, no «INST-109» line, no extra piece.
  const { extraLineItems } = inputsFor(portalWith('install'));
  assert.deepEqual(extraLineItems, []);
  assert.deepEqual(ProductParts.buildJob(portalWith('install')).pieces.filter(p => p.group !== 'main').map(p => p.group), []);
});

test('with a rate set, each option is priced once, by the shared rule', () => {
  const RATES = { fabricationRatePerM2: 40000, installationRatePerM2: 20000, polishRatePerM2: 10000 };
  const area = 3.3212;
  const plain = priceWithRates(portalWith(), RATES);
  close(plain.fabrication, 40000 * area, 'fabrication');
  assert.deepEqual([plain.installation, plain.polish], [0, 0]);
  const install = priceWithRates(portalWith('install'), RATES);
  close(install.installation, 20000 * area, 'installation once');
  close(install.work - plain.work, 20000 * area, 'the work grows by the installation only');
  const polish = priceWithRates(portalWith('polish'), RATES);
  close(polish.polish, 10000 * area, 'polish');
  const complex = priceWithRates(portalWith('complex'), RATES);
  close(complex.fabrication, 40000 * RateCatalog.MISC.complexShapeMultiplier * area, 'complex shape');
  const all = priceWithRates(portalWith('complex', 'polish', 'install'), RATES);
  assert.deepEqual(all.unpriced, []);
  close(all.total, all.subtotal + all.work);
});

test('the options reach the Result and the request, as for every product', () => {
  const state = portalWith('complex', 'install');
  const configuration = ResultModel.buildConfiguration({ state, productLabel: PRODUCTS.kaminy.label, subcategory: { id: portal.id, label: portal.title, unit: 'м²' }, edgeTitles: {} });
  assert.deepEqual(configuration.options, [
    { key: 'complex', label: 'Сложная форма / фигурный рез' },
    { key: 'install', label: 'Монтаж на объекте' },
  ]);
  const view = ResultModel.buildResultView(configuration);
  assert.deepEqual(view.specs.find(s => s.key === 'options'), { key: 'options', label: 'Опции', value: 'Сложная форма / фигурный рез, Монтаж на объекте', detail: '' });
  // The fireplace rows stay as they were, the options after the material.
  assert.deepEqual(view.specs.map(s => s.key).slice(-1), ['options']);
  const lead = LeadPayload.buildLeadPayload({ configuration, pricing: ResultModel.summarizePricing({ kind: 'manual', reason: 'unpriced_work', message: 'x' }, null), contact: { name: 'Имя', phone: '+7', comment: '' }, createdAt: null });
  assert.deepEqual(lead.configuration.options, configuration.options);
  assert.equal(lead.configuration.fireplace.typeId, portal.id);
  assert.deepEqual([lead.pricing.status, lead.pricing.total], ['manual', null]);
});

test('the options change no geometry: the same plates with or without them', () => {
  VARIANTS.forEach(v => {
    const plain = GeometryModel.buildGeometryModel(variantState(v, null, ticked()));
    const all = GeometryModel.buildGeometryModel(variantState(v, null, ticked('complex', 'polish', 'install')));
    assert.deepEqual(all.fireplace, plain.fireplace, v.name);
    assert.deepEqual(SceneLayout.buildSceneLayout(all).parts, SceneLayout.buildSceneLayout(plain).parts, v.name);
  });
});

test('the other 9 products keep their steps', () => {
  assert.deepEqual(Object.fromEntries(Object.keys(PRODUCTS).filter(k => k !== 'kaminy').map(k => [k, StepEngine.getSteps(k)])), {
    lestnitsa: ['type', 'material', 'dimensions', 'edge', 'options', 'review'],
    panno: ['type', 'material', 'dimensions', 'options', 'review'],
    podokonnik: ['type', 'material', 'dimensions', 'edge', 'options', 'review'],
    pol: ['type', 'material', 'dimensions', 'options', 'review'],
    stena: ['type', 'material', 'dimensions', 'options', 'review'],
    fasad: ['type', 'material', 'dimensions', 'options', 'review'],
    stoleshnitsa_vannaya: ['shape', 'material', 'dimensions', 'edge', 'additionalWorks', 'options', 'review'],
    stoleshnitsa_kuhnya: ['shape', 'material', 'dimensions', 'edge', 'additionalWorks', 'options', 'review'],
    stupeni: ['type', 'material', 'dimensions', 'edge', 'options', 'review'],
  });
});
