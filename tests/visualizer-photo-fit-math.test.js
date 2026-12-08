// tests/visualizer-photo-fit-math.test.js
//
// «Примерить на фото» (visualizer/photo-fit-math.js): the perspective of the four
// corners the client sets on the photo of their room, the edge band under the near
// side, the rules of the button (which products, which stones) and the typical sizes
// for a piece without sizes yet.
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../visualizer/photo-fit-math.js');

const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

test('homography maps the unit square onto the quad, and its inverse maps it back', () => {
  const q = [[100, 300], [700, 310], [900, 600], [20, 580]];
  const m = M.homography(q);
  [[0, 0], [1, 0], [1, 1], [0, 1]].forEach((p, i) => {
    const [x, y] = M.apply(m, p);
    assert.ok(near(x, q[i][0]) && near(y, q[i][1]), `corner ${i}: ${x},${y}`);
  });
  const back = M.apply(M.invert3(m), q[2]);
  assert.ok(near(back[0], 1, 1e-9) && near(back[1], 1, 1e-9));
  // the middle of the far side is not the middle in pixels on a foreshortened quad
  const mid = M.apply(m, [0.5, 0.5]);
  assert.ok(mid[0] > 0 && mid[1] > 300 && mid[1] < 600);
});

test('invert3 refuses a singular matrix', () => {
  assert.equal(M.invert3([1, 2, 3, 2, 4, 6, 0, 0, 0]), null);
});

test('a crossed, flat or tiny quad is refused; the starting one is fine', () => {
  assert.equal(M.isConvexQuad([[0, 0], [10, 0], [0, 10], [10, 10]]), false);       // бантик
  assert.equal(M.isConvexQuad([[0, 0], [5, 0], [10, 0], [5, 0.0001]]), false);    // в линию
  assert.equal(M.isConvexQuad([[0, 0], [5, 0], [5, 5], [0, 5]], { w: 1000, h: 1000 }), false); // < 1% кадра
  assert.equal(M.isConvexQuad(M.initialQuad(1000, 800), { w: 1000, h: 800 }), true);
  // the other turn (counter-clockwise) is the same quad
  assert.equal(M.isConvexQuad([[0, 0], [0, 100], [100, 100], [100, 0]]), true);
});

test('the starting quad: a trapezoid in the lower middle of the photo', () => {
  const [fl, fr, nr, nl] = M.initialQuad(1000, 800);
  assert.deepEqual(fl, [250, 440]); assert.deepEqual(fr, [750, 440]);
  assert.deepEqual(nr, [850, 640]); assert.deepEqual(nl, [150, 640]);
});

test('the edge band hangs under the near side, as thick as the stone in perspective', () => {
  const q = [[0, 0], [100, 0], [100, 60], [0, 60]];
  const band = M.edgeBand(q, { depthMm: 600, thicknessMm: 20 });
  assert.deepEqual(band[0], [0, 60]); assert.deepEqual(band[1], [100, 60]);
  assert.ok(near(band[2][0], 100) && near(band[2][1], 62));
  assert.ok(near(band[3][0], 0) && near(band[3][1], 62));
  // a slanted side: the band goes on along it
  const s = M.edgeBand([[20, 0], [80, 0], [100, 60], [0, 60]], { depthMm: 600, thicknessMm: 60 });
  assert.ok(s[3][0] < 0 && s[2][0] > 100);
});

test('fitSize keeps the photo at most 2048 px on its long side', () => {
  assert.deepEqual(M.fitSize(4032, 3024), { w: 2048, h: 1536 });
  assert.deepEqual(M.fitSize(3024, 4032), { w: 1536, h: 2048 });
  assert.deepEqual(M.fitSize(800, 600), { w: 800, h: 600 });
});

test('the button only for countertops and sills with a stone photo', () => {
  assert.deepEqual(M.PRODUCTS, ['stoleshnitsa_kuhnya', 'stoleshnitsa_vannaya', 'podokonnik', 'stena', 'pol', 'panno']);
  ['stena', 'pol', 'panno'].forEach(k => assert.equal(M.canFitPhoto(k, { image: 'images/aberdeen.webp' }), true));
  assert.equal(M.canFitPhoto('stoleshnitsa_kuhnya', { image: 'images/aberdeen.webp' }), true);
  assert.equal(M.canFitPhoto('podokonnik', { image: 'images/aberdeen.webp' }), true);
  assert.equal(M.canFitPhoto('stoleshnitsa_kuhnya', { image: 'images/no-photo.webp' }), false);
  assert.equal(M.canFitPhoto('stoleshnitsa_kuhnya', {}), false);
  assert.equal(M.canFitPhoto('stoleshnitsa_kuhnya', null), false);
  assert.equal(M.canFitPhoto('lestnitsa', { image: 'images/aberdeen.webp' }), false);
});

test('typical sizes and the request direction by the product', () => {
  assert.deepEqual(M.TYPICAL.stoleshnitsa_kuhnya, { lengthMm: 3000, depthMm: 600, thicknessMm: 20 });
  assert.deepEqual(M.TYPICAL.stoleshnitsa_vannaya, { lengthMm: 1200, depthMm: 550, thicknessMm: 20 });
  assert.deepEqual(M.TYPICAL.podokonnik, { lengthMm: 1500, depthMm: 300, thicknessMm: 20 });
  assert.equal(M.directionFor('stoleshnitsa_kuhnya'), 'kuhnya');
  assert.equal(M.directionFor('stoleshnitsa_vannaya'), 'vannaya');
  assert.equal(M.directionFor('podokonnik'), 'podokonniki');
  assert.equal(M.directionFor('stena'), 'steny');
  assert.equal(M.directionFor('pol'), 'poly');
  assert.equal(M.directionFor('panno'), 'panno');
  assert.deepEqual([M.TYPICAL.stena.lengthMm, M.TYPICAL.stena.depthMm], [3000, 2700]);
  assert.deepEqual([M.TYPICAL.pol.lengthMm, M.TYPICAL.pol.depthMm], [4000, 3000]);
  assert.deepEqual([M.TYPICAL.panno.lengthMm, M.TYPICAL.panno.depthMm], [1200, 800]);
});

test('the fitting takes the piece from the 3D model: the run and its wings, or typical sizes', () => {
  const kitchen = { widthM: 0.6, lengthM: 2.8, visualThicknessM: 0.02, wings: [{ widthM: 0.6, lengthM: 1.4, corner: 'left' }] };
  assert.deepEqual(M.inputFrom(kitchen, 'stoleshnitsa_kuhnya'), {
    typical: false, thicknessMm: 20, parts: [{ lengthMm: 2800, depthMm: 600 }, { lengthMm: 1400, depthMm: 600 }],
  });
  assert.deepEqual(M.inputFrom({ widthM: 0, lengthM: 0, wings: [] }, 'podokonnik'), {
    typical: true, thicknessMm: 20, parts: [{ lengthMm: 1500, depthMm: 300 }],
  });
  assert.equal(M.inputFrom(null, 'stoleshnitsa_vannaya').parts[0].depthMm, 550);
});

// «Отправить мастерам» (2026-12-07): the request straight from the window, with the pictures only
// when the box «Приложить фото к заявке» stays ticked; one tap, one request.
test('the request from the fitting: files only when the box is ticked, named for the letter', () => {
  const P = { photo: 1 }, R = { room: 1 }, D = { pdf: 1 };
  assert.deepEqual(M.sendFiles({ withPhoto: false, photo: P, room: R, passport: D }).map(f => f.key), ['passport']);
  const all = M.sendFiles({ withPhoto: true, photo: P, room: R, passport: D });
  assert.deepEqual(all.map(f => [f.key, f.name]),
    [['photo', 'foto-s-kamnem.jpg'], ['room', 'foto-pomeshcheniya.jpg'], ['passport', 'passport.pdf']]);
  assert.equal(all[0].blob, P);
  assert.deepEqual(M.sendFiles({ withPhoto: true, photo: P, room: R, passport: null }).map(f => f.key), ['photo', 'room'], 'no passport: the pictures still go');
});

test('one tap sends one request: a second tap while the first waits gets the same answer', async () => {
  let calls = 0, done;
  const send = M.oneAtATime(() => { calls++; return new Promise(r => { done = r; }); });
  const a = send(), b = send();
  assert.equal(calls, 1);
  done(false);
  assert.equal(await a, false);
  assert.equal(await b, false);
  send();
  assert.equal(calls, 2, 'after the answer (a failure) the client may try again');
});

test('the send block asks for the consent first, then a phone or an e-mail', () => {
  const contact = (p, m) => (p || m ? null : { field: 'phone', message: 'Укажите телефон или почту' });
  assert.equal(M.sendProblem({ phone: '+7 999 123-45-67', consent: false }, contact).field, 'consent');
  assert.equal(M.sendProblem({ phone: '', email: '', consent: true }, contact).field, 'phone');
  assert.equal(M.sendProblem({ phone: '+7 999 123-45-67', consent: true }, contact), null);
});

// ---- every shape (2026-12-08): pieces with their own perspective, photo -> plan
test('quadToQuad takes four points onto four others', () => {
  const from = [[0, 0], [1200, 0], [1000, 600], [200, 600]];
  const to = [[310, 420], [905, 433], [1102, 760], [140, 741]];
  const H = M.quadToQuad(from, to);
  from.forEach((p, i) => { const q = M.apply(H, p); assert.ok(near(q[0], to[i][0], 1e-6) && near(q[1], to[i][1], 1e-6), String(i)); });
});

test('lineCross: where two lines meet; none for parallel ones', () => {
  assert.deepEqual(M.lineCross([0, 0], [10, 0], [5, -5], [5, 5]).map(Math.round), [5, 0]);
  const far = M.lineCross([0, 0], [10, 0], [0, 1], [10, 1]);
  assert.equal(far, null);
  assert.deepEqual(M.lineCross([0, 0], [1, 1], [4, 0], [3, 1]).map(v => +v.toFixed(6)), [2, 2], 'beyond both segments');
});

test('triangulate: a square in two, a wave in n - 2, the area kept, either way round', () => {
  const polyArea = (pts, idx) => { let s = 0; for (let i = 0; i < idx.length; i += 3) { const [a, b, c] = [pts[idx[i]], pts[idx[i + 1]], pts[idx[i + 2]]]; s += Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2; } return s; };
  const shoelace = pts => Math.abs(pts.reduce((s, [x1, y1], i) => { const [x2, y2] = pts[(i + 1) % pts.length]; return s + x1 * y2 - x2 * y1; }, 0)) / 2;
  assert.equal(M.triangulate([[0, 0], [1, 0], [1, 1], [0, 1]]).length, 6);
  const wave = [[0, 0]];
  for (let i = 0; i <= 15; i++) wave.push([100 + 30 * Math.cos(Math.PI * 2 * i / 15), i * 20]);
  wave.push([0, 300]);
  assert.equal(wave.length, 18);
  [wave, wave.slice().reverse()].forEach(pts => {
    const idx = M.triangulate(pts);
    assert.equal(idx.length, 16 * 3);
    assert.ok(near(polyArea(pts, idx), shoelace(pts), 1e-6));
  });
});

// ---- the shapes of countertops and sills (2026-12-08, the owner: «учти все формы», Г and П by 6 and 8 points)
const G = require('../visualizer/geometry-model.js');
const kitchen = (wings, shape) => ({ widthM: 0.6, lengthM: 3, wings: wings || [], shape: shape || 'straight', visualThicknessM: 0.02 });
const sill = (variant, params) => {
  const W = 0.3, L = 1.5;
  return { widthM: W, lengthM: L, wings: [], shape: 'straight', visualThicknessM: 0.02, sill: { variant, params: params || {}, plan: G.sillPlan(variant, W, L, params || {}) } };
};
const tops = pieces => pieces.filter(p => !p.band);
const finite = pieces => pieces.every(p => p.photo.concat(p.poly).every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)));
const shoelace = pts => Math.abs(pts.reduce((s, [x1, y1], i) => { const [x2, y2] = pts[(i + 1) % pts.length]; return s + x1 * y2 - x2 * y1; }, 0)) / 2;

test('a straight countertop: four points, one part, the edge along its front', () => {
  const s = M.shapeFor('stoleshnitsa_kuhnya', kitchen());
  assert.equal(s.kind, 'straight');
  assert.equal(s.points.length, 4);
  assert.equal(s.parts.length, 1);
  assert.equal(s.parts[0].front.length, 1);
  const pieces = M.piecesFor(s, M.initialPoints(s, 1600, 1200));
  assert.equal(tops(pieces).length, 1);
  assert.ok(pieces.some(p => p.band));
  assert.ok(finite(pieces));
});

test('Г with the wing left and right: six points, the wing on its own side, both parts meet at the seam', () => {
  ['left', 'right'].forEach(corner => {
    const s = M.shapeFor('stoleshnitsa_kuhnya', kitchen([{ widthM: 0.6, lengthM: 1.2, corner }], 'lshape'));
    assert.equal(s.kind, 'lshape');
    assert.equal(s.points.length, 6, corner);
    assert.equal(s.parts.length, 2);
    const wallEnd = s.points.find(p => p.id === 'e0');
    assert.equal(wallEnd.plan[0], corner === 'left' ? 0 : 3000, corner + ': the wing at its own end');
    const pts = M.initialPoints(s, 1600, 1200);
    const [main, wing] = tops(M.piecesFor(s, pts));
    const shared = main.photo.filter(a => wing.photo.some(b => near(a[0], b[0]) && near(a[1], b[1])));
    assert.equal(shared.length, 1, corner + ': the seam starts at the same point in both parts');
    // and the wing's inner corner lies on the main run's front: the seam has no gap
    const [x, i] = [shared[0], pts.i], f = main.photo.find(q => near(q[0], pts[corner === 'left' ? 'f1' : 'f0'][0]));
    assert.ok(Math.abs((i[0] - x[0]) * (f[1] - x[1]) - (i[1] - x[1]) * (f[0] - x[0])) < 1e-6 * Math.hypot(f[0] - x[0], f[1] - x[1]) * Math.hypot(i[0] - x[0], i[1] - x[1]), corner);
    assert.ok(wing.seam, 'the seam is drawn');
    assert.ok(M.piecesFor(s, pts).filter(p => p.band).length >= 2, 'the edge along the main run and the wing');
  });
});

test('П: eight points, three parts, two seams', () => {
  const w = { widthM: 0.6, lengthM: 1.2 };
  const s = M.shapeFor('stoleshnitsa_vannaya', kitchen([Object.assign({ corner: 'left' }, w), Object.assign({ corner: 'right' }, w)], 'ushape'));
  assert.equal(s.kind, 'ushape');
  assert.equal(s.points.length, 8);
  const t = tops(M.piecesFor(s, M.initialPoints(s, 1600, 1200)));
  assert.equal(t.length, 3);
  assert.equal(t.filter(p => p.seam).length, 2);
});

test('a corner sill: six points, the main run and the arm', () => {
  const s = M.shapeFor('podokonnik', sill('corner', { armLengthM: 1.2 }));
  assert.equal(s.kind, 'sill-corner');
  assert.equal(s.points.length, 6);
  assert.equal(s.parts.length, 2);
});

test('a bay sill: six points, a rectangle and the bay as one stone (no seam), the bay as the configurator draws it', () => {
  const s = M.shapeFor('podokonnik', sill('bay', { bayDepthM: 0.4, bayFrontM: 0.8 }));
  assert.equal(s.kind, 'sill-bay');
  assert.equal(s.points.length, 6);
  assert.equal(s.parts.length, 2);
  assert.ok(s.parts.every(p => !p.seam));
  const bay = s.parts[1].plan.map(p => p.map(Math.round));
  assert.deepEqual(bay, [[350, -400], [1150, -400], [1500, 0], [0, 0]]);
});

test('a radius bay: four corners and the middle of the arc; the stone covers the area of the plan', () => {
  const m = sill('bay-radius', { bayDepthM: 0.3 });
  const s = M.shapeFor('podokonnik', m);
  assert.equal(s.kind, 'sill-bay-radius');
  assert.equal(s.points.length, 5);
  assert.equal(s.points.filter(p => p.role === 'mid').length, 1);
  const pts = M.initialPoints(s, 1600, 1200);
  assert.ok(near(M.arcDepthFromHandle(s, pts), 300, 1e-6));
  const [top] = tops(M.piecesFor(s, pts));
  assert.ok(top.poly.length >= 26, 'the arc drawn by its points');
  const back = M.quadToQuad(top.photo, top.plan);
  const mm2 = shoelace(top.poly.map(p => M.apply(back, p)));
  assert.ok(Math.abs(mm2 / (m.sill.plan.areaM2 * 1e6) - 1) < 0.01, String(mm2));
});

test('the first placing holds the whole outline: the wave of a figured sill stays inside the typical view', () => {
  const s = M.shapeFor('podokonnik', sill('figured'));
  const [w, h] = [1280, 1600];
  const q = M.initialQuad(w, h);
  const top = tops(M.piecesFor(s, M.initialPoints(s, w, h)))[0];
  const ys = top.poly.map(p => p[1]);
  assert.ok(Math.max(...ys) <= q[2][1] + 1, 'the wave ends at the near side of the view, ' + Math.max(...ys));
  assert.ok(Math.min(...ys) >= q[0][1] - 1);
});

test('a figured sill: four points, the wave of its front, the edge along the wave', () => {
  const s = M.shapeFor('podokonnik', sill('figured'));
  assert.equal(s.kind, 'sill-figured');
  assert.equal(s.points.length, 4);
  const pieces = M.piecesFor(s, M.initialPoints(s, 1600, 1200));
  assert.equal(pieces.filter(p => p.band).length, 16);
});

test('a sill shape without its own sizes is drawn straight, and the window says so', () => {
  const s = M.shapeFor('podokonnik', sill('bay', { bayDepthM: 0, bayFrontM: 0 }));
  assert.equal(s.kind, 'straight');
  assert.equal(s.note, 'Форма по типичным размерам: размеры формы ещё не введены');
  assert.equal(M.shapeFor('podokonnik', sill('straight')).note, '');
});

test('Г with points the client mixed up: no NaN, the part is not drawn, the window is told', () => {
  const s = M.shapeFor('stoleshnitsa_kuhnya', kitchen([{ widthM: 0.6, lengthM: 1.2, corner: 'left' }], 'lshape'));
  const pts = M.initialPoints(s, 1600, 1200);
  // the front of the main run made parallel to the side wall: they never meet
  const bad = Object.assign({}, pts, { f1: [pts.i[0] + (pts.e0[0] - pts.c[0]), pts.i[1] + (pts.e0[1] - pts.c[1])] });
  const problems = M.shapeProblems(s, bad);
  assert.ok(problems.crossed.length >= 1);
  assert.ok(finite(M.piecesFor(s, bad)));
});

test('Г whose wing on the photo does not fit its sizes: the window says the sizes do not match', () => {
  const s = M.shapeFor('stoleshnitsa_kuhnya', kitchen([{ widthM: 0.6, lengthM: 1.2, corner: 'left' }], 'lshape'));
  const pts = M.initialPoints(s, 1600, 1200);
  assert.equal(M.shapeProblems(s, pts).mismatch, false);
  // the wing's wall end pulled back past the seam: the seam is no longer on the side wall
  const c = pts.c, e0 = pts.e0;
  const bad = Object.assign({}, pts, { e0: [c[0] + (e0[0] - c[0]) * 0.2, c[1] + (e0[1] - c[1]) * 0.2] });
  assert.equal(M.shapeProblems(s, bad).mismatch, true);
});

// ---- walls, floors, panno (2026-12-08, stage 2): four corners, the layout of the type chosen
const surfaceModel = (extra) => Object.assign({ widthM: 4, lengthM: 2.7, wings: [], shape: 'straight', visualThicknessM: 0.02, surface: { pattern: 'grid', moduleM: 0.6 }, panel: null }, extra);
const planSize = s => { const p = s.parts[0].plan; return [p[1][0], p[2][1]]; };

test('a wall: four corners, the plan its width by its height (the height is the length field), no edge', () => {
  const s = M.shapeFor('stena', surfaceModel());
  assert.equal(s.kind, 'surface');
  assert.equal(s.points.length, 4);
  assert.deepEqual(planSize(s), [4000, 2700]);
  const pieces = M.piecesFor(s, M.initialPoints(s, 1600, 1200));
  assert.equal(pieces.length, 1);
  assert.ok(pieces.every(p => !p.band));
});

test('a floor: its length by its width; panno: its length by its width', () => {
  assert.deepEqual(planSize(M.shapeFor('pol', surfaceModel({ lengthM: 5, widthM: 3.5 }))), [5000, 3500]);
  assert.deepEqual(planSize(M.shapeFor('panno', surfaceModel({ lengthM: 1.5, widthM: 0.9, surface: null, panel: { variant: 'framed' } }))), [1500, 900]);
});

test('no sizes yet: the typical wall, floor and panno, said so', () => {
  [['stena', [3000, 2700]], ['pol', [4000, 3000]], ['panno', [1200, 800]]].forEach(([k, size]) => {
    const s = M.shapeFor(k, surfaceModel({ widthM: 0, lengthM: 0 }));
    assert.equal(s.typical, true, k);
    assert.deepEqual(planSize(s), size, k);
  });
});

test('a wall and a panno start facing the camera, in their own proportion; a floor lies in the floor view', () => {
  const s = M.shapeFor('stena', surfaceModel());
  const p = M.initialPoints(s, 1600, 1200);
  const w = p.w1[0] - p.w0[0], h = p.f0[1] - p.w0[1];
  assert.ok(Math.abs(p.w0[1] - p.w1[1]) < 1e-6 && Math.abs(p.w0[0] - p.f0[0]) < 1e-6, 'a rectangle');
  assert.ok(Math.abs(w / h - 4000 / 2700) < 0.01);
  const f = M.shapeFor('pol', surfaceModel());
  const q = M.initialPoints(f, 1600, 1200);
  assert.ok(q.f1[0] - q.f0[0] > q.w1[0] - q.w0[0], 'the near side wider');
});

test('a radius wall: 4 corners and the middles of its top and bottom arcs, drawn as 16 strips that share their corners', () => {
  const s = M.shapeFor('stena', surfaceModel({ surface: { pattern: 'grid', moduleM: 0.6, form: 'radius', arc: { sagM: 0.4 } } }));
  assert.equal(s.kind, 'surface-radius');
  assert.deepEqual(s.points.map(p => p.id).sort(), ['f0', 'f1', 'mid-bottom', 'mid-top', 'w0', 'w1']);
  const pts = M.initialPoints(s, 1600, 1200);
  const pieces = M.piecesFor(s, pts);
  assert.equal(pieces.length, 16);
  assert.ok(finite(pieces));
  for (let i = 0; i + 1 < pieces.length; i++) {
    assert.deepEqual(pieces[i].photo[1], pieces[i + 1].photo[0]);
    assert.deepEqual(pieces[i].photo[2], pieces[i + 1].photo[3]);
    assert.equal(pieces[i].plan[1][0], pieces[i + 1].plan[0][0]);
  }
  // the strips go through the middle points: the top of the middle strip edge is the mid-top
  assert.ok(Math.hypot(pieces[8].photo[0][0] - pts['mid-top'][0], pieces[8].photo[0][1] - pts['mid-top'][1]) < 1e-6);
  assert.ok(Math.hypot(pieces[8].photo[3][0] - pts['mid-bottom'][0], pieces[8].photo[3][1] - pts['mid-bottom'][1]) < 1e-6);
  assert.deepEqual(pieces[15].plan[1], [4000, 0]);
});

test('the look of every wall, floor and panno type, as the 3D has it', () => {
  Object.entries(G.SURFACE_LAYOUTS).filter(([id]) => /^(FLOOR|WALL)-/.test(id)).forEach(([id, layout]) => {
    const key = id.startsWith('FLOOR') ? 'pol' : 'stena';
    const look = M.shapeFor(key, surfaceModel({ surface: layout })).look;
    assert.deepEqual(look, { pattern: layout.pattern, moduleMm: Math.round(layout.moduleM * 1000), motif: layout.motif || null, light: !!layout.light, panel: null }, id);
  });
  ['plain'].concat(Object.values(G.PANEL_VARIANTS)).forEach(variant => {
    const look = M.shapeFor('panno', surfaceModel({ surface: null, panel: { variant } })).look;
    assert.equal(look.panel, variant);
    assert.equal(look.pattern, null);
  });
  assert.equal(M.shapeFor('stoleshnitsa_kuhnya', kitchen()).look, null);
});

// ---- the kitchen's extra parts (2026-12-08, stage 3): a button only for what the order has
const withExtras = extra => Object.assign(kitchen(), { island: null, barCounter: null, backsplash: null, wallPanel: null }, extra);

test('no extra parts in the order: no extra buttons', () => {
  assert.deepEqual(M.extrasFor(withExtras({})), []);
  assert.deepEqual(M.extrasFor(null), []);
});

test('the extra parts of the order, their labels and sizes as the model has them', () => {
  const list = M.extrasFor(withExtras({
    island: { widthM: 0.9, lengthM: 1.8, variant: 'standard' },
    barCounter: { widthM: 0.4, lengthM: 1.2, runM: 1.2, depthM: 0.4 },
    backsplash: { heightM: 0.6, lengthM: 3 },
    wallPanel: { heightM: 1.2, lengthM: 2.4 },
  }));
  assert.deepEqual(list.map(e => [e.key, e.label]), [['island', '+ остров'], ['barCounter', '+ барная стойка'], ['backsplash', '+ фартук'], ['wallPanel', '+ стеновая панель']]);
  const size = e => { const p = e.shape.parts[0].plan; return [p[1][0], p[2][1]]; };
  assert.deepEqual(list.map(size), [[1800, 900], [1200, 400], [3000, 600], [2400, 1200]]);
  list.forEach(e => assert.equal(e.shape.points.length, 4, e.key));
  // a countertop has its edge; a backsplash and a wall panel stand on the wall, no edge
  const bands = e => M.piecesFor(e.shape, M.initialPoints(e.shape, 1600, 1200)).filter(p => p.band).length;
  assert.deepEqual(list.map(bands), [1, 1, 0, 0]);
});

test('a figured island is drawn as its rectangle: the model gives no outline', () => {
  const [e] = M.extrasFor(withExtras({ island: { widthM: 1, lengthM: 2, variant: 'figured' } }));
  assert.equal(e.shape.kind, 'island');
  assert.equal(e.shape.points.length, 4);
});

test('an extra part starts beside the main one: a backsplash on its back edge, an island in front, a bar at its side', () => {
  const main = M.shapeFor('stoleshnitsa_kuhnya', kitchen());
  const mp = M.initialPoints(main, 1600, 1200);
  const list = M.extrasFor(withExtras({ island: { widthM: 0.9, lengthM: 1.8 }, barCounter: { runM: 1.2, depthM: 0.4, widthM: 0.4, lengthM: 1.2 }, backsplash: { heightM: 0.6, lengthM: 3 } }));
  const at = {};
  list.forEach(e => { at[e.key] = M.extraPoints(e, mp, 1600, 1200); });
  Object.values(at).forEach(p => Object.values(p).forEach(([x, y]) => assert.ok(Number.isFinite(x) && Number.isFinite(y))));
  const back = Math.min(mp.w0[1], mp.w1[1]), front = Math.max(mp.f0[1], mp.f1[1]);
  assert.ok(Math.abs(Math.max(at.backsplash.f0[1], at.backsplash.f1[1]) - back) < 1, 'the backsplash stands on the back edge');
  assert.ok(at.backsplash.w0[1] < back);
  assert.ok(Math.min(at.island.w0[1], at.island.w1[1]) > front, 'the island in front of the run');
  assert.ok(Math.min(at.barCounter.w0[0], at.barCounter.f0[0]) > Math.max(mp.w1[0], mp.f1[0]) - 1, 'the bar past the run end');
});
