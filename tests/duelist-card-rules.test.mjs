import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cardRuleBindings, cardRuleReplacement, displayRulePart } from '../tools/duelist-card-rules.mjs';

test('card rule bindings retain reader keys and quoted references while allowing translated part fields', () => {
  const source = `
DL.addCards({
  sample: {
    words: ['While equipped: Effect: Choose one: • Draw "Starter: Red". • Heal {amount}.'],
    rulesWords: { 'While equipped: Effect: Choose one: • Draw "Starter: Red". • Heal {amount}.': 'Engine-only line.' }
  }
});`;
  const [record, second] = cardRuleBindings('cards/sample.js', source);
  assert.equal(second, undefined);
  const { row, binding } = record;
  assert.equal(binding.values.length, 4);
  assert.deepEqual(binding.values, ['While equipped: Effect', 'Choose one:', 'Draw "Starter: Red".', 'Heal {amount}.']);
  assert.equal(cardRuleReplacement(row, binding, binding.pieces.filter(piece => piece.text).map(piece => piece.text)), undefined);
  const replacement = cardRuleReplacement(row, binding, ['Trigger', 'Pick:', 'Take ', '!', 'Restore ', '.']);
  const words = new Map([replacement]);
  const original = Object.freeze({
    label: binding.values[0], body: binding.values[1], options: Object.freeze(binding.values.slice(2)),
    effects: Object.freeze([3, 8]), key: 'words', at: 4,
  });
  assert.deepEqual(displayRulePart(words, 'sample', original), {
    ...original, label: 'Trigger', body: 'Pick:', options: ['Take "Starter: Red"!', 'Restore {amount}.'],
  });
  assert.equal(original.options[0], 'Draw "Starter: Red".');
  assert.throws(() => cardRuleReplacement(row, binding, ['Trigger', 'Pick:', 'Take "other"', '!', 'Restore ', '.']),
    /control tokens/);
  const granted = { ...original, given: true };
  assert.equal(displayRulePart(words, 'sample', granted), granted);
  assert.deepEqual(displayRulePart(words, 'other', original), original);
});

test('card fields require an exact display value, and silent or parser-only fields stay outside the catalog', () => {
  const source = `
DL.addCards({
  sample: {
    effects: [
      { do: 'chooseOne', on: 'played', text: 'Pick one.', label: 'Play', options: [{text:'Heal.'}] },
      { on: 'step', text: 'Internal text.' },
      { on: 'played', silent: true, text: 'Hidden text.' }
    ],
    passive: ['Stay.'],
    auras: [{text:'Hidden under the authored passive.'}],
    rulesWords: {'Pick one.':'Canonical grammar.'}
  }
});`;
  const entries = cardRuleBindings('cards/sample.js', source);
  assert.deepEqual(entries.map(({ binding }) => binding.values[0]), ['Stay.', 'Play', 'Pick one.', 'Heal.']);
  const words = new Map(entries.map(({ row, binding }) => cardRuleReplacement(row, binding, ['Local ' + binding.values[0]])));
  const original = { label: 'Play', body: 'Pick one.', options: ['Heal.'] };
  assert.deepEqual(displayRulePart(words, 'sample', original),
    { label: 'Local Play', body: 'Local Pick one.', options: ['Local Heal.'] });
  assert.equal(displayRulePart(words, 'sample', { ...original, body: 'Pick one. Then draw.' }).body, 'Pick one. Then draw.');
});

test('authored granted prose is scoped to the giver, including a silent equipment effect', () => {
  const source = `DL.addCards({ curry: { effects: [
    { on: 'hostDestroyed', silent: true, given: { label: 'Destroyed', body: 'Make fire.' } },
    { on: 'played', give: [{ on: 'moved', text: 'Draw.' }] }
  ] } });`;
  const entries = cardRuleBindings('cards/foods.js', source);
  assert.deepEqual(entries.map(({ binding }) => binding.field), ['granted-label', 'granted-body', 'granted-body']);
  const words = new Map(entries.map(({ row, binding }) => cardRuleReplacement(row, binding, ['Local ' + binding.values[0]])));
  const original = { given: true, label: 'Destroyed', body: 'Make fire.', givenBy: ['A curry'], effects: [7] };
  assert.equal(displayRulePart(words, 'curry', original), original);
  const attributed = { ...original, vnrGrantCode: 'curry' };
  assert.equal(displayRulePart(words, 'host', attributed).body, 'Local Make fire.');
  assert.equal(displayRulePart(words, 'host', { ...attributed, vnrGrantCode: 'another' }).body, 'Make fire.');
  assert.deepEqual(displayRulePart(words, 'host', attributed).effects, [7]);
});
