import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { descriptionRendererEdits } from '../tools/honeycomb-display.mjs';
import { itemChoiceText, previewBindings, previewRendererEdits, previewReplacement } from '../tools/honeycomb-previews.mjs';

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

test('the tooltip formatter translates display text and keeps the raw dictionary and forced outcome canonical', () => {
  const prefix = 'scripts/misc/honeycomb/';
  const tooltip = `
honeycomb.tooltip = {};
honeycomb.tooltip.textEntry = function (index) { return templates[index]; };
honeycomb.tooltip.text = function (index, values) {
  var template = honeycomb.tooltip.textEntry(index);
  return String(template).replace(/\\{(\\w+)\\}/g, (_, field) => String(values[field]));
};
honeycomb.keywordText = function (keyword) {
  return honeycomb.escapeText(keyword.description);
};
honeycomb.keywordOptional = function (keyword) {
  return honeycomb.escapeText(keyword.description == null ? "" : keyword.description);
};`;
  const entities = `
honeycomb.setOutcome = function () {
  return { condition: { index: "ruined", text: honeycomb.tooltip.text("relic.ruined") } };
};
honeycomb.mechanicDescription = function (definition) {
  return String(definition.description).replace(/\\{(\\w+)\\}/g, (_, field) => String(definition[field]));
};`;
  const status = `
honeycomb.statusDescription = function (definition) {
  return String(definition.description).replace(/\\{(\\w+)\\}/g, (_, field) => String(definition[field]));
};`;
  const source = new Map([
    [prefix + 'honeycomb-tooltip.js', tooltip],
    [prefix + 'honeycomb-entities.js', entities],
    [prefix + 'honeycomb-content-statuses.js', status],
  ]);
  const rows = [
    [['tooltip', 'status.turns.many', '{count} turns for {name}'], '{name} × {count}'],
    [['tooltip', 'relic.ruined', 'The run is over.'], 'Defeat.'],
    [['mechanic-description', 'charge', 'Costs {amount}.'], '{amount} required.'],
    [['status-description', 'weak', 'Reduces damage by {percent}%.'], '{percent}% less damage.'],
    [['keyword-description', 'charge', 'A resource.'], 'A meter.'],
  ];
  const effects = 'honeycomb.effectArray = [];';
  const { effects: [hook] } = descriptionRendererEdits(effects, '', [], {
    patchCards: false, previews: rows.map(([key, value]) => [JSON.stringify(key), value]),
  });
  const modules = previewRendererEdits(path => source.get(path), new Set(rows.map(([key]) => key[0])), false);
  const honeycomb = { escapeText: text => text };
  const templates = { 'status.turns.many': '{count} turns for {name}', 'relic.ruined': 'The run is over.' };
  const patched = Array.from(modules, ([path, edits]) =>
    edits.toSorted((a, b) => b.start - a.start).reduce((text, { start, value }) =>
      text.slice(0, start) + value + text.slice(start), source.get(path)));
  runInNewContext(hook.value + effects + patched.join('\n'), { honeycomb, templates });
  assert.equal(honeycomb.tooltip.text('status.turns.many', { count: 3, name: 'Mira' }), 'Mira × 3');
  assert.equal(honeycomb.tooltip.textEntry('status.turns.many'), '{count} turns for {name}');
  assert.equal(honeycomb.tooltip.text('relic.ruined'), 'Defeat.');
  assert.equal(JSON.stringify(honeycomb.setOutcome()), '{"condition":{"index":"ruined","text":"The run is over."}}');
  assert.equal(honeycomb.mechanicDescription({ index: 'charge', description: 'Costs {amount}.', amount: 6 }), '6 required.');
  assert.equal(honeycomb.statusDescription({ index: 'weak', description: 'Reduces damage by {percent}%.', percent: 25 }), '25% less damage.');
  assert.equal(honeycomb.keywordText({ index: 'charge', description: 'A resource.' }), 'A meter.');
  assert.equal(honeycomb.keywordOptional({ index: 'charge' }), '');
  templates['relic.ruined'] = 'An override.';
  assert.equal(honeycomb.tooltip.text('relic.ruined'), 'An override.');
});

test('item choices preserve price and request data while using the exact stock item text', () => {
  const item = Object.freeze({ index: 'lantern', name: 'Lantern', description: 'Draw a card.', iconPath: 'icons/fire' });
  const lookup = ([kind, key, field], original) => {
    assert.equal(kind, 'item');
    assert.equal(key, item.index);
    assert.equal(original, item[field]);
    return { name: 'Light', description: 'Take a card.' }[field];
  };
  const offer = Object.freeze({ ...item, name: 'Lantern -- 120' });
  assert.deepEqual(itemChoiceText(offer, item, lookup), { name: 'Light -- 120', description: 'Take a card.' });
  assert.deepEqual(itemChoiceText(item, item, lookup), { name: 'Light', description: 'Take a card.' });
  assert.equal(offer.name, 'Lantern -- 120');
  for (const entry of [
    { ...offer, name: 'Lantern -- bundled' },
    { ...offer, description: 'A different item.' },
    { ...offer, iconPath: 'icons/shield' },
  ]) assert.equal(itemChoiceText(entry, item, lookup), entry);
});

test('an embedded drawback uses the description entry while a separate drawback gets its own entry', () => {
  const content = `
honeycomb.relicArray = [
  { index: "satchel", name: "Satchel", description: "Draw. Hand size 7.", drawback: "Hand size 7." },
  { index: "charm", name: "Charm", description: "Draw.", drawback: "Spend 1." }
];`;
  const rows = previewBindings('relics.js', content, ['relicArray']);
  const satchel = rows.filter(({ row }) => row.context.item === 'satchel');
  assert.deepEqual(satchel.map(({ row }) => row.context.field), ['name', 'description']);
  assert.equal(satchel[1].row.context.includesDrawback, true);
  assert.equal(satchel[1].binding.staticSpans.length, 2);
  assert.equal(rows.find(({ row }) => row.context.item === 'charm' && row.context.field === 'drawback').binding.original,
    'Spend 1.');
});

test('option list display uses the translated template and preserves the canonical descriptor', () => {
  const effects = 'honeycomb.effectArray = [];';
  const previews = [
    [JSON.stringify(['effect-option', 'hold', 'description', 'Hold.']), 'Attendre.'],
    [JSON.stringify(['effect-option-format', 'Choose {count}: {options}.']), '{options} : choisir {count}.'],
  ];
  const { effects: [edit] } = descriptionRendererEdits(effects, '', [], { patchCards: false, previews, optionLists: true, locale: 'fr' });
  const honeycomb = {};
  runInNewContext(edit.value + effects + `
    honeycomb.describe = function () {
      const parts = honeycomb.vnrHcOptionParts();
      const option = Object.freeze({ index: 'hold', description: 'Hold.' });
      const first = honeycomb.vnrHcReadOption(parts, option, () => option.description);
      const pieces = [first.toLowerCase().slice(0, -1), 'Breathe'];
      return honeycomb.vnrHcFinishOptions('Choose one: ' + pieces.join(', or ') + '.', pieces, parts, 1);
    };
  `, { honeycomb });
  assert.equal(honeycomb.describe(), 'Choose one: hold, or Breathe.');
  assert.equal(honeycomb.vnrHcReadPreview(honeycomb.describe), 'Attendre ou Breathe : choisir 1.');
  assert.equal(honeycomb.describe(), 'Choose one: hold, or Breathe.');
});

test('outfit description entries require every linked term and permit reordering', () => {
  const source = `honeycomb.characterArray = [{ index: 'brienne', outfitArray: [{
    index: 'siegeplate', name: 'Siegeplate', description: 'Adds Iron Price. Aegis changes.',
    cardAdditionArray: [{ index: 'ironPrice' }]
  }] }];`;
  const outfitTerms = {
    cards: new Map([['ironPrice', 'Iron Price']]),
    abilities: new Map([['brienne', [{ kind: 'ability', key: 'aegis', name: 'Aegis' }]]]),
  };
  const { row, binding } = previewBindings('characters.js', source, ['characterArray'], outfitTerms)
    .find(({ binding }) => binding.kind === 'outfit-description');
  assert.deepEqual(row.context.links.map(link => [link.placeholder, link.kind, link.key]), [
    ['{term1}', 'card', 'ironPrice'], ['{term2}', 'ability', 'aegis'],
  ]);
  assert.equal(previewReplacement(row, binding, ['Adds {term1}.', '{term2} changes.']), undefined);
  assert.throws(() => previewReplacement(row, binding, ['Adds {term1}.', 'The ability changes.']), /placeholders/);
  assert.deepEqual(previewReplacement(row, binding, ['{term2} changes.', 'With {term1}.']),
    [binding.key, '{term2} changes.\nWith {term1}.']);
});

test('outfit description rendering keeps escaped wording and complete list items for translated and stock rows', () => {
  const source = `
honeycomb.outfitDescriptionMarkup = function (outfit, className) {
  var lineArray = [outfit.description];
  var termArray = [];
  var markup = '<ul class="hcOutfitBullets' + (className ?? '') + '">';
  for (var lineIndex = 0; lineIndex < lineArray.length; lineIndex++) {
    markup += "<li>" + honeycomb.linkTermsMarkup(lineArray[lineIndex], termArray) + "</li>";
  }
  return markup + "</ul>";
};
honeycomb.linkTermsMarkup = function (text, termArray) {
  return honeycomb.escapeText(text).replace(/Iron Price/g, match => {
    const term = { kind: 'card', key: 'ironPrice' };
    return '<span class="hcHelpText"' + honeycomb.tooltip.attributes(term.kind, term.key) + ">" + match + "</span>";
  });
};`;
  const changes = previewRendererEdits(() => source, new Set(['outfit-description']), false);
  const [edits] = changes.values();
  const patched = edits.toSorted((a, b) => b.start - a.start)
    .reduce((code, edit) => code.slice(0, edit.start) + edit.value + code.slice(edit.end), source);
  const honeycomb = {
    escapeText: text => text.replaceAll('&', '&amp;'),
    vnrHcPreviewText: (scope, text) => scope[1] === 'siegeplate' && text === 'Adds {term1}.' ? '{term1} & more.' : text,
    tooltip: { attributes: (kind, key) => ` data-tooltip="${kind}:${key}"` },
  };
  runInNewContext(patched, { honeycomb });
  const description = 'Adds Iron Price.';
  const link = '<span class="hcHelpText" data-tooltip="card:ironPrice">Iron Price</span>';
  assert.equal(honeycomb.outfitDescriptionMarkup({ index: 'siegeplate', description }),
    `<ul class="hcOutfitBullets"><li>${link} &amp; more.</li></ul>`);
  assert.equal(honeycomb.outfitDescriptionMarkup({ index: 'other', description }),
    `<ul class="hcOutfitBullets"><li>Adds ${link}.</li></ul>`);
});
