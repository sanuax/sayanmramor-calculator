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
  assert.deepEqual(M.PRODUCTS, ['stoleshnitsa_kuhnya', 'stoleshnitsa_vannaya', 'podokonnik']);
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
