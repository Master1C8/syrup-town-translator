import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { parseFragment } from 'parse5';
import { full } from 'acorn-walk';
import { buildEdits, buildPlayerFormEdits, classify, overlaps, playerFormDisplay, rendererEdits, sceneHeartSymbol, scriptBindings, validateTextParts } from '../tools/localization-adapter.mjs';
import { duelistDom, duelistMenuLiterals, duelistPhoneHelp, duelistPhoneHelpEdits, duelistReasonFallbacks, duelistRules, duelistTextSizeSpans,
  duelistTitle, duelistUiBindings } from '../tools/duelist-display.mjs';
import { parseScript } from '../tools/source-syntax.mjs';
import { cheatGuide, generatedHtmlSpans, legacyReleaseHtml } from '../tools/generated-html-display.mjs';
import { dataControlReason, javascriptControlSpans } from '../tools/localization-inventory.mjs';
import { modEditorLabels, modEditorTooltips } from '../tools/mod-editor-display.mjs';
import { sceneCodenames } from '../tools/scene-codenames.mjs';

const row = (path, source, raw, reason, context = {}, protectedTokens = []) => {
  const start = source.indexOf(raw);
  assert.notEqual(start, -1);
  return { id: 'fixture', path, raw, reason, context, start, end: start + raw.length, protectedTokens };
};
const replace = (source, edits) => edits.toReversed().reduce(
  (value, edit) => value.slice(0, edit.start) + edit.value + value.slice(edit.end), source,
);

test('direct HTML template text preserves interpolation and cannot create new tags or JavaScript', () => {
  const source = 'box.innerHTML = `<p>Label</p><button data-key="${key}">${value}</button>`;';
  const item = row('ui.js', source, 'Label', 'html-text', { field: 'innerHTML' });
  const binding = classify(item, source, scriptBindings('ui.js', source, new Set()), []);
  const target = '<b> & `${newKey}>';
  const result = replace(source, buildEdits(item, binding, [target], new Map()));
  const template = parseScript(result).body[0].expression.right;
  assert.deepEqual(template.expressions.map(node => node.name), ['key', 'value']);
  const paragraph = parseFragment(template.quasis[0].value.cooked).childNodes[0];
  assert.equal(paragraph.childNodes.length, 1);
  assert.equal(paragraph.childNodes[0].value, target);
});

test('scene substitutions preserve branches and tags until final renderer expansion', () => {
  const source = 'writeHTML(`\n?flag a; player Hello<br>again\nbutton Next; go()\n`);';
  const item = row('scene.js', source, 'Hello<br>again', 'scene-dialogue',
    { called: 'writeHTML' }, [{ offset: 5, value: '<br>' }]);
  const bindings = scriptBindings('scene.js', source, new Set([source.indexOf('`')]));
  const protectedRanges = [{ start: source.indexOf('?flag'), end: source.indexOf(' player') }];
  const binding = classify(item, source, bindings, protectedRanges);
  const markers = new Map();
  const target = ['مرحبا 123', ' ${a}; <b> '];
  const result = replace(source, buildEdits(item, binding, target, markers));
  assert.equal(result, 'writeHTML(`\n?flag a; player __VN10N_1__<br>__VN10N_2__\nbutton Next; go()\n`);');
  assert.deepEqual([...markers.values()], ['مرحبا 123', '${a}; &lt;b&gt;']);
  assert.equal(overlaps(protectedRanges, protectedRanges[0].start, item.end), true);
  assert.equal(classify(item, source, bindings, [...protectedRanges, { start: item.start, end: item.end }]), undefined);
  assert.throws(() => buildEdits(item, binding, ['test'], markers), /Invalid translated text parts/);
  assert.deepEqual(buildEdits(item, binding, ['Hello', 'again'], markers), []);
  const renderer = 'function replaceCodenames(text) { return text; }';
  const output = replace(renderer, rendererEdits(renderer, markers));
  assert.match(output, /return text\.replace\(/);
  assert.doesNotThrow(() => parseScript(output));
});

test('an internal key and a concatenated HTML partial are excluded', () => {
  const source = 'box.innerHTML = "<span " + "Label" + suffix; box.textContent = lookup("key");';
  const scripts = scriptBindings('ui.js', source, new Set());
  assert.equal(classify(row('ui.js', source, 'Label', 'html-text', { field: 'innerHTML' }), source, scripts, []), undefined);
  assert.equal(classify(row('ui.js', source, 'key', 'javascript-display', { field: 'textContent' }), source, scripts, []), undefined);
});

test('scene writer labels expand only after the original action has been passed through', () => {
  const path = 'scripts/gameplay/locations.js';
  const source = `writeFunction("changeLocation('playerHouse')", "Go Back Home");`;
  const scripts = scriptBindings(path, source, new Set());
  const action = row(path, source, "changeLocation('playerHouse')", 'javascript-display');
  const label = row(path, source, 'Go Back Home', 'javascript-display');
  assert.equal(classify(action, source, scripts, []), undefined);
  const binding = classify(label, source, scripts, []);
  assert.equal(binding.mode, 'scene-writer-label');
  const markers = new Map();
  const edits = buildEdits(label, binding, ['Home & <b>'], markers);
  const patched = replace(source, edits);
  assert.equal(patched, `writeFunction("changeLocation('playerHouse')", "__VN10N_1__");`);
  const renderer = 'function replaceCodenames(text) { return text; }';
  const expand = runInNewContext(replace(renderer, rendererEdits(renderer, markers)) + '\nreplaceCodenames');
  assert.equal(expand('__VN10N_1__'), 'Home &amp; &lt;b&gt;');
});

test('scene markers survive the stock uWu filter before translated text expands', () => {
  const path = 'scripts/gameplay/locations.js';
  const source = 'writeText("Go back.");';
  const label = row(path, source, 'Go back.', 'javascript-display');
  const binding = classify(label, source, scriptBindings(path, source, new Set()), []);
  const markers = new Map();
  const [edit] = buildEdits(label, binding, ['Вернись.'], markers);
  const token = JSON.parse(edit.value);
  const renderer = `function replaceCodenames(text) {
    if (uwu) {
      for (let pass = 0; pass < 30; pass++) {
        text = text.replace('l', 'w').replace('r', 'w').replace('L', 'W').replace('R', 'W');
      }
      text += ' OwO';
    }
    return text;
  }`;
  const settings = { uwu: true };
  const display = runInNewContext(replace(renderer, rendererEdits(renderer, markers)) + '\nreplaceCodenames', settings);
  assert.equal(display('Leave ' + token), 'Weave Вернись. OwO');
  settings.uwu = false;
  assert.equal(display('Leave ' + token), 'Leave Вернись.');
});

test('Russian scene voice filters use the stock toggles and leave markup and stored names intact', () => {
  const markers = new Map([['__VN10N_1__', 'Ты правда вернёшься? Что потом?']]);
  const renderer = `function replaceCodenames(text) {
    if (data.player.uwu && !text.includes('onclick')) text += ' OwO';
    return text;
  }`;
  const data = { player: { uwu: false, pronouns: false } };
  const display = runInNewContext(replace(renderer,
    rendererEdits(renderer, markers, new Map(), false, new Map(), new Map(), 'ru')) + '\nreplaceCodenames', { data });
  const sample = '__VN10N_1__<br>Райли';
  assert.equal(display(sample), 'Ты правда вернёшься? Что потом?<br>Райли');
  data.player.uwu = true;
  assert.equal(display(sample), 'Ты плавда велнёшься? Што потом?<br>Райли OwO');
  data.player.pronouns = true;
  assert.equal(display(sample), 'плавда велнёшься? потом?<br>Райли OwO');
  data.player.uwu = false;
  assert.equal(display(sample), 'правда вернёшься? потом?<br>Райли');
  data.player.uwu = true;
  const choice = '<button onclick="choose(1)">__VN10N_1__</button>';
  assert.equal(display(choice), '<button onclick="choose(1)">Ты правда вернёшься? Что потом?</button>');
  const other = runInNewContext(replace(renderer,
    rendererEdits(renderer, markers, new Map(), false, new Map(), new Map(), 'uk')) + '\nreplaceCodenames', { data });
  assert.equal(other(sample), 'Ты правда вернёшься? Что потом?<br>Райли OwO');
  Object.assign(data.player, { pronouns: 1, uwu: 1 });
  assert.equal(display(sample), 'плавда велнёшься? потом?<br>Райли OwO');
});

test('player forms preserve the stock grammar tokens and use renamed nicknames at display time', () => {
  const binding = { mode: 'scene', pieces: [
    { text: 'Ask ' }, { fixed: '*He' }, { text: ' now? ' }, { fixed: '<br>' }, { fixed: '*Master' }, { text: '.' },
  ], playerFormTokens: [{ piece: 1, pronoun: true }, { piece: 4, nickname: true }] };
  const original = binding.pieces.map(piece => piece.text ?? piece.fixed).join('');
  const item = { id: 'forms', reason: 'scene-dialogue', start: 0, end: original.length };
  const forms = {
    masc: { text: ['Сказал', 'сейчас? ', '.'], grammar: ['ему', 'Хозяин'] },
    fem: { text: ['Сказала', 'сейчас? ', '.'], grammar: ['ей', 'Хозяйка'] },
  };
  const markers = new Map(), grammar = new Map();
  assert.throws(() => buildPlayerFormEdits(item, binding, { masc: forms.masc }, markers, grammar), /Invalid player forms/);
  assert.throws(() => buildPlayerFormEdits(item, binding,
    { ...forms, fem: { ...forms.fem, grammar: ['ей'] } }, markers, grammar), /grammar slots/);
  const edits = buildPlayerFormEdits(item, binding, forms, markers, grammar);
  const patched = replace(original, edits);
  assert.ok(patched.includes('*He') && patched.includes('*Master') && patched.includes('<br>'));
  const fixture = `function replaceCodenames(text) {
    if (data.player.nickname != null) text = text.replace('*Master', data.player.nickname);
    if (data.player.gender === 'masc') text = text.replace('*He', 'He').replace('*Master', 'Master');
    if (data.player.gender === 'fem') text = text.replace('*He', 'She').replace('*Master', 'Mistress');
    if (data.player.uwu) text = text.replace('<br>', 'TESTTHING').replace(/[lrLR]/g, 'w').replace('TESTTHING', '<br>') + ' OwO';
    return text;
  }`;
  const context = { data: { player: { gender: 'masc' } } };
  const expand = runInNewContext(replace(fixture, rendererEdits(fixture, markers, new Map(), false, new Map(), grammar)) + '\nreplaceCodenames', context);
  assert.equal(expand(patched), 'Сказал ему сейчас? <br>Хозяин.');
  context.data.player.gender = 'fem';
  assert.equal(expand(patched), 'Сказала ей сейчас? <br>Хозяйка.');
  context.data.player.nickname = 'June';
  context.data.player.pronouns = true;
  assert.equal(expand(patched), 'Сказала  сейчас? <br>June.');
  context.data.player.uwu = true;
  assert.equal(expand(patched), 'Сказала  сейчас? <br>June. OwO');
});

test('paired prose supports Russian agreement with no English grammar token', () => {
  const row = { id: 'narration', reason: 'scene-narration', start: 0, end: 9 };
  const binding = { mode: 'scene', pieces: [{ text: 'I went in' }] };
  const markers = new Map();
  const edits = buildPlayerFormEdits(row, binding, {
    masc: { text: ['Я вошёл'], grammar: [] }, fem: { text: ['Я вошла'], grammar: [] },
  }, markers, new Map());
  const fixture = 'function replaceCodenames(text) { return text; }';
  const context = { data: { player: { gender: 'fem' } } };
  const expand = runInNewContext(replace(fixture, rendererEdits(fixture, markers)) + '\nreplaceCodenames', context);
  const patched = replace('I went in', edits);
  assert.equal(expand(patched), 'Я вошла');
  context.data.player.gender = 'masc';
  assert.equal(expand(patched), 'Я вошёл');
  context.data.player.gender = '';
  assert.equal(expand(patched), 'I went in');
});

test('a stock first-person pronoun retains its original bytes and the spoken gap after suppression', () => {
  const original = 'Play? Pshh. I <i>engineered</i>.';
  const item = { id: 'first-person', reason: 'scene-dialogue', start: 0, end: original.length };
  const binding = { mode: 'scene', pieces: [{ text: 'Play? Pshh.' }, { fixed: ' I ' }, { fixed: '<i>' },
    { text: 'engineered' }, { fixed: '</i>' }, { text: '.' }], playerFormTokens: [{ piece: 1, pronoun: true }] };
  const lines = new Map(), grammar = new Map();
  const form = { text: ['Играть? Пф.', 'спроектировала', '.'], grammar: ['Я'] };
  const patched = replace(original, buildPlayerFormEdits(item, binding, { masc: form, fem: form }, lines, grammar));
  assert.ok(patched.includes('A__ I __'));
  const stock = `function replaceCodenames(text) {
    if (data.player.pronouns) text = text.replace(' I ', '');
    return text;
  }`;
  const context = { data: { player: { gender: 'masc' } } };
  const display = runInNewContext(replace(stock, rendererEdits(stock, lines, new Map(), false, new Map(), grammar, 'ru')) +
    '\nreplaceCodenames', context);
  assert.equal(display(patched), 'Играть? Пф. Я <i>спроектировала</i>.');
  context.data.player.pronouns = true;
  assert.equal(display(patched), 'Играть? Пф. <i>спроектировала</i>.');
});

test('linked choice and achievement displays expand the saved form without changing their source keys', () => {
  const markers = new Map(), grammar = new Map();
  const original = "Ask wolfF to be your *boyfriend<br>Reward";
  const pieces = [{ text: 'Ask ' }, { fixed: 'wolfF' }, { text: ' to be your ' },
    { fixed: '*boyfriend' }, { fixed: '<br>' }, { text: 'Reward' }];
  const display = (mode, context, key) => playerFormDisplay({ id: mode, start: 250, context },
    { mode, key, original, pieces, playerFormTokens: [{ piece: 3 }] }, {
      masc: { text: ['Предложить ', ' стать её ', 'Награда & приз'], grammar: ['парнем'] },
      fem: { text: ['Предложить ', ' стать её ', 'Награда & приз'], grammar: ['девушкой'] },
    }, markers, grammar);
  const choiceKey = JSON.stringify(['trans', 'date1Start', original]);
  const trophyKey = JSON.stringify(['achievement', '["wolf","4wolfFriend"]', 'description', original]);
  const [storedChoiceKey, choice] = display('scene-transition', { command: 'trans' }, choiceKey);
  const [storedTrophyKey, trophy] = display('character-display', { scope: 'achievement', field: 'description' }, trophyKey);
  assert.equal(storedChoiceKey, choiceKey);
  assert.equal(storedTrophyKey, trophyKey);
  assert(choice.html.includes('*boyfriend') && trophy.html.includes('*boyfriend'));
  const fixture = `function replaceCodenames(text) {
    text = text.replaceAll('wolfF', 'Сорбет').replaceAll('*boy', data.player.gender === 'fem' ? 'girl' : 'boy');
    return text;
  }`;
  const context = { data: { player: { gender: 'masc' } } };
  const expand = runInNewContext(replace(fixture, rendererEdits(fixture, markers, new Map(), false, new Map(), grammar)) + '\nreplaceCodenames', context);
  for (const label of [choice, trophy]) {
    context.data.player.gender = 'masc';
    assert.equal(expand(label.html), 'Предложить Сорбет стать её парнем<br>Награда &amp; приз');
    context.data.player.gender = 'fem';
    assert.equal(expand(label.html), 'Предложить Сорбет стать её девушкой<br>Награда &amp; приз');
  }
});

test('codename discovery retains scene variables and leaves uWu spellings available to translate', () => {
  const writer = `function replaceCodenames(text) {
    text = text.replace('playerF', data.player.name);
    if (data.player.uwu == true && text.includes('onclick') == false) {
      text = text.replace('What', 'Wat').replace('R', 'W');
    }
    return text.replace('<spooky>', '<span>');
  }`;
  assert.deepEqual([...sceneCodenames(writer)], ['playerF', '<spooky>']);
});

test('scene writer markup exposes its label and retains the original input control', () => {
  const path = 'scripts/gameplay/title.js';
  const source = `writeCenteredText("Your name is <input type='text' id='nameSubmission-player' value='Yu'>");`;
  const [span] = generatedHtmlSpans(path, source);
  assert.equal(span.writer, true);
  assert.equal(span.text, 'Your name is ');
  const label = row(path, source, span.text, 'html-text');
  const markers = new Map();
  const patched = replace(source, buildEdits(label, { mode: 'scene-writer-fragment', pieces: [{ text: span.text }] },
    ['Name & <label>'], markers));
  assert.equal(patched, `writeCenteredText("__VN10N_1__ <input type='text' id='nameSubmission-player' value='Yu'>");`);
  assert.equal([...markers.values()][0], 'Name &amp; &lt;label&gt;');
  assert.deepEqual(generatedHtmlSpans(path, `writeText("?flag castle; <b>playerF</b>");`), []);
});

test('reviewed mechanic fields retain identifiers while ordinary display values remain eligible', () => {
  const path = 'scripts/misc/honeycomb/honeycomb-content-cards.js';
  const control = (raw, key) => dataControlReason({ path, raw, context: { layer: 'honeycomb', key } });
  assert.equal(control('poison', 'status'), 'honeycomb-status-key');
  assert.equal(control('allAllies', 'targetOverride'), 'honeycomb-effect-target-key');
  assert.equal(control('vertical', 'layout'), 'honeycomb-card-art-orientation');
  assert.equal(control('Poison', 'name'), undefined);
  assert.equal(control('Vulnerable for 1 turn', 'status'), undefined);
  assert.equal(dataControlReason({ path: 'scripts/webui/libraries/cleaningDB.js', context: {} }), 'canonical-image-prompt-library');
  assert.equal(dataControlReason({ path: 'scripts/webui/webui.js', context: { called: 'RegExp', argument: 0 } }),
    'javascript-regular-expression-source');
  assert.equal(dataControlReason({ path: 'scripts/webui/webui.js', context: { called: 'RegExp', argument: 1 } }), undefined);
  const prompt = (file, context) => dataControlReason({ path: `scripts/webui/${file}`, context });
  assert.equal(prompt('webui.js', { functionName: 'cullBulkKeywords' }), 'image-prompt-category-key');
  assert.equal(prompt('webui2.js', { variable: 'v2SortOrder' }), 'image-prompt-category-key');
  assert.equal(prompt('webui2.js', { functionName: 'deriveCategoryAttributes' }), 'image-prompt-category-key');
  assert.equal(prompt('webui.js', { functionName: 'displayPrompt' }), undefined);
  assert.equal(prompt('webui2.js', { variable: 'v2DisplayGroups' }), undefined);
  const requirement = raw => dataControlReason({ path: 'scripts/gameplay/scenewriting.js', raw,
    context: { functionName: 'checkRequirements' } });
  assert.equal(requirement('fetish male;'), 'scene-requirement-parser-syntax');
  assert.equal(requirement('<br>Syntax error! Are you missing a semicolon on the above line?'), undefined);
  const rule = (raw, context) => dataControlReason({ path: duelistRules, raw, context });
  assert.equal(rule('stat', { called: 'emit', argument: 1, key: 't' }), 'duelist-event-key');
  assert.equal(rule('framed', { called: 'emit', argument: 1, key: 'text' }), undefined);
  assert.equal(rule('lifeLost', { called: 'fireAll', argument: 1 }), 'duelist-trigger-key');
  assert.equal(rule('noPending', { called: 'no', argument: 0 }), 'duelist-action-refusal-key');
  const motion = (raw, context) => dataControlReason({ path: 'scripts/misc/duelist/engine/js/ui/anim.js', raw, context });
  assert.equal(motion('banish', { called: 'ms', argument: 0 }), 'duelist-animation-timing-key');
  assert.equal(motion('shuffle', { called: 'play', argument: 0 }), 'duelist-animation-sound-key');
  assert.equal(motion('scale(1.05)', { called: 'play', argument: 1, key: 'transform' }), 'duelist-animation-keyframe');
  assert.equal(motion('burst', { called: 'vfx', argument: 1 }), 'duelist-animation-effect-key');
  assert.equal(motion('Spellbound', { called: 'banner', argument: 1 }), undefined);
  const stockCard = (raw, key) => dataControlReason({ path: 'scripts/misc/duelist/engine/js/data/cards/beasts.js', raw,
    context: { layer: 'duelist', called: 'addCards', argument: 0, key } });
  assert.equal(stockCard('cost', 'amount'), 'duelist-card-definition-operand');
  assert.equal(stockCard('Any Monster', 'label'), undefined);
  const status = (raw, key) => dataControlReason({ path: 'scripts/misc/honeycomb/honeycomb-content-statuses.js', raw,
    context: { layer: 'honeycomb', key } });
  assert.equal(status('ownerTurnEnd', 'decayTiming'), 'honeycomb-status-operand');
  assert.equal(status('Poison', 'name'), undefined);
  const context = { variable: 'digTreasureArray' };
  assert.equal(dataControlReason({ path: 'scripts/misc/test.js', context }), 'superseded-diggy-table');
  assert.equal(dataControlReason({ path: 'scripts/gameplay/diggy.js', context }), undefined);
});

test('the scene requirement warning exposes only the generated diagnostic text', () => {
  const path = 'scripts/gameplay/scenewriting.js';
  const source = `function checkRequirements(string, cull) {
    if (!cull) return string.includes('?flag ');
    if (limit) return string + "<br>Syntax error! Are you missing a semicolon on the above line?";
    return string;
  }`;
  const syntax = [];
  const [warning, extra] = generatedHtmlSpans(path, source, syntax);
  assert.equal(extra, undefined);
  assert.equal(warning.text, 'Syntax error! Are you missing a semicolon on the above line?');
  assert(syntax.some(({ start, end }) => source.slice(start, end) === '<br>'));
  const patched = replace(source, buildEdits({ id: 'scene-warning', ...warning, raw: warning.text },
    { mode: 'html-text', quote: warning.quote, pieces: [{ text: warning.text }] }, ['Проверьте знак & выше.'], new Map()));
  const scope = { limit: true };
  const check = runInNewContext(patched + '\ncheckRequirements', scope);
  assert.equal(check('?flag a;', false), true);
  assert.equal(check('raw', true), 'raw<br>Проверьте знак &amp; выше.');
  scope.limit = false;
  assert.equal(check('raw', true), 'raw');
});

test('Duelist refusal labels cover a missing display entry and leave the returned reason intact', () => {
  const source = `DL.S = { reasons: { over: 'The duel is over.', } };`;
  const rules = `const no = reason => ({ ok: false, reason });
    const existing = () => no('over');
    const missing = () => no('noPending');
    const alternate = () => no('noPending');
    const dynamic = context => no(context.reason);`;
  const [{ row, binding }, extra] = duelistReasonFallbacks(source, rules);
  assert.equal(extra, undefined);
  assert.equal(row.id, 'duelist-ui:reasons.noPending');
  assert.throws(() => buildEdits(row, binding, ['<p>Выбор</p>'], new Map()), /Unexpected markup/);
  const dictionary = [...duelistUiBindings(source)].find(entry => entry.row.id === 'duelist-ui:reasons.over');
  const edits = [
    ...buildEdits(dictionary.row, dictionary.binding, ['Дуэль окончена.'], new Map()),
    ...buildEdits(row, binding, ['Нет незавершённого выбора.'], new Map()),
  ];
  const view = `const hint = action => DL.S.reasons[action.reason] || action.reason;`;
  const result = runInNewContext(replace(source, edits) + rules + view +
    '\n[hint(existing()), hint(missing()), alternate().reason, hint(dynamic({ reason: "modCode" }))]', { DL: {} });
  assert.deepEqual(Array.from(result), ['Дуэль окончена.', 'Нет незавершённого выбора.', 'noPending', 'modCode']);
});

test('JavaScript DOM and console controls preserve exact operands outside display captions', () => {
  const source = `<script>
    box.style.left = n + 'px';
    box.classList.toggle('active', visible);
    box.setAttribute('title', 'Player caption');
    box.setAttribute('aria-label', 'Accessible label');
    box.setAttribute('id', 'old-key');
    const logo = document.createElementNS('svg-url', 'svg');
    box.style.setProperty('--hint', value ? 'flex' : 'none');
    console.warn('Filter size ' + count, showNotice('Player notice'));
    alert('Dialog message');
    DL.FUSIONS.byTag.push({ a: 'beast', b: 'wind', results: ['hawk'], label: 'Visible caption' });
    other.byTag.push({ a: 'another', b: 'card', results: ['example'] });
  </script>`;
  const spans = javascriptControlSpans('index.html', source);
  const values = new Map([...spans].map(([span, role]) => [source.slice(...span.split(':').map(Number)), role]));
  assert.deepEqual([...values.entries()].sort(), Object.entries({
    px: 'javascript-css-value', active: 'javascript-dom-class', title: 'javascript-dom-attribute-key',
    'aria-label': 'javascript-dom-attribute-key', id: 'javascript-dom-attribute-key', 'old-key': 'javascript-dom-attribute-value',
    'svg-url': 'javascript-dom-element-key', svg: 'javascript-dom-element-key', '--hint': 'javascript-css-value',
    flex: 'javascript-css-value', none: 'javascript-css-value', 'Filter size ': 'javascript-console-diagnostic',
    beast: 'duelist-fusion-recipe-key', wind: 'duelist-fusion-recipe-key', hawk: 'duelist-fusion-recipe-key',
  }).sort());
});

test('mod editor labels exclude saved values, keys, defaults and mixed display formulas', () => {
  const source = `const tabConfig = {pickups: {card: {
    overview: [{key: 'item', label: 'Type', display: () => 'Item'},
      {key: 'scene', display: item => item.kind || 'standard'}],
    editor: [{key: 'kind', inputType: 'dropdown', label: 'Pickup Type',
      options: ['scene', 'item'], values: ['scene', 'item'], default: 'scene'},
      {key: 'legacy', inputType: 'dropdown', options: ['unpaired']}]
  }}};`;
  const labels = modEditorLabels(source);
  assert.deepEqual([...labels.values()], ['Type', 'Item', 'Pickup Type', 'scene', 'item']);
  const [start, end] = [...labels.keys()].at(-2).split(':').map(Number);
  const row = {id: 'pickup-choice', raw: 'scene', start, end};
  const binding = {mode: 'js-message', plain: true, placeholders: [], pieces: [{text: 'scene'}]};
  const patched = replace(source, buildEdits(row, binding, ['Сцена'], new Map()));
  assert.match(patched, /options: \["Сцена", 'item'\], values: \['scene', 'item'\], default: 'scene'/u);
  assert.throws(() => buildEdits(row, binding, ['<b>Сцена</b>'], new Map()), /Unexpected markup/u);
});

test('mod editor tooltips preserve command examples, flags and markup', () => {
  const source = `const tooltipArray = [{index: 'hint', text: \`Type ?location xxx;<br>Call raiseTrust here.\`}];
    const tabConfig = { travel: {card: {editor: [{key: 'loc', tooltip: "The 'Wall' index"}]}} };
    element.dataset.tooltip = 'Use true/false.';
    element.dataset.tooltip = customText;`;
  const { entries, preserved } = modEditorTooltips(source);
  assert.equal(entries.length, 3);
  assert.deepEqual(preserved.map(row => row.raw), ['?location xxx;', '<br>', 'raiseTrust', "'Wall'", 'true/false']);
  const [hint] = entries;
  const patched = replace(source, buildEdits(hint.row, hint.binding, ['Введите', 'Вызовите', 'здесь & сейчас.'], new Map()));
  assert.match(patched, /Введите \?location xxx;<br>Вызовите raiseTrust здесь &amp; сейчас\./u);
  assert.match(patched, /element\.dataset\.tooltip = customText/u);
  parseScript(patched);
});

test('mod editor command hints localize display and preserve the accepted keys and option logic', () => {
  const source = String.raw`const tooltipArray = [];
    const tabConfig = {};
    function processLine(command) {
      const suggestionData = { message: 'semicolon' };
      let tooltipText = '';
      if (command === 'finish') tooltipText = "FINISH command creates a button labeled \"Finish\".";
      else if (suggestionData.message.includes('semicolon')) tooltipText = 'Use a finish command.<br>Try passTime() or (sp).';
      suggestionData.tooltip = tooltipText;
      return suggestionData;
    }`;
  const { entries, preserved } = modEditorTooltips(source);
  assert.equal(entries.length, 2);
  assert.deepEqual(preserved.map(row => row.raw), ['FINISH', 'finish', '<br>', 'passTime()', '(sp)']);
  const texts = [['создаёт кнопку «Завершить».'], ['Введите команду', 'без аргументов.', 'Попробуйте', 'или', '.']];
  const edits = entries.flatMap(({ row, binding }, index) => buildEdits(row, binding, texts[index], new Map()));
  const process = runInNewContext(replace(source, edits) + '\nprocessLine');
  assert.deepEqual({ ...process('finish') }, { message: 'semicolon', tooltip: 'FINISH создаёт кнопку «Завершить».' });
  assert.equal(process('other').tooltip, 'Введите команду finish без аргументов.<br>Попробуйте passTime() или (sp).');
});

test('generated HTML separates an adjacent attribute from its label', () => {
  const source = 'box.innerHTML = `<button onclick="choose(1)"style="` + buttonStyle + `">Option</button>`;';
  const syntax = [];
  const [label] = generatedHtmlSpans('screen.js', source, syntax);
  assert.equal(label.text, 'Option');
  assert.ok(syntax.some(span => span.start <= source.indexOf('onclick') &&
    span.end >= source.indexOf('style="') + 'style="'.length));
  assert.ok(syntax.some(span => span.start === source.indexOf('\">Option') && span.end === label.start));
});

test('dual speech keeps speaker, portrait, color and emotion directives and expands its source heart separately', () => {
  const path = 'scripts/characters/fixture.js';
  const prefix = 'dual sp1 player; sp2 mayor; im1 face.webp; altColor2 #fff; shock ';
  const source = 'writeHTML(`\n' + prefix + 'An expression & a pause; then this <3\nplayer <3<3\n`);';
  const raw = 'An expression & a pause; then this <3';
  const item = row(path, source, raw, 'scene-dialogue');
  const scripts = scriptBindings(path, source, new Set([source.indexOf('`')]));
  const binding = classify(item, source, scripts, []);
  assert.deepEqual(binding.pieces, [{ text: raw.slice(0, -2) }, { fixed: '<3' }, { text: '' }]);
  const markers = new Map();
  const patched = replace(source, buildEdits(item, binding, ['اختبار & <b>'], markers));
  assert.equal(patched, 'writeHTML(`\n' + prefix + '__VN10N_1__ <3\nplayer <3<3\n`);');
  assert.equal(sceneHeartSymbol(row(path, source, '<3<3', 'scene-dialogue')), true);
  assert.equal(sceneHeartSymbol({ reason: 'scene-dialogue', raw: '... <3',
    protectedTokens: [{ offset: 4, value: '<3' }] }), false);
  const renderer = 'function replaceCodenames(text) { text = text.replaceAll("<3", "❤"); return text; }';
  const display = runInNewContext(replace(renderer, rendererEdits(renderer, markers)) + '\nreplaceCodenames');
  assert.equal(display('__VN10N_1__ <3'), 'اختبار &amp; &lt;b&gt; ❤');
});

test('reviewed prose still excludes inline scene directives and retains HTML entities outside markers', () => {
  const path = 'scripts/characters/fixture.js';
  const source = 'writeHTML(`\nt A &amp; B; plain narration\nplayer Hello; altColor #fff; world\ndual sp2 player; sp1 mayor; Wrong prefix\n`);';
  const scripts = scriptBindings(path, source, new Set([source.indexOf('`')]));
  const prose = row(path, source, 'A &amp; B; plain narration', 'scene-narration');
  assert.deepEqual(classify(prose, source, scripts, []).pieces, [
    { text: 'A ' }, { fixed: '&amp;' }, { text: ' B; plain narration' },
  ]);
  const directive = row(path, source, 'Hello; altColor #fff; world', 'scene-dialogue');
  const wrongDual = row(path, source, 'Wrong prefix', 'scene-dialogue');
  assert.equal(classify(directive, source, scripts, []), undefined);
  assert.equal(classify(wrongDual, source, scripts, []), undefined);
});

test('reviewed scene fragments retain imported metadata and tutorial command syntax', () => {
  const path = 'scripts/misc/modding.js';
  const metadata = 'Mod name: ${storageArray.modName}';
  const example = 'Like this:<br>sp foxf; emotion sparkle; Wow! And dropdowns can help you write things too!';
  const source = 'writeHTML(`\nt ' + metadata + '\nt ' + example + '\n`);';
  const scripts = scriptBindings(path, source, new Set([source.indexOf('`')]));
  const item = row(path, source, metadata, 'scene-narration', { functionName: 'displayStorageArray' });
  const operand = [{ start: source.indexOf('${'), end: source.indexOf('}') + 1 }];
  const binding = classify(item, source, scripts, operand);
  assert.deepEqual(binding.pieces, [{ text: 'Mod name: ' }, { fixed: '${storageArray.modName}' }, { fixed: '' }]);
  assert.equal(classify({ ...item, context: { functionName: 'other' } }, source, scripts, operand), undefined);
  assert.equal(classify(item, source, scripts, [{ start: item.start, end: item.start + 1 }, ...operand]), undefined);
  const tutorial = row(path, source, example, 'scene-narration', { functionName: 'moddingShortcut' });
  const tutorialBinding = classify(tutorial, source, scripts, []);
  const markers = new Map();
  const edits = [
    ...buildEdits(item, binding, ['Название &'], markers),
    ...buildEdits(tutorial, tutorialBinding, ['مثال', 'النص'], markers),
  ];
  assert.equal(replace(source, edits),
    'writeHTML(`\nt __VN10N_1__ ${storageArray.modName}\nt __VN10N_2__<br>sp foxf; emotion sparkle; __VN10N_3__\n`);');
  assert.equal(markers.get('__VN10N_1__'), 'Название &amp;');
});

test('a literal section heading retains the special scene command and its style', () => {
  const source = 'writeHTML(`\nspecial A chapter<br>Second line\n`);';
  const item = row('scene.js', source, 'A chapter<br>Second line', 'scene-narration',
    { called: 'writeHTML' }, [{ offset: 9, value: '<br>' }]);
  const sourceBindings = scriptBindings('scene.js', source, new Set([source.indexOf('`')]));
  const binding = classify(item, source, sourceBindings, []);
  const markers = new Map();
  const edits = buildEdits(item, binding, ['A heading', 'A subtitle'], markers);
  assert.equal(replace(source, edits), 'writeHTML(`\nspecial __VN10N_1__<br>__VN10N_2__\n`);');
  assert.deepEqual([...markers.values()], ['A heading', 'A subtitle']);
});

test('generated HTML binds complete labels across concatenation and escapes translated attribute values', () => {
  const source = [
    "box.innerHTML = '<img src=\"' + art + '\" alt=\"Old name\">' +",
    "  '<p onclick=\"open(\\'save\\')\">' + iconMarkup() + ' Open &amp; play</p>';",
    "box.insertAdjacentHTML('beforeend', '<b>' + (loaded ? 'Continue' : 'Start') + '</b>');",
    "box.innerHTML = rows || '<p>No rows</p>';",
    'box.innerHTML = `<span>Value: ${item.value || 0}</span>' +
      '${item.a || 0}${item.b || 0}${item.c || 0}${item.d || 0}`;',
    "const exportData = '<p>Private export</p>';",
  ].join('\r\n');
  const spans = generatedHtmlSpans('ui.js', source);
  assert.deepEqual([...new Set(spans.map(span => span.text))], ['Old name', ' Open & play', 'Continue', 'Start', 'No rows', 'Value: ']);
  const label = spans.find(span => span.name === 'alt');
  assert.equal(source.slice(label.start, label.end), 'alt="Old name"');
  const binding = { mode: 'html-attribute', name: label.name, quote: label.quote, pieces: [{ text: label.text }] };
  const target = 'Name " & < > \'';
  const item = { ...label, id: 'fixture', raw: source.slice(label.start, label.end) };
  const result = replace(source, buildEdits(item, binding, [target], new Map()));
  let attributeSuffix;
  full(parseScript(result), node => {
    if (node.type === 'Literal' && typeof node.value === 'string' && node.value.startsWith('" alt="')) {
      attributeSuffix = node.value;
    }
  });
  const image = parseFragment('<img src="original.png' + attributeSuffix).childNodes[0];
  assert.deepEqual(image.attrs, [{ name: 'src', value: 'original.png' }, { name: 'alt', value: target }]);
  assert.ok(result.includes("onclick=\"open(\\'save\\')\""));
});

test('generated HTML leaves mixed syntax and text shared with executable branches unbound', () => {
  const source = [
    "box.innerHTML = '<span ' + 'Property' + '=x>Visible</span>';",
    "box.innerHTML += '<textarea>' + 'Save payload' + '</textarea>';",
    "box.innerHTML += (active ? '<script>' : '<p>') + 'May be code' + (active ? '</script>' : '</p>');",
    "box.innerHTML += '<span>' + 'Greeting ' + name + ' message' + '</span>';",
    'box.innerHTML += "<p>Unclosed";',
  ].join('\n');
  assert.deepEqual(generatedHtmlSpans('ui.js', source).map(span => span.text), ['Visible']);
});

test('generated HTML protects confirmed tag syntax and leaves labels and ambiguous branch text available', () => {
  const source = [
    `root.innerHTML = '<p id="' + target + '" style="color: red" data-caption="Potential display">Title</p>';`,
    `root.innerHTML += '<input type="submit" value="Submit now" title="Start">';`,
    `root.innerHTML += (flag ? '<span class="' : '<span>') + 'Candidate' + (flag ? '">Open</span>' : '</span>');`,
  ].join('\n');
  const syntax = [];
  const labels = generatedHtmlSpans('ui.js', source, syntax);
  const knownSyntax = word => {
    const start = source.indexOf(word);
    return syntax.some(span => span.start <= start && start + word.length <= span.end);
  };
  assert.ok(knownSyntax('<p id="'));
  assert.ok(knownSyntax('style="color: red"'));
  assert.ok(knownSyntax('type="submit"'));
  for (const label of ['Potential display', 'Title', 'Submit now', 'Start', 'Candidate']) assert.equal(knownSyntax(label), false);
  assert.ok(labels.some(span => span.text === 'Title'));
});

test('legacy release text leaves quoted cheat phrases and visible version prefixes byte-exact', () => {
  const source = 'switch (section) { case "changelog": box.innerHTML += writeChangelog("v14"); ' +
    'box.innerHTML += `<p>v2 - Old title</p><p>Use "note taker" to unlock entries.</p>`; break; }';
  const spans = generatedHtmlSpans(cheatGuide, source);
  const release = legacyReleaseHtml(source, spans, [{ code: 'note taker' }]);
  assert.deepEqual(release.controls.map(({ raw }) => raw), ['v2 - ', '"note taker"']);
  assert.equal(release.versionCalls.size, 1);
  const edits = spans.flatMap((span, index) => {
    const pieces = release.partsBySpan.get(`${span.start}:${span.end}`);
    const binding = { mode: 'html-text-fixed', quote: span.quote, pieces };
    return buildEdits({ ...span, id: 'release' }, binding,
      index === 0 ? ['إصدار & قديم'] : ['Use <b>', ' to unlock ${entries}.'], new Map());
  });
  for (const edit of edits) {
    assert(release.controls.every(control => edit.end <= control.start || edit.start >= control.end));
  }
  const result = replace(source, edits);
  assert(result.includes('writeChangelog("v14")'));
  assert(result.includes('<p>v2 - إصدار &amp; قديم</p>'));
  assert(result.includes('<p>Use &lt;b&gt; "note taker" to unlock \\${entries}.</p>'));
  assert.doesNotThrow(() => parseScript(result));
});

test('explicit calendar choices use plain text and keep block keys', () => {
  const source = 'nnn2026Day(7, {}, `\nchoice L1 > blockA | L2 > blockB | L3\n`);';
  const scripts = scriptBindings('days.js', source, new Set([source.indexOf('`')]));
  const context = { called: 'nnn2026Day' };
  const first = row('days.js', source, 'L1', 'calendar-choice', context);
  const second = row('days.js', source, 'L2', 'calendar-choice', context);
  const third = row('days.js', source, 'L3', 'calendar-choice', context);
  const bindings = [first, second].map(item => classify(item, source, scripts, []));
  assert.equal(classify(third, source, scripts, []), undefined);
  const markers = new Map();
  const edits = [first, second].flatMap((item, index) =>
    buildEdits(item, bindings[index], ['<test> & | ;'], markers));
  assert.equal(replace(source, edits), 'nnn2026Day(7, {}, `\nchoice __VN10N_1__ > blockA | __VN10N_2__ > blockB | L3\n`);');
  assert.deepEqual([...markers.values()], ['<test> & | ;', '<test> & | ;']);
});

test('Duelist display overrides keep interpolation counts, dictionary keys and saved names', () => {
  const source = "DL.S = {log: {line: ' {who} drew {n}. '}, decks: {starter: 'Starter'}, textSizes: ['normal']};";
  const bindings = [...duelistUiBindings(source)];
  assert.equal(bindings.length, 1);
  const [{ row: item, binding }] = bindings;
  assert.equal(item.id, 'duelist-ui:log.line');
  assert.throws(() => buildEdits(item, binding, ['{n} {n}'], new Map()), /Changed format placeholders/);
  const result = replace(source, buildEdits(item, binding, ['{n} < {who}'], new Map()));
  const dictionary = parseScript(result).body[0].expression.right;
  assert.equal(dictionary.properties[0].value.properties[0].value.value, ' {n} < {who} ');
  assert.equal(dictionary.properties[1].value.properties[0].value.value, 'Starter');
  assert.equal(dictionary.properties[2].value.elements[0].value, 'normal');
});

test('Duelist help pages retain tuning placeholders and text-size preference keys', () => {
  const source = "DL.S = {help: [{title: 'Basics', lines: ['Start with {life}.', 'Draw {n}.']}], textSizes: ['normal', 'large']};";
  const entries = [...duelistUiBindings(source)];
  assert.deepEqual(entries.map(({ row }) => row.context.key), ['help.0.title', 'help.0.lines.0', 'help.0.lines.1']);
  const { row: line, binding } = entries[1];
  assert.throws(() => buildEdits(line, binding, ['Start'], new Map()), /Changed format placeholders/);
  assert.throws(() => buildEdits(line, binding, ['<b>{life}</b>'], new Map()), /Unexpected markup/);
  assert.deepEqual([...duelistTextSizeSpans(source)].map(span => source.slice(...span.split(':').map(Number))), ['normal', 'large']);
  const patched = replace(source, buildEdits(line, binding, ['{life} حياة'], new Map()));
  assert(patched.includes("textSizes: ['normal', 'large']"));
  assert(patched.includes('"{life} حياة"'));
});

test('Duelist menu bindings select text arguments and leave action and style keys alone', () => {
  const source = "DL.ui.screens.title = {show() {ui.button('New game', root, () => DL.ui.show('hub'), 'big'); " +
    "if (window.confirm('Replace save?')) DL.save.reset(); ui.el('div', 'hint', root, 'Click here');}};";
  const controls = new Set();
  assert.deepEqual(duelistMenuLiterals(duelistTitle, source, controls).map(row => row.text), ['New game', 'Replace save?', 'Click here']);
  assert.deepEqual([...controls].map(span => source.slice(...span.split(':').map(Number))), ['div', 'hint']);
  const dom = "DL.ui = {help() {ui.button('Close', root, close);}, another() {ui.button('Outside', root, close);}};";
  assert.deepEqual(duelistMenuLiterals(duelistDom, dom).map(row => row.text), ['Close']);
  const menu = "var ui = DL.ui; ui.button(tall ? 'Back' : 'Close', root, action, 'small'); DL.ui.toast('Saved');";
  assert.deepEqual(duelistMenuLiterals('duel.js', menu).map(row => row.text), ['Back', 'Close', 'Saved']);
  const ambiguous = menu + ' function test(ui) { ui.el("div", "key", root, "Private"); }';
  assert.deepEqual(duelistMenuLiterals('duel.js', ambiguous).map(row => row.text), ['Saved']);
});

test('phone help localizes touch instructions independently of desktop text', () => {
  const source = "DL.S = {phoneWords: [['Click', 'Tap']], help: [{title: 'Basics', lines: ['Click for {n}.', 'Other.']}]};";
  const { entries, wordSpans } = duelistPhoneHelp(source);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].binding.pieces[0].text, 'Tap for {n}.');
  assert.deepEqual(entries[0].binding.placeholders, ['{n}']);
  assert.equal(wordSpans.size, 2);
  const fixture = `DL.ui = {help: function () {
    const i = 0, page = [], fill = {n: 4}, ui = DL.ui;
    DL.S.help[i].lines.forEach(function (line) {
      ui.el('p', '', page, ui.phoneWords(line.replace(/\\{(\\w+)\\}/g, function (match, key) { return fill[key]; })));
    });
    if (ui.phone()) ui.el('p', '', page, 'Touch notes.');
    return page;
  }};`;
  const edits = duelistPhoneHelpEdits(fixture, [['0:0', 'المس {n}.']]);
  const patched = replace(fixture, edits);
  const DL = { S: { help: [{ lines: ['انقر {n}.', 'Other.'] }] } };
  const ui = runInNewContext(patched + '\nDL.ui', { DL });
  ui.el = (tag, cls, values, text) => values.push(text);
  ui.phoneWords = line => line;
  ui.phone = () => false;
  assert.deepEqual(Array.from(ui.help()), ['انقر 4.', 'Other.']);
  ui.phone = () => true;
  assert.deepEqual(Array.from(ui.help()), ['المس 4.', 'Other.', 'Touch notes.']);
});

test('exact source copies accept original whitespace while changed parts reject control characters', () => {
  const source = { id: 'original-whitespace' };
  const binding = { pieces: [{ text: 'Stock\nText' }] };
  assert.deepEqual(validateTextParts(source, binding, ['Stock\nText']), binding.pieces);
  assert.throws(() => validateTextParts(source, binding, ['Other\nText']), /Invalid translated text parts/);
});
