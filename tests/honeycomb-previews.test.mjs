import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { descriptionRendererEdits } from '../tools/honeycomb-display.mjs';
import { previewBindings, previewRendererEdits, previewReplacement } from '../tools/honeycomb-previews.mjs';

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

test('Honeycomb narrative uses the saved event and choice while preserving portrait matching and rich tags', () => {
  const content = `
honeycomb.eventArray = [{
  index: "gate",
  lineArray: [{ speaker: "{name}", text: "A <i>quiet</i> visit." }],
  choiceArray: [{ index: "knock", resultText: "{name} enters.",
    resultLineArray: [{ text: "Another visit." }] }]
}];`;
  const bindings = previewBindings('events.js', content, ['eventArray']);
  const rich = bindings.find(({ row }) => row.context.phase === 'dialogue' && row.context.field === 'text');
  assert.deepEqual(rich.binding.pieces, [
    { text: 'A ' }, { fixed: '<i>' }, { text: 'quiet' }, { fixed: '</i>' }, { text: ' visit.' },
  ]);
  assert.throws(() => previewReplacement(rich.row, rich.binding, ['A ', 'quiet<br>', ' visit.']), /markup/);
  const previews = bindings.map(({ row, binding }) => {
    const text = binding.pieces.filter(piece => piece.text).map(piece => 'Local ' + piece.text);
    return previewReplacement(row, binding, text);
  });
  const map = `
honeycomb.eventOverlay.render = function (event, resultText) {
  var markup = "";
  var page = event;
  var resultChoice = event.choiceArray[0];
  if (resultText == null) {
    markup += honeycomb.eventOverlay.say(honeycomb.eventOverlay.leadText);
    markup += honeycomb.eventOverlay.renderDialogue(page);
  } else {
    var saidResult = honeycomb.eventOverlay.say(resultText);
    markup += saidResult;
    markup += honeycomb.eventOverlay.renderDialogue({ lineArray: resultChoice.resultLineArray });
  }
  return markup;
};
honeycomb.eventOverlay.renderDialogue = function (event) {
  var markup = "";
  for (var lineIndex = 0; lineIndex < event.lineArray.length; lineIndex++) {
    var line = event.lineArray[lineIndex];
    if (line.speaker == null) {
      markup += honeycomb.eventOverlay.say(line.text);
      continue;
    }
    if (honeycomb.eventOverlay.say(line.speaker) === "Nora") markup += "[portrait]";
    markup += honeycomb.escapeText(honeycomb.eventOverlay.say(line.speaker));
    markup += honeycomb.eventOverlay.say(line.text);
  }
  return markup;
};`;
  const effects = 'honeycomb.effectArray = [];';
  const { effects: [edit] } = descriptionRendererEdits(effects, '', [], { patchCards: false, previews });
  const [mapEdits] = previewRendererEdits(() => map, new Set(['dialogue', 'result', 'result-line']), false).values();
  const patched = mapEdits.toSorted((a, b) => b.start - a.start).reduce((source, { start, value }) =>
    source.slice(0, start) + value + source.slice(start), map);
  const honeycomb = { eventOverlay: {
    say: text => text.replaceAll('{name}', 'Nora'),
    resultChoicePosition: { page: null, choice: 0 },
    leadText: '{name} enters.',
  }, escapeText: text => text };
  runInNewContext(edit.value + effects + content + patched, { honeycomb });
  const event = honeycomb.eventArray[0];
  const save = JSON.stringify({ resultText: event.choiceArray[0].resultText });
  assert.equal(honeycomb.eventOverlay.render(event, JSON.parse(save).resultText), 'Local Nora enters.Local Another visit.');
  assert.equal(honeycomb.eventOverlay.render(event, null),
    'Local Nora enters.[portrait]Local NoraLocal A <i>Local quiet</i>Local  visit.');
  assert.equal(event.lineArray[0].speaker, '{name}');
  assert.equal(honeycomb.eventOverlay.leadText, '{name} enters.');
});
