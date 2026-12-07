// tests/fireplace-geometry.test.js
//
// «Камины», the one plan of stone plates (GeometryModel.fireplacePlan) and
// its 3D (SceneLayout), 2026-12-07 reference rework: the plates of the
// fireplace and of the podium, that their faces add up to the model's areas,
// that the fireplace stands on the podium, that the firebox insert (chamber,
// frame, glass, handle) sits inside the fireplace and is never stone, that
// the wall is whole, that no two faces share a plane, and that a fireplace
// never falls through to the countertop.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createFakeDoc } = require('./helpers/fake-dom.js');
const FireplaceModel = require('../fireplace-model.js');
const ConstructorState = require('../constructor-state.js');
const ProductTypes = require('../product-types.js');
const GeometryModel = require('../visualizer/geometry-model.js');
const SceneLayout = require('../visualizer/scene-layout.js');

const { PARAM_FIELDS, OPTION_FIELDS } = FireplaceModel;
const T = FireplaceModel.PLATE_THICKNESS_M;
const EPS = 1e-9;
const close = (a, b, msg) => assert.ok(Math.abs(a - b) < 1e-9, (msg || '') + ': ' + a + ' vs ' + b);

const portal = FireplaceModel.getTypeByKey('portal');
const cladding = FireplaceModel.getTypeByKey('cladding');

const PORTAL = { width: 1500, height: 1200, depth: 450, openingWidth: 700, openingHeight: 550, openingBottom: 150, shelfProjection: 60, podiumWidth: 1900, podiumProjection: 400, podiumHeight: 100 };
const CLADDING = { width: 1600, height: 2600, depth: 500, openingWidth: 700, openingHeight: 550, openingBottom: 500, shelfProjection: 60, podiumWidth: 2000, podiumProjection: 400, podiumHeight: 100 };

// Every combination: both kinds, the shelf and the podium on and off.
const VARIANTS = [];
[[portal, PORTAL], [cladding, CLADDING]].forEach(([type, sizes]) => [false, true].forEach(shelf => [false, true].forEach(podium => {
  VARIANTS.push({ name: type.key + (shelf ? '+shelf' : '') + (podium ? '+podium' : ''), type, sizes, options: { shelf, podium } });
})));
const variant = name => VARIANTS.find(v => v.name === name);

const toM = sizesMm => Object.fromEntries(Object.entries(sizesMm).map(([k, mm]) => [k, mm === '' ? null : mm / 1000]));

function planOf(v, overridesMm) {
  return GeometryModel.fireplacePlan(v.type, FireplaceModel.getForm(v.type), toM(Object.assign({}, v.sizes, overridesMm || {})), v.options);
}

// The whole path the page takes: page fields -> ConstructorState (through
// fireplace-model) -> GeometryModel -> SceneLayout.
function modelOf(v, overridesMm, typeId) {
  const values = { productSubcategory: { value: typeId || v.type.id } };
  Object.entries(Object.assign({}, v.sizes, overridesMm || {})).forEach(([k, mm]) => { values[PARAM_FIELDS[k]] = { value: mm === '' ? '' : String(mm) }; });
  Object.entries(v.options).forEach(([k, on]) => { values[OPTION_FIELDS[k]] = { checked: on }; });
  const doc = createFakeDoc(Object.assign({ width: { value: '650' }, length: { value: '2400' } }, values));
  const state = ConstructorState.readConstructorState({ doc, selectedProductKey: 'kaminy', product: ProductTypes.PRODUCTS.kaminy, stone: null, hasAdditionalWork: ProductTypes.hasAdditionalWork });
  return GeometryModel.buildGeometryModel(state);
}
const layoutOf = (v, overridesMm) => SceneLayout.buildSceneLayout(modelOf(v, overridesMm));

const extent = b => [0, 1, 2].map(i => [b.center[i] - b.size[i] / 2, b.center[i] + b.size[i] / 2]);
const AXES = { x: 0, y: 1, z: 2 };
const keys = plan => plan.plates.map(p => p.key);

// ---- A. the plates ----------------------------------------------------------------

const FRONT = ['fireplace-pier-left', 'fireplace-pier-right', 'fireplace-lintel', 'fireplace-plinth', 'fireplace-side-left', 'fireplace-side-right'];
const PODIUM_KEYS = ['podium-top', 'podium-front', 'podium-side-left', 'podium-side-right'];

test('A. a fireplace: front around the opening, two sides, the shelf or a top plate; the podium only when on', () => {
  VARIANTS.forEach(v => {
    const plan = planOf(v);
    assert.equal(plan.ok, true, v.name);
    assert.equal(plan.type, v.type.key);
    assert.deepEqual(plan.options, v.options);
    const expected = FRONT.concat(v.options.shelf ? 'fireplace-shelf' : 'fireplace-top', v.options.podium ? PODIUM_KEYS : []);
    assert.deepEqual(keys(plan), expected, v.name);
  });
});

test('A. no stone reveals in the opening: the firebox door fills it', () => {
  VARIANTS.forEach(v => assert.ok(!keys(planOf(v)).some(k => /opening|reveal|bottom-of-lintel/.test(k)), v.name));
});

test('A. an opening from the very bottom has no plinth -- never a zero-high plate', () => {
  const v = variant('portal+shelf');
  const plan = planOf(v, { openingBottom: 0 });
  assert.ok(!keys(plan).includes('fireplace-plinth'));
  plan.plates.forEach(p => assert.ok(p.widthM > 0 && p.size.every(s => s > 0), p.key));
  close(plan.areaM2, FireplaceModel.computeArea(portal, portal.forms[0], toM(Object.assign({}, PORTAL, { openingBottom: 0 })), v.options).areaM2);
});

test('A. every plate is one piece with a unique key, a label and a face ready for the cut', () => {
  VARIANTS.forEach(v => {
    const plates = planOf(v).plates;
    assert.equal(new Set(keys({ plates })).size, plates.length, v.name);
    plates.forEach(p => {
      assert.ok(p.label, p.key);
      assert.equal(p.count, 1, p.key);
      assert.ok(p.lengthM >= p.widthM && p.widthM > 0, p.key);
      close(p.areaM2, p.lengthM * p.widthM, p.key);
    });
  });
});

test('A. the podium plates carry their own rate (FIREPLACE-03); the fireplace\'s do not', () => {
  const plan = planOf(variant('portal+shelf+podium'));
  plan.plates.forEach(p => {
    const isPodium = p.key.startsWith('podium-');
    assert.equal(p.ownRate, isPodium ? 'FIREPLACE-03' : null, p.key);
    assert.equal(p.group, isPodium ? 'podium' : 'fireplace', p.key);
  });
});

// ---- B. areas -----------------------------------------------------------------------

test('B. the plates\' faces add up to the model\'s areas: the fireplace and the podium apart', () => {
  VARIANTS.forEach(v => {
    const plan = planOf(v);
    const model = FireplaceModel.computeArea(v.type, v.type.forms[0], toM(v.sizes), v.options);
    const sum = list => list.reduce((s, p) => s + p.areaM2, 0);
    close(plan.areaM2, model.areaM2, v.name + ' fireplace');
    close(plan.podiumAreaM2, model.podiumAreaM2, v.name + ' podium');
    close(sum(plan.plates.filter(p => !p.ownRate)), plan.areaM2, v.name);
    close(sum(plan.plates.filter(p => p.ownRate)), plan.podiumAreaM2, v.name);
  });
});

test('B. a plate\'s solid is its face, shortened by exactly one plate thickness where a neighbour covers its edge', () => {
  VARIANTS.forEach(v => planOf(v).plates.forEach(p => {
    const n = AXES[p.normal];
    close(p.size[n], T, p.key + ' is T thick');
    const inFace = p.size.filter((_, i) => i !== n).sort((a, b) => b - a);
    const face = [p.lengthM, p.widthM];
    const matches = (sides, f) => sides.every((s, i) => [0, T].some(trim => Math.abs(f[i] - trim - s) < EPS));
    assert.ok(matches(inFace, face) || matches(inFace, face.slice().reverse()), v.name + ' ' + p.key + ': ' + inFace + ' vs face ' + face);
  }));
});

test('B. every size changes the plates (and so the area); the opening\'s height above the bottom keeps the area', () => {
  const v = variant('portal+shelf+podium');
  const base = planOf(v);
  Object.keys(PORTAL).forEach(key => {
    const plan = planOf(v, { [key]: PORTAL[key] + 10 });
    assert.equal(plan.ok, true, key);
    const total = p => p.areaM2 + p.podiumAreaM2;
    if (key === 'openingBottom') close(total(plan), total(base), key + ' keeps the area');
    else assert.ok(Math.abs(total(plan) - total(base)) > 1e-6, key + ' changes the area');
    assert.notEqual(JSON.stringify(plan.plates), JSON.stringify(base.plates), key + ' moves a plate');
  });
});

// ---- C. where things stand ------------------------------------------------------------

test('C. against the wall (x = 0), on the floor -- or on the podium', () => {
  VARIANTS.forEach(v => {
    const plan = planOf(v);
    const y0 = v.options.podium ? 0.1 : 0;
    plan.plates.forEach(p => {
      const [x, y] = extent(p);
      assert.ok(x[0] >= -EPS, p.key + ' in front of the wall');
      assert.ok(y[0] >= -EPS, p.key + ' above the floor');
    });
    assert.ok(plan.plates.some(p => Math.abs(extent(p)[0][0]) < EPS), v.name + ' touches the wall');
    ['fireplace-pier-left', 'fireplace-side-right'].forEach(k => close(extent(plan.plates.find(p => p.key === k))[1][0], y0, v.name + ' ' + k + ' stands at ' + y0));
  });
});

test('C. the shelf lies on top and reaches o forward and to the sides; the podium Pd in front', () => {
  const plan = planOf(variant('portal+shelf+podium'));
  const [sx, sy, sz] = extent(plan.plates.find(p => p.key === 'fireplace-shelf'));
  close(sy[0], 0.1 + 1.2, 'on top of the fireplace');
  close(sx[1], 0.45 + 0.06); close(sz[0], -0.75 - 0.06); close(sz[1], 0.75 + 0.06);
  const [px, py, pz] = extent(plan.plates.find(p => p.key === 'podium-top'));
  close(px[1], 0.45 + 0.4); close(py[1], 0.1); close(pz[1], 0.95);
  const r = n => Math.round(n * 1e6) / 1e6;
  assert.deepEqual([plan.extent.widthM, plan.extent.heightM, plan.extent.depthM].map(r), [1.9, r(0.1 + 1.2 + T), 0.85]);
});

test('C. the depth is the depth from the wall: sides as deep as entered, the front at x = C', () => {
  const plan = planOf(variant('cladding'));
  const side = plan.plates.find(p => p.key === 'fireplace-side-left');
  close(side.lengthM, 2.6); close(side.widthM, 0.5);
  close(extent(plan.plates.find(p => p.key === 'fireplace-lintel'))[0][1], 0.5, 'the front face at the depth');
});

// ---- D. the firebox insert -------------------------------------------------------------

const INSERT = ['firebox', 'insert-frame-top', 'insert-frame-bottom', 'insert-frame-left', 'insert-frame-right', 'insert-glass', 'insert-handle'];

test('D. every fireplace has the insert: chamber, a frame of four bars, glass and a handle -- none of them stone', () => {
  VARIANTS.forEach(v => {
    const plan = planOf(v);
    assert.deepEqual(plan.visual.map(x => x.key), INSERT, v.name);
    assert.deepEqual([...new Set(plan.visual.map(x => x.role))], ['firebox', 'insert-frame', 'insert-glass'], v.name);
    assert.ok(!keys(plan).some(k => INSERT.includes(k)));
  });
});

test('D. the insert sits in the opening, inside the fireplace\'s depth, behind the stone front', () => {
  VARIANTS.forEach(v => {
    const plan = planOf(v);
    const s = toM(v.sizes);
    const y0 = v.options.podium ? s.podiumHeight : 0;
    const yB = y0 + s.openingBottom, yT = yB + s.openingHeight;
    plan.visual.forEach(part => {
      const [x, y, z] = extent(part);
      assert.ok(x[0] >= -EPS, v.name + ' ' + part.key + ' in front of the wall');
      const xMax = part.key === 'insert-handle' ? s.depth : s.depth - T;
      assert.ok(x[1] <= xMax + EPS, v.name + ' ' + part.key + ' behind the front');
      assert.ok(y[0] >= yB - EPS && y[1] <= yT + EPS, v.name + ' ' + part.key + ' within the opening\'s height');
      assert.ok(z[0] >= -s.openingWidth / 2 - EPS && z[1] <= s.openingWidth / 2 + EPS, v.name + ' ' + part.key + ' within its width');
    });
    // The chamber reaches back toward the wall: as deep as the fireplace allows.
    const [cx] = extent(plan.visual.find(p => p.key === 'firebox'));
    assert.ok(cx[1] - cx[0] >= 0.12 - EPS, v.name + ' chamber depth');
  });
});

test('D. the opening\'s height above the bottom moves the insert with it', () => {
  const v = variant('cladding');
  const fb = plan => extent(plan.visual.find(p => p.key === 'insert-frame-bottom'));
  close(fb(planOf(v, { openingBottom: 100 }))[1][0], 0.1);
  close(fb(planOf(v, { openingBottom: 600 }))[1][0], 0.6);
});

// ---- E. the scene -----------------------------------------------------------------------

test('E. in the scene: exactly the plates are stone; the insert is visualOnly; the wall is whole and behind', () => {
  VARIANTS.forEach(v => {
    const plan = planOf(v);
    const layout = layoutOf(v);
    const stone = layout.parts.filter(p => p.role === 'stone');
    assert.deepEqual(stone.map(p => p.name), keys(plan), v.name);
    stone.forEach(p => assert.ok(!p.visualOnly, p.name));
    const visual = layout.parts.filter(p => p.visualOnly);
    assert.deepEqual(visual.map(p => p.name), INSERT, v.name);
    const walls = layout.parts.filter(p => p.name === 'fireplace-wall');
    assert.equal(walls.length, 1, v.name + ': one whole wall');
    assert.equal(walls[0].role, 'context');
    assert.ok(extent(walls[0])[0][1] <= EPS, v.name + ': the wall is behind x = 0');
    assert.equal(layout.parts.length, stone.length + visual.length + 1, v.name + ': nothing else');
  });
});

// Every face of every box of the scene: two faces facing the same way must
// never lie in one plane over the same area (they would flicker), and no two
// boxes may overlap in volume.
function assertNoCoplanarFaces(parts, label) {
  const boxes = parts.filter(p => p.kind === 'box').map(p => ({ name: p.name || p.role, e: extent(p) }));
  const overlap = (a, b) => Math.min(a[1], b[1]) - Math.max(a[0], b[0]);
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const A = boxes[i], B = boxes[j];
      const vol = [0, 1, 2].map(k => overlap(A.e[k], B.e[k]));
      assert.ok(!(vol[0] > EPS && vol[1] > EPS && vol[2] > EPS), label + ': ' + A.name + ' and ' + B.name + ' overlap');
      for (let axis = 0; axis < 3; axis++) {
        const others = [0, 1, 2].filter(k => k !== axis);
        const shared = overlap(A.e[others[0]], B.e[others[0]]) > EPS && overlap(A.e[others[1]], B.e[others[1]]) > EPS;
        if (!shared) continue;
        [0, 1].forEach(side => {
          assert.ok(Math.abs(A.e[axis][side] - B.e[axis][side]) > EPS,
            label + ': ' + A.name + ' and ' + B.name + ' share a face (axis ' + 'xyz'[axis] + ', ' + (side ? '+' : '-') + ')');
        });
      }
    }
  }
}

test('E. no two faces share a plane: plates, insert and wall, every variant and at the limits', () => {
  VARIANTS.forEach(v => assertNoCoplanarFaces(layoutOf(v).parts, v.name));
  const v = variant('portal+shelf+podium');
  assertNoCoplanarFaces(layoutOf(v, { openingBottom: 0 }).parts, 'opening from the bottom');
  assertNoCoplanarFaces(layoutOf(v, { openingWidth: 1380, openingHeight: 990 }).parts, 'at the plate limits');
  assertNoCoplanarFaces(layoutOf(v, { podiumWidth: 1500, podiumProjection: 40, podiumHeight: 40 }).parts, 'podium at its limits');
  assertNoCoplanarFaces(layoutOf(variant('cladding'), { depth: 300 }).parts, 'the shallowest fireplace');
});

test('E. the check catches a face laid over another (control)', () => {
  const parts = layoutOf(variant('portal+podium')).parts.slice();
  const front = parts.find(p => p.name === 'podium-front');
  parts.push(Object.assign({}, front, { name: 'flush' }));
  assert.throws(() => assertNoCoplanarFaces(parts, 'control'));
});

// ---- F. impossible sizes and placeholders ------------------------------------------------

test('F. sizes the model rejects get no plan: its violations, no plates, no insert', () => {
  const plan = planOf(variant('portal+shelf'), { openingWidth: 1600 });
  assert.equal(plan.ok, false);
  assert.deepEqual(plan.plates, []);
  assert.deepEqual(plan.visual, []);
  assert.deepEqual(plan.violations.map(x => x.rule), ['openingWidth']);
  const shallow = planOf(variant('portal'), { depth: 200 });
  assert.deepEqual(shallow.violations.map(x => x.rule), ['depth']);
});

test('F. the 3D never draws an impossible fireplace: the kind\'s placeholder with the client\'s options instead', () => {
  const v = variant('cladding+podium');
  const model = modelOf(v, { width: '' });
  assert.equal(model.fireplace.placeholder, true);
  assert.equal(model.fireplace.plan.ok, true);
  assert.deepEqual(model.fireplace.options, { shelf: false, podium: true });
  assert.ok(keys(model.fireplace.plan).includes('podium-top'));
  close(model.fireplace.params.height, cladding.placeholders.height / 1000);
  const real = modelOf(v);
  assert.equal(real.fireplace.placeholder, false);
  close(real.fireplace.params.width, 1.6);
});

test('F. an old FIREPLACE-03 link builds a portal standing on a podium', () => {
  const model = modelOf(variant('portal+shelf'), {}, 'FIREPLACE-03');
  assert.equal(model.fireplace.type, 'portal');
  assert.equal(model.fireplace.placeholder, false);
  assert.deepEqual(model.fireplace.options, { shelf: true, podium: true });
  assert.ok(keys(model.fireplace.plan).includes('podium-front'));
});

// ---- G. never the countertop --------------------------------------------------------------

test('G. a fireplace is never drawn as a countertop -- not even without a plan', () => {
  VARIANTS.forEach(v => {
    const layout = layoutOf(v);
    assert.ok(!layout.parts.some(p => p.kind === 'prism'), v.name);
    assert.ok(layout.parts.every(p => p.role !== 'stone' || /^(fireplace|podium)-/.test(p.name)), v.name);
  });
  const model = modelOf(variant('portal'));
  assert.deepEqual(SceneLayout.buildSceneLayout(Object.assign({}, model, { fireplace: null })).parts, []);
  const slab = SceneLayout.buildSceneLayout(Object.assign({}, model, { productKey: 'stoleshnitsa_kuhnya', fireplace: null }));
  assert.ok(slab.parts.some(p => p.kind === 'prism' && p.role === 'stone'));
});

test('the geometry model carries the fireplace only for «kaminy», with its own camera angle', () => {
  const model = modelOf(variant('cladding'));
  assert.equal(model.productKey, 'kaminy');
  assert.equal(model.cameraPreset, 'front');
  assert.equal(model.fireplace.type, 'cladding');
  assert.equal(model.fireplace.form, 'cladding');
  assert.equal(model.facade, null);
  Object.keys(ProductTypes.PRODUCTS).filter(key => key !== 'kaminy').forEach(key => {
    const doc = createFakeDoc({ width: { value: '650' }, length: { value: '2400' } });
    const state = ConstructorState.readConstructorState({ doc, selectedProductKey: key, product: ProductTypes.PRODUCTS[key], stone: null, hasAdditionalWork: ProductTypes.hasAdditionalWork });
    assert.equal(GeometryModel.buildGeometryModel(state).fireplace, null, key);
  });
});
