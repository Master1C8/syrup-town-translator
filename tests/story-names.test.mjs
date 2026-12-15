import assert from 'node:assert/strict';
import { test } from 'node:test';
import { storyNameRenderers } from '../tools/story-names.mjs';

test('stock display names survive save restoration and leave manually renamed records alone', () => {
  const key = JSON.stringify(['mayor', 'Angelica']);
  const [name, operand] = storyNameRenderers(new Map([[key, { plain: 'Анжелика &', html: 'Анжелика &amp;' }]]));
  const fresh = Object.freeze({ index: 'mayor', fName: 'Angelica', trust: 0 });
  const old = Object.freeze(JSON.parse(JSON.stringify({ ...fresh, trust: 26 })));
  const renamed = Object.freeze({ ...old, fName: 'Ada' });
  for (const character of [fresh, old]) {
    assert.equal(name(character.index, character.fName), 'Анжелика &');
    assert.equal(name(character.index, character.fName, true), 'Анжелика &amp;');
    assert.equal(character.fName, 'Angelica');
  }
  assert.equal(name(renamed.index, renamed.fName), 'Ada');
  assert.equal(name('mod-actor', 'Angelica'), 'Angelica');
  const substitute = operand(old, old.fName, false);
  const control = `<button onclick="show('mayorF')">mayorF</button>`;
  assert.equal(control.replace('mayorF', substitute).replace('mayorF', substitute),
    `<button onclick="show('Angelica')">Анжелика &amp;</button>`);
  assert.equal('mayorF'.replace('mayorF', operand(old, old.fName, true)), 'Angelica');
  assert.equal('mayorF'.replace('mayorF', operand(renamed, renamed.fName, false)), 'Ada');
});
