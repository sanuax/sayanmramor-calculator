// The phone sheet of the «Сцена» calculator (2026-12-08, plan Task 3): where a let-go
// sheet settles, and how high each step opens it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const SceneSheet = require('../scene-sheet.js');

const html = fs.readFileSync(path.join(__dirname, '..', 'sayanmramor-calculator.html'), 'utf8');
// y is the sheet's top in px from the screen's top: high = 72, low = 52% of 844
const box = { low: 439, high: 72 };

test('a quick flick decides by its direction, wherever the sheet is', () => {
  assert.equal(SceneSheet.snap({ y: 430, velocity: -0.8, ...box }), 'high');
  assert.equal(SceneSheet.snap({ y: 90, velocity: 0.8, ...box }), 'low');
});

test('a slow let-go settles at the nearer height', () => {
  assert.equal(SceneSheet.snap({ y: 380, velocity: 0.1, ...box }), 'low');
  assert.equal(SceneSheet.snap({ y: 200, velocity: -0.1, ...box }), 'high');
  assert.equal(SceneSheet.snap({ y: 300, velocity: 0.4, ...box }), 'low');
});

test('a bad reading settles low, not in between', () => {
  assert.equal(SceneSheet.snap({ y: NaN, velocity: NaN, ...box }), 'low');
});

test('the stone grid and the extras open the sheet high, the rest low', () => {
  assert.equal(SceneSheet.stepHeight('material'), 'high');
  assert.equal(SceneSheet.stepHeight('additionalWorks'), 'high');
  ['dimensions', 'shape', 'edge', 'options', 'review', 'type', undefined].forEach(id => assert.equal(SceneSheet.stepHeight(id), 'low', String(id)));
});

test('the page loads the sheet, has its handle, one price, and a bottom row clear of the home bar', () => {
  assert.match(html, /<script src="scene-sheet\.js\?v=[0-9a-f]{8}"><\/script>/);
  assert.match(html, /class="scene-sheet-grab"/);
  assert.equal((html.match(/id="priceOut"/g) || []).length, 1);
  const css = html.slice(html.indexOf('/* ===== «Сцена»'), html.lastIndexOf('</style>'));
  const phone = css.slice(css.indexOf('@media (max-width: 900px)'));
  assert.ok(css.includes('@media (max-width: 900px)'), 'the phone rules');
  assert.match(phone, /body\.scene \.configurator-columns \.scene-cost \{[^}]*env\(safe-area-inset-bottom\)/);
});
