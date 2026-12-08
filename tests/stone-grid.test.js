// The stones of the «Сцена» calculator as a grid in the step panel (2026-12-08, plan Task 5):
// the same filter as the picker window, in batches, the chosen stone first.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const StoneGrid = require('../stone-grid.js');

const data = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'slabs.json'), 'utf8'));
const stones = data.stones;
const html = fs.readFileSync(path.join(__dirname, '..', 'sayanmramor-calculator.html'), 'utf8');

test('a batch of 24 out of 100, and more to come', () => {
  const r = StoneGrid.page({ stones: stones.slice(0, 100), query: '', category: '', shown: 24 });
  assert.equal(r.items.length, 24);
  assert.equal(r.more, true);
  const all = StoneGrid.page({ stones: stones.slice(0, 10), query: '', category: '', shown: 24 });
  assert.equal(all.items.length, 10);
  assert.equal(all.more, false);
});

test('the search finds by name, any case', () => {
  const r = StoneGrid.page({ stones, query: 'calacatta', category: '', shown: 1000 });
  assert.ok(r.items.length > 0);
  r.items.forEach(s => assert.match(s.name, /calacatta/i));
});

test('a kind of stone keeps only that kind', () => {
  const r = StoneGrid.page({ stones, query: '', category: 'marble', shown: 1000 });
  assert.ok(r.items.length > 100);
  r.items.forEach(s => assert.equal(s.category_label_ru, 'Мрамор'));
});

test('the chosen stone comes first when it fits the filter, and only once', () => {
  const chosen = stones.find(s => s.name === 'Dark Emperador Turkish');
  const r = StoneGrid.page({ stones, query: '', category: '', shown: 24, selectedId: chosen.id });
  assert.equal(r.items[0].id, chosen.id);
  assert.equal(r.items.filter(s => s.id === chosen.id).length, 1);
  const other = StoneGrid.page({ stones, query: 'calacatta', category: '', shown: 24, selectedId: chosen.id });
  assert.ok(other.items.every(s => s.id !== chosen.id), 'a stone the search leaves out stays out');
});

test('the kinds of stone: «Все» first, then by how many stones, with the catalogue\'s labels', () => {
  const kinds = StoneGrid.kinds(stones);
  assert.deepEqual(kinds[0], { key: '', label: 'Все' });
  assert.deepEqual(kinds[1], { key: 'marble', label: 'Мрамор' });
  assert.ok(kinds.some(k => k.key === 'oniks' && k.label === 'Оникс'));
});

test('the page: the grid in the stone step, the script loaded, a tap chooses through handleMaterialSelected', () => {
  assert.match(html, /<script src="stone-grid\.js\?v=[0-9a-f]{8}"><\/script>/);
  const step = html.slice(html.indexOf('<section class="step" data-step-id="material"'), html.indexOf('</section>', html.indexOf('<section class="step" data-step-id="material"')));
  ['class="scene-stones"', 'id="sceneStoneSearch"', 'id="sceneStoneKinds"', 'id="sceneStoneGrid"', 'id="sceneStoneMore"', 'id="sceneStoneAll"'].forEach(part => assert.ok(step.includes(part), part));
  assert.ok(step.indexOf('id="sceneStoneGrid"') < step.indexOf('class="stone-texture-note"'), 'the note stays under the grid');
  const fn = html.slice(html.indexOf('function sceneStoneCard('), html.indexOf('function renderSceneStoneKinds('));
  assert.match(fn, /StoneGrid\.page\(/);
  assert.match(fn, /handleMaterialSelected\(stone\.id\)/);
  assert.match(fn, /picker\.openStone\(/);
  assert.match(html, /new IntersectionObserver\(/);
  assert.match(html, /sceneStoneAll\.addEventListener\('click', \(\) => \{ if \(picker\) picker\.open\(\); \}\)/);
});
