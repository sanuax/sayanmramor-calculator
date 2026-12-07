// tests/fireplace-model.test.js
//
// «Камины», the domain model only (2026-12-07 reference rework): two kinds of
// fireplace with one set of sizes in measuring order, the shelf and the podium
// as options, the rules, the stone areas and the description for the Result.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createFakeDoc } = require('./helpers/fake-dom.js');
const FireplaceModel = require('../fireplace-model.js');

const { FIREPLACE_TYPES, PARAM_FIELDS, OPTION_FIELDS } = FireplaceModel;
const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, (msg || '') + ': ' + a + ' vs ' + b);

const portal = FireplaceModel.getTypeByKey('portal');
const cladding = FireplaceModel.getTypeByKey('cladding');

// The spec's portal and its options, in mm.
const PORTAL = { width: 1500, height: 1200, depth: 450, openingWidth: 700, openingHeight: 550, openingBottom: 150 };
const SHELF = { shelfProjection: 60 };
const PODIUM = { podiumWidth: 1900, podiumProjection: 400, podiumHeight: 100 };

// The page's fields: the sizes (mm, as strings) and the option checkboxes.
function doc(sizesMm, options) {
  const v = {};
  Object.entries(sizesMm).forEach(([key, mm]) => { v[PARAM_FIELDS[key]] = { value: mm === '' ? '' : String(mm) }; });
  Object.entries(options || {}).forEach(([key, on]) => { v[OPTION_FIELDS[key]] = { checked: !!on }; });
  return createFakeDoc(v);
}
const toM = sizesMm => Object.fromEntries(Object.entries(sizesMm).map(([k, mm]) => [k, mm / 1000]));
const all = Object.assign({}, PORTAL, SHELF, PODIUM);

// Expected areas in m² (sizes in m).
function fireplaceArea(s, shelf) {
  const A = s.width, B = s.height, C = s.depth;
  const top = shelf ? (A + 2 * s.shelfProjection) * (C + s.shelfProjection) : A * C;
  return A * B - s.openingWidth * s.openingHeight + 2 * B * C + top;
}
function podiumArea(s) {
  const D = s.depth + s.podiumProjection;
  return s.podiumWidth * D + s.podiumWidth * s.podiumHeight + 2 * D * s.podiumHeight;
}

// ---- A. kinds, options, sizes ---------------------------------------------------

test('A. two kinds of fireplace: portal and cladding; the podium is no longer a kind', () => {
  assert.deepEqual(FIREPLACE_TYPES.map(t => [t.id, t.key, t.title]), [
    ['FIREPLACE-01', 'portal', 'Каминный портал'],
    ['FIREPLACE-02', 'cladding', 'Облицовка каминного короба'],
  ]);
  FIREPLACE_TYPES.forEach(t => {
    assert.equal(FireplaceModel.getType(t.id), t);
    assert.equal(FireplaceModel.getTypeByKey(t.key), t);
    assert.equal(t.forms.length, 1, t.key + ': the shelf is an option, not a form');
    assert.equal(FireplaceModel.getForm(t), t.forms[0]);
    assert.equal(t.quantity, undefined, 'a fireplace is one piece');
  });
  assert.equal(FireplaceModel.getTypeByKey('podium'), null);
  assert.equal(FireplaceModel.getType('FACADE-01'), null);
  assert.equal(FireplaceModel.getForm(null), null);
});

test('A. an old FIREPLACE-03 (podium) opens a portal with the podium on', () => {
  assert.equal(FireplaceModel.getType('FIREPLACE-03'), portal);
  assert.deepEqual(FireplaceModel.legacyOptions('FIREPLACE-03'), { podium: true });
  assert.equal(FireplaceModel.legacyOptions('FIREPLACE-01'), null);
  assert.equal(FireplaceModel.PODIUM_RATE_ID, 'FIREPLACE-03');
  const cfg = FireplaceModel.readFireplaceConfig(doc(all, { shelf: true }), 'FIREPLACE-03');
  assert.equal(cfg.typeId, 'FIREPLACE-01');
  assert.deepEqual(cfg.options, { shelf: true, podium: true });
  assert.equal(cfg.complete, true);
  assert.ok(cfg.podiumAreaM2 > 0);
});

test('A. both kinds ask for the same sizes, in measuring order; ids are fireplace- + kebab-case', () => {
  const keys = ['width', 'height', 'depth', 'openingWidth', 'openingHeight', 'openingBottom'];
  FIREPLACE_TYPES.forEach(t => assert.deepEqual(FireplaceModel.activeParams(t, {}).map(p => p.key), keys, t.key));
  assert.deepEqual(FireplaceModel.activeParams(portal, { shelf: true, podium: true }).map(p => p.key),
    keys.concat(['shelfProjection', 'podiumWidth', 'podiumProjection', 'podiumHeight']));
  assert.deepEqual(FireplaceModel.activeParams(portal, { podium: true }).map(p => p.key),
    keys.concat(['podiumWidth', 'podiumProjection', 'podiumHeight']));
  Object.entries(PARAM_FIELDS).forEach(([key, id]) => {
    assert.equal(id, 'fireplace-' + key.replace(/[A-Z]/g, c => '-' + c.toLowerCase()));
  });
  assert.deepEqual(OPTION_FIELDS, { shelf: 'fireplace-shelf', podium: 'fireplace-podium' });
  assert.deepEqual(FireplaceModel.OPTIONS.map(o => [o.key, o.label]), [['shelf', 'Каминная полка'], ['podium', 'Подиум']]);
});

test('A. only «От низа до проёма» may be zero', () => {
  FireplaceModel.ALL_PARAMS.forEach(p => assert.equal(p.allowZero, p.key === 'openingBottom', p.key));
});

test('A. each kind has its own placeholders and option defaults (the spec\'s numbers)', () => {
  assert.deepEqual(portal.defaults, { shelf: true, podium: false });
  assert.deepEqual(cladding.defaults, { shelf: false, podium: false });
  const pick = (t, keys) => keys.map(k => t.placeholders[k]);
  const base = ['width', 'height', 'depth', 'openingWidth', 'openingHeight', 'openingBottom'];
  assert.deepEqual(pick(portal, base), [1500, 1200, 450, 700, 550, 150]);
  assert.deepEqual(pick(cladding, base), [1600, 2600, 500, 700, 550, 500]);
  FIREPLACE_TYPES.forEach(t => {
    FireplaceModel.ALL_PARAMS.forEach(p => assert.ok(Number.isFinite(t.placeholders[p.key]), t.key + '/' + p.key));
    // The placeholders themselves make a valid fireplace with both options.
    const r = FireplaceModel.computeArea(t, FireplaceModel.getForm(t), toM(t.placeholders), { shelf: true, podium: true });
    assert.equal(r.complete, true, t.key + ' ' + JSON.stringify(r.check.violations));
  });
});

// ---- B. area ---------------------------------------------------------------------

test('B. portal with a shelf: A·B − W·H + 2·B·C + (A+2o)(C+o)', () => {
  const cfg = FireplaceModel.readFireplaceConfig(doc(Object.assign({}, PORTAL, SHELF), { shelf: true }), portal.id);
  assert.equal(cfg.complete, true);
  close(cfg.areaM2, fireplaceArea(toM(Object.assign({}, PORTAL, SHELF)), true), 'area');
  // 1.5·1.2 − 0.7·0.55 + 2·1.2·0.45 + 1.62·0.51 = 3.3212
  close(cfg.areaM2, 1.8 - 0.385 + 1.08 + 1.62 * 0.51, 'numbers');
  assert.equal(cfg.podiumAreaM2, 0);
});

test('B. without a shelf the top is a plate A·C', () => {
  const cfg = FireplaceModel.readFireplaceConfig(doc(PORTAL, { shelf: false }), portal.id);
  assert.equal(cfg.complete, true);
  close(cfg.areaM2, 1.8 - 0.385 + 1.08 + 1.5 * 0.45);
});

test('B. the podium goes to podiumAreaM2, not to areaM2', () => {
  const withPodium = FireplaceModel.readFireplaceConfig(doc(all, { shelf: true, podium: true }), portal.id);
  const without = FireplaceModel.readFireplaceConfig(doc(all, { shelf: true }), portal.id);
  close(withPodium.areaM2, without.areaM2, 'the fireplace itself is the same');
  // Pw·(C+Pd) + Pw·Ph + 2·(C+Pd)·Ph = 1.9·0.85 + 1.9·0.1 + 2·0.85·0.1
  close(withPodium.podiumAreaM2, 1.9 * 0.85 + 0.19 + 0.17);
  close(withPodium.podiumAreaM2, podiumArea(toM(all)));
});

test('B. a switched-off option is not read, even with its fields filled in', () => {
  const cfg = FireplaceModel.readFireplaceConfig(doc(all, { shelf: false, podium: false }), portal.id);
  assert.deepEqual(Object.keys(cfg.params).sort(), Object.keys(PORTAL).sort());
  close(cfg.areaM2, fireplaceArea(toM(PORTAL), false));
  assert.equal(cfg.podiumAreaM2, 0);
  // A broken podium does not matter while the podium is off.
  const broken = FireplaceModel.readFireplaceConfig(doc(Object.assign({}, PORTAL, { podiumWidth: 100 })), portal.id);
  assert.equal(broken.complete, true);
});

test('B. an opening from the very bottom (0) is a real size', () => {
  const cfg = FireplaceModel.readFireplaceConfig(doc(Object.assign({}, PORTAL, { openingBottom: 0 })), portal.id);
  assert.equal(cfg.complete, true);
  assert.equal(cfg.params.openingBottom, 0);
});

test('B. the cladding reads the same way', () => {
  const sizes = { width: 1600, height: 2600, depth: 500, openingWidth: 700, openingHeight: 550, openingBottom: 500 };
  const cfg = FireplaceModel.readFireplaceConfig(doc(sizes), cladding.id);
  assert.equal(cfg.complete, true);
  assert.equal(cfg.type, 'cladding');
  assert.equal(cfg.form, 'cladding');
  close(cfg.areaM2, fireplaceArea(toM(sizes), false));
});

// ---- C. what is missing and what is wrong ---------------------------------------------

function violations(sizesMm, options) {
  const r = FireplaceModel.checkConstraints(portal, FireplaceModel.getForm(portal), toM(sizesMm), options);
  return r.violations.map(v => v.rule);
}

test('C. an empty field is missing, not zero; nothing is judged on it', () => {
  const cfg = FireplaceModel.readFireplaceConfig(doc(Object.assign({}, PORTAL, { width: '' })), portal.id);
  assert.equal(cfg.complete, false);
  assert.deepEqual(cfg.missing, ['width']);
  assert.deepEqual(cfg.violations, []);
  assert.equal(cfg.areaM2, 0);
  assert.equal(cfg.params.width, null);
  // A switched-on option's empty field is missing too.
  const p = FireplaceModel.readFireplaceConfig(doc(PORTAL, { podium: true }), portal.id);
  assert.deepEqual(p.missing, ['podiumWidth', 'podiumProjection', 'podiumHeight']);
});

test('C. the opening must be narrower and lower than the fireplace', () => {
  assert.deepEqual(violations(Object.assign({}, PORTAL, { openingWidth: 1500 })), ['openingWidth']);
  assert.deepEqual(violations(Object.assign({}, PORTAL, { openingHeight: 1050 })), ['openingHeight']);
});

test('C. at least 60 mm of stone beside and above the opening', () => {
  assert.deepEqual(violations(Object.assign({}, PORTAL, { openingWidth: 1390 })), ['pierWidth']);
  assert.deepEqual(violations(Object.assign({}, PORTAL, { openingWidth: 1380 })), []);
  assert.deepEqual(violations(Object.assign({}, PORTAL, { openingHeight: 1000 })), ['lintelHeight']);
  assert.deepEqual(violations(Object.assign({}, PORTAL, { openingHeight: 990 })), []);
});

test('C. depth under 300 mm cannot hold a firebox', () => {
  assert.deepEqual(violations(Object.assign({}, PORTAL, { depth: 200 })), ['depth']);
  assert.deepEqual(violations(Object.assign({}, PORTAL, { depth: 300 })), []);
  const r = FireplaceModel.checkConstraints(portal, portal.forms[0], toM(Object.assign({}, PORTAL, { depth: 200 })));
  assert.match(r.violations[0].message, /300 мм/);
});

test('C. the podium: not narrower than the fireplace, more than a plate high and deep', () => {
  const on = { podium: true };
  assert.deepEqual(violations(Object.assign({}, PORTAL, PODIUM, { podiumWidth: 1400 }), on), ['podiumWidth']);
  assert.deepEqual(violations(Object.assign({}, PORTAL, PODIUM, { podiumWidth: 1500 }), on), []);
  assert.deepEqual(violations(Object.assign({}, PORTAL, PODIUM, { podiumHeight: 30 }), on), ['podiumHeight']);
  assert.deepEqual(violations(Object.assign({}, PORTAL, PODIUM, { podiumProjection: 30 }), on), ['podiumProjection']);
});

test('C. negative and zero sizes say which size and why', () => {
  const r = FireplaceModel.checkConstraints(portal, portal.forms[0], toM(Object.assign({}, PORTAL, { width: 0, openingBottom: -10 })));
  assert.deepEqual(r.violations.map(v => [v.rule, v.params[0]]), [['positive', 'width'], ['nonNegative', 'openingBottom']]);
  assert.match(r.violations[0].message, /«Ширина»/);
});

test('C. never throws, never NaN', () => {
  assert.equal(FireplaceModel.describeFireplace(null), null);
  assert.equal(FireplaceModel.describeFireplace({ typeId: 'nope' }), null);
  assert.equal(FireplaceModel.checkConstraints(null, null, null).ok, false);
  assert.equal(FireplaceModel.checkConstraints(portal, portal.forms[0], undefined).ok, false);
  const nan = FireplaceModel.computeArea(cladding, cladding.forms[0], { width: NaN });
  assert.equal(nan.areaM2, 0);
  assert.equal(nan.podiumAreaM2, 0);
  assert.doesNotThrow(() => FireplaceModel.readFireplaceConfig(null, portal.id));
  assert.equal(FireplaceModel.readFireplaceConfig(doc({}), 'FIREPLACE-99'), null);
});

// ---- D. the description for the Result and the lead ----------------------------------

test('D. describeFireplace: kind, options, sizes in mm, both areas, price note', () => {
  const info = FireplaceModel.describeFireplace(FireplaceModel.readFireplaceConfig(doc(all, { shelf: true, podium: true }), portal.id));
  assert.equal(info.typeLabel, 'Каминный портал');
  assert.deepEqual(info.options, { shelf: true, podium: true });
  assert.deepEqual(info.optionLabels, ['Каминная полка', 'Подиум']);
  assert.deepEqual(info.params.map(p => [p.key, p.valueMm]), Object.entries(all));
  assert.equal(info.params[0].label, 'Ширина');
  assert.equal(info.complete, true);
  const r2 = x => Math.round(x * 100) / 100;
  assert.equal(info.areaM2, r2(fireplaceArea(toM(all), true)));
  assert.equal(info.podiumAreaM2, r2(podiumArea(toM(all))));
  assert.equal(info.priceNote, 'Стоимость указана за каменный портал с подиумом.');
  const plain = FireplaceModel.describeFireplace(FireplaceModel.readFireplaceConfig(doc(PORTAL), cladding.id));
  assert.deepEqual(plain.optionLabels, []);
  assert.equal(plain.priceNote, 'Стоимость указана за облицовку каминного короба.');
});

// ---- the model stays pure; every size has its «?» -----------------------------------

test('the model loads nothing else: no Three.js, scene, parts, pricing, slabs or rates', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'fireplace-model.js'), 'utf8').replace(/\/\/.*$/gm, '');
  assert.doesNotMatch(src, /require\(/);
  assert.doesNotMatch(src, /THREE|SceneLayout|ProductParts|Pricing|RateCatalog|WORK_RATES|slabs/);
});

test('every size has its «?» line: lower-case, one sentence, no long dash', () => {
  FireplaceModel.ALL_PARAMS.forEach(p => {
    assert.equal(typeof p.tip, 'string', p.key);
    assert.match(p.tip, /^[а-яё0-9]/, p.key);
    assert.match(p.tip, /\.$/, p.key);
    assert.doesNotMatch(p.tip, /—/, p.key);
  });
});
