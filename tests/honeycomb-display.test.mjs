import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { parseFragment } from 'parse5';
import { descriptionEdits, descriptionRendererEdits, honeycombCards, honeycombDescriptionBindings,
  honeycombLeadingDescriptors, honeycombReviewedDescriptors, honeycombValueBindings, messageFor,
  vnrHcDescribe, vnrHcFinish, vnrHcGeneratedText } from '../tools/honeycomb-display.mjs';
import { honeycombDescriptorControls } from '../tools/honeycomb-descriptor-controls.mjs';
import { honeycombVocabularyBindings, honeycombVocabularyEdits } from '../tools/honeycomb-vocabulary.mjs';
import { entityNameRendererEdits } from '../tools/honeycomb-previews.mjs';
import { honeycombSpeedTooltip, honeycombTuningBindings } from '../tools/honeycomb-tuning-display.mjs';
import { buildEdits } from '../tools/localization-adapter.mjs';

import { authoredCardBindings, authoredKeywordNames, authoredReplacement } from '../tools/honeycomb-authored.mjs';
import { parseScript } from '../tools/source-syntax.mjs';

test('Honeycomb tuning keeps collection labels and audio rationales available to their display bindings', () => {
  const source = `
honeycomb.tuning = {
  loading: { text: "Loading pictures", soundText: "Loading sounds" },
  animation: { playSpeedArray: [{ index: "normal", name: "Normal", label: "1×", multiplier: 1 }] },
  ui: { eventSubjectToken: "{subject}", cardCollectionLabels: { starter: "Starters" } },
  audio: { libraryPath: "sound/sfx/", quiet: { why: "Can play repeatedly" } },
};
root.style.setProperty("--hc-zoom", zoom);
`;
  const { controls, entries } = honeycombTuningBindings(source);
  const reason = value => {
    const start = source.indexOf('"' + value + '"') + 1;
    return controls.get(`${start}:${start + value.length}`);
  };
  assert.equal(reason('Starters'), undefined);
  assert.equal(reason('Can play repeatedly'), undefined);
  assert.equal(reason('{subject}'), 'honeycomb-tuning-configuration');
  assert.equal(reason('sound/sfx/'), 'honeycomb-audio-configuration');
  assert.equal(reason('--hc-zoom'), 'honeycomb-css-property');
  assert.deepEqual(entries.map(({ row }) => row.id), [
    'honeycomb-tuning:loading:text', 'honeycomb-tuning:loading:soundText',
    'honeycomb-tuning:speed:normal:name', 'honeycomb-tuning:speed:normal:label',
  ]);
});

test('Honeycomb uses the same translated speed tooltip in markup and after a speed change', () => {
  const source = `
function initial(speed) {
  return '<div class="speed' + '" id="honeycombSpeedButton" title="Play speed: ' +
    escapeAttribute(speed == null ? "" : speed.name) + ' (tap for the slider)"' + '></div>';
}
function update(button, speed) {
  button.title = "Play speed: " + speed.name + " (tap for the slider)";
  button.label = speed.label;
}
`;
  const { row, binding, aliases } = honeycombSpeedTooltip('combat.js', source);
  assert.equal(aliases.size, 4);
  const display = buildEdits(row, binding, ['Темп & режим:', '(открыть "ползунок")'], new Map());
  assert.equal(display.length, 4);
  const output = display.toSorted((a, b) => b.start - a.start)
    .reduce((text, { start, end, value }) => text.slice(0, start) + value + text.slice(end), source);
  const [initial, update] = runInNewContext(output + '\n[initial, update]', {
    escapeAttribute: text => text.replaceAll('&', '&amp;').replaceAll('"', '&quot;'),
  });
  const speed = { name: 'Тихо & быстро', label: '0,5×', index: 'slow', multiplier: 0.5 };
  const node = parseFragment(initial(speed)).childNodes[0];
  const button = {};
  update(button, speed);
  assert.equal(node.attrs.find(attr => attr.name === 'title').value, button.title);
  assert.equal(node.attrs.find(attr => attr.name === 'id').value, 'honeycombSpeedButton');
  assert.equal(button.title, 'Темп & режим: Тихо & быстро (открыть "ползунок")');
  assert.equal(button.label, '0,5×');
  assert.deepEqual(speed, { name: 'Тихо & быстро', label: '0,5×', index: 'slow', multiplier: 0.5 });
});

function insert(source, edits) {
  let output = '';
  let previous = 0;
  for (const { start, end, value } of edits.slice().sort((a, b) => a.start - b.start || (a.order ?? 0) - (b.order ?? 0))) {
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

test('nested Honeycomb units, values and subjects compose in translated effects while rules see English', () => {
  const effects = `
honeycomb.collectionUnitMap = { hand: { singular: "card in hand", plural: "cards in hand" } };
honeycomb.describeWho = function (of, fallback) {
  if (of == "source") return "you";
  if (of == "target") return "the target";
  var modeIndex = fallback;
  return "the " + modeIndex;
};
honeycomb.valueArray = [{ index: "count", describe: function (value) {
  var unit = honeycomb.collectionUnitMap[value.collection];
  return unit == null ? "the number of " + value.collection : "the number of " + unit.plural;
}, describePer: function (value) {
  var unit = honeycomb.collectionUnitMap[value.collection];
  return unit == null ? null : unit.singular;
}}];
honeycomb.describeValue = function (value) {
  var definition = honeycomb.valueArray[0];
  return definition.describe(value);
};
honeycomb.describePerUnit = function (value) {
  var definition = honeycomb.valueArray[0];
  return definition == null || definition.describePer == null ? null : definition.describePer(value);
};
honeycomb.describeCondition = function (condition) {
  var definition = { describe: () => condition };
  var text = definition.describe(condition);
  return text;
};
honeycomb.effectArray = [{ index: "test", describe: function (entry) {
  var amount = honeycomb.describeValue(entry.amount);
  return "Deal " + amount + " damage to " + honeycomb.describeWho(entry.who) + ".";
}}];
honeycomb.describeEffectArray = function (entry, entryContext) {
  var definition = honeycomb.effectArray[0];
  var text = definition.describe(entry, entryContext);
  return text;
};`;
  const cards = `
honeycomb.cardText = function (resolved) {
  var generated = honeycomb.describeEffectArray(resolved);
  return generated;
};
honeycomb.cardTextMarkup = function (resolved, live) {
  var markup = honeycomb.escapeText(honeycomb.cardText(resolved, live, true));
  return markup;
};`;
  const { entries } = honeycombVocabularyBindings(effects);
  const values = honeycombValueBindings(effects);
  const [effect] = honeycombDescriptionBindings(effects);
  const who = entries.find(({ row }) => row.id === 'honeycomb-subject:target');
  const count = values.find(({ binding }) => binding.operands[0].expression === 'unit.plural');
  const hooks = descriptionRendererEdits(effects, cards, [], { nested: true });
  for (const translateOuter of [false, true]) {
    const edits = [...hooks.effects,
      ...descriptionEdits(who.row, who.binding, 'الهدف'),
      ...descriptionEdits(count.row, count.binding, 'عدد {arg1}'),
      ...honeycombVocabularyEdits(effects, [['hand:plural', 'البطاقات'], ['hand:singular', 'بطاقة']], true),
    ];
    if (translateOuter) edits.push(...descriptionEdits(effect.row, effect.binding, '{arg2}: {arg1} ضرر.'));
    const honeycomb = { escapeText: value => value };
    runInNewContext(insert(effects, edits) + insert(cards, hooks.cards), { honeycomb });
    const amount = { collection: 'hand' };
    const card = { amount, who: 'target' };
    assert.equal(honeycomb.cardText(card), 'Deal the number of cards in hand damage to the target.');
    assert.equal(honeycomb.describePerUnit(amount), 'card in hand');
    assert.equal(honeycomb.vnrHcReadPreview(() => honeycomb.describePerUnit(amount)), 'بطاقة');
    assert.equal(honeycomb.cardTextMarkup(card), translateOuter ? 'الهدف: عدد البطاقات ضرر.' : 'Deal عدد البطاقات damage to الهدف.');
    assert.equal(honeycomb.collectionUnitMap.hand.plural, 'cards in hand');
  }
});

test('generated descriptions reject lost, repeated or interpolated control tokens', () => {
  const [candidate] = honeycombDescriptionBindings('honeycomb.effectArray = [{index: "a", describe: function (a) {return "Hit " + a + ".";}}];');
  for (const bad of ['Text.', '{arg1} {arg1}.', '{arg1} ⟨down:123⟩.', '{arg1} {other}.']) {
    assert.throws(() => descriptionEdits(candidate.row, candidate.binding, bad), /Changed Honeycomb format/);
  }
  assert.deepEqual(descriptionEdits(candidate.row, candidate.binding, 'Hit {arg1}.'), []);
});

test('a Honeycomb branch recipe uses the computed selector once and preserves the stock return', () => {
  const effects = `
honeycomb.effectArray = [{ index: "maxHealth", describe: function (entry) {
  return "Gain " + entry.amount() + " maximum health" + (entry.permanent() ? " for the rest of the run." : ".");
}}];`;
  const cards = `
honeycomb.describeEffectArray = entry => honeycomb.effectArray[0].describe(entry);
honeycomb.cardText = function (resolved) {
  var generated = honeycomb.describeEffectArray(resolved);
  return generated;
};
honeycomb.cardTextMarkup = function (resolved, live) {
  var markup = honeycomb.escapeText(honeycomb.cardText(resolved, live, true));
  return markup;
};`;
  const [descriptor] = honeycombDescriptionBindings(effects);
  const hooks = descriptionRendererEdits(effects, cards);
  const variant = [[1, ' for the rest of the run.', 'Throughout the run, maximum health increases by {arg1}.']];
  for (const generic of [descriptor.binding.pieces[0].text, '{arg1} HP{arg2}']) {
    const honeycomb = { escapeText: value => value };
    const edits = descriptionEdits(descriptor.row, descriptor.binding, generic, variant);
    runInNewContext(insert(effects, [...hooks.effects, ...edits]) + insert(cards, hooks.cards), { honeycomb });
    const reads = [];
    const input = permanent => ({
      amount: () => (reads.push('amount'), 4),
      permanent: () => (reads.push('permanent'), permanent),
    });
    assert.equal(honeycomb.cardText(input(true)), 'Gain 4 maximum health for the rest of the run.');
    assert.equal(honeycomb.cardTextMarkup(input(true)), 'Throughout the run, maximum health increases by 4.');
    assert.equal(honeycomb.cardTextMarkup(input(false)),
      generic === descriptor.binding.pieces[0].text ? 'Gain 4 maximum health.' : '4 HP.');
    assert.deepEqual(reads, Array.from({ length: 3 }, () => ['amount', 'permanent']).flat());
  }
});

test('leading Honeycomb conditionals retain the original expression and isolate helper selectors', () => {
  const effects = `
honeycomb.effectArray = [];
honeycomb.valueArray = [{ index: 'resource', describe: function (value) {
  return (value.maximum ? "your total " : "your ") + value.resource;
}}];
const sample = () => [
  honeycomb.describeWho(null, "target"), honeycomb.describeObject(null, "from"),
  honeycomb.keywordName("lust"), honeycomb.describeAmount(1, null, null, "damage"),
  unrelated.describeWho(null, "target"), honeycomb.describeObject("from", "unknown"),
];`;
  const [descriptor] = honeycombLeadingDescriptors(effects, new Set(['honeycomb-value:resource:describe:1']));
  assert.deepEqual(honeycombValueBindings(effects), []);
  assert.equal(descriptor.binding.pieces[0].text, '{arg1}{arg2}');
  const controls = [...honeycombDescriptorControls(effects)].map(([span, reason]) => {
    const [start, end] = span.split(':').map(Number);
    return [effects.slice(start, end), reason];
  });
  assert.deepEqual(controls, [
    ['target', 'honeycomb-subject-selector'],
    ['from', 'honeycomb-target-preposition-selector'],
    ['lust', 'honeycomb-keyword-selector'],
    ['damage', 'honeycomb-preview-amount-kind'],
  ]);
  const hooks = descriptionRendererEdits(effects, '', [], { patchCards: false });
  const edits = descriptionEdits(descriptor.row, descriptor.binding, '{arg1}{arg2}', [[0, 'your total ', '{arg2} — مجموع']]);
  const honeycomb = {};
  runInNewContext(insert(effects, [...hooks.effects, ...edits]), { honeycomb });
  const describe = (maximum, resource) => honeycomb.valueArray[0].describe({ maximum, resource });
  assert.equal(describe(true, 'gold'), 'your total gold');
  assert.equal(honeycomb.vnrHcReadPreview(() => describe(true, 'gold')), 'gold — مجموع');
  assert.equal(honeycomb.vnrHcReadPreview(() => describe(false, 'gold')), 'your gold');
});

test('an embedded phrase composes with its translated parent and preserves sibling frames', () => {
  const effects = `
honeycomb.effectArray = [{ index: 'count', describe: function (entry) {
  return "Use " + (entry.rank === 2 ? "twice for " : "x" + entry.rank) + " training.";
}}];`;
  const [parent] = honeycombDescriptionBindings(effects);
  const hooks = descriptionRendererEdits(effects, '', [], { patchCards: false });
  const source = '"x" + entry.rank';
  const at = effects.indexOf(source);
  const node = parseScript(' '.repeat(at) + source).body[0].expression;
  const fragment = messageFor(node, effects);
  const translatedFragment = descriptionEdits({ id: 'nested', start: node.start, end: node.end },
    { fragment: true, pieces: [{ text: fragment.text }], placeholders: ['{arg1}'], operands: fragment.operands },
    'factor {arg1}');
  const translatedParent = descriptionEdits(parent.row, parent.binding, 'Training {arg1}.');
  const helper = `
function display(entry) {
  return vnrHcPhrase(() => honeycomb.effectArray[0].describe(entry));
}`;
  // The real nested helper collects frames with phrase matching enabled.
  const phrase = `
function vnrHcPhrase(read) {
  const { original, frames } = vnrHcCollect(read, true);
  if (vnrHcFrames && frames.length) vnrHcFrames.push({ english: original, localized: vnrHcFinish(original, frames, true) });
  return original;
}`;
  const honeycomb = {};
  let reads = 0;
  const entry = { get rank() { reads++; return 3; } };
  const context = { honeycomb };
  runInNewContext(insert(effects, [...hooks.effects, ...translatedParent, ...translatedFragment]) + phrase + helper, context);
  assert.equal(honeycomb.effectArray[0].describe(entry), 'Use x3 training.');
  assert.equal(honeycomb.vnrHcReadPreview(() => context.display(entry)), 'Training factor 3.');
  assert.equal(reads, 4);
  const frames = [{ english: 'Before', localized: 'First' }, { english: 'Next', localized: 'Later' }];
  frames.phrase = true;
  vnrHcDescribe('{arg1} instead', 'Otherwise: Next', ['Next'], frames, 'Otherwise: {arg1}', [], true);
  assert.equal(vnrHcFinish('Before. Otherwise: Next', frames, true), 'First. Later instead');
});

test('a normalized Honeycomb descriptor localizes its operands and keeps the source cleanup', () => {
  const source = `
honeycomb.effectArray = [{ index: 'drain', describe: function (entry) {
  return ("Take " + entry.amount() + " " + entry.object()).replace(/\\s+/g, " ");
}}];`;
  const reviews = new Map([['honeycomb-effect:drain:1', 'normalized']]);
  const [candidate] = honeycombReviewedDescriptors(source, reviews);
  assert.equal(candidate.binding.pieces[0].text, 'Take {arg1} {arg2}');
  assert.equal(candidate.binding.normalize, true);
  assert.throws(() => honeycombReviewedDescriptors(source.replace('/\\s+/g', '/ /g'), reviews),
    /Unexpected Honeycomb normalization/);
  const edits = descriptionEdits(candidate.row, candidate.binding, '{arg2} — {arg1}');
  const hooks = descriptionRendererEdits(source, '', [], { patchCards: false });
  const patched = insert(source, [...hooks.effects, ...edits]);
  assert(patched.includes('.replace(/\\s+/g, " ")'));
  const honeycomb = {};
  runInNewContext(patched, { honeycomb });
  const reads = [];
  const entry = { amount: () => (reads.push('amount'), 6), object: () => (reads.push('object'), 'temporary   health') };
  const describe = () => honeycomb.effectArray[0].describe(entry);
  assert.equal(describe(), 'Take 6 temporary health');
  assert.equal(honeycomb.vnrHcReadPreview(describe), 'temporary health — 6');
  assert.deepEqual(reads, ['amount', 'object', 'amount', 'object']);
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

test('holder tokens reuse live entity aliases and a localized fallback only in card markup', () => {
  const effects = 'honeycomb.effectArray = [];';
  const cards = `
honeycomb.cardTextKeywordLineArray = ["Exhaust"];
honeycomb.cardTextLayout = text => text.replace(/^Exhaust\\. /, "Exhaust.\\n");
honeycomb.cardText = function (resolved, live, markup) {
  if (resolved.text != null) return honeycomb.cardTextLayout(honeycomb.cardTextTokens(resolved.text, live, markup, resolved));
  var generated = honeycomb.describeEffectArray(resolved.effectArray);
  return generated;
};
honeycomb.cardTextMarkup = function (resolved, live) {
  var markup = honeycomb.escapeText(honeycomb.cardText(resolved, live, true));
  return markup;
};
honeycomb.cardTextTokens = function (text, live, markup, resolved) {
  return text.replace(/\\{holderOf:(\\w+)\\}/g, (whole, statusIndex, offset, full) => {
    const status = honeycomb.statusArray.find(status => status.index === statusIndex);
    const holderArray = (live?.entities ?? []).filter(entity => entity.status === statusIndex);
    let name = holderArray[0]?.name ?? status?.holderWord ?? "them";
    const startsSentence = /(^|[.!?]\\s+|\\n)$/.test(full.slice(0, offset));
    return startsSentence ? name.charAt(0).toUpperCase() + name.slice(1) : name;
  }).replace("{lust:20}", markup ? "⟨up:22⟩" : "22");
};
`;
  const text = 'Exhaust. {holderOf:admired} gains {lust:20}.';
  const resolved = { index: 'source', text };
  const authored = { index: 'localized', text };
  const hooks = descriptionRendererEdits(effects, cards,
    [[JSON.stringify(['localized', 'text', text]), 'Önce {lust:20} ve {holderOf:admired}.']],
    { holderNames: true, locale: 'tr', previews: [[JSON.stringify(['holder-word', 'admired', 'her target']), 'işaretli hedef']] });
  const honeycomb = {
    statusArray: [{ index: 'admired', holderWord: 'her target' }],
    escapeText: text => text.replaceAll('&', '&amp;'),
  };
  runInNewContext(insert(effects, hooks.effects) + insert(cards, hooks.cards), { honeycomb });
  const live = { entities: [{ name: 'Other entity', status: 'marked' }, { name: 'Original name', status: 'admired' }] };
  assert.equal(honeycomb.cardText(resolved, live), 'Exhaust.\nOriginal name gains 22.');
  assert.equal(honeycomb.cardTextMarkup(resolved, live), 'Exhaust.\nOriginal name gains ⟨up:22⟩.');
  assert.equal(honeycomb.cardTextMarkup(resolved, {}), 'Exhaust.\nİşaretli hedef gains ⟨up:22⟩.');
  honeycomb.vnrHcEntityName = entity => entity.name === 'Original name' ? 'Işık & Gölge' : entity.name;
  assert.equal(honeycomb.cardTextMarkup(resolved, live), 'Exhaust.\nIşık &amp; Gölge gains ⟨up:22⟩.');
  assert.equal(honeycomb.cardTextMarkup(authored, live), 'Exhaust.\nÖnce ⟨up:22⟩ ve Işık &amp; Gölge.');
  assert.equal(honeycomb.statusArray[0].holderWord, 'her target');
});

test('generated summons insert the enemy alias into both source and translated templates', () => {
  const effects = `
honeycomb.effectArray = [{ index: "summonEnemy", describe: function (entry) {
  return "Summon " + entry.count + " " + honeycomb.enemyNameFor(entry.enemy) + ".";
}}];
honeycomb.enemyNameFor = function (enemyIndex) {
  var definition = honeycomb.enemyArray.find(enemy => enemy.index === enemyIndex);
  return definition == null ? enemyIndex : definition.name;
};
function value(definition, value) { return definition.describe(value); }
function per(definition, value) { return definition.describePer(value); }
function condition(definition, condition) { return definition.describe(condition); }
honeycomb.describeEffectArray = function (entry, entryContext) {
  var definition = honeycomb.effectArray[0];
  return definition.describe(entry, entryContext);
};`;
  const cards = `
honeycomb.cardText = function (resolved) {
  var generated = honeycomb.describeEffectArray(resolved);
  return generated;
};
honeycomb.cardTextMarkup = function (resolved, live) {
  var markup = honeycomb.escapeText(honeycomb.cardText(resolved, live, true));
  return markup;
};`;
  const aliases = [];
  entityNameRendererEdits((path, anchor, expression, prefix, count, suffix = ')') => {
    if (!path.endsWith('/honeycomb-effects.js') || !effects.includes(anchor)) return;
    const start = effects.indexOf(anchor) + anchor.indexOf(expression);
    aliases.push({ start, end: start, value: prefix },
      { start: start + expression.length, end: start + expression.length, value: suffix });
  });
  const hooks = descriptionRendererEdits(effects, cards, [], { nested: true });
  const [entry] = honeycombDescriptionBindings(effects);
  for (const translated of [false, true]) {
    const honeycomb = {
      enemyArray: [{ index: 'beetle', name: 'Beetle' }],
      vnrHcDefinitionName: (kind, key, original) => kind === 'enemy' && key === 'beetle' ? '甲虫' : original,
      escapeText: value => value,
    };
    const template = translated ? descriptionEdits(entry.row, entry.binding, '召唤{arg1}只{arg2}。') : [];
    runInNewContext(insert(effects, [...hooks.effects, ...aliases, ...template]) + insert(cards, hooks.cards), { honeycomb });
    const effect = { count: 2, enemy: 'beetle' };
    assert.equal(honeycomb.cardText(effect), 'Summon 2 Beetle.');
    assert.equal(honeycomb.cardTextMarkup(effect), translated ? '召唤2只甲虫。' : 'Summon 2 甲虫.');
    assert.equal(honeycomb.enemyNameFor('beetle'), 'Beetle');
    assert.equal(honeycomb.enemyNameFor('unknown'), 'unknown');
  }
});
