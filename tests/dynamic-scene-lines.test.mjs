import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { dynamicSceneBindings, dynamicSceneEdits, dynamicSceneSources } from '../tools/dynamic-scene-lines.mjs';
import { rendererEdits } from '../tools/localization-adapter.mjs';
import { textInventory } from '../tools/localization-inventory.mjs';

function splice(source, edits) {
  return edits.toSorted((a, b) => b.start - a.start)
    .reduce((text, { start, end, value }) => text.slice(0, start) + value + text.slice(end), source);
}

test('dynamic scene formatter preserves original operands, command, line breaks and adjacent text', () => {
  const path = 'scripts/misc/modding.js';
  const scene = [
    'function summary(storageArray) {',
    '  writeHTML(`',
    '    t Total new items: `+storageArray.customItems.length+`<br>Total new locations: `+storageArray.customLocations.length+`',
    "    func moddingShortcut('modExport'); Export and finish your mod",
    '  `, "moddingSpace");',
    '}',
  ].join('\r\n');
  const definitions = dynamicSceneSources.get(path).filter(([key]) => key === 'mod-content-count');
  const { entries: [{ row, binding }], preserved } = dynamicSceneBindings(path, scene, definitions);
  assert.equal(row.id, 'dynamic-scene:mod-content-count');
  assert.deepEqual(binding.pieces, [{ text: 'Total new items: {arg1}' }, { fixed: '<br>' },
    { text: 'Total new locations: {arg2}' }]);
  assert.deepEqual(preserved.map(span => span.raw), ['`+storageArray.customItems.length+`',
    '`+storageArray.customLocations.length+`']);
  const fragments = binding.staticSpans.slice(0, 2).map(({ start, end }) => ({ id: String(start), path, start, end }));
  const inventory = textInventory(fragments, [], preserved, new Map([[row.id, { row, binding }]]),
    new Map(fragments.map(fragment => [fragment.id, row.id])));
  assert.equal(inventory.entries.filter(item => item.status === 'patchable' && item.bindingId === row.id).length, 2);
  assert.throws(() => dynamicSceneBindings(path, scene.replace('customItems.length', 'customItems.size'), definitions),
    /Missing reviewed dynamic scene line/);
  const markers = new Map();
  assert.deepEqual(dynamicSceneEdits(row, binding, ['Total new items: {arg1}', 'Total new locations: {arg2}'], markers), []);
  assert.throws(() => dynamicSceneEdits(row, binding, ['{arg2}', '{arg2}'], markers), /Changed dynamic scene placeholders/);
  assert.throws(() => dynamicSceneEdits(row, binding, ['{arg2} {other}', '{arg1}'], markers), /Changed dynamic scene placeholders/);
  assert.equal(markers.size, 0);
  const edits = dynamicSceneEdits(row, binding, ['Места & <локации> {arg2}', 'Предметы {arg1}'], markers);
  const translated = splice(scene, edits);
  for (const { raw } of preserved) assert.ok(translated.includes(raw));
  const renderer = 'function replaceCodenames(text) { return text; }';
  const regular = new Map([['__VNRL10N_1__', 'Обычный']]);
  const gathering = new Map([['1', 'Привет, {character}']]);
  const patchedRenderer = splice(renderer, rendererEdits(renderer, regular, gathering, true, markers));
  const reads = [];
  const context = {
    writeHTML: (text, target) => {
      assert.equal(target, 'moddingSpace');
      const [, line, next] = text.split('\n');
      assert.match(line.trim(), /^t __VNDS_1A__7__VNDS_1S__19__VNDS_1Z__$/u);
      assert.equal(next.trim(), "func moddingShortcut('modExport'); Export and finish your mod");
      assert.equal(context.replaceCodenames(line.trim().slice(2)), 'Места &amp; &lt;локации&gt; 19<br>Предметы 7');
    },
    get readItems() { reads.push('items'); return { length: 7 }; },
    get readLocations() { reads.push('locations'); return { length: 19 }; },
    vnrDiggySceneText: 'Сундук',
  };
  runInNewContext(patchedRenderer + '\n' + translated + '\n' +
    'summary({ get customItems() { return readItems; }, get customLocations() { return readLocations; } });', context);
  assert.deepEqual(reads, ['items', 'locations']);
  assert.equal(context.replaceCodenames('__VNRL10N_1__ __VNG_1A__Торн__VNG_1Z__ __VND__'), 'Обычный Привет, Торн Сундук');
  assert.equal(context.replaceCodenames('__VNDS_1A__7__VNDS_1Z__'), '__VNDS_1A__7__VNDS_1Z__');
});

test('template interpolation retains its conversion and surrounding scene lines', () => {
  const path = 'scripts/misc/test.js';
  const scene = [
    'writeHTML(`special You have ${unlockedScenes} out of ${totalScenes} scenes within the grotto unlocked.`);',
    'writeHTML(`',
    '  t Placing all ${specialCards.length} cards on the altar, the shrine is filled with a strange light.',
    '  t Suddenly, new cards appear before you!',
    '`);',
  ].join('\n');
  const { entries: [{ row, binding }], preserved } = dynamicSceneBindings(path, scene);
  assert.equal(row.id, 'dynamic-scene:grotto-scenes');
  assert.deepEqual(preserved.map(span => span.raw), ['${unlockedScenes}', '${totalScenes}', '${specialCards.length}']);
  const markers = new Map();
  const edits = dynamicSceneEdits(row, binding, ['Из {arg2} доступно {arg1}'], markers);
  const translated = splice(scene, edits);
  const output = [];
  const conversions = [];
  const renderer = 'function replaceCodenames(text) { return text; }';
  const patchedRenderer = splice(renderer, rendererEdits(renderer, new Map(), new Map(), false, markers));
  const context = {
    writeHTML: text => output.push(text),
    unlockedScenes: { [Symbol.toPrimitive]: hint => { conversions.push(hint); return 3; } },
    totalScenes: 5,
    specialCards: ['a', 'b', 'c'],
  };
  runInNewContext(patchedRenderer + '\n' + translated, context);
  assert.deepEqual(conversions, ['string']);
  assert.equal(output[0], 'special __VNDS_1A__3__VNDS_1S__5__VNDS_1Z__');
  assert.equal(context.replaceCodenames(output[0]), 'special Из 5 доступно 3');
  assert.equal(output[1], '\n  t Placing all 3 cards on the altar, the shrine is filled with a strange light.\n' +
    '  t Suddenly, new cards appear before you!\n');
});
