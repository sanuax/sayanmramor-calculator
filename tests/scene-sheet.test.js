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

// 2026-12-10, the owner's iPhone screenshots: «Нужно уточнить у менеджера» ran over «Назад»
// and «Далее» (a tap on «Далее» opened «Из чего цена» instead), the warning hid the size
// fields, and after the keyboard the views bar sat inside the sheet.
const phoneCss = () => {
  const css = html.slice(html.indexOf('/* ===== «Сцена»'), html.lastIndexOf('</style>'));
  return css.slice(css.indexOf('@media (max-width: 900px)'));
};
const pageFn = name => { const i = html.indexOf('function ' + name + '('); assert.ok(i > 0, name); return html.slice(i, html.indexOf('\n  }\n', i)); };

test('phone: a price that is words, not a sum, wraps in its own cell and never runs over the buttons', () => {
  assert.match(pageFn('setPriceValue'), /priceOut\.classList\.toggle\('is-note', !approx\);/);
  assert.match(phoneCss(), /body\.scene \.scene-cost \.result-price \{[^}]*overflow: hidden;[^}]*text-overflow: ellipsis;/);
  assert.match(phoneCss(), /body\.scene \.scene-cost \.result-price\.placeholder, body\.scene \.scene-cost \.result-price\.is-note \{[^}]*white-space: normal;/);
});

test('phone: the sheet hangs from the bottom like the views above it, so a new screen height moves them together', () => {
  const place = pageFn('placeSceneSheet');
  assert.match(place, /sceneSheetEl\.style\.height = free \+ 'px';/);
  assert.doesNotMatch(place, /style\.top = /);
  assert.match(phoneCss(), /body\.scene \.configurator-main\.scene-panel \{[^}]*top: auto;[^}]*height: 48dvh;/);
  assert.match(phoneCss(), /scene-panel\.is-settling \{ transition: height 320ms/);
  assert.match(html, /window\.visualViewport\.addEventListener\('resize', replaceSceneSheet\)/, 'the keyboard going away puts the sheet back');
});

test('phone: the warning keeps its own strip over the bottom row, the step ends above it', () => {
  assert.match(html, /document\.body\.style\.setProperty\('--scene-warn-h', warningOut\.offsetHeight \+ 'px'\)/);
  assert.match(phoneCss(), /\.step-viewport \{ margin-bottom: calc\(var\(--scene-warn-h, 64px\) \+ 12px\); \}/);
  assert.doesNotMatch(phoneCss(), /\.step-viewport \{ padding-bottom: 76px; \}/);
});

test('phone: the size fields stand over the drawing, so they are seen at once; the fireplace opens its sheet high (2026-12-26, the owner\'s design audit)', () => {
  const phone = html.slice(html.indexOf('/* The sizes on a phone (2026-12-26'));
  assert.match(phone, /body\.scene #dimGenericFields, body\.scene #facadeFields \{ order: -2; \}/);
  assert.match(phone, /body\.scene \.dim-wrap > \.dim-diagram \{ order: -1;/);
  assert.match(html, /setSceneSheet\(currentStepId === 'dimensions' && selectedProductKey === 'kaminy' \? 'high' : SceneSheet\.stepHeight\(currentStepId\)\)/);
  assert.match(html, /body\.scene\.scene-sheet-high \.scene-empty \{ visibility: hidden; \}/);
});
