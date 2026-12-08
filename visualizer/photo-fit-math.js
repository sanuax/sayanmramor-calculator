// visualizer/photo-fit-math.js
//
// «Примерить на фото» (2026-12-07, the owner): the client sets four corners of
// the countertop (or sill) on a photo of their own room and the stone chosen in
// the configurator lies on it in perspective. This file is the pure part: the
// perspective (a homography from the piece's unit square onto the four points),
// the check that the points make a real quad, the edge band under the near
// side, the photo's working size, which products and stones get the button,
// the typical sizes for a piece without sizes and the request's direction.
// No DOM, no WebGL; the drawing is photo-fit-render.js, the window photo-fit.js.
//
// Corners always go: far left, far right, near right, near left -- the unit
// square's (0,0) (1,0) (1,1) (0,1): u along the length, v from the far (back,
// wall) edge to the near (front) one.
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = factory();
  } else {
    root.PhotoFitMath = factory();
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {

  // The matrix [a b c / d e f / g h 1] (row by row) with
  // x = (a·u + b·v + c) / (g·u + h·v + 1), y = (d·u + e·v + f) / (g·u + h·v + 1)
  // taking the unit square onto the quad (Heckbert's square-to-quad).
  function homography(quad) {
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = quad;
    const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
    const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
    const det = dx1 * dy2 - dx2 * dy1;
    const g = det ? (dx3 * dy2 - dx2 * dy3) / det : 0;
    const h = det ? (dx1 * dy3 - dx3 * dy1) / det : 0;
    return [
      x1 - x0 + g * x1, x3 - x0 + h * x3, x0,
      y1 - y0 + g * y1, y3 - y0 + h * y3, y0,
      g, h, 1,
    ];
  }

  function invert3(m) {
    const [a, b, c, d, e, f, g, h, i] = m;
    const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
    const det = a * A + b * B + c * C;
    if (!det || !Number.isFinite(det) || Math.abs(det) < 1e-12) return null;
    const k = 1 / det;
    return [
      A * k, -(b * i - c * h) * k, (b * f - c * e) * k,
      B * k, (a * i - c * g) * k, -(a * f - c * d) * k,
      C * k, -(a * h - b * g) * k, (a * e - b * d) * k,
    ];
  }

  function apply(m, p) {
    const [u, v] = p;
    const w = m[6] * u + m[7] * v + m[8];
    return [(m[0] * u + m[1] * v + m[2]) / w, (m[3] * u + m[4] * v + m[5]) / w];
  }

  function area(quad) {
    let s = 0;
    for (let i = 0; i < 4; i++) {
      const [x1, y1] = quad[i], [x2, y2] = quad[(i + 1) % 4];
      s += x1 * y2 - x2 * y1;
    }
    return Math.abs(s) / 2;
  }

  // Every turn the same way (either way round), no three points in a line, and
  // not smaller than 1% of the frame (or 1 px² when no frame is given).
  const MIN_SHARE = 0.01;
  function isConvexQuad(quad, frame) {
    if (!Array.isArray(quad) || quad.length !== 4) return false;
    let sign = 0;
    for (let i = 0; i < 4; i++) {
      const [ax, ay] = quad[i], [bx, by] = quad[(i + 1) % 4], [cx, cy] = quad[(i + 2) % 4];
      const cross = (bx - ax) * (cy - by) - (by - ay) * (cx - bx);
      const s = Math.sign(cross);
      if (!s) return false;
      if (sign && s !== sign) return false;
      sign = s;
    }
    const min = frame && frame.w && frame.h ? frame.w * frame.h * MIN_SHARE : 1;
    return area(quad) >= min;
  }

  // Where the points stand before the client moves them: the far edge at 55%
  // of the height and half the width, the near one at 80% and 70% of the width.
  function initialQuad(w, h) {
    const at = (x, y) => [Math.round(x * w), Math.round(y * h)];
    return [at(0.25, 0.55), at(0.75, 0.55), at(0.85, 0.8), at(0.15, 0.8)];
  }

  // The stone's front edge: a band under the near side, each of its sides going
  // on along the quad's side, as long as that side's visible length times
  // thickness / depth (the depth seen at the near end; close enough for 20-60 mm).
  function edgeBand(quad, sizes) {
    const ratio = sizes && sizes.depthMm > 0 ? (sizes.thicknessMm || 0) / sizes.depthMm : 0;
    const down = (from, to) => {
      const dx = to[0] - from[0], dy = to[1] - from[1];
      return [to[0] + dx * ratio, to[1] + dy * ratio];
    };
    const [fl, fr, nr, nl] = quad;
    return [nl.slice(), nr.slice(), down(fr, nr), down(fl, nl)];
  }

  // ---- every shape (2026-12-08): each piece of a shape has four points on the
  // photo and the same four in the plan (mm), so its own perspective photo <-> plan.
  // The matrix taking four points onto four others (through the unit square).
  function quadToQuad(from, to) {
    const back = invert3(homography(from));
    if (!back) return null;
    const there = homography(to);
    const out = [];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) out.push(there[r * 3] * back[c] + there[r * 3 + 1] * back[3 + c] + there[r * 3 + 2] * back[6 + c]);
    }
    return out;
  }
  // Where line ab meets line cd (anywhere along them); null when they (almost) never meet.
  function lineCross(a, b, c, d) {
    const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1];
    const det = rx * sy - ry * sx;
    if (Math.abs(det) < 1e-9 * Math.hypot(rx, ry) * Math.hypot(sx, sy) || !det) return null;
    const t = ((c[0] - a[0]) * sy - (c[1] - a[1]) * sx) / det;
    return [a[0] + t * rx, a[1] + t * ry];
  }
  // Triangles of a simple polygon (ear clipping), as indices into it; either way round.
  function triangulate(poly) {
    const n = poly.length;
    if (n < 3) return [];
    let s = 0;
    for (let i = 0; i < n; i++) { const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % n]; s += x1 * y2 - x2 * y1; }
    const turn = s >= 0 ? 1 : -1;
    const cross = (a, b, c) => ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) * turn;
    const inside = (p, a, b, c) => cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
    const left = poly.map((_, i) => i);
    const out = [];
    let guard = n * n;
    while (left.length > 3 && guard-- > 0) {
      let cut = false;
      for (let k = 0; k < left.length; k++) {
        const ia = left[(k + left.length - 1) % left.length], ib = left[k], ic = left[(k + 1) % left.length];
        const a = poly[ia], b = poly[ib], c = poly[ic];
        const turnHere = cross(a, b, c);
        if (turnHere < 0) continue;
        if (turnHere > 0 && left.some(j => j !== ia && j !== ib && j !== ic && inside(poly[j], a, b, c))) continue;
        if (turnHere > 0) out.push(ia, ib, ic);
        left.splice(k, 1);
        cut = true;
        break;
      }
      if (!cut) break;
    }
    if (left.length === 3) out.push(left[0], left[1], left[2]);
    else for (let k = 1; k + 1 < left.length; k++) out.push(left[0], left[k], left[k + 1]);   // never for a simple polygon
    return out;
  }

  const MAX_SIDE = 2048;
  function fitSize(w, h, max = MAX_SIDE) {
    const k = Math.min(1, max / Math.max(w, h));
    return { w: Math.round(w * k), h: Math.round(h * k) };
  }

  const PRODUCTS = ['stoleshnitsa_kuhnya', 'stoleshnitsa_vannaya', 'podokonnik', 'stena', 'pol', 'panno'];
  const SURFACES = ['stena', 'pol', 'panno'];
  const NO_PHOTO = 'images/no-photo.webp';
  function canFitPhoto(productKey, stone) {
    if (!PRODUCTS.includes(productKey)) return false;
    const image = stone && typeof stone.image === 'string' ? stone.image : '';
    return !!image && image !== NO_PHOTO;
  }

  const TYPICAL = {
    stoleshnitsa_kuhnya: { lengthMm: 3000, depthMm: 600, thicknessMm: 20 },
    stoleshnitsa_vannaya: { lengthMm: 1200, depthMm: 550, thicknessMm: 20 },
    podokonnik: { lengthMm: 1500, depthMm: 300, thicknessMm: 20 },
    // a wall: its width by its height; a floor: length by width; panno: length by width
    stena: { lengthMm: 3000, depthMm: 2700, thicknessMm: 20 },
    pol: { lengthMm: 4000, depthMm: 3000, thicknessMm: 20 },
    panno: { lengthMm: 1200, depthMm: 800, thicknessMm: 20 },
  };

  // The piece as the 3D model has it (geometry-model.js): the main run (widthM is
  // its depth) and its wings, each a part the client marks on the photo. With no
  // sizes yet the product's typical ones, and the window says so.
  const mm = m => Math.round(m * 1000);
  function inputFrom(model, productKey) {
    const t = TYPICAL[productKey] || TYPICAL.stoleshnitsa_kuhnya;
    const thicknessMm = model && model.visualThicknessM > 0 ? mm(model.visualThicknessM) : t.thicknessMm;
    if (!model || !(model.widthM > 0) || !(model.lengthM > 0)) {
      return { typical: true, thicknessMm, parts: [{ lengthMm: t.lengthMm, depthMm: t.depthMm }] };
    }
    const parts = [{ lengthMm: mm(model.lengthM), depthMm: mm(model.widthM) }];
    (model.wings || []).forEach(w => { if (w.widthM > 0 && w.lengthM > 0) parts.push({ lengthMm: mm(w.lengthM), depthMm: mm(w.widthM) }); });
    return { typical: false, thicknessMm, parts: parts.slice(0, MAX_PARTS) };
  }
  const MAX_PARTS = 3;

  // The site's request directions (js/offer-form.js DIRECTIONS keys).
  const DIRECTION = { stoleshnitsa_kuhnya: 'kuhnya', stoleshnitsa_vannaya: 'vannaya', podokonnik: 'podokonniki', stena: 'steny', pol: 'poly', panno: 'panno' };
  const directionFor = productKey => DIRECTION[productKey] || '';

  // ---- the shapes (2026-12-08, the owner: «учти все формы у КАЖДОГО изделия») -----
  // The client sets a point on every corner of the piece that the photo shows (Г 6,
  // П 8, a bay sill 6...); what the shape is comes from the configurator. A shape:
  //   points: { id, plan: [u, v], role: 'corner' | 'mid' } -- u along the (back)
  //           wall, v out of it into the room, mm; where they start on the photo;
  //   parts:  { corners: [ref x4], plan: [[x, y] x4], front, seam, curve } -- each
  //           part in its own plan (x along it, y from its wall), so the stone runs
  //           along each part and its edge hangs at its front. A corner the client
  //           does not set (on a seam, at a wall) is { cross: [a, b, c, d] }: where
  //           line ab meets line cd on the photo -- a perspective keeps lines
  //           straight, so the parts meet at the seam without a gap.
  const SHAPE_NOTE = 'Форма по типичным размерам: размеры формы ещё не введены';
  const pt = (id, u, v, role) => ({ id, plan: [u, v], role: role || 'corner' });
  const rect = (L, W) => [[0, 0], [L, 0], [L, W], [0, W]];

  function straightShape(L, W) {
    return {
      kind: 'straight',
      points: [pt('w0', 0, 0), pt('w1', L, 0), pt('f1', L, W), pt('f0', 0, W)],
      parts: [{ corners: ['w0', 'w1', 'f1', 'f0'], plan: rect(L, W), front: [[[L, W], [0, W]]], seam: null, curve: null }],
    };
  }
  // A wing: from the main run's front (the seam) out into the room along a side wall.
  const wingPart = (X, side) => (Lw, Ww) => ({
    corners: [X, side + '0', side + '1', side === 'e' ? 'i' : 'i' + side.slice(1)],
    plan: rect(Lw, Ww), front: [[[0, Ww], [Lw, Ww]]], seam: [1, 0, 0], curve: null,
  });
  // Г: the wing at the left or the right end of the run.
  function lShape(corner, L, W, Ww, Lw, kind) {
    const left = corner === 'left';
    const uWall = left ? 0 : L, uIn = left ? Ww : L - Ww;
    const end = left ? 'w1' : 'w0', endFront = left ? 'f1' : 'f0';
    const X = { cross: [endFront, 'i', 'c', 'e0'] };
    const main = {
      corners: left ? ['c', 'w1', 'f1', X] : ['w0', 'c', X, 'f0'],
      plan: rect(L, W), front: [[[left ? L : 0, W], [uIn, W]]], seam: null, curve: null,
    };
    return {
      kind: kind || 'lshape',
      points: [pt('c', uWall, 0), pt(end, L - uWall, 0), pt(endFront, L - uWall, W), pt('i', uIn, W),
        pt('e1', uIn, W + Lw), pt('e0', uWall, W + Lw)],
      parts: [main, wingPart(X, 'e')(Lw, Ww)],
    };
  }
  // П: a wing at each end.
  function uShape(L, W, Ww, Lw) {
    const XL = { cross: ['iR', 'iL', 'cL', 'eL0'] }, XR = { cross: ['iL', 'iR', 'cR', 'eR0'] };
    return {
      kind: 'ushape',
      points: [pt('cL', 0, 0), pt('cR', L, 0), pt('iR', L - Ww, W), pt('iL', Ww, W),
        pt('eL1', Ww, W + Lw), pt('eL0', 0, W + Lw), pt('eR1', L - Ww, W + Lw), pt('eR0', L, W + Lw)],
      parts: [
        { corners: ['cL', 'cR', XR, XL], plan: rect(L, W), front: [[[Ww, W], [L - Ww, W]]], seam: null, curve: null },
        wingPart(XL, 'eL')(Lw, Ww), wingPart(XR, 'eR')(Lw, Ww),
      ],
    };
  }
  // Эркерный: the bay (a trapezoid into the window) and the run, one stone: no seam,
  // both parts in the same plan so the stone goes on across.
  function bayShape(L, W, D, F) {
    const a = (L - F) / 2, b = (L + F) / 2;
    return {
      kind: 'sill-bay',
      points: [pt('n0', 0, 0), pt('d0', a, -D), pt('d1', b, -D), pt('n1', L, 0), pt('f1', L, W), pt('f0', 0, W)],
      parts: [
        { corners: ['n0', 'n1', 'f1', 'f0'], plan: rect(L, W), front: [[[L, W], [0, W]]], seam: null, curve: null },
        { corners: ['d0', 'd1', 'n1', 'n0'], plan: [[a, -D], [b, -D], [L, 0], [0, 0]], front: [], seam: null, curve: null },
      ],
    };
  }
  // Эркерный радиусный: the run's four corners and the middle of the arc (how deep
  // the arc looks on the photo; the order keeps its own depth).
  function bayRadiusShape(L, W, D) {
    const s = straightShape(L, W);
    s.kind = 'sill-bay-radius';
    s.points.push(pt('m', L / 2, -D, 'mid'));
    s.parts[0].curve = { type: 'arc', depthMm: D, mid: 'm' };
    return s;
  }
  // Фигурный: the front a wave, fuller in the middle (GeometryModel.sillPlan).
  function figuredShape(L, W) {
    const A = Math.min(W * 0.3, 100);
    const s = straightShape(L, W - 2 * A);
    s.kind = 'sill-figured';
    s.parts[0].curve = { type: 'wave', ampMm: A, depthMm: W };
    s.parts[0].front = [];
    return s;
  }
  const waveAt = (curve, L, u) => curve.depthMm - curve.ampMm + curve.ampMm * Math.cos(Math.PI * 2 * (u - L / 2) / L);

  // A wall, a floor, a panno: four corners, no edge, and the look of the type the
  // client chose (geometry-model.js SURFACE_LAYOUTS, PANEL_VARIANTS): its joints, a
  // border or a medallion, a backlight, a panno's frame. A radius wall also has the
  // middles of its top and bottom arcs; the stone and the joints bend along them.
  const WALL_STRIPS = 16;
  function surfaceShape(productKey, model, fit) {
    const p = fit.parts[0];
    // the wall's length field is its height (the 3D stands it up); the typical sizes are width by height
    const [X, Y] = productKey === 'stena' && !fit.typical ? [p.depthMm, p.lengthMm] : [p.lengthMm, p.depthMm];
    const surface = model && model.surface, panel = model && model.panel;
    const s = straightShape(X, Y);
    s.kind = 'surface';
    s.view = productKey === 'pol' ? 'floor' : 'front';
    s.parts[0].front = [];
    if (productKey === 'stena' && surface && surface.form === 'radius') {
      // the middles start a little out of the corners' lines, so the client sees they bend
      const k = 0.05 * Y;
      s.kind = 'surface-radius';
      s.points.push(pt('mid-top', X / 2, -k, 'mid'), pt('mid-bottom', X / 2, Y + k, 'mid'));
      s.parts[0].curve = { type: 'wall-arc', top: 'mid-top', bottom: 'mid-bottom', strips: WALL_STRIPS };
    }
    s.look = {
      pattern: (surface && surface.pattern) || null,
      moduleMm: surface && surface.moduleM > 0 ? mm(surface.moduleM) : null,
      motif: (surface && surface.motif) || null,
      light: !!(surface && surface.light),
      panel: panel && panel.variant ? panel.variant : null,
    };
    return Object.assign(s, { typical: fit.typical, note: '', thicknessMm: fit.thicknessMm });
  }

  function shapeFor(productKey, model) {
    const fit = inputFrom(model, productKey);
    if (SURFACES.includes(productKey)) return surfaceShape(productKey, model, fit);
    const L = fit.parts[0].lengthMm, W = fit.parts[0].depthMm;
    let shape = straightShape(L, W), note = '';
    const sill = productKey === 'podokonnik' && model && model.sill;
    if (!fit.typical && sill && sill.variant && sill.variant !== 'straight') {
      const prm = sill.params || {};
      if (!sill.plan) note = SHAPE_NOTE;
      else if (sill.variant === 'corner') shape = lShape('right', L, W, W, mm(prm.armLengthM) - W, 'sill-corner');
      else if (sill.variant === 'bay') shape = bayShape(L, W, mm(prm.bayDepthM), mm(prm.bayFrontM));
      else if (sill.variant === 'bay-radius') shape = bayRadiusShape(L, W, mm(prm.bayDepthM));
      else if (sill.variant === 'figured') shape = figuredShape(L, W);
    }
    const wings = !fit.typical && model && Array.isArray(model.wings) ? model.wings.filter(w => w.widthM > 0 && w.lengthM > 0) : [];
    if (productKey !== 'podokonnik' && wings.length === 2) shape = uShape(L, W, mm(wings[0].widthM), mm(wings[0].lengthM));
    else if (productKey !== 'podokonnik' && wings.length === 1) shape = lShape(wings[0].corner === 'right' ? 'right' : 'left', L, W, mm(wings[0].widthM), mm(wings[0].lengthM));
    return Object.assign(shape, { typical: fit.typical, note, thicknessMm: fit.thicknessMm, look: null });
  }

  // Where the points stand before the client moves them: the shape's plan laid
  // into the typical view (the far side at 55% of the height, the near at 80%),
  // the whole outline in it (a figured sill's wave goes past its points).
  // A wall or a panno stands facing the camera, in its own proportion, in the middle 60%.
  function initialPoints(shape, w, h) {
    const us = shape.points.map(p => p.plan[0]), vs = shape.points.map(p => p.plan[1]);
    shape.parts.forEach(part => { if (part.curve && part.curve.type === 'wave') vs.push(part.curve.depthMm); });
    const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
    let quad = initialQuad(w, h);
    if (shape.view === 'front') {
      const a = (u1 - u0) / (v1 - v0);
      let qw = 0.6 * w, qh = qw / a;
      if (qh > 0.6 * h) { qh = 0.6 * h; qw = qh * a; }
      const [x0, y0] = [(w - qw) / 2, (h - qh) / 2];
      quad = [[x0, y0], [x0 + qw, y0], [x0 + qw, y0 + qh], [x0, y0 + qh]];
    }
    const H = quadToQuad([[u0, v0], [u1, v0], [u1, v1], [u0, v1]], quad);
    const out = {};
    shape.points.forEach(p => { out[p.id] = apply(H, p.plan); });
    return out;
  }

  const refAt = (ref, pts) => (typeof ref === 'string' ? (pts[ref] || null)
    : lineCross(pts[ref.cross[0]], pts[ref.cross[1]], pts[ref.cross[2]], pts[ref.cross[3]]));
  // A part on the photo: its four corners and its matrix plan -> photo; null when
  // the points do not make it (mixed up, lines that never meet).
  function partOnPhoto(part, pts) {
    const photo = part.corners.map(r => refAt(r, pts));
    if (photo.some(p => !p || !Number.isFinite(p[0]) || !Number.isFinite(p[1])) || !isConvexQuad(photo)) return null;
    const H = quadToQuad(part.plan, photo);
    return H && H.every(Number.isFinite) ? { photo, H } : null;
  }

  // How deep the arc of a radius bay looks: the middle point taken back into the plan.
  function arcDepthFromHandle(shape, pts) {
    const part = shape.parts.find(p => p.curve && p.curve.type === 'arc');
    if (!part) return 0;
    const D = part.curve.depthMm, L = part.plan[1][0];
    const on = partOnPhoto(part, pts);
    const back = on && invert3(on.H);
    const m = back && pts[part.curve.mid] ? apply(back, pts[part.curve.mid]) : null;
    if (!m || !Number.isFinite(m[1])) return D;
    return Math.min(Math.max(-m[1], 0.2 * D), 3 * D, L / 2);
  }
  function arcPoints(L, D) {
    const R = (L * L / 4 + D * D) / (2 * D), half = Math.asin(Math.min(1, L / 2 / R)), out = [];
    for (let i = 0; i <= 24; i++) { const a = -half + 2 * half * (i / 24); out.push([L / 2 + R * Math.sin(a), -(R * Math.cos(a) - (R - D))]); }
    return out;
  }

  // The pieces to draw: every part's top (its outline on the photo; a curve by its
  // points) and its edge under the front, piece by piece along it. The edge goes
  // down the way the part's own side goes from its wall to its front, as long as
  // that times thickness / depth (as edgeBand); in the plan it goes on past the
  // front by the thickness, so the stone folds over the edge without a jump.
  function piecesFor(shape, pts, opts) {
    const T = (shape.thicknessMm || 20) * (opts && opts.bandK != null ? opts.bandK : 1);
    const out = [];
    shape.parts.forEach((part, index) => {
      const on = partOnPhoto(part, pts);
      if (!on) return;
      const toPhoto = p => apply(on.H, p);
      const L = part.plan[1][0];
      if (part.curve && part.curve.type === 'wall-arc') {
        // a radius wall: strips from its top arc to its bottom one, each arc a curve
        // through its two corners and its middle point
        const [a, b, c, d] = part.corners.map(r => pts[r]);
        const mt = pts[part.curve.top], mb = pts[part.curve.bottom];
        if (!mt || !mb) return;
        const along = (p0, m, p1) => {
          const k = [2 * m[0] - (p0[0] + p1[0]) / 2, 2 * m[1] - (p0[1] + p1[1]) / 2];
          return t => [(1 - t) * (1 - t) * p0[0] + 2 * (1 - t) * t * k[0] + t * t * p1[0], (1 - t) * (1 - t) * p0[1] + 2 * (1 - t) * t * k[1] + t * t * p1[1]];
        };
        const top = along(a, mt, b), bottom = along(d, mb, c), n = part.curve.strips, Y = part.plan[2][1];
        for (let i = 0; i < n; i++) {
          const t0 = i / n, t1 = (i + 1) / n;
          const photo = [top(t0), top(t1), bottom(t1), bottom(t0)];
          if (!photo.every(q => Number.isFinite(q[0]) && Number.isFinite(q[1]))) return;
          out.push({ photo, plan: [[L * t0, 0], [L * t1, 0], [L * t1, Y], [L * t0, Y]], poly: photo, band: false, seam: null, part: index });
        }
        return;
      }
      let outline = part.plan, front = part.front;
      if (part.curve && part.curve.type === 'arc') {
        outline = arcPoints(L, arcDepthFromHandle(shape, pts)).concat([part.plan[2], part.plan[3]]);
      } else if (part.curve && part.curve.type === 'wave') {
        const wave = [];
        for (let i = 16; i >= 0; i--) { const u = L * i / 16; wave.push([u, waveAt(part.curve, L, u)]); }
        outline = [[0, 0], [L, 0]].concat(wave);
        front = wave.slice(0, -1).map((p, i) => [p, wave[i + 1]]);
      }
      out.push({ photo: on.photo, plan: part.plan, poly: outline.map(toPhoto), band: false, seam: part.seam, part: index });
      front.forEach(([a, b]) => {
        const down = p => {
          const top = toPhoto(p), back = toPhoto([p[0], 0]), k = p[1] > 0 ? T / p[1] : 0;
          return [top[0] + (top[0] - back[0]) * k, top[1] + (top[1] - back[1]) * k];
        };
        const photo = [toPhoto(a), toPhoto(b), down(b), down(a)];
        if (photo.every(q => Number.isFinite(q[0]) && Number.isFinite(q[1]))) {
          out.push({ photo, plan: [a, b, [b[0], b[1] + T], [a[0], a[1] + T]], poly: photo, band: true, seam: null, part: index });
        }
      });
    });
    return out;
  }

  // ---- the kitchen's extra parts (stage 3): an island, a bar counter, a backsplash, a
  // wall panel -- each its own four points, its sizes from the order (attachment-geometry.js),
  // a button in the window only for what the order has. A figured island is drawn as its
  // rectangle: the model gives its sizes, not its outline.
  const EXTRAS = [
    { key: 'island', label: '+ остров', size: e => [e.lengthM, e.widthM], wall: false },
    { key: 'barCounter', label: '+ барная стойка', size: e => [e.runM || Math.max(e.widthM, e.lengthM), e.depthM || Math.min(e.widthM, e.lengthM)], wall: false },
    { key: 'backsplash', label: '+ фартук', size: e => [e.lengthM, e.heightM], wall: true },
    { key: 'wallPanel', label: '+ стеновая панель', size: e => [e.lengthM, e.heightM], wall: true },
  ];
  function extrasFor(model) {
    if (!model) return [];
    const T = model.visualThicknessM > 0 ? mm(model.visualThicknessM) : 20;
    return EXTRAS.filter(x => model[x.key]).map(x => {
      const [L, W] = x.size(model[x.key]).map(mm);
      if (!(L > 0) || !(W > 0)) return null;
      const shape = Object.assign(straightShape(L, W), { kind: x.key === 'barCounter' ? 'bar' : x.key, typical: false, note: '', thicknessMm: T, look: null });
      if (x.wall) { shape.view = 'front'; shape.parts[0].front = []; }
      return { key: x.key, label: x.label, shape };
    }).filter(Boolean);
  }
  // Where an extra part's points start: beside the main shape's points (mainPts) --
  // a backsplash or a wall panel standing on its back edge, as wide as it; an island in
  // front of it; a bar counter past its end. The client then moves them.
  function extraPoints(extra, mainPts, w, h) {
    const main = Object.values(mainPts);
    const xs = main.map(p => p[0]), ys = main.map(p => p[1]);
    const [x0, x1, back, front] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const start = initialPoints(extra.shape, w, h);
    const box = pts => { const v = Object.values(pts); return [Math.min(...v.map(p => p[0])), Math.max(...v.map(p => p[0])), Math.min(...v.map(p => p[1])), Math.max(...v.map(p => p[1]))]; };
    const move = (pts, k, dx, dy, cx, cy) => {
      const out = {};
      Object.entries(pts).forEach(([id, [x, y]]) => { out[id] = [cx + (x - cx) * k + dx, cy + (y - cy) * k + dy]; });
      return out;
    };
    const [bx0, bx1, by0, by1] = box(start);
    if (extra.shape.view === 'front') {
      const k = (x1 - x0) / (bx1 - bx0);
      return move(start, k, (x0 + x1) / 2 - (bx0 + bx1) / 2, back - by1, (bx0 + bx1) / 2, by1);
    }
    if (extra.key === 'barCounter') {
      return move(start, 0.5, x1 + 0.02 * w - bx0, (back + front) / 2 - (by0 + by1) / 2, bx0, (by0 + by1) / 2);
    }
    return move(start, 0.8, (x0 + x1) / 2 - (bx0 + bx1) / 2, front + 0.03 * h - by0, (bx0 + bx1) / 2, by0);
  }

  // What the window says: parts the points do not make, and a seam that falls off
  // its side wall (the wing on the photo is not the length of the order).
  function shapeProblems(shape, pts) {
    const crossed = [];
    let mismatch = false;
    shape.parts.forEach((part, index) => {
      if (!partOnPhoto(part, pts)) crossed.push(index);
      part.corners.forEach(r => {
        if (typeof r === 'string') return;
        const X = refAt(r, pts);
        if (!X) return;
        const c = pts[r.cross[2]], d = pts[r.cross[3]];
        const dx = d[0] - c[0], dy = d[1] - c[1], len2 = dx * dx + dy * dy;
        const t = len2 ? ((X[0] - c[0]) * dx + (X[1] - c[1]) * dy) / len2 : 0;
        if (t < -0.1 || t > 1.1) mismatch = true;
      });
    });
    return { crossed, mismatch };
  }

  // «Отправить мастерам»: the files of the request, as the handler (server/lead.php) names them in the
  // letter. The pictures go only while the box «Приложить фото к заявке» is ticked; the passport always,
  // when it was made in time.
  function sendFiles({ withPhoto, photo, room, passport }) {
    const files = withPhoto ? [
      { key: 'photo', blob: photo, name: 'foto-s-kamnem.jpg' },
      { key: 'room', blob: room, name: 'foto-pomeshcheniya.jpg' },
    ] : [];
    if (passport) files.push({ key: 'passport', blob: passport, name: 'passport.pdf' });
    return files.filter(f => f.blob);
  }
  // One tap, one request: while an answer is awaited, a further call gets the same promise.
  function oneAtATime(fn) {
    let pending = null;
    return (...args) => {
      if (pending) return pending;
      let started;
      try { started = Promise.resolve(fn(...args)); } catch (e) { started = Promise.reject(e); }
      pending = started.finally(() => { pending = null; });
      return pending;
    };
  }
  // What stops the request: the consent box first, then the contacts (the site's own rule,
  // OfferForm.contactProblem). null when it may go.
  function sendProblem(values, contactProblem) {
    if (!values.consent) return { field: 'consent', message: 'Отметьте согласие на обработку персональных данных.' };
    return contactProblem(values.phone, values.email);
  }

  return { homography, invert3, apply, area, isConvexQuad, initialQuad, edgeBand, fitSize, PRODUCTS, canFitPhoto, TYPICAL, inputFrom, MAX_PARTS, directionFor, sendFiles, oneAtATime, sendProblem,
    quadToQuad, lineCross, triangulate, shapeFor, initialPoints, piecesFor, shapeProblems, arcDepthFromHandle, SHAPE_NOTE, extrasFor, extraPoints };
});
