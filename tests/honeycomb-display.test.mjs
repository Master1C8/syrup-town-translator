import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { descriptionEdits, descriptionRendererEdits, honeycombDescriptionBindings, vnrHcFinish, vnrHcGeneratedText } from '../tools/honeycomb-display.mjs';

function insert(source, edits) {
  let output = '';
  let previous = 0;
  for (const { start, end, value } of edits.slice().sort((a, b) => a.start - b.start)) {
    assert.equal(start, end);
    output += source.slice(previous, start) + value;
    previous = end;
  }
  return output + source.slice(previous);
}

test('generated card descriptions reorder live values while rules see the original English and arithmetic', () => {
  const effects = `
honeycomb.effectArray = [
  { index: "combine", resolve() {}, describe: function (entry) {
    return entry.special ? "Nothing changes." : entry.a() + entry.b() + " damage to " + entry.target() + ".";
  } },
  { index: "combine", describe: function () { return "Shadowed definition."; } }
];
`;
  const cards = `
honeycomb.describeEffectArray = function (entry) { return honeycomb.effectArray[0].describe(entry); };
honeycomb.cardText = function (resolved) {
  var generated = honeycomb.describeEffectArray(resolved);
  return generated;
};
honeycomb.cardMarkup = function (resolved, live) {
  var markup = honeycomb.escapeText(honeycomb.cardText(resolved, live, true));
  return markup;
};
`;
  const bindings = honeycombDescriptionBindings(effects);
  assert.deepEqual(bindings.map(({ binding }) => binding.pieces[0].text), [
    'Nothing changes.', '{arg1} damage to {arg2}.',
  ]);
  const [simple, dynamic] = bindings;
  assert.equal(dynamic.binding.operands[0].expression, 'entry.a() + entry.b()');
  const hooks = descriptionRendererEdits(effects, cards);
  const patchedEffects = insert(effects, [
    ...hooks.effects,
    ...descriptionEdits(simple.row, simple.binding, 'Static probe.'),
    ...descriptionEdits(dynamic.row, dynamic.binding, '{arg2}: {arg1}.'),
  ]);
  const trace = [];
  const honeycomb = { escapeText: value => value.replaceAll('<', '&lt;') };
  const source = { a: () => (trace.push('a'), 2), b: () => (trace.push('b'), 7), target: () => (trace.push('target'), '<target>') };
  runInNewContext(patchedEffects + insert(cards, hooks.cards), { honeycomb });
  assert.equal(honeycomb.cardText(source), '9 damage to <target>.');
  assert.equal(honeycomb.cardMarkup(source), '&lt;target>: 9.');
  assert.equal(honeycomb.cardMarkup({ special: true }), 'Static probe.');
  assert.deepEqual(trace, ['a', 'b', 'target', 'a', 'b', 'target']);
  assert.equal(honeycomb.cardText(source), '9 damage to <target>.');
});

test('generated descriptions reject lost, repeated or interpolated control tokens', () => {
  const [candidate] = honeycombDescriptionBindings('honeycomb.effectArray = [{index: "a", describe: function (a) {return "Hit " + a + ".";}}];');
  for (const bad of ['Text.', '{arg1} {arg1}.', '{arg1} ⟨down:123⟩.', '{arg1} {other}.']) {
    assert.throws(() => descriptionEdits(candidate.row, candidate.binding, bad), /Changed Honeycomb format/);
  }
  assert.deepEqual(descriptionEdits(candidate.row, candidate.binding, 'Hit {arg1}.'), []);
});

test('display substitution resolves repeated phrases only when exact counts and replacements agree', () => {
  const first = { english: 'Draw 2.', localized: 'Probe 2.' };
  const second = { english: 'Heal 1.', localized: 'Probe 1.' };
  assert.equal(vnrHcFinish('If ready: Draw 2. Heal 1. Draw 2.', [first, first, second]),
    'If ready: Probe 2. Probe 1. Probe 2.');
  assert.equal(vnrHcFinish('Draw 2. Draw 2.', [first]), 'Draw 2. Draw 2.');
  assert.equal(vnrHcFinish('Draw 2. Draw 2.', [first, { ...first, localized: 'Different 2.' }]), 'Draw 2. Draw 2.');
  assert.equal(vnrHcFinish('Draw 2. Heal 1.', [first, second,
    { english: 'Draw 2. Heal 1.', localized: 'Whole probe.' }]), 'Draw 2. Heal 1.');
  assert.equal(vnrHcFinish('NotDraw 2.', [first]), 'NotDraw 2.');
});

test('translated effect text never replaces matching words in a hand-authored note', () => {
  const candidate = { english: 'Draw 2.', localized: 'Probe 2.' };
  assert.equal(vnrHcGeneratedText('Draw 2.\nDraw 2.', 'Draw 2.', [candidate], []), 'Probe 2.\nDraw 2.');
  assert.equal(vnrHcGeneratedText('Different body.\nDraw 2.', 'Draw 2.', [candidate], []), 'Different body.\nDraw 2.');
  assert.equal(vnrHcGeneratedText('Exhaust.\nDraw 2.\nDraw 2.', 'Draw 2.', [candidate], ['Exhaust']),
    'Exhaust.\nProbe 2.\nDraw 2.');
});
