import assert from 'node:assert/strict';
import { test } from 'node:test';
import { inventoryBindings, inventoryDisplay, inventoryReplacement, saleDisplay } from '../tools/inventory-display.mjs';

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

test('shop copy belongs to the seller and exact offer while inherited stock still uses its item label', () => {
  const source = `
var character = { index: "shopkeep" };
var shopArray = [{ index: "rod", name: "Fishing Rod", desc: "Buy a rod.<br>Half price!" }];
`;
  const entries = inventoryBindings('scripts/characters/shopkeep.js', source, ['shopArray']);
  const [name, desc] = entries;
  assert.equal(name.row.context.seller, 'shopkeep');
  const labels = new Map([
    inventoryReplacement(name.row, name.binding, ['Shop & rod']),
    inventoryReplacement(desc.row, desc.binding, ['Buy rod.', 'Today only!']),
    [JSON.stringify(['item', 'rod', 'name', 'Fishing Rod']), { plain: 'Tackle', html: 'Tackle' }],
  ]);
  const offer = Object.freeze({ character: 'shopkeep', index: 'rod', name: 'Fishing Rod',
    desc: 'Buy a rod.<br>Half price!', price: 5, key: 'shopkeepS-rod,' });
  assert.equal(saleDisplay(labels, offer, 'name'), 'Shop &amp; rod');
  assert.equal(saleDisplay(labels, offer, 'desc'), 'Buy rod.<br>Today only&#33;');
  assert.equal(saleDisplay(labels, { ...offer, character: 'another' }, 'name'), 'Tackle');
  assert.equal(saleDisplay(labels, { ...offer, character: 'another' }, 'desc'), offer.desc);
  assert.equal(saleDisplay(labels, { ...offer, name: 'Custom rod' }, 'name'), 'Custom rod');
  assert.equal(offer.key, 'shopkeepS-rod,');
  assert.equal(offer.price, 5);
});

test('collection group and set labels stay distinct from the canonical selection keys', () => {
  const source = `
(function () {
  var GROUPS = [["Misc", ["Misc", "Core"]]];
  var MAGAZINES = [["DQ", "Doragon Quest"]];
})();
`;
  const path = 'scripts/items/collection/cr-jiggies.js';
  const entries = inventoryBindings(path, source, ['GROUPS', 'MAGAZINES']);
  assert.deepEqual(entries.map(({ row }) => [row.context.scope, row.context.id]), [
    ['collection-group', 'Misc'], ['collection-set', 'Misc'], ['collection-set', 'Core'], ['collection-set', 'Doragon Quest'],
  ]);
  const [group, set] = entries;
  const labels = new Map([
    inventoryReplacement(group.row, group.binding, ['Other groups']),
    inventoryReplacement(set.row, set.binding, ['Other puzzles']),
  ]);
  const active = 'Misc';
  assert.equal(inventoryDisplay(labels, 'collection-group', active, 'name', active), 'Other groups');
  assert.equal(inventoryDisplay(labels, 'collection-set', active, 'name', active), 'Other puzzles');
  assert.equal(inventoryDisplay(labels, 'collection-set', 'Mod Pack', 'name', 'Mod Pack'), 'Mod Pack');
  assert.equal(active, 'Misc');
});
