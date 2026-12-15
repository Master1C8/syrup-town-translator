import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { descriptionEdits, descriptionRendererEdits, honeycombCards, honeycombDescriptionBindings, vnrHcFinish, vnrHcGeneratedText } from '../tools/honeycomb-display.mjs';

import { authoredCardBindings, authoredKeywordNames, authoredReplacement } from '../tools/honeycomb-authored.mjs';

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
honeycomb.cardTextMarkup = function (resolved, live) {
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
  let changed = 0;
  assert.equal(honeycomb.cardTextMarkup(source, null, () => changed++), '&lt;target>: 9.');
  assert.equal(changed, 1);
  assert.equal(honeycomb.cardTextMarkup({ special: true }), 'Static probe.');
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

test('hand-authored cards preserve live tokens, structural keywords and exact upgrade matching', () => {
  const effects = 'honeycomb.effectArray = [];';
  const cards = `
honeycomb.cardArray = [{
  index: "base",
  text: "Exhaust. Hit {damage:9}.\\n" + "Then heal {live:0}.",
  upgradeArray: [{text: "Hit {damage:12}."}],
}, {index:"other", text:"Hit {damage:12}."}, {index:"hasNote", noteText:"Check the source."}];
honeycomb.cardTextKeywordLineArray = ['Exhaust', 'Token'];
honeycomb.describeEffectArray = () => 'Generated source.';
honeycomb.cardText = function (resolved, live, markup) {
  if (resolved.token) return "Token. Exhaust.\\n" + honeycomb.cardText({...resolved, token:false}, live, markup).replace(/^Exhaust\\.\\n/, '');
  if (resolved.text != null) return honeycomb.cardTextLayout(honeycomb.cardTextTokens(resolved.text, live, markup, resolved));
  var generated = honeycomb.describeEffectArray(resolved.effectArray);
  return honeycomb.cardTextLayout(resolved.noteText == null ? generated : generated + "\\n" + resolved.noteText);
};
honeycomb.cardTextMarkup = function (resolved, live) {
  var markup = honeycomb.escapeText(honeycomb.cardText(resolved, live, true));
  return markup;
};
`;
  const keywords = authoredKeywordNames(cards);
  const bindings = authoredCardBindings(honeycombCards, cards, keywords);
  assert.equal(bindings.length, 4);
  const [base, upgrade, other, note] = bindings;
  assert.deepEqual(base.binding.pieces, [{ text: 'Hit {damage:9}.' }, { fixed: '\n' }, { text: 'Then heal {live:0}.' }]);
  assert.equal(base.binding.staticSpans.length, 2);
  assert.deepEqual(upgrade.row.context.upgrades, ['1']);
  assert.notEqual(upgrade.row.id, other.row.id);
  assert.throws(() => authoredReplacement(base.row, base.binding, ['{damage:12}', '{live:0}']), /Changed Honeycomb card tokens/);
  assert.equal(authoredReplacement(base.row, base.binding, ['Hit {damage:9}.', 'Then heal {live:0}.']), undefined);
  const overrides = [
    authoredReplacement(base.row, base.binding, ['Probe {live:0}.', 'Probe < {damage:9}.']),
    authoredReplacement(upgrade.row, upgrade.binding, ['Improved {damage:12}.']),
    authoredReplacement(note.row, note.binding, ['Note probe.']),
  ].map(item => [item.key, item.text]);
  const hooks = descriptionRendererEdits(effects, cards, overrides);
  const honeycomb = {
    cardTextLayout: text => text.replace(/^Exhaust\. /, 'Exhaust.\n'),
    cardTextTokens: (text, live, markup) => text.replace(/\{damage:(\d+)\}/g, (_, amount) =>
      markup ? `⟨up:${Number(amount) + live.bonus}⟩` : Number(amount) + live.bonus).replaceAll('{live:0}', '(4)'),
    escapeText: value => value.replaceAll('<', '&lt;'),
  };
  runInNewContext(insert(effects, hooks.effects) + insert(cards, hooks.cards), { honeycomb });
  const live = { bonus: 2 };
  const resolved = { index: 'base', text: base.binding.authored };
  assert.equal(honeycomb.cardText(resolved, live), 'Exhaust.\nHit 11.\nThen heal (4).');
  assert.equal(honeycomb.cardTextMarkup(resolved, live), 'Exhaust.\nProbe (4).\nProbe &lt; ⟨up:11⟩.');
  assert.equal(honeycomb.cardTextMarkup({ ...resolved, token: true }, live), 'Token. Exhaust.\nProbe (4).\nProbe &lt; ⟨up:11⟩.');
  assert.equal(honeycomb.cardTextMarkup({ index: 'base', text: upgrade.binding.authored }, live), 'Improved ⟨up:14⟩.');
  assert.equal(honeycomb.cardTextMarkup({ index: 'other', text: other.binding.authored }, live), 'Hit ⟨up:14⟩.');
  assert.equal(honeycomb.cardTextMarkup({ index: 'base', text: 'Unknown override.' }, live, assert.fail), 'Unknown override.');
  assert.equal(honeycomb.cardTextMarkup({ index: 'hasNote', noteText: note.binding.authored }, live), 'Generated source.\nNote probe.');
});
