// tests/visualizer-scene.test.js
//
// Geometry/data invariants of the 3D presentation: what SceneLayout puts in
// the scene, where, and whether CameraFraming keeps all of it in frame.
// No pixels -- the renderer (three-scene.js) only draws these parts.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createFakeDoc } = require('./helpers/fake-dom.js');
const ConstructorState = require('../constructor-state.js');
const ProductTypes = require('../product-types.js');
const GeometryModel = require('../visualizer/geometry-model.js');
const SceneLayout = require('../visualizer/scene-layout.js');
const CameraFraming = require('../visualizer/camera-framing.js');
const { CAMERA_PRESETS } = require('../visualizer/constants.js');

const { PRODUCTS, hasAdditionalWork } = ProductTypes;

function modelFor(productKey, values) {
  const doc = createFakeDoc(Object.assign({ width: { value: '650' }, length: { value: '2400' } }, values));
  const state = ConstructorState.readConstructorState({ doc, selectedProductKey: productKey, product: PRODUCTS[productKey], stone: null, hasAdditionalWork });
  return GeometryModel.buildGeometryModel(state);
}

function layoutFor(productKey, values) {
  return SceneLayout.buildSceneLayout(modelFor(productKey, values));
}

function named(layout, name) {
  return layout.parts.filter(p => p.name === name);
}

function extent(points) {
  const xs = points.map(p => p[0]), zs = points.map(p => p[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
}

function contains(bounds, part) {
  const e = part.kind === 'prism' ? extent(part.outline) : null;
  if (!e) return true;
  return e.x0 >= bounds.min[0] - 1e-9 && e.x1 <= bounds.max[0] + 1e-9 && e.z0 >= bounds.min[2] - 1e-9 && e.z1 <= bounds.max[2] + 1e-9
    && part.y0 >= bounds.min[1] - 1e-9 && part.y1 <= bounds.max[1] + 1e-9;
}

const L_SHAPE = { productShape: { value: 'lshape' }, 'wing-width': { value: '600' }, 'wing-length': { value: '1400' } };
const ISLAND = { 'extra-ostrov-width': { value: '900' }, 'extra-ostrov-length': { value: '1800' } };
const BAR = { 'extra-bar-standard-width': { value: '500' }, 'extra-bar-standard-length': { value: '1200' } };

// 1-5. bounds ----------------------------------------------------------------

test('straight countertop: bounds are exactly the slab (650 deep x 2400 run), centred on the origin', () => {
  const { bounds } = layoutFor('stoleshnitsa_kuhnya', {});
  assert.ok(Math.abs(bounds.max[0] - bounds.min[0] - 0.65) < 1e-9);
  assert.ok(Math.abs(bounds.max[2] - bounds.min[2] - 2.4) < 1e-9);
  assert.ok(Math.abs(bounds.min[2] + 1.2) < 1e-9);
});

test('L-shape: the wing extends the bounds into the room (X+) and sits flush at one end of the run', () => {
  const layout = layoutFor('stoleshnitsa_kuhnya', Object.assign({ 'shape-corner': { value: 'right' } }, L_SHAPE));
  const wing = named(layout, 'wing')[0];
  const e = extent(wing.outline);
  assert.ok(Math.abs(e.x0 - 0.325) < 1e-9, 'wing starts at the main run\'s room-side edge');
  assert.ok(Math.abs(e.x1 - (0.325 + 1.4)) < 1e-9);
  assert.ok(Math.abs(e.z0 + 1.2) < 1e-9 && Math.abs(e.z1 - (-1.2 + 0.6)) < 1e-9, 'right corner: flush with the -Z end');
  assert.ok(contains(layout.bounds, wing));
});

test('L-shape "угол слева" puts the wing at the other end -- never through the wall (X-)', () => {
  const left = named(layoutFor('stoleshnitsa_kuhnya', Object.assign({ 'shape-corner': { value: 'left' } }, L_SHAPE)), 'wing')[0];
  const e = extent(left.outline);
  assert.ok(e.x0 >= 0.325 - 1e-9, 'wing is on the room side');
  assert.ok(Math.abs(e.z1 - 1.2) < 1e-9);
});

test('island is included in the bounds, sits across a walkway on the room side, and never overlaps an L wing', () => {
  const layout = layoutFor('stoleshnitsa_kuhnya', Object.assign({}, L_SHAPE, ISLAND));
  const island = extent(named(layout, 'island')[0].outline);
  const wing = extent(named(layout, 'wing')[0].outline);
  assert.ok(contains(layout.bounds, named(layout, 'island')[0]));
  assert.ok(island.x0 > 0.325, 'island is on the room side');
  const overlapX = island.x0 < wing.x1 && wing.x0 < island.x1;
  const overlapZ = island.z0 < wing.z1 && wing.z0 < island.z1;
  assert.ok(!(overlapX && overlapZ), 'island and wing must not occupy the same floor');
});

// The bar counter (2026-10-11, the owner's choice: concept A): a peninsula
// that leaves the run at its free end and goes out into the room (+X), never
// behind the wall; a step higher than the worktop, on a stone panel at each
// end down to the floor -- so it reads as a bar, not as more countertop.
const U_SHAPE = { productShape: { value: 'ushape' }, 'wing-width': { value: '600' }, 'wing-length': { value: '1400' } };
const overlaps = (a, b) => a.x0 < b.x1 - 1e-9 && b.x0 < a.x1 - 1e-9 && a.z0 < b.z1 - 1e-9 && b.z0 < a.z1 - 1e-9;

test('bar counter: a raised peninsula into the room at the free end of the run, on a stone panel at each end; never behind the wall', () => {
  const main = layout => extent(named(layout, 'main')[0].outline);
  const check = (layout, label) => {
    const barPart = named(layout, 'bar')[0];
    const bar = extent(barPart.outline);
    const m = main(layout);
    assert.ok(bar.x0 >= m.x1 - 1e-9, label + ': out from the front edge, never behind the wall');
    assert.ok(Math.abs((bar.x1 - bar.x0) - 1.2) < 1e-9 && Math.abs((bar.z1 - bar.z0) - 0.5) < 1e-9, label + ': runs 1.2 m into the room, 0.5 m deep');
    const worktop = named(layout, 'main')[0].y1;
    assert.ok(barPart.y0 > worktop + 0.1, label + ': a step above the worktop');
    const legs = layout.parts.filter(p => p.name === 'bar-leg');
    assert.equal(legs.length, 2, label + ': a stone panel at each end');
    legs.forEach(leg => {
      assert.ok(Math.abs((leg.center[1] - leg.size[1] / 2) - named(layout, 'main')[0].y0) < 1e-9, label + ': down to the floor');
      assert.ok(Math.abs((leg.center[1] + leg.size[1] / 2) - barPart.y0) < 1e-9, label + ': up to the bar');
    });
    assert.ok(contains(layout.bounds, barPart), label + ': in the frame');
    return bar;
  };
  const straight = check(layoutFor('stoleshnitsa_kuhnya', BAR), 'straight');
  assert.ok(Math.abs(straight.z1 - 1.2) < 1e-9, 'straight: flush with the +Z end');
  ['left', 'right'].forEach(corner => {
    const layout = layoutFor('stoleshnitsa_kuhnya', Object.assign({ 'shape-corner': { value: corner } }, L_SHAPE, BAR));
    const bar = check(layout, 'Г ' + corner);
    const wing = extent(named(layout, 'wing')[0].outline);
    assert.ok(wing.z1 > 0 ? Math.abs(bar.z0 + 1.2) < 1e-9 : Math.abs(bar.z1 - 1.2) < 1e-9, corner + ': at the end the wing does not use');
  });
  // П: no free end on the run -- the bar carries on from the tip of the +Z wing.
  const u = layoutFor('stoleshnitsa_kuhnya', Object.assign({}, U_SHAPE, BAR));
  const bar = extent(named(u, 'bar')[0].outline);
  const plusWing = named(u, 'wing').map(w => extent(w.outline)).find(w => w.z1 > 0);
  assert.ok(Math.abs(bar.x0 - plusWing.x1) < 1e-9 && Math.abs(bar.z1 - plusWing.z1) < 1e-9, 'П: from the tip of the +Z wing');
});

test('bar counter: the longer side runs into the room whichever field it was typed in', () => {
  const swapped = { 'extra-bar-standard-width': { value: '1200' }, 'extra-bar-standard-length': { value: '500' } };
  assert.deepEqual(extent(named(layoutFor('stoleshnitsa_kuhnya', swapped), 'bar')[0].outline), extent(named(layoutFor('stoleshnitsa_kuhnya', BAR), 'bar')[0].outline));
});

test('bar counter «Сложная»: the room-side end is a half-round', () => {
  const layout = layoutFor('stoleshnitsa_kuhnya', { 'extra-bar-complex-width': { value: '500' }, 'extra-bar-complex-length': { value: '1200' } });
  const bar = named(layout, 'bar')[0];
  const e = extent(bar.outline);
  const far = bar.outline.filter(p => p[0] > e.x1 - 0.25 + 1e-9);
  assert.ok(far.length > 4, 'many points on the far end: it is round');
  assert.ok(bar.outline.every(p => p[0] >= e.x0 - 1e-9));
});

test('bar counter + island: they never stand on the same floor, whatever the shape', () => {
  [['straight', {}], ['Г left', Object.assign({ 'shape-corner': { value: 'left' } }, L_SHAPE)], ['Г right', Object.assign({ 'shape-corner': { value: 'right' } }, L_SHAPE)], ['П', U_SHAPE]].forEach(([label, shape]) => {
    const layout = layoutFor('stoleshnitsa_kuhnya', Object.assign({}, shape, ISLAND, BAR));
    const island = extent(named(layout, 'island')[0].outline);
    const bar = extent(named(layout, 'bar')[0].outline);
    assert.ok(!overlaps(island, bar), label + ': island clear of the bar');
    named(layout, 'wing').forEach(w => assert.ok(!overlaps(island, extent(w.outline)), label + ': island clear of the wing'));
    assert.ok(contains(layout.bounds, named(layout, 'island')[0]), label + ': island in the frame');
  });
  // Without a bar the island stands where it always did.
  const alone = extent(named(layoutFor('stoleshnitsa_kuhnya', ISLAND), 'island')[0].outline);
  assert.ok(Math.abs((alone.z0 + alone.z1) / 2) < 1e-9);
});

test('wall panel is real geometry on the wall side, included in the bounds; with a backsplash it stands behind it (no z-fighting)', () => {
  const layout = layoutFor('stoleshnitsa_kuhnya', {
    'extra-wallpanel-width': { value: '900' }, 'extra-wallpanel-length': { value: '2400' },
    'extra-fartuk-width': { value: '600' }, 'extra-fartuk-length': { value: '2400' },
  });
  const boxes = layout.parts.filter(p => p.kind === 'box' && p.role === 'stone');
  assert.equal(boxes.length, 2);
  const [backsplash, panel] = boxes;
  assert.ok(panel.center[0] < backsplash.center[0], 'panel is on the wall, backsplash in front of it');
  assert.ok(panel.center[0] < -0.325 && backsplash.center[0] < -0.325, 'both on the wall side (X-)');
  assert.ok(Math.abs(panel.size[2] - 2.4) < 1e-9, 'runs along the length, not the depth');
  assert.ok(layout.bounds.max[1] >= 0.02 + 0.9 - 1e-9, 'bounds include the panel height');
});

test('curb sits ON the countertop along the wall edge, not floating behind it', () => {
  const layout = layoutFor('stoleshnitsa_kuhnya', { 'extra-bortik': { value: '1200' } });
  const curb = layout.parts.find(p => p.kind === 'box');
  assert.ok(curb.center[0] - curb.size[0] / 2 >= -0.325 - 1e-9, 'inside the slab footprint');
  assert.ok(curb.center[1] - curb.size[1] / 2 >= 0.02 - 1e-9, 'on top of the slab');
  assert.ok(Math.abs(curb.size[2] - 1.2) < 1e-9);
});

test('a curb/backsplash/wall panel longer than the run is drawn along the run only, never hanging past its ends', () => {
  const layout = layoutFor('stoleshnitsa_vannaya', {
    length: { value: '1600' }, 'extra-bortik': { value: '2400' },
    'extra-fartuk-width': { value: '300' }, 'extra-fartuk-length': { value: '3000' },
  });
  layout.parts.filter(p => p.kind === 'box').forEach(b => {
    assert.ok(b.size[2] <= 1.6 + 1e-9, 'drawn length is capped at the 1.6 m run');
  });
  // The real entered length is untouched in the model the Result reads.
  assert.equal(modelFor('stoleshnitsa_vannaya', { length: { value: '1600' }, 'extra-bortik': { value: '2400' } }).curb.lengthM, 2.4);
});

test('context-heavy products keep more of the frame free so the wall/window reads; countertops stay tight', () => {
  assert.equal(layoutFor('stoleshnitsa_kuhnya', {}).framePadding, 0.1);
  assert.ok(layoutFor('panno', {}).framePadding > layoutFor('stena', {}).framePadding);
  assert.ok(layoutFor('podokonnik', {}).framePadding > 0.1);
});

// 6. camera framing ------------------------------------------------------------

test('camera framing keeps every secondary object in view: L + island + bar + wall panel, every preset, several aspects', () => {
  const layout = layoutFor('stoleshnitsa_kuhnya', Object.assign({}, L_SHAPE, ISLAND, BAR, {
    'extra-wallpanel-width': { value: '900' }, 'extra-wallpanel-length': { value: '2400' },
  }));
  Object.keys(CAMERA_PRESETS).forEach(name => {
    [0.75, 4 / 3, 16 / 10, 2].forEach(aspect => {
      const fit = CameraFraming.fitCamera({ bounds: layout.bounds, direction: CAMERA_PRESETS[name].direction, fovDeg: 32, aspect, padding: 0.1 });
      assert.ok(CameraFraming.cornersInView({ bounds: layout.bounds, position: fit.position, target: fit.target, fovDeg: 32, aspect }), name + ' @' + aspect);
    });
  });
});

test('framing is tight: a bigger model is framed from farther away, the same model never floats in a huge margin', () => {
  const small = layoutFor('stoleshnitsa_vannaya', { width: { value: '500' }, length: { value: '900' } }).bounds;
  const big = layoutFor('stoleshnitsa_kuhnya', Object.assign({}, L_SHAPE, ISLAND)).bounds;
  const dir = CAMERA_PRESETS.iso.direction;
  const dSmall = CameraFraming.fitCamera({ bounds: small, direction: dir, fovDeg: 32, aspect: 1.6, padding: 0.1 }).distance;
  const dBig = CameraFraming.fitCamera({ bounds: big, direction: dir, fovDeg: 32, aspect: 1.6, padding: 0.1 }).distance;
  assert.ok(dBig > dSmall * 1.5);
  // With no padding the fit touches the frustum: shrinking the distance by 5% must crop.
  const exact = CameraFraming.fitCamera({ bounds: big, direction: dir, fovDeg: 32, aspect: 1.6, padding: 0 });
  const closer = exact.target.map((t, i) => t + (exact.position[i] - t) * 0.95);
  assert.equal(CameraFraming.cornersInView({ bounds: big, position: closer, target: exact.target, fovDeg: 32, aspect: 1.6 }), false);
});

test('the camera targets the centre of the whole composition, not the main slab\'s origin', () => {
  const { bounds } = layoutFor('stoleshnitsa_kuhnya', ISLAND);
  const fit = CameraFraming.fitCamera({ bounds, direction: [1, 0.8, 1], fovDeg: 32, aspect: 1.5, padding: 0.1 });
  assert.ok(fit.target[0] > 0.5, 'shifted toward the island');
});

// 7-9. sink and holes ------------------------------------------------------------

test('sink and cooktop share the run without overlapping, and both stay inside the slab', () => {
  [2.4, 1.8, 1.4].forEach(L => {
    const m = modelFor('stoleshnitsa_kuhnya', { length: { value: String(L * 1000) }, 'cut-sink-undermount': { value: '1' }, 'cut-cooktop': { value: '1' } });
    const s = m.sink.cut, c = m.cooktop.cut;
    [s, c].forEach(cut => {
      assert.ok(cut.xM - cut.widthM / 2 >= -1e-9 && cut.xM + cut.widthM / 2 <= m.widthM + 1e-9);
      assert.ok(cut.zM - cut.lengthM / 2 >= -1e-9 && cut.zM + cut.lengthM / 2 <= m.lengthM + 1e-9);
    });
    assert.ok(Math.abs(s.zM - c.zM) >= (s.lengthM + c.lengthM) / 2, 'L=' + L + ': no overlap along the run');
  });
});

test('a sink is clamped inside even a tiny slab', () => {
  const m = modelFor('stoleshnitsa_vannaya', { width: { value: '300' }, length: { value: '350' }, 'cut-sink-overlay': { value: '1' } });
  const s = m.sink.cut;
  assert.ok(s.xM - s.widthM / 2 >= -1e-9 && s.xM + s.widthM / 2 <= 0.3 + 1e-9);
  assert.ok(s.zM - s.lengthM / 2 >= -1e-9 && s.zM + s.lengthM / 2 <= 0.35 + 1e-9);
});

test('hole placement is deterministic: the same state always gives the same positions', () => {
  const values = { 'cut-sink-undermount': { value: '1' }, 'hole-mixer': { value: '1' }, 'hole-dispenser': { value: '1' }, 'hole-socket': { value: '1' } };
  assert.deepEqual(modelFor('stoleshnitsa_kuhnya', values).holes, modelFor('stoleshnitsa_kuhnya', values).holes);
});

test('holes never overlap each other or the sink opening -- the slab outline stays valid (no intersecting holes)', () => {
  const variants = [
    { width: { value: '650' } }, { width: { value: '500' } }, { width: { value: '450' }, length: { value: '900' } },
  ];
  variants.forEach(dims => {
    const layout = layoutFor('stoleshnitsa_vannaya', Object.assign({
      'cut-sink-undermount': { value: '1' }, 'hole-mixer': { value: '1' }, 'hole-dispenser': { value: '1' }, 'hole-socket': { value: '1' },
    }, dims));
    const holes = named(layout, 'main')[0].holes;
    const shapes = holes.map(h => h.rect
      ? { x0: h.rect.x - h.rect.w / 2, x1: h.rect.x + h.rect.w / 2, z0: h.rect.z - h.rect.l / 2, z1: h.rect.z + h.rect.l / 2 }
      : { x0: h.circle.x - h.circle.r, x1: h.circle.x + h.circle.r, z0: h.circle.z - h.circle.r, z1: h.circle.z + h.circle.r });
    for (let i = 0; i < shapes.length; i++) {
      for (let j = i + 1; j < shapes.length; j++) {
        const a = shapes[i], b = shapes[j];
        assert.ok(!(a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1), JSON.stringify(dims) + ': holes ' + i + '/' + j + ' overlap');
      }
    }
  });
});

test('sink types read differently: undermount = steel bowl under a clean opening, overlay = steel rim on top, integrated = stone bowl', () => {
  const kinds = type => layoutFor('stoleshnitsa_kuhnya', { ['cut-sink-' + type]: { value: '1' } }).parts.filter(p => p.name && p.name.startsWith('sink')).map(p => p.name + ':' + p.role);
  assert.deepEqual(kinds('undermount'), ['sink:metal']);
  assert.deepEqual(kinds('overlay'), ['sink-rim:metal', 'sink:metal']);
  assert.deepEqual(kinds('integrated'), ['sink:stone']);
});

// 10-11. steps / stairs ------------------------------------------------------

test('steps: the configured size is ONE tread -- every tread is lengthM across by widthM deep, each a rise higher', () => {
  const layout = layoutFor('stupeni', { width: { value: '350' }, length: { value: '1200' } });
  const treads = named(layout, 'tread');
  assert.ok(treads.length >= 3);
  treads.forEach((t, i) => {
    const e = extent(t.outline);
    assert.ok(Math.abs((e.z1 - e.z0) - 1.2) < 1e-9, 'across');
    assert.ok(Math.abs((e.x1 - e.x0) - 0.35) < 1e-9, 'deep');
    if (i > 0) assert.ok(t.y1 > treads[i - 1].y1, 'climbs');
  });
  assert.equal(named(layout, 'riser').length, 0, 'no stone risers unless chosen');
  assert.ok(named(layout, 'body').length > 0, 'treads rest on a stair structure');
});

test('steps "с подступенками": one stone riser per tread, filling the height under its front edge', () => {
  const layout = layoutFor('stupeni', { width: { value: '350' }, length: { value: '1200' }, 'stupeni-riser': { checked: true } });
  const treads = named(layout, 'tread'), risers = named(layout, 'riser');
  assert.equal(risers.length, treads.length);
  risers.forEach((r, i) => {
    assert.equal(r.role, 'stone');
    assert.ok(Math.abs(r.y1 - treads[i].y0) < 1e-9, 'riser reaches the underside of its tread');
    assert.ok(r.y1 - r.y0 > 0.1);
  });
});

test('steps variants from the real "type" selection: winder fans around a pivot, radius bulges the front edge', () => {
  const winder = named(layoutFor('stupeni', { productSubcategory: { value: 'STEP-02' } }), 'tread');
  const rects = named(layoutFor('stupeni', { productSubcategory: { value: 'STEP-01' } }), 'tread');
  const radius = named(layoutFor('stupeni', { productSubcategory: { value: 'STEP-03' } }), 'tread');
  assert.equal(rects[0].outline.length, 4);
  assert.ok(radius[0].outline.length > 4, 'arc front edge');
  const heading = t => { const e = extent(t.outline); return Math.atan2((e.z0 + e.z1) / 2, (e.x0 + e.x1) / 2); };
  assert.notEqual(heading(winder[0]).toFixed(3), heading(winder[winder.length - 1]).toFixed(3), 'winder treads turn');
});

test('stairs (лестница): the client\'s number of treads covers the walking length, risers in stone only with the risers flag', () => {
  const plain = layoutFor('lestnitsa', { width: { value: '1000' }, length: { value: '3000' }, 'step-count': { value: '10' }, productSubcategory: { value: 'STAIR-01' } });
  const withRisers = layoutFor('lestnitsa', { width: { value: '1000' }, length: { value: '3000' }, 'step-count': { value: '10' }, productSubcategory: { value: 'STAIR-01' }, 'stair-risers': { checked: true } });
  const treads = named(plain, 'tread');
  assert.equal(treads.length, 10);
  const run = extent([].concat(...treads.map(t => t.outline)));
  assert.ok(Math.abs((run.x1 - run.x0) - 3) < 1e-9);
  assert.equal(named(plain, 'riser').length, 0);
  assert.equal(named(withRisers, 'riser').length, 10);
});

test('stair risers are the #stair-risers flag: STAIR-01 draws riser parts with it, none without', () => {
  const base = { width: { value: '1000' }, length: { value: '3000' }, 'step-count': { value: '10' }, productSubcategory: { value: 'STAIR-01' }, 'riser-height': { value: '170' } };
  const on = layoutFor('lestnitsa', Object.assign({ 'stair-risers': { checked: true } }, base));
  const off = layoutFor('lestnitsa', Object.assign({ 'stair-risers': { checked: false } }, base));
  assert.ok(named(on, 'riser').length > 0);
  assert.equal(named(off, 'riser').length, 0);
  assert.equal(modelFor('lestnitsa', Object.assign({ 'stair-risers': { checked: true } }, base)).stairs.risers, true);
  assert.equal(modelFor('lestnitsa', base).stairs.risers, false);
});

test('stairs shapes: Г has a landing and turns, П has a landing twice as wide, spiral winds around a column', () => {
  const l = layoutFor('lestnitsa', { width: { value: '1000' }, length: { value: '3000' }, productSubcategory: { value: 'STAIR-03' } });
  const u = layoutFor('lestnitsa', { width: { value: '1000' }, length: { value: '3000' }, productSubcategory: { value: 'STAIR-05' } });
  const spiral = layoutFor('lestnitsa', { width: { value: '1000' }, length: { value: '3000' }, productSubcategory: { value: 'STAIR-07' } });
  assert.equal(named(l, 'landing').length, 1);
  const uLanding = extent(named(u, 'landing')[0].outline);
  assert.ok(uLanding.z1 - uLanding.z0 > 2);
  assert.equal(named(spiral, 'column').length, 1);
});

// product presentation ----------------------------------------------------------

test('panel/wall/facade stand vertical; floor lies flat with the chosen layout\'s joints; the sill sits in a window opening', () => {
  const panno = layoutFor('panno', { width: { value: '800' }, length: { value: '1200' } });
  const stone = panno.parts.find(p => p.role === 'stone');
  assert.ok(stone.size[1] > stone.size[0], 'panno is upright');
  assert.ok(panno.parts.some(p => p.role === 'context'), 'hung on a wall');
  assert.equal(panno.bounds.max[0] - panno.bounds.min[0] < 0.1, true, 'context wall is not part of the framed bounds');

  const stena = layoutFor('stena', { length: { value: '2700' }, width: { value: '4000' }, productSubcategory: { value: 'WALL-01' } });
  const wall = stena.parts.find(p => p.role === 'stone');
  assert.ok(Math.abs(wall.size[1] - 2.7) < 1e-9 && Math.abs(wall.size[2] - 4) < 1e-9, 'height = "Высота стены", run = "Ширина стены"');
  assert.ok(stena.parts.some(p => p.kind === 'seams'));

  const floorStraight = layoutFor('pol', { width: { value: '3000' }, length: { value: '4000' }, productSubcategory: { value: 'FLOOR-01' } });
  const floorPattern = layoutFor('pol', { width: { value: '3000' }, length: { value: '4000' }, productSubcategory: { value: 'FLOOR-04' } });
  assert.ok(floorStraight.parts.some(p => p.kind === 'seams'));
  assert.ok(floorPattern.parts.some(p => p.kind === 'seams'), '«По рисунку» draws its border band');

  const sill = layoutFor('podokonnik', { width: { value: '300' }, length: { value: '1500' } });
  assert.ok(sill.parts.some(p => p.role === 'context-glass'), 'window glass above the sill');
  assert.ok(Math.abs(sill.bounds.max[0] - sill.bounds.min[0] - 0.3) < 0.01, 'framing is on the sill, not the wall');
});

test('every product produces a non-empty layout with finite bounds', () => {
  Object.keys(PRODUCTS).forEach(key => {
    const layout = layoutFor(key, {});
    assert.ok(layout.parts.length > 0, key);
    layout.bounds.min.concat(layout.bounds.max).forEach(v => assert.ok(Number.isFinite(v), key));
    assert.ok(Number.isFinite(layout.floorY), key);
  });
});

// 12-13. product switching / Result reframing ------------------------------------

test('decideCameraAction: first model or a product switch resets, a size change refits, a detail change keeps the camera', () => {
  const kitchen = layoutFor('stoleshnitsa_kuhnya', {}).bounds;
  const kitchenHoles = layoutFor('stoleshnitsa_kuhnya', { 'hole-mixer': { value: '1' } }).bounds;
  const kitchenLonger = layoutFor('stoleshnitsa_kuhnya', { length: { value: '3200' } }).bounds;
  const bath = layoutFor('stoleshnitsa_vannaya', {}).bounds;
  const d = (prevKey, nextKey, prev, next, hasPrevious) => CameraFraming.decideCameraAction({ previousProductKey: prevKey, nextProductKey: nextKey, previousBounds: prev, nextBounds: next, hasPrevious });
  assert.equal(d(null, 'stoleshnitsa_kuhnya', null, kitchen, false), 'reset');
  assert.equal(d('stoleshnitsa_kuhnya', 'stoleshnitsa_vannaya', kitchen, bath, true), 'reset');
  assert.equal(d('stoleshnitsa_vannaya', 'stoleshnitsa_kuhnya', bath, kitchen, true), 'reset');
  assert.equal(d('stoleshnitsa_kuhnya', 'stoleshnitsa_kuhnya', kitchen, kitchenLonger, true), 'refit');
  assert.equal(d('stoleshnitsa_kuhnya', 'stoleshnitsa_kuhnya', kitchen, kitchenHoles, true), 'keep');
});

test('Result framing (resetView = product preset + fit) contains the whole final configuration for every product\'s own preset', () => {
  Object.keys(PRODUCTS).forEach(key => {
    const model = modelFor(key, Object.assign({}, key === 'stoleshnitsa_kuhnya' ? Object.assign({}, L_SHAPE, ISLAND, BAR) : {}));
    const { bounds } = SceneLayout.buildSceneLayout(model);
    const direction = CAMERA_PRESETS[model.cameraPreset].direction;
    [16 / 10, 4 / 3].forEach(aspect => {
      const fit = CameraFraming.fitCamera({ bounds, direction, fovDeg: 32, aspect, padding: 0.1 });
      assert.ok(CameraFraming.cornersInView({ bounds, position: fit.position, target: fit.target, fovDeg: 32, aspect }), key);
    });
  });
});

test('every product default camera preset exists', () => {
  Object.entries(PRODUCTS).forEach(([key, p]) => {
    if (p.cameraPreset) assert.ok(CAMERA_PRESETS[p.cameraPreset], key);
  });
});

test('edge is a geometry parameter only for products that support edge work (a leftover edge profile never bevels a floor)', () => {
  assert.equal(modelFor('pol', { 'edge-type': { value: 'rounding' } }).edge.type, null);
  assert.equal(modelFor('podokonnik', { 'edge-type': { value: 'rounding' } }).edge.type, 'rounding');
});

test('integrated sink: the stone bowl carries the slab edge profile and thickness (so its cavity is flush with the opening)', () => {
  const layout = layoutFor('stoleshnitsa_kuhnya', { 'cut-sink-integrated': { value: '1' }, 'edge-type': { value: 'rounding' } });
  const main = named(layout, 'main')[0];
  const bowl = named(layout, 'sink')[0];
  assert.equal(bowl.kind, 'basin');
  assert.equal(bowl.role, 'stone');
  assert.equal(bowl.edge, 'rounding');
  assert.equal(bowl.slabThicknessM, main.y1 - main.y0);
});

// ---- product types: every type a client can pick draws differently ----------

// A coarse fingerprint of a layout: which parts (kind/role/name), how many
// seams and outline points (a figured sill fills the same rectangle as a
// straight one, only its outline differs), and the rounded extent.
function fingerprint(layout) {
  const parts = layout.parts.map(p => p.kind + ':' + p.role + ':' + (p.name || '') + (p.kind === 'seams' ? ':' + p.segments.length : '') +
    (p.outline ? ':' + p.outline.length : '')).sort().join('|');
  const b = layout.bounds;
  return parts + '#' + (b ? b.min.concat(b.max).map(v => v.toFixed(2)).join(',') : 'none');
}

const TYPE_IDS = {
  podokonnik: ['SILL-01', 'SILL-02', 'SILL-03', 'SILL-04', 'SILL-05'],
  panno: ['PANEL-01', 'PANEL-02', 'PANEL-03', 'PANEL-04'],
  pol: ['FLOOR-01', 'FLOOR-02', 'FLOOR-03', 'FLOOR-04', 'FLOOR-05'],
  stena: ['WALL-01', 'WALL-02', 'WALL-03', 'WALL-04', 'WALL-05'],
  fasad: ['FACADE-01', 'FACADE-02', 'FACADE-03', 'FACADE-04', 'FACADE-05', 'FACADE-06', 'FACADE-07', 'FACADE-08'],
  stupeni: ['STEP-01', 'STEP-02', 'STEP-03'],
  lestnitsa: ['STAIR-01', 'STAIR-03', 'STAIR-05', 'STAIR-07'],
};

test('every type of every product draws a different 3D scene (no two types share one model)', () => {
  // With every size a shaped type asks for (a sill's arm / bay, a wall's radius).
  const dims = {
    width: { value: '1200' }, length: { value: '3000' },
    'sill-arm-length': { value: '1800' }, 'sill-bay-depth': { value: '500' }, 'sill-bay-front': { value: '1500' }, 'wall-radius': { value: '4000' },
  };
  Object.entries(TYPE_IDS).forEach(([key, ids]) => {
    const prints = ids.map(id => fingerprint(layoutFor(key, Object.assign({ productSubcategory: { value: id } }, dims))));
    assert.equal(new Set(prints).size, ids.length, key + ': ' + ids.join(', '));
  });
});

test('countertop shapes: straight = one slab, Г = one wing, П = a wing at each end of the run', () => {
  const wingDims = { 'wing-width': { value: '600' }, 'wing-length': { value: '1400' } };
  const straight = layoutFor('stoleshnitsa_kuhnya', Object.assign({ productShape: { value: 'straight' } }, wingDims));
  const l = layoutFor('stoleshnitsa_kuhnya', Object.assign({ productShape: { value: 'lshape' } }, wingDims));
  const u = layoutFor('stoleshnitsa_kuhnya', Object.assign({ productShape: { value: 'ushape' } }, wingDims));
  assert.equal(named(straight, 'wing').length, 0);
  assert.equal(named(l, 'wing').length, 1);
  const uw = named(u, 'wing');
  assert.equal(uw.length, 2);
  const [a, b] = uw.map(w => extent(w.outline));
  assert.ok(a.z0 > 0 !== b.z0 > 0, 'the two wings sit at opposite ends of the run');
  assert.equal(modelFor('stoleshnitsa_kuhnya', Object.assign({ productShape: { value: 'ushape' } }, wingDims)).shape, 'ushape');
  // The camera frames the whole П.
  assert.ok(uw.every(w => contains(u.bounds, w)));
  assert.ok(u.bounds.max[0] - u.bounds.min[0] > straight.bounds.max[0] - straight.bounds.min[0]);
});

test('«Подгиб камнем» on the main run and on every wing (2026-10-11): the main run\'s apron along its open front edge, each wing\'s along its own front edge (the side facing the kitchen)', () => {
  const wingDims = { 'wing-width': { value: '600' }, 'wing-length': { value: '1400' } };
  const base = { width: { value: '600' }, length: { value: '2400' } };
  const at = (shape, edgeType) => layoutFor('stoleshnitsa_kuhnya', Object.assign({ productShape: { value: shape }, 'edge-type': { value: edgeType } }, base, wingDims));
  const zSpan = p => (p.kind === 'box' ? [p.center[2] - p.size[2] / 2, p.center[2] + p.size[2] / 2] : [extent(p.outline).z0, extent(p.outline).z1]);
  const len = spans => spans.reduce((s, [a, b]) => s + (b - a), 0);
  // Straight: one apron the whole length of the main run.
  const straight = at('straight', 'stone-wrap');
  const straightWrap = named(straight, 'wrap');
  assert.equal(straightWrap.length, 1);
  assert.ok(Math.abs(len(straightWrap.map(zSpan)) - 2.4) < 1e-9);
  [['lshape', 1], ['ushape', 2]].forEach(([shape, wings]) => {
    const layout = at(shape, 'stone-wrap');
    const wrap = named(layout, 'wrap').map(zSpan);
    const wingParts = named(layout, 'wing');
    assert.equal(wingParts.length, wings, shape);
    assert.ok(wrap.length > 0, shape + ': the main run keeps its apron');
    // Along the main run only where no wing joins it: 2.4 m minus 0.6 per wing.
    assert.ok(Math.abs(len(wrap) - (2.4 - 0.6 * wings)) < 1e-9, shape + ': apron length');
    wingParts.forEach(w => {
      const [a, b] = zSpan(w);
      wrap.forEach(([s, e]) => assert.ok(e <= a + 1e-9 || s >= b - 1e-9, shape + ': the main run\'s apron stops where the wing joins'));
    });
    // Each wing: one apron under its front edge -- the long side facing the
    // other end of the run -- the wing's whole length, right under the slab.
    const wingWraps = named(layout, 'wing-wrap');
    assert.equal(wingWraps.length, wings, shape + ': one apron per wing');
    wingParts.forEach(w => {
      const e = extent(w.outline);
      const front = e.z1 > 0 ? e.z0 : e.z1;   // the +Z wing faces -Z, the -Z wing faces +Z
      const apron = wingWraps.find(p => Math.abs(p.center[2] - front) < 0.03);
      assert.ok(apron, shape + ': an apron along the wing\'s front edge');
      assert.ok(apron.center[2] - apron.size[2] / 2 >= e.z0 - 1e-9 && apron.center[2] + apron.size[2] / 2 <= e.z1 + 1e-9, shape + ': inside the wing');
      assert.ok(apron.center[0] + apron.size[0] / 2 >= e.x1 - 1e-9, shape + ': out to the wing\'s end');
      assert.ok(Math.abs((apron.center[1] + apron.size[1] / 2) - w.y0) < 1e-9, shape + ': right under the slab');
    });
    assert.equal(named(layout, 'main')[0].edge, 'stone-wrap', shape + ': the main run keeps the profile');
  });
  // The other four profiles: unchanged -- the wings share them, no apron anywhere.
  ['straight', 'rounding', 'bevel', 'figured'].forEach(edgeType => {
    ['straight', 'lshape', 'ushape'].forEach(shape => {
      const layout = at(shape, edgeType);
      assert.equal(named(layout, 'wrap').length + named(layout, 'wing-wrap').length, 0, edgeType + ' ' + shape);
      assert.equal(named(layout, 'main')[0].edge, edgeType);
      named(layout, 'wing').forEach(w => assert.equal(w.edge, edgeType, edgeType + ' ' + shape + ': the wing shares the profile'));
    });
  });
});

test('П-shape + island: the island stands clear of both wings', () => {
  const u = layoutFor('stoleshnitsa_kuhnya', Object.assign({ productShape: { value: 'ushape' }, 'wing-width': { value: '600' }, 'wing-length': { value: '1400' } }, ISLAND));
  const island = extent(named(u, 'island')[0].outline);
  named(u, 'wing').forEach(w => assert.ok(island.x0 > extent(w.outline).x1, 'island past the wing ends'));
});

test('windowsill types change the slab by the client\'s own sizes: the corner\'s arm, the bay\'s depth and front', () => {
  const SIZES = { 'sill-arm-length': { value: '900' }, 'sill-bay-depth': { value: '400' }, 'sill-bay-front': { value: '800' } };
  const sillLayout = (id, extra) => layoutFor('podokonnik', Object.assign({ width: { value: '300' }, length: { value: '1500' }, productSubcategory: { value: id } }, extra === undefined ? SIZES : extra));
  const sill = (id, extra) => named(sillLayout(id, extra), 'main')[0];
  const straight = extent(sill('SILL-01').outline);
  const corner = extent(sill('SILL-02').outline);
  const bay = extent(sill('SILL-03').outline);
  const radius = sill('SILL-04');
  const figured = sill('SILL-05');
  // Exactly the entered sizes: the arm reaches 900 from the window line,
  // the bays go 400 out of the wall, the bay's front window is 800.
  assert.ok(Math.abs((corner.x1 - straight.x0) - 0.9) < 1e-9, 'the corner sill runs 900 along the second wall');
  assert.ok(Math.abs((straight.x0 - bay.x0) - 0.4) < 1e-9, 'the bay sill reaches 400 out into the bay');
  const front = sill('SILL-03').outline.filter(([x]) => Math.abs(x - bay.x0) < 1e-9).map(([, z]) => z);
  assert.ok(Math.abs((Math.max(...front) - Math.min(...front)) - 0.8) < 1e-9, 'the bay front is 800');
  assert.ok(Math.abs((straight.x0 - extent(radius.outline).x0) - 0.4) < 1e-9, 'the radius bay rises 400');
  assert.ok(radius.outline.length > sill('SILL-03').outline.length + 5, 'the radius bay is a curve, not three facets');
  // Nothing the client did not enter is made up: without the arm / bay the
  // 3D shows the plain sill of the entered length and depth.
  ['SILL-02', 'SILL-03', 'SILL-04'].forEach(id => {
    const e = extent(sill(id, {}).outline);
    assert.ok(Math.abs(e.x0 - straight.x0) < 1e-9 && Math.abs(e.x1 - straight.x1) < 1e-9 && Math.abs(e.z1 - e.z0 - 1.5) < 1e-9, id + ' without its sizes');
  });
  assert.ok(figured.outline.length > 8, 'the figured sill has a shaped front');
  // The entered width is its full depth: the fullest point reaches exactly
  // the straight sill's front, the ends are drawn in -- never deeper than the
  // 300 mm the client entered (and the priced 1500 x 300 rectangle).
  const f = extent(figured.outline);
  assert.ok(Math.abs(f.x1 - straight.x1) < 1e-9 && Math.abs((f.x1 - f.x0) - 0.3) < 1e-9, 'depth = the entered width');
  const endsX = figured.outline.filter(([, z]) => Math.abs(Math.abs(z) - 0.75) < 1e-9).map(([x]) => x);
  assert.ok(endsX.some(x => x < straight.x1 - 0.05), 'the front is drawn in at the ends');
  ['SILL-02', 'SILL-03', 'SILL-04'].forEach(id => {
    assert.ok(sillLayout(id).parts.some(p => p.role === 'context-glass'), id + ': glazed along its window line');
  });
});

test('stair type and risers are independent: every shape with and without risers', () => {
  ['STAIR-01', 'STAIR-03', 'STAIR-05', 'STAIR-07'].forEach(id => {
    const dims = { width: { value: '1000' }, length: { value: '3000' } };
    const a = layoutFor('lestnitsa', Object.assign({ productSubcategory: { value: id }, 'stair-risers': { checked: false } }, dims));
    const b = layoutFor('lestnitsa', Object.assign({ productSubcategory: { value: id }, 'stair-risers': { checked: true } }, dims));
    assert.equal(named(a, 'riser').length, 0, id);
    assert.ok(named(b, 'riser').length > 0, id + ' with risers');
    assert.equal(named(a, 'tread').length, named(b, 'tread').length, 'the same flight either way');
  });
});

test('backlight is drawn as light, never framed as part of the product', () => {
  const panel = layoutFor('panno', { width: { value: '1200' }, length: { value: '2000' }, productSubcategory: { value: 'PANEL-04' } });
  assert.ok(panel.parts.some(p => p.role === 'light'));
  const plain = layoutFor('panno', { width: { value: '1200' }, length: { value: '2000' }, productSubcategory: { value: 'PANEL-01' } });
  assert.deepEqual(panel.bounds, plain.bounds);
});

// ---- «Количество ступеней»: the client's count is the only source ---------

test('steps: N entered -> N treads, for every step type, and the type change keeps N', () => {
  ['STEP-01', 'STEP-02', 'STEP-03'].forEach(type => {
    [1, 2, 4, 8, 10, 30].forEach(n => {
      const layout = layoutFor('stupeni', { width: { value: '300' }, length: { value: '1200' }, 'step-count': { value: String(n) }, productSubcategory: { value: type } });
      // «Забежные» allow at most 10 (ConstructorState.stepCountRange).
      const expected = type === 'STEP-02' ? Math.min(n, 10) : n;
      assert.equal(named(layout, 'tread').length, expected, type + ' x ' + n);
    });
  });
  const winder = named(layoutFor('stupeni', { 'step-count': { value: '8' }, productSubcategory: { value: 'STEP-02' } }), 'tread');
  assert.ok(winder.every(t => t.outline.length === 4), 'winder treads stay wedges');
  const radius = named(layoutFor('stupeni', { 'step-count': { value: '8' }, productSubcategory: { value: 'STEP-03' } }), 'tread');
  assert.ok(radius.every(t => t.outline.length > 4), 'radius treads keep their arc');
});

test('stairs: N entered -> N treads per march (Г/П: two marches -> 2N), landings not counted, with or without risers', () => {
  const MARCHES = { 'STAIR-01': 1, 'STAIR-03': 2, 'STAIR-05': 2, 'STAIR-07': 1 };
  Object.keys(MARCHES).forEach(type => {
    [false, true].forEach(risers => [1, 5, 8, 12, 30].forEach(n => {
      const layout = layoutFor('lestnitsa', { width: { value: '1000' }, length: { value: '3600' }, 'step-count': { value: String(n) }, productSubcategory: { value: type }, 'stair-risers': { checked: risers }, 'riser-height': { value: '170' } });
      assert.equal(named(layout, 'tread').length, MARCHES[type] * n, type + ' x ' + n + (risers ? ' with risers' : ''));
    }));
  });
});

test('step count: invalid input never reaches the model -- the product default is used instead of a broken scene', () => {
  const { STEP_COUNT_DEFAULTS, STEP_COUNT_RANGE, isValidStepCount } = ConstructorState;
  assert.deepEqual(STEP_COUNT_RANGE, { min: 1, max: 30 });
  ['0', '-3', 'abc', '', '4.5', '31', '1e9', 'Infinity', 'NaN'].forEach(v => {
    assert.equal(named(layoutFor('stupeni', { 'step-count': { value: v } }), 'tread').length, STEP_COUNT_DEFAULTS.stupeni, JSON.stringify(v));
  });
  [1, 30].forEach(n => assert.ok(isValidStepCount(n)));
  [0, 31, 2.5, NaN, Infinity, -1].forEach(n => assert.equal(isValidStepCount(n), false, String(n)));
  // Other products never carry a step count.
  assert.equal(modelFor('pol', { 'step-count': { value: '8' } }).stairs, null);
});

test('step count: the camera fits the whole flight from 1 to 30 steps, and bounds grow with the count', () => {
  let previous = 0;
  [1, 2, 4, 8, 10, 12, 30].forEach(n => {
    const layout = layoutFor('stupeni', { width: { value: '300' }, length: { value: '1200' }, 'step-count': { value: String(n) } });
    layout.parts.forEach(p => assert.ok(contains(layout.bounds, p), 'part outside the framed bounds at ' + n));
    const direction = CAMERA_PRESETS['iso-side-high'].direction;
    const fit = CameraFraming.fitCamera({ bounds: layout.bounds, direction, fovDeg: 40, aspect: 1.4, padding: 0.1 });
    assert.ok(CameraFraming.cornersInView({ bounds: layout.bounds, position: fit.position, target: fit.target, fovDeg: 40, aspect: 1.4 }), 'in view at ' + n);
    const height = layout.bounds.max[1] - layout.bounds.min[1];
    assert.ok(height > previous, 'the flight grows with the count');
    previous = height;
  });
});

// ---- размеры «Ступеней» и «Лестниц»: client sizes -> the drawn treads -------

function stoneExtent(parts) {
  return extent([].concat(...parts.map(p => p.outline)));
}

test('«Ступени»: длина x глубина of ONE step, N times -- 1200 x 300 x 8 is eight 1200 x 300 treads (every type)', () => {
  const dims = { length: { value: '1200' }, width: { value: '300' }, 'step-count': { value: '8' } };
  const straight = named(layoutFor('stupeni', Object.assign({ productSubcategory: { value: 'STEP-01' } }, dims)), 'tread');
  assert.equal(straight.length, 8);
  straight.forEach(t => {
    const e = extent(t.outline);
    assert.ok(Math.abs((e.z1 - e.z0) - 1.2) < 1e-9, 'length across');
    assert.ok(Math.abs((e.x1 - e.x0) - 0.3) < 1e-9, 'depth front to back');
  });
  const radius = named(layoutFor('stupeni', Object.assign({ productSubcategory: { value: 'STEP-03' } }, dims)), 'tread');
  assert.equal(radius.length, 8);
  radius.forEach(t => assert.ok(Math.abs((extent(t.outline).z1 - extent(t.outline).z0) - 1.2) < 1e-9));
  const winderModel = modelFor('stupeni', Object.assign({ productSubcategory: { value: 'STEP-02' } }, dims));
  assert.ok(Math.abs((winderModel.stairs.plan.rOut - winderModel.stairs.plan.rIn) - 1.2) < 1e-9, 'a winder step is 1200 long from the pivot out');
  assert.equal(named(SceneLayout.buildSceneLayout(winderModel), 'tread').length, 8);
});

test('«Лестницы» прямая: длина x ширина of the whole stair, N steps -> tread depth = length / N', () => {
  const layout = layoutFor('lestnitsa', { length: { value: '3000' }, width: { value: '1000' }, 'step-count': { value: '10' }, productSubcategory: { value: 'STAIR-01' } });
  const treads = named(layout, 'tread');
  assert.equal(treads.length, 10);
  treads.forEach(t => {
    const e = extent(t.outline);
    assert.ok(Math.abs((e.x1 - e.x0) - 0.3) < 1e-9, 'depth 300');
    assert.ok(Math.abs((e.z1 - e.z0) - 1.0) < 1e-9, 'width 1000');
  });
  const all = stoneExtent(treads);
  assert.ok(Math.abs((all.x1 - all.x0) - 3) < 1e-9, 'the whole run is the entered length');
  const other = layoutFor('lestnitsa', { length: { value: '2000' }, width: { value: '800' }, 'step-count': { value: '8' }, productSubcategory: { value: 'STAIR-01' } });
  assert.equal(named(other, 'tread').length, 8);
  assert.ok(Math.abs(extent(named(other, 'tread')[0].outline).x1 - extent(named(other, 'tread')[0].outline).x0 - 0.25) < 1e-9);
});

test('«Лестницы» Г/П: the length includes the landing (not a step); П\'s second flight comes back to the start', () => {
  // 5 steps in one march -> two marches of 5.
  const dims = { length: { value: '3000' }, width: { value: '1000' }, 'step-count': { value: '5' } };
  ['STAIR-03', 'STAIR-05'].forEach(type => {
    const layout = layoutFor('lestnitsa', Object.assign({ productSubcategory: { value: type } }, dims));
    const treads = named(layout, 'tread'), landing = named(layout, 'landing');
    assert.equal(treads.length, 10, type + ': the landing is not counted');
    assert.equal(landing.length, 1);
    const along = stoneExtent(treads.concat(landing));
    assert.ok(Math.abs((along.x1 - along.x0) - 3) < 1e-9, type + ': 3000 along the first flight, landing included');
    const landingE = extent(landing[0].outline);
    assert.ok(Math.abs((landingE.x1 - landingE.x0) - 1) < 1e-9, type + ': the landing is one flight width deep');
  });
  const u = layoutFor('lestnitsa', Object.assign({ productSubcategory: { value: 'STAIR-05' } }, dims));
  const back = named(u, 'tread').slice(5);
  assert.ok(Math.abs(stoneExtent(back).x1 - 0) < 1e-9, 'the return flight ends where the first one started');
});

test('«Лестницы» винтовая: диаметр and ширина ступени both shape the stair', () => {
  const at = (d, w) => layoutFor('lestnitsa', { length: { value: String(d) }, width: { value: String(w) }, 'step-count': { value: '12' }, productSubcategory: { value: 'STAIR-07' } });
  const small = at(1600, 600), large = at(2400, 600), wide = at(2400, 1000);
  const radius = l => { const e = stoneExtent(named(l, 'tread')); return Math.max(Math.abs(e.x0), Math.abs(e.x1), Math.abs(e.z0), Math.abs(e.z1)); };
  assert.ok(radius(large) > radius(small), 'a larger diameter makes a larger stair');
  assert.ok(radius(large) <= 1.2 + 1e-9, 'within the entered diameter');
  const post = l => extent(named(l, 'column')[0].outline);
  assert.ok(post(wide).x1 - post(wide).x0 < post(large).x1 - post(large).x0, 'wider steps leave a thinner centre post');
});

// ---- «Забежные» at most 10; the landing's riser at the turn of Г/П ----------

test('step count range: «Забежные» 1..10, «Прямые»/«Радиусные» and stairs 1..30 -- enforced in state, so the 3D gets it', () => {
  const { stepCountRange, isValidStepCount } = ConstructorState;
  assert.deepEqual(stepCountRange('stupeni', 'STEP-02'), { min: 1, max: 10 });
  assert.deepEqual(stepCountRange('stupeni', 'STEP-01'), { min: 1, max: 30 });
  assert.deepEqual(stepCountRange('stupeni', 'STEP-03'), { min: 1, max: 30 });
  assert.deepEqual(stepCountRange('lestnitsa', 'STAIR-01'), { min: 1, max: 30 });
  assert.equal(isValidStepCount(10, stepCountRange('stupeni', 'STEP-02')), true);
  assert.equal(isValidStepCount(11, stepCountRange('stupeni', 'STEP-02')), false);
  assert.equal(isValidStepCount(30, stepCountRange('stupeni', 'STEP-01')), true);
  const treads = (type, n) => named(layoutFor('stupeni', { 'step-count': { value: String(n) }, productSubcategory: { value: type } }), 'tread').length;
  [1, 4, 10].forEach(n => assert.equal(treads('STEP-02', n), n));
  assert.equal(treads('STEP-02', 11), 10, 'a count over the winder limit is brought down to 10');
  assert.equal(treads('STEP-02', 30), 10, '30, then «Забежные» -> 10');
  [1, 4, 10, 30].forEach(n => assert.equal(treads('STEP-01', n), n));
  [1, 4, 30].forEach(n => assert.equal(treads('STEP-03', n), n));
});

test('Г/П «с подступенками»: the landing at the turn has its own stone riser; without risers nothing changes', () => {
  // Г/П: 5 steps in one march (10 in all); straight/spiral: 10.
  const dims = { length: { value: '3000' }, width: { value: '1000' }, 'step-count': { value: '5' }, 'riser-height': { value: '170' } };
  const dims10 = Object.assign({}, dims, { 'step-count': { value: '10' } });
  ['STAIR-03', 'STAIR-05'].forEach(id => {
    const off = id, on = id + ' with risers';
    const plain = layoutFor('lestnitsa', Object.assign({ productSubcategory: { value: id } }, dims));
    const withRisers = layoutFor('lestnitsa', Object.assign({ productSubcategory: { value: id }, 'stair-risers': { checked: true } }, dims));
    assert.equal(named(plain, 'riser').length, 0, off);
    assert.equal(named(plain, 'tread').length, 10, off);
    assert.equal(named(withRisers, 'tread').length, 10, on + ': the landing is still not a step');
    assert.equal(named(withRisers, 'landing').length, 1, on);
    const risers = named(withRisers, 'riser');
    assert.equal(risers.length, 11, on + ': one riser per step plus the one under the landing edge');
    const landingE = extent(named(withRisers, 'landing')[0].outline);
    const firstFlightTop = 5 * modelFor('lestnitsa', Object.assign({ productSubcategory: { value: id }, 'stair-risers': { checked: true } }, dims)).stairs.riseM;
    const turn = risers.find(r => Math.abs(extent(r.outline).x1 - landingE.x1) < 1e-9 && Math.abs(r.y0 - firstFlightTop) < 1e-9);
    assert.ok(turn, on + ': a riser stands at the landing\'s front edge, from the first flight\'s top step up');
    assert.ok(Math.abs(turn.y1 - named(withRisers, 'landing')[0].y0) < 1e-9, on + ': ...up to the landing slab');
  });
  // Straight and spiral stairs are unaffected.
  const straight = layoutFor('lestnitsa', Object.assign({ productSubcategory: { value: 'STAIR-01' }, 'stair-risers': { checked: true } }, dims10));
  assert.equal(named(straight, 'riser').length, 10);
  const spiral = layoutFor('lestnitsa', Object.assign({ productSubcategory: { value: 'STAIR-07' }, 'stair-risers': { checked: true } }, dims10));
  assert.equal(named(spiral, 'riser').length, 10);
});

// «Подгиб камнем» on the shaped sills (2026-10-11): as on the straight one, a
// stone strip right under every edge that faces the room -- never along the
// window, never across the ends at the walls.
test('«Подгиб камнем» on every sill: under the room-side edges of the corner, bay, radius bay and figured sills too', () => {
  const SIZES = { 'sill-arm-length': { value: '900' }, 'sill-bay-depth': { value: '400' }, 'sill-bay-front': { value: '800' } };
  const sill = (id, edgeType) => layoutFor('podokonnik', Object.assign({ width: { value: '300' }, length: { value: '1500' }, productSubcategory: { value: id }, 'edge-type': { value: edgeType } }, SIZES));
  const near = (a, b) => Math.abs(a - b) < 1e-6;
  ['SILL-01', 'SILL-02', 'SILL-03', 'SILL-04', 'SILL-05'].forEach(id => {
    const layout = sill(id, 'stone-wrap');
    const main = named(layout, 'main')[0];
    const wraps = named(layout, 'wrap');
    assert.ok(wraps.length > 0, id + ': an apron');
    const slab = extent(main.outline);
    wraps.forEach(w => {
      const top = w.kind === 'box' ? w.center[1] + w.size[1] / 2 : w.y1;
      assert.ok(near(top, main.y0), id + ': right under the slab');
      if (w.kind === 'prism') {
        const e = extent(w.outline);
        assert.ok(e.x0 >= slab.x0 - 1e-9 && e.x1 <= slab.x1 + 1e-9 && e.z0 >= slab.z0 - 1e-9 && e.z1 <= slab.z1 + 1e-9, id + ': inside the sill');
        // Never along the window line, which is the back (-X) side.
        assert.ok(w.outline.every(p => p[0] > -0.15 + 0.019 || id === 'SILL-02'), id + ': not along the window');
      }
    });
    // The room-side front (x = +0.15) is under the apron along most of the run.
    const frontLen = wraps.reduce((s, w) => {
      if (w.kind === 'box') return s + w.size[2];
      const pts = w.outline.filter(p => near(p[0], 0.15));
      return s + (pts.length ? extent(pts).z1 - extent(pts).z0 : 0);
    }, 0);
    if (id !== 'SILL-05') assert.ok(frontLen > 0.5, id + ': along the front edge');
    // Other profiles: no apron.
    assert.equal(named(sill(id, 'rounding'), 'wrap').length, 0, id + ': no apron for a rounding');
  });
  // The corner sill: also under the arm's room-side edge.
  const corner = named(sill('SILL-02', 'stone-wrap'), 'wrap');
  assert.ok(corner.some(w => w.kind === 'prism' && w.outline.some(p => p[0] > 0.3)), 'SILL-02: along the arm too');
});

// «Подгиб камнем» on steps and stairs (2026-10-11): the front edge of every
// tread and landing looks twice as thick -- a stone strip right under it.
// With risers the front is stone all the way down already: nothing to add.
test('«Подгиб камнем» on steps and stairs: a stone strip under the front of every tread and landing; with risers there is none', () => {
  const T = 0.04;
  const check = (layout, label) => {
    const treads = named(layout, 'tread').concat(named(layout, 'landing'));
    const wraps = named(layout, 'wrap');
    assert.equal(wraps.length, treads.length, label + ': one per tread and landing');
    wraps.forEach(w => {
      assert.equal(w.role, 'stone');
      assert.ok(Math.abs((w.y1 - w.y0) - T) < 1e-9, label + ': the tread\'s own thickness');
      assert.ok(treads.some(t => Math.abs(t.y0 - w.y1) < 1e-9), label + ': right under a tread');
    });
    // The body under a tread never shares the apron's space: no z-fighting.
    const inside = ([x, z], poly) => poly.reduce((acc, [x1, z1], i) => {
      const [x2, z2] = poly[(i + 1) % poly.length];
      return ((z1 > z) !== (z2 > z)) && x < x1 + (z - z1) * (x2 - x1) / (z2 - z1) ? !acc : acc;
    }, false);
    const distToEdges = ([x, z], poly) => Math.min(...poly.map(([x1, z1], i) => {
      const [x2, z2] = poly[(i + 1) % poly.length];
      const len2 = (x2 - x1) ** 2 + (z2 - z1) ** 2 || 1;
      const t = Math.max(0, Math.min(1, ((x - x1) * (x2 - x1) + (z - z1) * (z2 - z1)) / len2));
      return Math.hypot(x - (x1 + t * (x2 - x1)), z - (z1 + t * (z2 - z1)));
    }));
    named(layout, 'body').forEach(b => wraps.forEach(w => {
      const sameHeight = b.y0 < w.y1 - 1e-9 && w.y0 < b.y1 - 1e-9;
      if (!sameHeight) return;
      // No corner of the apron inside the body at its height (touching its outline is fine).
      w.outline.forEach(p => assert.ok(!inside(p, b.outline) || distToEdges(p, b.outline) < 1e-4, label + ': body clear of the apron'));
    }));
  };
  const steps = id => layoutFor('stupeni', { width: { value: '350' }, length: { value: '1200' }, productSubcategory: { value: id }, 'edge-type': { value: 'stone-wrap' } });
  ['STEP-01', 'STEP-02', 'STEP-03'].forEach(id => check(steps(id), id));
  const stairs = (id, risers) => layoutFor('lestnitsa', { width: { value: '1000' }, length: { value: '3000' }, 'step-count': { value: '6' }, productSubcategory: { value: id }, 'stair-risers': { checked: !!risers }, 'edge-type': { value: 'stone-wrap' } });
  ['STAIR-01', 'STAIR-03', 'STAIR-05', 'STAIR-07'].forEach(id => check(stairs(id), id));
  // With risers: none.
  assert.equal(named(layoutFor('stupeni', { width: { value: '350' }, length: { value: '1200' }, 'stupeni-riser': { checked: true }, 'edge-type': { value: 'stone-wrap' } }), 'wrap').length, 0);
  assert.equal(named(stairs('STAIR-01', true), 'wrap').length, 0);
  // Another profile: none.
  assert.equal(named(layoutFor('stupeni', { width: { value: '350' }, length: { value: '1200' }, 'edge-type': { value: 'rounding' } }), 'wrap').length, 0);
});

// ---- The passport's shots (2026-10-20): ThreeScene.capture ----
// three-scene.js is an ES module (it imports three), so it is read as text here.
test('ThreeScene exports capture() for the passport, and taking a shot never counts as the client looking around', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'visualizer', 'three-scene.js'), 'utf8');
  assert.match(src, /const ThreeScene = \{ init, update, setFocusInsets, setView, resetView, showEdge, canShowEdge, setRoom, roomOptions, setDimensions, canShowDimensions, canShowAr, startAr, photoFitInput, capture, dispose \};/);
  const start = src.indexOf('function capture(');
  assert.ok(start > 0, 'function capture');
  const body = src.slice(start, src.indexOf('\n}\n', start));
  assert.doesNotMatch(body, /userAdjusted/);
  assert.match(body, /toDataURL\('image\/jpeg', 0\.9\)/);
});

test("capture() puts the client's view back even if drawing the shot throws", () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'visualizer', 'three-scene.js'), 'utf8');
  const start = src.indexOf('function capture(');
  const body = src.slice(start, src.indexOf('\n}\n', start));
  assert.match(body, /try \{[\s\S]*\} finally \{/);
});

// «Кромка» (2026-10-22): a close look at the chosen edge -- the main run's
// room-side edge near its end, from outside and a little above; the edge
// profile is cut only where the stone is open to the room.
test('«Кромка»: the close view looks at the open room-side edge; no chosen edge, no view', () => {
  const layout = layoutFor('stoleshnitsa_kuhnya', { 'edge-type': { value: 'rounding' } });
  const view = CameraFraming.edgeCloseup(layout);
  assert.ok(view, 'a view');
  assert.ok(Math.abs(view.target[0] - (0.325 - 0.025)) < 1e-9, 'just inside the room-side edge');
  assert.ok(view.position[0] > 0.325 && view.position[1] > view.target[1], 'from outside, above');
  assert.ok(view.distance > 0.3 && view.distance < 1.5, 'close');
  assert.equal(CameraFraming.edgeCloseup(layoutFor('stoleshnitsa_kuhnya', {})), null);
  assert.equal(CameraFraming.edgeCloseup(layoutFor('pol', {})), null);
  const steps = CameraFraming.edgeCloseup(layoutFor('stupeni', { width: { value: '350' }, length: { value: '1200' }, 'edge-type': { value: 'bevel' } }));
  assert.ok(steps, 'steps: the lowest tread');
});

test('the profile stays off the wall and the joints: main run, wings and sills list their straight cuts', () => {
  const at = shape => layoutFor('stoleshnitsa_kuhnya', { productShape: { value: shape }, 'wing-width': { value: '600' }, 'wing-length': { value: '1500' }, 'edge-type': { value: 'rounding' } });
  const wallSide = main => main.outline.findIndex((p, i) => {
    const q = main.outline[(i + 1) % main.outline.length];
    return Math.abs(p[0] + 0.325) < 1e-9 && Math.abs(q[0] + 0.325) < 1e-9;
  });
  // The front only (the owner, 2026-11-17): the wall side and both ends are straight cuts.
  const straight = named(at('straight'), 'main')[0];
  assert.deepEqual(straight.closed.slice().sort((a, b) => a - b), [0, 1 + 1, wallSide(straight)].sort((a, b) => a - b));
  const l = at('lshape');
  const main = named(l, 'main')[0], wing = named(l, 'wing')[0];
  assert.ok(main.closed.includes(wallSide(main)), 'wall side');
  // The joint: the stretch of the room side the wing covers.
  const joint = main.closed.find(i => {
    const p = main.outline[i], q = main.outline[(i + 1) % main.outline.length];
    return Math.abs(p[0] - 0.325) < 1e-9 && Math.abs(q[0] - 0.325) < 1e-9;
  });
  assert.ok(joint !== undefined, 'joint on the room side');
  assert.ok(wing.closed.includes(3), 'the wing\'s joint');
  assert.ok(wing.closed.includes(1), 'the wing\'s far end');
  assert.ok(main.closed.includes(0) && main.closed.includes(main.outline.length - 2), 'the run\'s ends');
  const sill = named(layoutFor('podokonnik', { width: { value: '300' }, length: { value: '1500' }, productSubcategory: { value: 'SILL-02' }, 'edge-type': { value: 'rounding' } }), 'main')[0];
  assert.ok(sill.closed && sill.closed.length > 0, 'a sill: along the window and at the walls');
});

// Smooth changes (2026-10-22): the camera glides, a new size eases in once
// typing pauses, a new stone fades in -- all of it skipped under «reduce
// motion»; a passport shot never shows a model mid-change; at rest the
// stone is sampled exactly as before.
test('3D changes ease in, except under reduced motion; shots and the resting stone are unaffected', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'visualizer', 'three-scene.js'), 'utf8');
  assert.match(src, /matchMedia\('\(prefers-reduced-motion: reduce\)'\)/);
  assert.match(src, /if \(!smooth \|\| reducedMotion\.matches \|\| !hasModel\)/, 'camera: no glide');
  assert.match(src, /!reducedMotion\.matches && productGroup\.userData\.shape === shapeOf/, 'sizes: at once');
  const capture = src.slice(src.indexOf('function capture('), src.indexOf('\n}\n', src.indexOf('function capture(')));
  assert.match(capture, /flushResize\(\);/);
  assert.match(src, /\} else \{\n    diffuseColor \*= stoneNow;\n  \}/, 'at rest: the stone as before');
});

// «Студия / День / Вечер» and the fronts' colour fade (2026-10-22), except
// under reduced motion; a fade's new shaders are compiled before it starts.
test('the room and the fronts fade in and out; shaders are ready before a fade starts', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'visualizer', 'three-scene.js'), 'utf8');
  const start = src.indexOf('function fadeRoomTo(');
  const fade = src.slice(start, src.indexOf('\n}\n', start));
  assert.match(fade, /if \(reducedMotion\.matches \|\| !hasModel\)/);
  assert.match(fade, /compileAsync/);
});

// The edge length (edge-length.js) reads which edge of a tread or landing is
// its open front: `openEdges`, metadata only -- the same edge the stone wrap
// is laid under, the rest of the part untouched.
test('treads and landings name their open front edge (openEdges), where the stone wrap goes', () => {
  const sameEdge = (part, i, other) => {
    const a = part.outline[i], b = part.outline[(i + 1) % part.outline.length];
    return [a, b].every(([x, z]) => other.outline.some(([ox, oz]) => Math.hypot(ox - x, oz - z) < 1e-9));
  };
  [
    ['lestnitsa', { width: { value: '1000' }, length: { value: '3000' }, 'step-count': { value: '5' }, productSubcategory: { value: 'STAIR-03' } }],
    ['lestnitsa', { width: { value: '1000' }, length: { value: '3000' }, 'step-count': { value: '12' }, productSubcategory: { value: 'STAIR-07' } }],
    ['stupeni', { width: { value: '300' }, length: { value: '1200' }, 'step-count': { value: '3' }, productSubcategory: { value: 'STEP-02' } }],
    ['stupeni', { width: { value: '300' }, length: { value: '1200' }, 'step-count': { value: '3' }, productSubcategory: { value: 'STEP-03' } }],
  ].forEach(([key, values]) => {
    const wrapped = layoutFor(key, Object.assign({ 'edge-type': { value: 'stone-wrap' } }, values));
    const parts = wrapped.parts.filter(p => p.name === 'tread' || p.name === 'landing');
    const wraps = named(wrapped, 'wrap');
    assert.equal(wraps.length, parts.length, key + ': one wrap per tread/landing');
    parts.forEach((p, k) => {
      assert.ok(Array.isArray(p.openEdges) && p.openEdges.length > 0, key + ' ' + p.name + ' has openEdges');
      p.openEdges.forEach(i => assert.ok(wraps.some(w => sameEdge(p, i, w)), key + ' ' + p.name + ' ' + k + ': edge ' + i + ' lies on its wrap'));
    });
    // Metadata only: with another profile the parts are the same, openEdges included.
    const plain = layoutFor(key, Object.assign({ 'edge-type': { value: 'straight' } }, values));
    const strip = p => ({ outline: p.outline, y0: p.y0, y1: p.y1, openEdges: p.openEdges });
    assert.deepEqual(plain.parts.filter(p => p.name === 'tread' || p.name === 'landing').map(strip), parts.map(strip), key);
  });
});

test('the П landing: only the part of its front the upper march does not start on is open (openLengthM)', () => {
  const layout = layoutFor('lestnitsa', { width: { value: '1000' }, length: { value: '3000' }, 'step-count': { value: '5' }, productSubcategory: { value: 'STAIR-05' } });
  const [landing] = named(layout, 'landing');
  const [i] = landing.openEdges;
  const a = landing.outline[i], b = landing.outline[(i + 1) % landing.outline.length];
  assert.ok(Math.abs(Math.hypot(b[0] - a[0], b[1] - a[1]) - 2.1) < 1e-9, 'the whole front is 2.1');
  assert.ok(Math.abs(landing.openLengthM - 1.1) < 1e-9, 'open: the arriving march 1.0 + the 0.1 gap');
  const lLanding = named(layoutFor('lestnitsa', { width: { value: '1000' }, length: { value: '3000' }, 'step-count': { value: '5' }, productSubcategory: { value: 'STAIR-03' } }), 'landing')[0];
  assert.equal(lLanding.openLengthM, undefined, 'a Г landing\'s front is open over its whole width');
});

// «Подгиб камнем» (the owner's drawing, 2026-11-23): the apron as thick as the slab, joined by a 45-degree
// mitre -- a seam on the end faces from the apron's inner corner up to the slab's outer top corner.
test('«Подгиб камнем»: the apron is as thick as the slab and meets it at 45 degrees (a mitre seam on each end)', () => {
  const layout = layoutFor('stoleshnitsa_kuhnya', { width: { value: '600' }, length: { value: '2400' }, productShape: { value: 'straight' }, 'edge-type': { value: 'stone-wrap' } });
  const main = named(layout, 'main')[0];
  const T = main.y1 - main.y0;
  const wrap = named(layout, 'wrap')[0];
  assert.ok(Math.abs(wrap.size[0] - T) < 1e-9, 'as thick as the slab');
  assert.ok(Math.abs(wrap.size[1] - T) < 1e-9, 'as deep as the slab');
  const seams = named(layout, 'mitre');
  assert.equal(seams.length, 1);
  assert.equal(seams[0].segments.length, 2, 'both ends of the run');
  seams[0].segments.forEach(([x1, y1, z1, x2, y2, z2]) => {
    assert.ok(Math.abs((x2 - x1) - T) < 1e-6 && Math.abs((y2 - y1) - T) < 1e-6, '45 degrees: as far across as up');
    assert.ok(Math.abs(y1 - main.y0) < 1e-9 && Math.abs(y2 - main.y1) < 1e-9, 'from the slab underside to its top');
    assert.ok(Math.abs(Math.abs(z1) - 1.2) < 0.002 && z1 === z2, 'on the end face, a hair out of it');
  });
  // The other profiles have no mitre.
  ['straight', 'rounding', 'bevel', 'figured'].forEach(edgeType => {
    assert.equal(named(layoutFor('stoleshnitsa_kuhnya', { width: { value: '600' }, length: { value: '2400' }, productShape: { value: 'straight' }, 'edge-type': { value: edgeType } }), 'mitre').length, 0, edgeType);
  });
});

// Steps and stairs (the owner, 2026-11-23: «кромка только у переднего ребра, заднее и боковые не нужны»): the
// edge profile and the apron are the FRONT edge of a tread or a landing and nothing else, in the 3D and in the
// price -- one edge per step.
test('steps and stairs: the edge is the one front edge of each tread -- the profile, the wrap and the price', () => {
  const EdgeLength = require('../edge-length.js');
  [
    ['stupeni', { width: { value: '350' }, length: { value: '1200' }, 'step-count': { value: '4' }, productSubcategory: { value: 'STEP-01' } }, 4 * 1.2],
    ['lestnitsa', { width: { value: '1000' }, length: { value: '3000' }, 'step-count': { value: '6' }, productSubcategory: { value: 'STAIR-01' } }, null],
  ].forEach(([key, values, expectedM]) => {
    ['rounding', 'bevel', 'straight', 'stone-wrap'].forEach(edgeType => {
      const layout = layoutFor(key, Object.assign({ 'edge-type': { value: edgeType } }, values));
      const treads = layout.parts.filter(p => p.name === 'tread' || p.name === 'landing');
      assert.ok(treads.length > 0);
      treads.forEach(p => {
        assert.equal(p.openEdges.length, 1, key + ' ' + edgeType + ': one open edge');
        // Every other outline edge is a straight cut: the profile is not cut on the sides or the back.
        const all = p.outline.map((_, i) => i);
        assert.deepEqual(p.closed.slice().sort((a, b) => a - b), all.filter(i => !p.openEdges.includes(i)), key + ' ' + edgeType + ': the rest is closed');
      });
      if (edgeType === 'stone-wrap') {
        // The apron lies under the front only: as wide as the tread, a slab thickness deep.
        named(layout, 'wrap').forEach(w => {
          const xs = w.outline.map(p => p[0]);
          assert.ok(Math.max(...xs) - Math.min(...xs) < 0.05, key + ': the apron is a front strip, not a U');
        });
      }
      // The price measures the same one edge: the treads' width, once each.
      const front = treads.reduce((sum, p) => { const i = p.openEdges[0], a = p.outline[i], b = p.outline[(i + 1) % p.outline.length]; return sum + Math.hypot(b[0] - a[0], b[1] - a[1]); }, 0);
      const priced = EdgeLength.openEdgeLengthM(layout);
      assert.ok(Math.abs(priced - front) < 1e-3, key + ' ' + edgeType + ': priced ' + priced + ' vs front ' + front);
      if (expectedM) assert.ok(Math.abs(priced - expectedM) < 1e-3, key + ': 4 steps x 1.2 m');
    });
  });
});

// «Сцена» (2026-12-08): the 3D fills the whole screen under glass panels, so
// the product is framed into the free part of the canvas, not its centre.
test('focusFrame: no insets keep the whole canvas', () => {
  const f = CameraFraming.focusFrame({ width: 1440, height: 900, insets: {} });
  assert.deepEqual(f, { aspect: 1.6, offsetX: 0, offsetY: 0, heightFraction: 1 });
});

test('focusFrame: the desktop step panel on the right and the dock below', () => {
  const f = CameraFraming.focusFrame({ width: 1440, height: 900, insets: { right: 440, bottom: 96 } });
  assert.equal(f.aspect, 1000 / 804);
  assert.equal(f.offsetX, 220);
  assert.equal(f.offsetY, 48);
  assert.equal(f.heightFraction, 804 / 900);
});

test('focusFrame: the phone sheet below and the chip on top', () => {
  const f = CameraFraming.focusFrame({ width: 390, height: 844, insets: { top: 64, bottom: 514 } });
  assert.equal(f.aspect, 390 / 266);
  assert.equal(f.offsetX, 0);
  assert.equal(f.offsetY, 225);
  assert.equal(f.heightFraction, 266 / 844);
});

test('focusFrame: insets larger than the canvas leave a sane frame', () => {
  const f = CameraFraming.focusFrame({ width: 400, height: 300, insets: { right: 500, bottom: 400 } });
  assert.ok(f.aspect > 0 && Number.isFinite(f.aspect));
  assert.ok(f.heightFraction > 0 && f.heightFraction <= 1);
});

test('canvasPixelRatio: at most ~3.2 million points, never above 2, never below 1', () => {
  assert.ok(Math.abs(CameraFraming.canvasPixelRatio({ dpr: 2, width: 1440, height: 900 }) - 1.571) < 0.001);
  assert.equal(CameraFraming.canvasPixelRatio({ dpr: 3, width: 390, height: 844 }), 2);
  assert.equal(CameraFraming.canvasPixelRatio({ dpr: 1, width: 3840, height: 2160 }), 1);
  assert.equal(CameraFraming.canvasPixelRatio({ dpr: 1.5, width: 480, height: 360 }), 1.5);
});

test('three-scene: setFocusInsets is exported and shifts the camera with a view offset', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'visualizer', 'three-scene.js'), 'utf8');
  assert.match(src, /const ThreeScene = \{[^}]*\bsetFocusInsets\b/);
  assert.match(src, /setViewOffset\(/);
  assert.match(src, /clearViewOffset\(\)/);
  assert.match(src, /canvasPixelRatio\(/);
});
