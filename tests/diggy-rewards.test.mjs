import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { diggyRewardEdits, diggyRewardReplacement } from '../tools/diggy-rewards.mjs';
import { rendererEdits } from '../tools/localization-adapter.mjs';

function splice(source, edits) {
  return edits.toSorted((a, b) => b.start - a.start)
    .reduce((text, { start, end, value }) => text.slice(0, start) + value + text.slice(end), source);
}

test('Diggy reward labels use locale plurals while stock reward branches stay available', () => {
  const source = [
    'var diggyState = null;',
    'function haul(jiggies, wardrobe) {',
    '  if (jiggies.length) {',
    '    grant();',
    '    writeHTML(`special ${jiggies.length > 1 ? jiggies.length + " New Jiggies obtained! You can assemble them back at home." : "New Jiggy obtained! You can assemble it back at home."}`);',
    '  }',
    '  if (wardrobe.length) writeHTML(`special ${wardrobe.length > 1 ? "New clothes obtained! You can put them on at the wardrobe back at home." : wardrobe[0].name + " obtained! You can put it on at the wardrobe back at home."}`);',
    '}',
  ].join('\n');
  const { edits, scene } = diggyRewardEdits(source, [
    ['jiggyReward:few', 'قليل <{count}>'], ['jiggyReward:many', 'كثير {count}'],
    ['wardrobeSingle:other', 'لباس {item}'],
  ], 'ar');
  assert.equal(scene, true);
  const interpreter = 'function replaceCodenames(text) { return text; }';
  const display = splice(interpreter, rendererEdits(interpreter, new Map(), new Map(), true));
  const code = splice(source, edits);
  assert.ok(code.includes('jiggies.length > 1 ? jiggies.length + " New Jiggies obtained!'));
  assert.ok(code.includes('wardrobe[0].name + " obtained!'));
  const seen = [];
  let grants = 0;
  const context = {
    grant: () => grants++,
    writeHTML: input => seen.push([input, context.replaceCodenames(input)]),
    vnrInventoryText: (scope, key, field, original) =>
      scope === 'clothing' && key === 'coat' && field === 'name' && original === 'Coat' ? 'معطف & رداء' : original,
  };
  runInNewContext(display + '\n' + code, context);
  context.haul(Array(3), [{ name: 'Coat', index: 'coat' }]);
  context.haul(Array(11), [{ name: 'Coat' }, { name: 'Hat' }]);
  context.haul(Array(1), []);
  context.haul([], []);
  const number = new Intl.NumberFormat('ar');
  assert.deepEqual(seen, [
    ['special __VND__', `special قليل &lt;${number.format(3)}&gt;`],
    ['special __VND__', 'special لباس معطف &amp; رداء'],
    ['special __VND__', `special كثير ${number.format(11)}`],
    ['special New clothes obtained! You can put them on at the wardrobe back at home.',
      'special New clothes obtained! You can put them on at the wardrobe back at home.'],
    ['special New Jiggy obtained! You can assemble it back at home.', 'special New Jiggy obtained! You can assemble it back at home.'],
  ]);
  assert.equal(context.replaceCodenames('__VND__'), '__VND__');
  assert.equal(grants, 3);
  const row = { id: 'diggy-reward:jiggyReward:few', context: { key: 'jiggyReward', plural: 'few' } };
  const binding = { pieces: [{ text: '{count} new Jiggies' }], placeholders: ['{count}'] };
  assert.equal(diggyRewardReplacement(row, binding, '{count} new Jiggies'), undefined);
  assert.throws(() => diggyRewardReplacement(row, binding, '{count} و{count}'), /Changed Diggy reward placeholders/);
});
