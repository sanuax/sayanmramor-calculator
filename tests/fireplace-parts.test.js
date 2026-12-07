// tests/fireplace-parts.test.js
//
// «Камины» as they are cut and priced (2026-12-07 reference rework):
// ProductParts.buildJob turns the one fireplace plan (GeometryModel.
// fireplacePlan) into the pieces the slab layout places -- one piece per
// stone plate, nothing measured twice; the podium's pieces carry their own
// rate (FIREPLACE-03) and are priced at it, the fireplace at its kind's rate;
// no pieces at all for sizes that are not in or do not make a real fireplace.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createFakeDoc } = require('./helpers/fake-dom.js');
const FireplaceModel = require('../fireplace-model.js');
const ConstructorState = require('../constructor-state.js');
const ProductTypes = require('../product-types.js');
const ProductParts = require('../product-parts.js');
const Pricing = require('../pricing.js');
const RateCatalog = require('../rate-catalog.js');
const GeometryModel = require('../visualizer/geometry-model.js');

const { PARAM_FIELDS, OPTION_FIELDS } = FireplaceModel;
const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-6, (msg || '') + ': ' + a + ' vs ' + b);

const PORTAL = { width: 1500, height: 1200, depth: 450, openingWidth: 700, openingHeight: 550, openingBottom: 150, shelfProjection: 60, podiumWidth: 1900, podiumProjection: 400, podiumHeight: 100 };
const VARIANTS = [
  { name: 'portal', typeId: 'FIREPLACE-01', options: { shelf: false, podium: false } },
  { name: 'portal+shelf', typeId: 'FIREPLACE-01', options: { shelf: true, podium: false } },
  { name: 'portal+shelf+podium', typeId: 'FIREPLACE-01', options: { shelf: true, podium: true } },
  { name: 'cladding+podium', typeId: 'FIREPLACE-02', options: { shelf: false, podium: true } },
];
const variant = name => VARIANTS.find(v => v.name === name);
const on = { checked: true };

// The page -> ConstructorState (through fireplace-model), as for any product.
function stateOf(v, overridesMm, extra, category) {
  const values = { productSubcategory: { value: v.typeId } };
  Object.entries(Object.assign({}, PORTAL, overridesMm || {})).forEach(([k, mm]) => { values[PARAM_FIELDS[k]] = { value: mm === '' ? '' : String(mm) }; });
  Object.entries(v.options).forEach(([k, x]) => { values[OPTION_FIELDS[k]] = { checked: x }; });
  const doc = createFakeDoc(Object.assign({ width: { value: '650' }, length: { value: '2400' } }, values, extra || {}));
  const stone = category ? { id: 'stub', category, slabs: [{ article: 'S1', width_cm: 2000, length_cm: 2000, price_total_rub: 100000 }] } : null;
  return ConstructorState.readConstructorState({ doc, selectedProductKey: 'kaminy', product: ProductTypes.PRODUCTS.kaminy, stone, hasAdditionalWork: ProductTypes.hasAdditionalWork });
}
const jobOf = (v, overridesMm) => ProductParts.buildJob(stateOf(v, overridesMm));
function planOf(v, overridesMm) {
  const cfg = stateOf(v, overridesMm).productConfig.kaminy;
  const type = FireplaceModel.getType(cfg.typeId);
  return GeometryModel.fireplacePlan(type, FireplaceModel.getForm(type), cfg.params, cfg.options);
}

const SLABS = Array.from({ length: 12 }, (_, i) => ({ article: 'S' + i, width_cm: 200, length_cm: 320, price_total_rub: 60000 + i }));
const layOut = job => Pricing.planMaterial({ slabs: SLABS, job, marginCm: ProductTypes.SAW_MARGIN_CM, usageLimit: ProductTypes.SLAB_USAGE_LIMIT });

function price(state, catalog) {
  const inputs = ConstructorState.buildPricingInputs(state, { catalog: catalog || RateCatalog });
  const r = Pricing.calculatePrice({
    stone: state.stone, productType: state.product.type, rates: inputs.rates,
    installEnabled: state.options.installEnabled, polishEnabled: state.options.polishEnabled, complexEnabled: state.options.complexEnabled,
    lightEnabled: state.options.lightEnabled, measureEnabled: state.options.measureEnabled, deliveryEnabled: state.options.deliveryEnabled,
    extraLineItems: inputs.extraLineItems, marginCm: ProductTypes.SAW_MARGIN_CM, usageLimit: ProductTypes.SLAB_USAGE_LIMIT,
    job: inputs.job, groupRates: inputs.groupRates, seamRate: inputs.seamRate, shape: inputs.shape,
  });
  return { r, inputs };
}
const WORK = { 'opt-install': on, 'opt-polish': on };

// ---- the pieces -----------------------------------------------------------------------

test('one piece per stone plate: the plan\'s keys, labels, faces, areas; nothing missing', () => {
  VARIANTS.forEach(v => {
    const plan = planOf(v);
    const job = jobOf(v);
    assert.deepEqual(job.missing, [], v.name);
    assert.deepEqual(job.pieces.map(p => p.key), plan.plates.map(p => p.key), v.name);
    job.pieces.forEach((p, i) => {
      const plate = plan.plates[i];
      assert.equal(p.label, plate.label);
      assert.equal(p.areaM2, plate.areaM2, p.key + ': the plan\'s own number');
      assert.equal(p.lengthM, plate.lengthM);
      assert.equal(p.widthM, plate.widthM);
      assert.equal(p.group, 'main', p.key);
      assert.equal(p.ownRate || null, plate.ownRate, p.key);
    });
    close(job.mainAreaM2, plan.areaM2 + plan.podiumAreaM2, v.name + ' all the stone');
  });
});

test('a switched-off option has no pieces, even with its fields filled in', () => {
  const keys = jobOf(variant('portal')).pieces.map(p => p.key);
  assert.ok(!keys.some(k => /podium|shelf/.test(k)), keys.join());
  assert.ok(keys.includes('fireplace-top'));
});

test('sizes not all entered, or breaking a rule: no pieces, the size or rule is named', () => {
  assert.deepEqual(jobOf(variant('portal+shelf'), { height: '' }).pieces, []);
  assert.deepEqual(jobOf(variant('portal+shelf'), { height: '' }).missing, ['fireplace:height']);
  assert.deepEqual(jobOf(variant('portal+shelf+podium'), { podiumWidth: '' }).missing, ['fireplace:podiumWidth']);
  assert.deepEqual(jobOf(variant('portal'), { depth: 250 }).missing, ['fireplace:depth']);
  assert.deepEqual(jobOf(variant('portal+shelf+podium'), { podiumWidth: 1000 }).missing, ['fireplace:podiumWidth']);
});

test('no fireplace type in the state: no pieces, the type is what is missing', () => {
  const state = stateOf(variant('portal'));
  state.productConfig.kaminy = null;
  assert.deepEqual(ProductParts.buildJob(state).missing, ['fireplace:type']);
  state.productConfig.kaminy = { typeId: 'FIREPLACE-99', params: {} };
  assert.deepEqual(ProductParts.buildJob(state).missing, ['fireplace:type']);
});

test('planMaterial lays out exactly the fireplace\'s pieces, the podium\'s with them', () => {
  VARIANTS.forEach(v => {
    const job = jobOf(v);
    const material = layOut(job);
    assert.equal(material.ok, true, v.name);
    close(material.productAreaM2, job.mainAreaM2, v.name);
    const placed = material.layout.flatMap(s => s.placements.map(p => p.key)).sort();
    assert.deepEqual(placed, job.pieces.map(p => p.key).sort(), v.name);
  });
});

// ---- the price ---------------------------------------------------------------------------

test('the podium is priced at FIREPLACE-03, the fireplace at its kind\'s rate', () => {
  const state = stateOf(variant('portal+shelf+podium'), null, WORK, 'marble');
  const { r, inputs } = price(state);
  assert.equal(r.ok, true, r.reason);
  const plan = planOf(variant('portal+shelf+podium'));
  const own = RateCatalog.getProductRates('FIREPLACE-01'), pod = RateCatalog.getProductRates('FIREPLACE-03');
  assert.deepEqual(inputs.rates.landingRates, { fabricationRatePerM2: pod.fabricationRatePerM2, installationRatePerM2: pod.installationRatePerM2, polishRatePerM2: pod.polishRatePerM2 });
  close(r.fabrication, own.fabricationRatePerM2 * plan.areaM2 + pod.fabricationRatePerM2 * plan.podiumAreaM2, 'fabrication');
  close(r.installation, own.installationRatePerM2 * plan.areaM2 + pod.installationRatePerM2 * plan.podiumAreaM2, 'installation');
  close(r.polish, own.polishRatePerM2 * plan.areaM2 + pod.polishRatePerM2 * plan.podiumAreaM2, 'polish');
  // A cladding with a podium: the cladding's rate and the podium's.
  const clad = price(stateOf(variant('cladding+podium'), null, WORK, 'marble'));
  const cp = planOf(variant('cladding+podium'));
  close(clad.r.fabrication, RateCatalog.getProductRates('FIREPLACE-02').fabricationRatePerM2 * cp.areaM2 + pod.fabricationRatePerM2 * cp.podiumAreaM2);
});

test('without the podium nothing has its own rate', () => {
  const { r, inputs } = price(stateOf(variant('portal+shelf'), null, WORK, 'marble'));
  assert.equal(inputs.rates.landingRates, null);
  close(r.fabrication, RateCatalog.getProductRates('FIREPLACE-01').fabricationRatePerM2 * planOf(variant('portal+shelf')).areaM2);
});

test('a podium without a rate: the stone is priced, its work is the manager\'s -- never 0 ₽', () => {
  const stub = Object.assign({}, RateCatalog, {
    getProductRates: id => (id === 'FIREPLACE-03' ? null : RateCatalog.getProductRates(id)),
  });
  const { r } = price(stateOf(variant('portal+shelf+podium'), null, WORK, 'marble'), stub);
  assert.ok(r.subtotal > 0, 'the stone is priced');
  assert.equal(r.fabrication, null);
  assert.ok(r.unpriced.includes('fabrication'));
});

test('a stair\'s landings still take STAIR-11 through the same own-rate mechanism', () => {
  const doc = createFakeDoc({ width: { value: '1000' }, length: { value: '3000' }, productSubcategory: { value: 'STAIR-03' }, 'step-count': { value: '6' }, 'stair-marches': { value: '2' } });
  const state = ConstructorState.readConstructorState({ doc, selectedProductKey: 'lestnitsa', product: ProductTypes.PRODUCTS.lestnitsa, stone: null, hasAdditionalWork: ProductTypes.hasAdditionalWork });
  const landings = ProductParts.buildJob(state).pieces.filter(p => p.key === 'landing');
  assert.ok(landings.length > 0);
  landings.forEach(p => assert.equal(p.ownRate, 'STAIR-11'));
});

// ---- product-parts measures nothing itself ------------------------------------------------

test('product-parts measures no fireplace itself: only the plan', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'product-parts.js'), 'utf8').replace(/\/\/.*$/gm, '');
  const body = src.slice(src.indexOf('function fireplaceJob'), src.indexOf('function buildJob'));
  assert.match(body, /fireplacePlan\(/);
  assert.doesNotMatch(body, /openingWidth|openingHeight|shelfProjection|podiumWidth|podiumHeight|\.width\b|\.height\b/);
  assert.doesNotMatch(body, /\*/, 'no multiplication: every area comes from the plan');
});

test('a fireplace is never cut as a plain width x length surface; other products cut no fireplace', () => {
  const job = jobOf(variant('portal'));
  assert.equal(job.surfaceAreaM2, undefined);
  assert.ok(job.pieces.every(p => /^(fireplace|podium)-/.test(p.key)));
  Object.keys(ProductTypes.PRODUCTS).filter(key => key !== 'kaminy').forEach(key => {
    const doc = createFakeDoc({ width: { value: '650' }, length: { value: '2400' } });
    const state = ConstructorState.readConstructorState({ doc, selectedProductKey: key, product: ProductTypes.PRODUCTS[key], stone: null, hasAdditionalWork: ProductTypes.hasAdditionalWork });
    const j = ProductParts.buildJob(state);
    assert.ok(!j.missing.some(m => m.startsWith('fireplace:')), key);
    assert.ok(!(j.pieces || []).some(p => /^(fireplace|podium)-/.test(p.key)), key);
  });
});
