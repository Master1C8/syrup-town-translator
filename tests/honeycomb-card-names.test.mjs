import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cardNameFilters, displayedHoneycombName, honeycombNameBindings, honeycombNameReplacement } from '../tools/honeycomb-card-names.mjs';
import { honeycombCards } from '../tools/honeycomb-display.mjs';

test('card display names keep upgrade marks and gameplay filter matches', () => {
  const { tokens, rows } = cardNameFilters('rules.js', 'var rules = { nameContains: "Flurry" };');
  assert.deepEqual(tokens, ['Flurry']);
  assert.equal(rows[0].raw, 'Flurry');
  const cards = `honeycomb.cardArray = [
    { index: "one", name: "Wild Flurry", upgradeArray: [{ name: "Wild Flurry+" }] },
    { index: "two", name: "Wild Flurry" },
    { index: "three", name: "Ordinary" }
  ];`;
  const entries = honeycombNameBindings(honeycombCards, cards, tokens, new Set());
  assert.equal(entries.length, 4);
  const [base, upgraded, other, ordinary] = entries;
  assert.deepEqual(upgraded.binding.pieces, [{ text: 'Wild ' }, { fixed: 'Flurry' }, { fixed: '+' }]);
  const entriesFor = (item, text) => honeycombNameReplacement(item.row, item.binding, [text], tokens);
  const labels = new Map([entriesFor(base, 'Veloce'), entriesFor(upgraded, 'Veloce')]);
  assert.equal(displayedHoneycombName(labels, { index: 'one', name: 'Wild Flurry+' }), 'Veloce Flurry+');
  assert.equal(displayedHoneycombName(labels, { index: 'one', name: 'Custom' }), 'Custom');
  assert.equal(displayedHoneycombName(labels, { index: 'two', name: 'Wild Flurry' }), 'Wild Flurry');
  assert.notEqual(base.row.id, other.row.id);
  assert.throws(() => entriesFor(ordinary, 'Fake fLuRrY'), /Changed Honeycomb card-name controls/);
  assert.throws(() => entriesFor(upgraded, 'More FLURRY '), /Changed Honeycomb card-name controls/);
});
