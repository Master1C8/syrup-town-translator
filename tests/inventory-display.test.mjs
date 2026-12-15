import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inventoryBindings, inventoryDisplay, inventoryReplacement } from '../tools/inventory-display.mjs';

test('inventory labels are aliases for original item and garment values, and category spans are separate', () => {
  const source = `
const initialItemsArray = [
  { index: 'tool', name: 'Fishing Rod', category: 'key', desc: 'Ask mayorF.<br>From the SET.' }
];
const initialClothesArray = [{ index: 'Bowl Cut', category: 'hair' }];
const initialVariantsArray = [
  { index: 'Bowl Cut', filter: 'hue-rotate(15deg)' },
  { index: 'Bowl Cut', name: 'Copper', filter: 'hue-rotate(25deg)' }
];`;
  const categories = new Set();
  const entries = inventoryBindings('inventory.js', source,
    ['initialItemsArray', 'initialClothesArray', 'initialVariantsArray'], categories);
  const name = entries.find(({ row }) => row.context.id === 'tool' && row.context.field === 'name');
  const description = entries.find(({ row }) => row.context.field === 'desc');
  const clothes = entries.filter(({ row }) => row.context.scope === 'clothing');
  assert.deepEqual(clothes.map(({ binding }) => binding.original), ['Bowl Cut', 'Copper']);
  assert.equal(categories.size, 2);
  assert.ok(categories.has(`${source.indexOf("'key'") + 1}:${source.indexOf("'key'") + 4}`));
  assert.deepEqual(description.binding.pieces.filter(piece => piece.fixed?.trim()).map(piece => piece.fixed),
    ['mayorF', '<br>', 'SET']);
  const translated = inventoryReplacement(name.row, name.binding, ['Rod & reel?']);
  const labels = new Map([translated]);
  assert.equal(inventoryDisplay(labels, 'item', 'tool', 'name', 'Fishing Rod'), 'Rod & reel?');
  assert.equal(inventoryDisplay(labels, 'item', 'tool', 'name', 'Fishing Rod', true), 'Rod &amp; reel&#63;');
  assert.equal(inventoryDisplay(labels, 'item', 'tool', 'name', 'Custom Rod'), 'Custom Rod');
  assert.equal(inventoryReplacement(name.row, name.binding, ['Fishing Rod']), undefined);
  assert.throws(() => inventoryReplacement(name.row, name.binding, ['<i>Rod']), /markup/);
});

test('generated treasure names retain the original scene command and display safe rich text', () => {
  const source = `
var diggingJunkArray = [{
  index: "ruins-ribbon", content: \`
    t Small treasure: Red Ribbon
    player amused Nice!
  \`, desc: "A dusty find"
}];
`;
  const [{ row, binding }] = inventoryBindings('diggy.js', source, ['diggingJunkArray']);
  assert.equal(row.context.id, 'ribbon');
  assert.equal(source.slice(row.start, row.end), 'Red Ribbon');
  assert.equal(binding.original, 'Red Ribbon');
  const [desc] = inventoryBindings('inventory.js',
    'const initialItemsArray = [{index:"rod", desc:"Ask mayorF.<br>From the SET."}];', ['initialItemsArray']);
  const labels = new Map([inventoryReplacement(desc.row, desc.binding, ['Ask ', '?', 'From the ', '.'])]);
  const original = 'Ask mayorF.<br>From the SET.';
  assert.equal(inventoryDisplay(labels, 'item', 'rod', 'desc', original, true), 'Ask mayorF&#63;<br>From the SET.');
});
