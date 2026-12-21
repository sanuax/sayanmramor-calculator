// visualizer/layout-motion.js
//
// How the product on screen turns into the product just configured: which
// parts stay and change their size, which arrive and which leave, from what
// state and when. A size grows as the stone itself would -- the slab gets
// longer, its sink keeps its size and moves -- not as a stretched picture.
//
// Works on the parts of SceneLayout only (metres; wall = -X, room = +X,
// run = Z, up = +Y); three-scene.js turns the states into meshes. Pure (no
// three.js), unit-tested in Node. The last state of every part is exactly the
// part SceneLayout gave: the price, the dimensions and the passport never see
// a state in between.
//
// A state of a part: the part itself, and how it is carried while it moves:
//   lift   metres above its place
//   grow   [x, y, z] its scale about its own foot (see footOf)
//   glow   0..1, a light's strength
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.LayoutMotion = factory();
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {

  // Seconds.
  const RESIZE_S = 0.75;
  const ENTER_S = 0.7;
  const LEAVE_S = 0.34;
  const STAGGER_S = 0.09;
  const CASCADE_MAX_S = 0.8;    // the most a whole product's parts are spread over
  const SEAMS_S = 0.3;
  // A part that has not grown yet: a sliver, never nothing (a face of no size has no triangles).
  const SLIVER = 0.02;
  const HOLE_SEED_M = 0.004;
  const DROP_M = 0.24;

  // ---- time ------------------------------------------------------------------

  const clamp01 = t => Math.min(1, Math.max(0, t));

  // From rest to rest, quick to answer and long to settle, never past its goal.
  const GLIDE_K = 7.4;
  const glideRaw = t => 1 - (1 + GLIDE_K * t) * Math.exp(-GLIDE_K * t);
  const glide = t => glideRaw(clamp01(t)) / glideRaw(1);
  // A thing put in its place: a hair past its size, then back.
  function settle(t) {
    const x = clamp01(t);
    if (x >= 1) return 1;
    return 1 - Math.exp(-6.5 * x) * (Math.cos(6 * x) + (6.5 / 6) * Math.sin(6 * x)) * (1 - x * x * x);
  }
  const leave = t => { const x = clamp01(t); return x * x * (3 - 2 * x); };
  const EASES = { glide, settle, leave };

  // ---- parts -------------------------------------------------------------------

  const mix = (a, b, t) => a + (b - a) * t;
  const mixAll = (a, b, t) => a.map((v, i) => mix(v, b[i], t));
  const BOXLIKE = ['box', 'basin', 'cooktop'];
  const STANDING = ['faucet', 'dispenser', 'socket'];

  function extentOf(part) {
    if (part.kind === 'prism') {
      const xs = part.outline.map(p => p[0]), zs = part.outline.map(p => p[1]);
      return { min: [Math.min(...xs), part.y0, Math.min(...zs)], max: [Math.max(...xs), part.y1, Math.max(...zs)] };
    }
    if (part.kind === 'seams') {
      const e = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
      part.segments.forEach(s => s.forEach((v, i) => { const k = i % 3; e.min[k] = Math.min(e.min[k], v); e.max[k] = Math.max(e.max[k], v); }));
      return e;
    }
    const c = part.center, s = part.size || [0.05, 0.05, 0.05];
    if (part.kind === 'basin') return { min: [c[0] - s[0] / 2, c[1] - s[1], c[2] - s[2] / 2], max: [c[0] + s[0] / 2, c[1], c[2] + s[2] / 2] };
    if (part.kind === 'box') return { min: c.map((v, i) => v - s[i] / 2), max: c.map((v, i) => v + s[i] / 2) };
    return { min: [c[0] - s[0] / 2, c[1], c[2] - s[2] / 2], max: [c[0] + s[0] / 2, c[1] + s[1], c[2] + s[2] / 2] };
  }

  // Where a carried part grows from: what stands grows from its base, a sink from its rim down.
  function footOf(part) {
    const e = extentOf(part);
    if (part.kind === 'basin') return part.center.slice();
    return [(e.min[0] + e.max[0]) / 2, e.min[1], (e.min[2] + e.max[2]) / 2];
  }

  const keyOf = p => [p.kind, p.role, p.name || ''].join(':');
  const centreOf = p => { const e = extentOf(p); return [0, 1, 2].map(i => (e.min[i] + e.max[i]) / 2); };
  const apart = (a, b) => { const p = centreOf(a), q = centreOf(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };

  // Pairs of parts that are the same thing before and after: by kind, role and
  // name; among several of a name by their order (a flight's treads from the
  // bottom up), or, when a few of them come or go (a second wing), by place.
  function matchParts(before, after) {
    const groups = {};
    const add = (list, side) => list.forEach((p, i) => {
      const k = keyOf(p);
      (groups[k] = groups[k] || { a: [], b: [] })[side].push(i);
    });
    add(before, 'a');
    add(after, 'b');
    const pairs = [], enter = [], gone = [];
    Object.keys(groups).forEach(k => {
      const g = groups[k];
      if (g.a.length !== g.b.length && g.a.length <= 4 && g.b.length <= 4 && g.a.length && g.b.length) {
        const left = g.a.slice(), right = g.b.slice();
        while (left.length && right.length) {
          let best = null;
          left.forEach(i => right.forEach(j => {
            const d = apart(before[i], after[j]);
            if (!best || d < best.d) best = { i, j, d };
          }));
          pairs.push([best.i, best.j]);
          left.splice(left.indexOf(best.i), 1);
          right.splice(right.indexOf(best.j), 1);
        }
        gone.push(...left);
        enter.push(...right);
        return;
      }
      const n = Math.min(g.a.length, g.b.length);
      for (let i = 0; i < n; i++) pairs.push([g.a[i], g.b[i]]);
      gone.push(...g.a.slice(n));
      enter.push(...g.b.slice(n));
    });
    const up = (x, y) => x - y;
    return { pairs: pairs.sort((x, y) => x[1] - y[1]), enter: enter.sort(up), gone: gone.sort(up) };
  }

  // ---- states -------------------------------------------------------------------

  const REST = { lift: 0, grow: [1, 1, 1], glow: 1 };
  const atRest = part => Object.assign({ part }, REST, { grow: [1, 1, 1] });

  const holeCentre = h => (h.rect ? [h.rect.x, h.rect.z] : [h.circle.x, h.circle.z]);
  function seedHole(h) {
    return h.rect
      ? { rect: { x: h.rect.x, z: h.rect.z, w: HOLE_SEED_M, l: HOLE_SEED_M }, grow: SLIVER }
      : { circle: { x: h.circle.x, z: h.circle.z, r: HOLE_SEED_M / 4 }, grow: SLIVER };
  }
  // The openings of a slab before and after, one list for both: a new opening
  // starts as a point in the stone, one that goes closes to a point.
  function pairHoles(before, after) {
    const left = before.slice();
    const from = [], to = [];
    after.forEach(h => {
      let best = -1, d = Infinity;
      left.forEach((o, i) => {
        if (!!o.rect !== !!h.rect) return;
        const p = holeCentre(o), q = holeCentre(h), r = Math.hypot(p[0] - q[0], p[1] - q[1]);
        if (r < d) { d = r; best = i; }
      });
      from.push(best >= 0 ? left.splice(best, 1)[0] : seedHole(h));
      to.push(h);
    });
    left.forEach(o => { from.push(o); to.push(seedHole(o)); });
    return { from, to };
  }

  // The part `next`, drawn as `old` was: the state a change starts from, and
  // the state it ends in (`next` itself, but for openings that close).
  function adopt(old, next) {
    if (next.kind === 'prism') {
      const holes = pairHoles(old.holes || [], next.holes || []);
      let outline = old.outline;
      if (outline.length !== next.outline.length) {
        // Another plan (a wing joins, a rounded island): the new one in the old one's place.
        const a = extentOf(old), b = extentOf(next);
        const map = (v, i) => { const w = b.max[i] - b.min[i]; return w > 1e-9 ? a.min[i] + (v - b.min[i]) * (a.max[i] - a.min[i]) / w : a.min[i]; };
        outline = next.outline.map(([x, z]) => [map(x, 0), map(z, 2)]);
      }
      const sameEdge = (old.edge || null) === (next.edge || null);
      return {
        from: Object.assign({}, next, { outline, y0: old.y0, y1: old.y1, holes: holes.from, edgeScale: sameEdge ? (old.edgeScale || 1) : SLIVER },
          next.tiling && old.tiling ? { tiling: old.tiling } : {}),
        to: holes.to.length === (next.holes || []).length ? next : Object.assign({}, next, { holes: holes.to }),
      };
    }
    if (next.kind === 'seams') return { from: Object.assign({}, next, { segments: old.segments }), to: next };
    const from = Object.assign({}, next, { center: old.center });
    if (next.size) from.size = old.size;
    if (next.scale) from.scale = old.scale;
    return { from, to: next };
  }

  // Everything of the part but the plane at `anchor` pressed onto that plane.
  function press(part, axis, anchor) {
    const at = v => anchor + (v - anchor) * SLIVER;
    if (part.kind === 'prism') {
      const out = Object.assign({}, part);
      if (axis === 1) { out.y0 = at(part.y0); out.y1 = at(part.y1); return out; }
      const k = axis === 0 ? 0 : 1;
      out.outline = part.outline.map(p => p.map((v, i) => (i === k ? at(v) : v)));
      out.holes = (part.holes || []).map(h => {
        if (h.rect) {
          const r = Object.assign({}, h.rect);
          if (k === 0) { r.x = at(r.x); r.w *= SLIVER; } else { r.z = at(r.z); r.l *= SLIVER; }
          return Object.assign({}, h, { rect: r, grow: SLIVER });
        }
        const c = Object.assign({}, h.circle, { r: h.circle.r * SLIVER });
        if (k === 0) c.x = at(c.x); else c.z = at(c.z);
        return Object.assign({}, h, { circle: c, grow: SLIVER });
      });
      out.edgeScale = SLIVER;
      return out;
    }
    return Object.assign({}, part, {
      center: part.center.map((v, i) => (i === axis ? at(v) : v)),
      size: part.size.map((v, i) => (i === axis ? v * SLIVER : v)),
    });
  }

  // How a part comes in (and, backwards, goes): what grows, from where, and
  // what is set down from above.
  const STEP_PART = /^(tread|riser|landing|body|wrap|column)$/;
  function entranceOf(part, inStairs) {
    const e = extentOf(part), size = [0, 1, 2].map(i => e.max[i] - e.min[i]);
    const name = part.name || '';
    const pressed = (axis, anchor) => ({ state: Object.assign(atRest(part), { part: press(part, axis, anchor) }), ease: 'glide' });
    const carried = (lift, grow, ease) => ({ state: { part, lift, grow, glow: 1 }, ease });
    if (part.kind === 'seams') return { state: atRest(part), ease: 'glide', fade: true };
    if (part.role === 'light') return { state: Object.assign(atRest(part), { glow: 0 }), ease: 'leave', late: 0.45 };
    if (part.role === 'context' || part.role === 'context-glass') return { state: atRest(part), ease: 'glide', still: true };
    // The sink deepens down from its opening; what stands on the stone is set down on it.
    if (part.kind === 'basin') return Object.assign(carried(0, [1, SLIVER, 1], 'glide'), { along: true });
    if (part.kind === 'cooktop') return carried(DROP_M, [SLIVER, SLIVER, SLIVER], 'glide');
    if (STANDING.includes(part.kind)) return Object.assign(carried(0, [SLIVER, SLIVER, SLIVER], 'settle'), { late: 0.2 });
    if (part.kind === 'prism' && part.role === 'metal') return Object.assign(carried(DROP_M / 2, [SLIVER, 1, SLIVER], 'glide'), { late: 0.1 });
    if (part.kind === 'box' && part.role !== 'stone') return Object.assign(carried(0, [1, SLIVER, 1], 'glide'), { late: 0.25 });
    // A step rises out of the floor whole: its structure, riser and tread together.
    // What has an edge profile keeps its thickness on the way: a profile needs its stone.
    if (inStairs && part.kind === 'prism') {
      const up = pressed(1, 0);
      if (part.role === 'stone' && part.name !== 'riser') up.state.part.y1 = up.state.part.y0 + size[1];
      return up;
    }
    // Stone. A wing and a bar push out into the room from the slab they join.
    if (name === 'wing' || name === 'bar' || name === 'wing-wrap') return pressed(0, e.min[0]);
    // What hangs grows down, what stands grows up.
    if (name === 'bar-leg') return Object.assign(pressed(1, e.max[1]), { late: 0.38 });
    if (name === 'wrap') return Object.assign(pressed(1, e.max[1]), { late: 0.15 });
    if (/^(backsplash|wall-panel)/.test(name) || name === 'wall' || part.role === 'body') return pressed(1, e.min[1]);
    // The rest along its longest side: up from its foot, or both ways from its middle.
    const axis = size.indexOf(Math.max(...size));
    return pressed(axis, axis === 1 ? e.min[1] : (e.min[axis] + e.max[axis]) / 2);
  }

  const isStair = parts => parts.some(p => p.name === 'tread') && parts.every(p => p.kind === 'seams' || STEP_PART.test(p.name || '') || /^context/.test(p.role));

  // ---- the plan --------------------------------------------------------------------

  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

  // Whether a part's own geometry changes on the way (its plan, size or
  // openings), or it is only carried (moved, scaled, set down).
  function reshapes(part) {
    if (part.kind === 'seams') return true;
    if (part.kind === 'prism') return part.role === 'stone' || !(part.holes || []).length;
    return part.kind === 'box' && part.role === 'stone';
  }

  // A carried part's change of place and size, as lift, shift and grow about its foot.
  function carryOf(from, to) {
    const a = extentOf(from), b = extentOf(to), fa = footOf(from), fb = footOf(to);
    const k = to.scale && from.scale ? from.scale / to.scale : null;
    return {
      shift: fa.map((v, i) => v - fb[i]),
      grow: [0, 1, 2].map(i => { if (k) return k; const w = b.max[i] - b.min[i]; return w > 1e-9 ? (a.max[i] - a.min[i]) / w : 1; }),
    };
  }

  function item(index, part, from, to, timing) {
    const it = Object.assign({ index, part, from, to, reshape: reshapes(part) }, timing);
    if (!it.reshape) it.carry = carryOf(from.part, to.part);
    return it;
  }

  // before: what is on screen, [state...] (from `statesAt`, or parts at rest),
  // or null for a first or another product; after: the new layout's parts.
  // -> { items: one per part that moves, gone: one per part that leaves
  //      (index into `before`), duration }
  function plan(before, after) {
    const items = [], gone = [];
    const whole = !before;
    const matched = whole ? { pairs: [], enter: after.map((_, i) => i), gone: [] } : matchParts(before.map(s => s.part), after);

    matched.pairs.forEach(([i, j]) => {
      const old = before[i], next = after[j];
      const resting = !old.lift && old.glow === 1 && old.grow.every(v => v === 1);
      if (resting && same(old.part, next)) return;
      if (next.kind === 'seams' && old.part.segments.length !== next.segments.length) {
        items.push(item(j, next, atRest(next), atRest(next), { delay: RESIZE_S * 0.7, duration: SEAMS_S, ease: 'leave', fade: true }));
        return;
      }
      const { from, to } = adopt(old.part, next);
      items.push(item(j, next, Object.assign({}, old, { part: from }), atRest(to), { delay: 0, duration: RESIZE_S, ease: 'glide' }));
    });

    // New parts one after another; a whole product from the ground up.
    // (a stair step by step: a tread's parts follow it in the list, from the bottom up).
    const stairs = isStair(after);
    const stepOf = [];
    after.reduce((n, p, j) => (stepOf[j] = n + (p.name === 'tread' || p.name === 'landing' ? 1 : 0)), 0);
    const order = matched.enter.map(j => ({ j, e: entranceOf(after[j], stairs), y: extentOf(after[j]).min[1], group: stairs ? stepOf[j] : 'part' + j }));
    if (whole && !stairs) order.sort((a, b) => a.y - b.y || a.j - b.j);
    const moving = order.filter(o => !o.e.still && !o.e.fade && !(o.e.along && !whole));
    // A sink deepens as its opening is cut, not after it.
    order.filter(o => o.e.along && !whole).forEach(o => {
      items.push(item(o.j, after[o.j], o.e.state, atRest(after[o.j]), { delay: 0, duration: RESIZE_S, ease: o.e.ease, enters: true }));
    });
    const groups = [...new Set(moving.map(o => o.group))];
    const steps = Math.max(1, groups.length - 1);
    const gap = Math.min(STAGGER_S, CASCADE_MAX_S / steps);
    let last = 0;
    moving.forEach(o => {
      const delay = groups.indexOf(o.group) * gap + (o.e.late || 0);
      last = Math.max(last, delay);
      items.push(item(o.j, after[o.j], o.e.state, atRest(after[o.j]), { delay, duration: ENTER_S, ease: o.e.ease, enters: true }));
    });
    // The joints are drawn once the stone is in place.
    const stoneDone = Math.max(moving.length ? last + ENTER_S * 0.6 : 0, matched.pairs.length && items.length ? RESIZE_S * 0.7 : 0);
    order.filter(o => o.e.fade).forEach(o => {
      items.push(item(o.j, after[o.j], o.e.state, o.e.state, { delay: stoneDone, duration: SEAMS_S, ease: 'leave', fade: true }));
    });

    matched.gone.forEach(i => {
      const old = before[i], e = entranceOf(old.part, isStair(before.map(s => s.part)));
      if (e.still || e.fade || old.part.role === 'light') return;   // at once
      gone.push(item(i, old.part, old, e.state, { delay: 0, duration: LEAVE_S, ease: 'leave' }));
    });
    const duration = items.concat(gone).reduce((m, it) => Math.max(m, it.delay + it.duration), 0);
    return { items, gone, duration };
  }

  // How far along an item is at `seconds`.
  const progress = (it, seconds) => EASES[it.ease]((seconds - it.delay) / it.duration);

  // The state of an item at progress t: the part itself in between (what the
  // next change starts from, if it comes before this one is over).
  function stateAt(it, t) {
    if (t >= 1) return it.to;
    const a = it.from, b = it.to;
    return { part: mixPart(a.part, b.part, t), lift: mix(a.lift, b.lift, t), grow: mixAll(a.grow, b.grow, t), glow: mix(a.glow, b.glow, t) };
  }

  function mixPart(a, b, t) {
    if (b.kind === 'prism') {
      const out = Object.assign({}, b, {
        outline: b.outline.map((p, i) => mixAll(a.outline[i], p, t)),
        y0: mix(a.y0, b.y0, t), y1: mix(a.y1, b.y1, t),
        edgeScale: mix(a.edgeScale || 1, b.edgeScale || 1, t),
        holes: (b.holes || []).map((h, i) => {
          const g = a.holes[i], grow = mix(g.grow || 1, h.grow || 1, t);
          if (h.rect) return { rect: { x: mix(g.rect.x, h.rect.x, t), z: mix(g.rect.z, h.rect.z, t), w: mix(g.rect.w, h.rect.w, t), l: mix(g.rect.l, h.rect.l, t) }, grow };
          return { circle: { x: mix(g.circle.x, h.circle.x, t), z: mix(g.circle.z, h.circle.z, t), r: mix(g.circle.r, h.circle.r, t) }, grow };
        }),
      });
      return out;
    }
    if (b.kind === 'seams') return Object.assign({}, b, { segments: b.segments.map((s, i) => mixAll(a.segments[i], s, t)) });
    const out = Object.assign({}, b, { center: mixAll(a.center, b.center, t) });
    if (b.size) out.size = mixAll(a.size, b.size, t);
    if (b.scale) out.scale = mix(a.scale, b.scale, t);
    return out;
  }

  // Where a carried part is at progress t: its shift from its place, and its
  // scale about its foot there. A part set down has its full size before it lands.
  function carryAt(it, t) {
    const a = it.from, b = it.to, c = it.carry;
    const size = a.lift > 0 ? glide(Math.min(1, t * 1.6)) : t;
    const grow = [0, 1, 2].map(i => mix(a.grow[i], b.grow[i], b.lift > 0 ? leave(t) : size) * mix(c.grow[i], 1, t));
    const shift = c.shift.map(v => v * (1 - t));
    shift[1] += mix(a.lift, b.lift, t);
    return { shift, grow };
  }

  // Every part of `parts` as it is `seconds` into a plan: what a next plan starts from.
  function statesAt(parts, made, seconds) {
    const states = parts.map(atRest);
    if (made) made.items.forEach(it => { states[it.index] = stateAt(it, progress(it, seconds)); });
    return states;
  }

  const boundsAt = (from, to, seconds) => {
    const t = glide(seconds / RESIZE_S);
    return { min: mixAll(from.min, to.min, t), max: mixAll(from.max, to.max, t) };
  };

  return {
    RESIZE_S, ENTER_S, LEAVE_S, SLIVER, glide, settle, extentOf, footOf, matchParts, entranceOf,
    plan, progress, stateAt, carryAt, statesAt, boundsAt, atRest,
  };
});
