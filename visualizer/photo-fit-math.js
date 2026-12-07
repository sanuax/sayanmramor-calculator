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

  const PRODUCTS = ['stoleshnitsa_kuhnya', 'stoleshnitsa_vannaya', 'podokonnik'];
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
  const DIRECTION = { stoleshnitsa_kuhnya: 'kuhnya', stoleshnitsa_vannaya: 'vannaya', podokonnik: 'podokonniki' };
  const directionFor = productKey => DIRECTION[productKey] || '';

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
    quadToQuad, lineCross, triangulate };
});
