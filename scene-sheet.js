// scene-sheet.js -- the phone sheet of the «Сцена» calculator (2026-12-08, the owner's
// pick «А «Сцена»»): the steps lie in a sheet over the full-screen 3D, at two heights.
// Low: the sheet's top at 52% of the screen, the product above it. High: 72 px from the
// top, for the stone grid and the extras. This file only decides where a let-go sheet
// settles and how high a step opens it; the page moves the sheet.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SceneSheet = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // px per ms: a flick at least this quick goes where it points, however short
  const FLICK = 0.5;
  const HIGH_STEPS = ['material', 'additionalWorks'];

  // y: the sheet's top when let go, px from the screen's top; velocity: px/ms, minus is up;
  // low and high: the tops of the two heights (high is the smaller number).
  function snap({ y, velocity, low, high }) {
    const v = Number(velocity);
    if (Number.isFinite(v) && Math.abs(v) >= FLICK) return v < 0 ? 'high' : 'low';
    const top = Number(y);
    if (!Number.isFinite(top)) return 'low';
    return Math.abs(top - high) < Math.abs(top - low) ? 'high' : 'low';
  }

  function stepHeight(stepId) {
    return HIGH_STEPS.includes(stepId) ? 'high' : 'low';
  }

  return { snap, stepHeight, FLICK };
});
