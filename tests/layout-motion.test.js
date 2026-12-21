// How one product turns into the next on screen (visualizer/layout-motion.js):
// the last state is always exactly the part SceneLayout gave.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const M = require('../visualizer/layout-motion.js');

const slab = (l, holes = [], extra = {}) => Object.assign({
  kind: 'prism', role: 'stone', name: 'main', y0: 0, y1: 0.03, holes,
  outline: [[-0.3, -l / 2], [0.3, -l / 2], [0.3, l / 2], [-0.3, l / 2]],
}, extra);
const sinkHole = z => ({ rect: { x: 0, z, w: 0.4, l: 0.5 } });
const sink = z => ({ kind: 'basin', role: 'metal', name: 'sink', center: [0, 0, z], size: [0.4, 0.2, 0.5] });
const splash = { kind: 'box', role: 'stone', name: 'backsplash', center: [-0.31, 0.28, 0], size: [0.02, 0.5, 2] };
const step = k => [
  { kind: 'prism', role: 'stone', name: 'tread', edge: 'rounding', y0: 0.17 * k + 0.14, y1: 0.17 * k + 0.17, outline: [[-0.5, -k], [0.5, -k], [0.5, -k - 1], [-0.5, -k - 1]] },
  { kind: 'prism', role: 'stone', name: 'riser', y0: 0.17 * k, y1: 0.17 * k + 0.14, outline: [[-0.5, -k], [0.5, -k], [0.5, -k - 0.02], [-0.5, -k - 0.02]] },
  { kind: 'prism', role: 'body', name: 'body', y0: 0, y1: 0.17 * k + 0.14, outline: [[-0.5, -k - 0.02], [0.5, -k - 0.02], [0.5, -k - 1], [-0.5, -k - 1]] },
];
const stair = n => Array.from({ length: n }, (_, k) => step(k)).flat();
const rest = parts => parts.map(M.atRest);
const named = (made, name) => made.items.filter(i => i.part.name === name);

test('nothing changed: nothing moves', () => {
  assert.equal(M.plan(rest([slab(2), splash]), [slab(2), splash]).duration, 0);
});

test('every part ends as the layout gave it, whatever the change', () => {
  const layouts = [[slab(2)], [slab(3, [sinkHole(0.5)]), sink(0.5), splash], [slab(1.5), splash], stair(3), stair(7)];
  [null, ...layouts].forEach(before => layouts.forEach(after => {
    const made = M.plan(before && rest(before), after);
    M.statesAt(after, made, made.duration + 0.01).forEach((s, i) => {
      assert.equal(s.lift, 0);
      assert.deepEqual(s.grow, [1, 1, 1]);
      const { holes: a = [], ...own } = s.part, { holes: b = [], ...want } = after[i];
      assert.deepEqual(own, want);
      assert.deepEqual(a.slice(0, b.length), b);   // an opening that closed is a point after them
    });
  }));
});

test('a longer top grows in length only; its sink keeps its size', () => {
  const made = M.plan(rest([slab(2, [sinkHole(0.2)]), sink(0.2)]), [slab(3, [sinkHole(0.6)]), sink(0.6)]);
  const half = M.stateAt(named(made, 'main')[0], 0.5).part;
  assert.deepEqual(M.extentOf(half).max, [0.3, 0.03, 1.25]);
  assert.deepEqual(half.holes[0].rect, { x: 0, z: 0.4, w: 0.4, l: 0.5 });
});

test('a sink added: the opening starts as a point and the bowl deepens with it', () => {
  const made = M.plan(rest([slab(2)]), [slab(2, [sinkHole(0)]), sink(0)]);
  assert.ok(M.stateAt(named(made, 'main')[0], 0).part.holes[0].rect.w < 0.01);
  const bowl = named(made, 'sink')[0];
  assert.equal(bowl.delay, 0);
  assert.ok(M.carryAt(bowl, 0).grow[1] < 0.05);
  assert.deepEqual(M.carryAt(bowl, 1), { shift: [0, 0, 0], grow: [1, 1, 1] });
});

test('a part taken away leaves, and faster than one comes', () => {
  const made = M.plan(rest([slab(2), splash]), [slab(2)]);
  assert.deepEqual(made.gone.map(g => g.part.name), ['backsplash']);
  assert.ok(M.LEAVE_S < M.ENTER_S);
});

test('new steps rise from the floor whole: tread, riser and structure stay together', () => {
  const made = M.plan(rest(stair(3)), stair(6));
  const fresh = made.items.filter(i => i.enters);
  assert.equal(fresh.length, 9);
  for (let k = 0; k < 3; k++) {
    const [tread, riser, body] = fresh.slice(k * 3, k * 3 + 3);
    assert.ok(tread.delay === riser.delay && riser.delay === body.delay);
    [0, 0.4, 0.8].forEach(t => {
      const at = i => M.stateAt(i, t).part;
      assert.ok(Math.abs(at(riser).y1 - at(tread).y0) < 1e-9, 'the riser holds the tread');
      assert.ok(Math.abs(at(body).y1 - at(tread).y0) < 1e-9, 'the structure holds the tread');
      assert.ok(at(tread).y1 - at(tread).y0 > 0.029, 'an edge profile keeps its stone');
    });
  }
  assert.ok(fresh[8].delay > fresh[0].delay, 'one step after another');
});

test('a change in the middle of a change goes on from what is on screen', () => {
  const first = M.plan(rest([slab(2)]), [slab(3)]);
  const shown = M.statesAt([slab(3)], first, 0.2);
  const length = M.extentOf(shown[0].part).max[2];
  assert.ok(length > 1 && length < 1.5);
  const second = M.plan(shown, [slab(1.6)]);
  assert.equal(M.extentOf(M.stateAt(second.items[0], 0).part).max[2], length);
});

test('a big stair is in place within two seconds', () => {
  assert.ok(M.plan(null, stair(30)).duration < 2);
});
