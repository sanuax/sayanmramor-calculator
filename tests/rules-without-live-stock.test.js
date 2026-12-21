// tests/rules-without-live-stock.test.js
//
// The pricing rules are checked on a FIXED pile of slabs, not on today's stock of the supplier.
// 2026-12-21: the weekly update (run #18) scraped for three hours and died in the tests, because the
// rules test cut a real stone's slabs from data/slabs.json and the new stock changed what it asserted
// (a rule about the planner, not about the catalogue). A test of a rule never reads the live catalogue.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('the pricing rules test takes its slabs from a fixture, never from the live data/slabs.json', () => {
  const src = fs.readFileSync(path.join(__dirname, 'pricing-rules.test.js'), 'utf8');
  assert.ok(!/data\/slabs/.test(src), 'pricing-rules.test.js reads the live stock');
  const fixture = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'delicato-brown-slabs.json'), 'utf8'));
  assert.ok(Array.isArray(fixture) && fixture.length >= 50);
  fixture.forEach(s => assert.ok(s.width_cm > 0 && s.length_cm > 0 && s.article, JSON.stringify(s)));
});
