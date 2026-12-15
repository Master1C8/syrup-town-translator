import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { descriptionRendererEdits } from '../tools/honeycomb-display.mjs';
import { previewBindings, previewReplacement } from '../tools/honeycomb-previews.mjs';

test('Honeycomb preview bindings preserve source variants, interpolation multiplicity and line breaks', () => {
  const content = `
honeycomb.eventArray = [{
  index: "gate", name: "The gate",
  pageArray: [{ index: "inside", choiceArray: [
    { index: "ask", text: "Ask" },
    { text: "Wait for {name}" + "\\n" + "Tell {name}." }
  ] }],
  brokenVariantArray: [{ name: "The broken gate" }]
}];
`;
  const bindings = previewBindings('events.js', content, ['eventArray']);
  assert.equal(bindings.length, 4);
  const { row, binding } = bindings.find(({ row }) => row.context.choice === 1);
  assert.equal(binding.key, JSON.stringify(['choice', 'gate', 'inside', 1, 'text', 'Wait for {name}\nTell {name}.']));
  assert.equal(binding.staticSpans.length, 3);
  assert.deepEqual(previewReplacement(row, binding, ['{name} replies to {name}', 'Wait.']),
    [binding.key, '{name} replies to {name}\nWait.']);
  assert.throws(() => previewReplacement(row, binding, ['{name} replies', 'Wait.']), /placeholders/);
  assert.throws(() => previewReplacement(row, binding, ['{name} replies to {name}', '<i>Wait.']), /markup/);
  const moved = previewBindings('events.js', '\n' + content, ['eventArray']);
  assert.deepEqual(moved.map(({ row }) => row.id), bindings.map(({ row }) => row.id));
});

test('preview lookup leaves raw choices, unmatched variants, and non-display effect calls intact', () => {
  const effects = 'honeycomb.effectArray = [];';
  const previews = [
    [JSON.stringify(['choice', 'gate', null, 'ask', 'text', 'Ask {name}']), 'Tell {name}'],
    [JSON.stringify(['rest', 'heal', 'text', 'Treat']), 'Recover'],
    [JSON.stringify(['choice', 'gate', null, 'ask', 'previewText', 'Wait']), 'Rest'],
  ];
  const { effects: [edit], cards } = descriptionRendererEdits(effects, '', [], { patchCards: false, previews });
  assert.deepEqual(cards, []);
  const honeycomb = {};
  const probe = `
    const choice = { index: 'ask', text: 'Ask {name}', previewText: () => 'Wait' };
    const display = (page, field, original) => honeycomb.vnrHcChoiceText('gate', page, choice, 0, field, original);
    const describe = () => vnrHcDescribe('{arg1} points', 'Gain 8', [8], vnrHcFrames);
    result.push(display(null, 'text', choice.text), choice.text, display('other', 'text', choice.text));
    result.push(display(null, 'previewText', choice.previewText()));
    result.push(honeycomb.vnrHcChoiceText('camp', null, { restOption: 'heal', text: 'Treat' }, 5, 'text', 'Treat'));
    result.push(describe(), honeycomb.vnrHcReadPreview(describe), describe());
  `;
  const result = [];
  runInNewContext(effects.slice(0, edit.start) + edit.value + effects.slice(edit.end) + probe, { honeycomb, result });
  assert.deepEqual(result, ['Tell {name}', 'Ask {name}', 'Ask {name}', 'Wait', 'Recover', 'Gain 8', '8 points', 'Gain 8']);
});
