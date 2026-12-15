import { createHash } from 'node:crypto';
import { parseScript } from './source-syntax.mjs';
import { staticText } from './honeycomb-authored.mjs';

const directory = 'scripts/misc/honeycomb';
export const previewSources = [
  [`${directory}/honeycomb-content-abilities.js`, ['abilityArray']],
  [`${directory}/honeycomb-content-map.js`, ['eventArray', 'restOptionArray']],
  [`${directory}/honeycomb-content-tutorial.js`, ['tutorialEventArray']],
  [`${directory}/honeycomb-content-lust-events.js`, ['lustEventContentArray']],
  [`${directory}/honeycomb-progression.js`, ['restEnding']],
  [`${directory}/honeycomb-text-tooltips.js`, ['tooltipTextArray']],
  [`${directory}/honeycomb-content-statuses.js`, ['statusArray']],
  [`${directory}/honeycomb-content-characters.js`, ['mechanicArray']],
  [`${directory}/honeycomb-content-cards.js`, ['keywordArray']],
];

const keyOf = property => property.type === 'Property' && !property.computed && property.kind === 'init'
  ? property.key.name ?? property.key.value : undefined;
const get = (object, key) => object?.type === 'ObjectExpression'
  ? object.properties.findLast(property => keyOf(property) === key)?.value : undefined;
const elements = node => node?.type === 'ArrayExpression' ? node.elements : [];
const keyTokens = text => (text.match(/\{\w+\}/g) ?? []).sort();
const hasMarkup = text => /[{}⟨⟩]|<\/?[a-z]/iu.test(text.replace(/\{\w+\}/g, ''));
const richTags = /<\/?[bi]>|<br\s*\/?>/g;
const choiceFields = ['text', 'previewText', 'unmetText'];
const descriptionKinds = new Map([
  ['statusArray', 'status-description'],
  ['mechanicArray', 'mechanic-description'],
  ['keywordArray', 'keyword-description'],
]);

function entriesOf(tree, field) {
  const arrays = tree.body.map(statement => statement.expression).filter(expression =>
    expression?.type === 'AssignmentExpression' && expression.operator === '=' &&
    expression.left?.type === 'MemberExpression' && !expression.left.computed &&
    expression.left.object.name === 'honeycomb' && expression.left.property.name === field,
  );
  if (arrays.length !== 1 || arrays[0].right.type !== 'ArrayExpression') {
    throw new Error(`Unexpected Honeycomb preview table: ${field}`);
  }
  return arrays[0].right.elements;
}

function restEnding(tree) {
  const assignment = tree.body.map(statement => statement.expression).find(expression =>
    expression?.type === 'AssignmentExpression' && expression.left?.object?.object?.name === 'honeycomb' &&
    expression.left.object.property?.name === 'rest' && expression.left.property?.name === 'choiceArray');
  const entries = assignment?.right?.body?.body?.map(statement => statement.expression?.arguments?.[0]) ?? [];
  const ending = entries.filter(entry => get(entry, 'endsRest')?.value === true);
  if (ending.length !== 1) throw new Error('Unexpected Honeycomb campfire exit choice');
  return ending[0];
}

export function previewBindings(path, source, tables) {
  const tree = parseScript(source);
  const result = new Map();
  function add(node, scope, context, rich = false) {
    const message = staticText(node);
    if (!message || !message.value.trim() || hasMarkup(rich ? message.value.replace(richTags, '') : message.value)) return;
    const original = message.value;
    const key = JSON.stringify([...scope, original]);
    const id = `honeycomb-preview:${createHash('sha256').update(key).digest('hex').slice(0, 24)}`;
    const existing = result.get(id);
    if (existing) {
      if (existing.binding.key !== key) throw new Error(`Duplicate Honeycomb preview ID: ${id}`);
      existing.binding.staticSpans.push(...message.spans);
      return;
    }
    const pieces = original.split(rich ? /(\n|<\/?[bi]>|<br\s*\/?>)/g : /(\n)/g)
      .map((part, index) => index % 2 === 0 && part.trim() ? { text: part } : { fixed: part });
    if (!pieces.some(piece => piece.text)) return;
    result.set(id, {
      row: {
        id, path, start: message.spans[0].start, end: message.spans.at(-1).end,
        line: node.loc.start.line, reason: 'honeycomb-preview-message', context,
      },
      binding: { mode: 'honeycomb-preview', kind: scope[0], key, original, pieces,
        placeholders: keyTokens(original), staticSpans: message.spans, ...(rich && { rich }) },
    });
  }
  function addLines(parent, field, scope, context) {
    for (const [offset, line] of elements(get(parent, field)).entries()) {
      if (get(line, 'divider')?.value === true) continue;
      add(get(line, 'speaker'), [...scope, offset, 'speaker'], { ...context, line: offset, field: 'speaker' });
      add(get(line, 'text'), [...scope, offset, 'text'], { ...context, line: offset, field: 'text' }, true);
    }
  }
  function addRestResult(option, restOption) {
    add(get(option, 'resultText'), ['rest-result'], { restOption, field: 'resultText' }, true);
  }
  function addChoices(parent, event, page) {
    for (const [offset, choice] of elements(get(parent, 'choiceArray')).entries()) {
      const index = get(choice, 'index')?.value;
      const selector = typeof index === 'string' ? index : offset;
      for (const field of choiceFields) add(get(choice, field), ['choice', event, page, selector, field],
        { event, page, choice: selector, field });
      add(get(choice, 'resultText'), ['result', event], { event, page, choice: selector, field: 'resultText' }, true);
      addLines(choice, 'resultLineArray', ['result-line', event, page, selector],
        { event, page, choice: selector, phase: 'result' });
    }
  }
  function addEvent(event, index) {
    add(get(event, 'name'), ['event', index, null, 'name'], { event: index, field: 'name' });
    add(get(event, 'text'), ['event', index, null, 'text'], { event: index, field: 'text' }, true);
    addLines(event, 'lineArray', ['dialogue', index, null], { event: index, page: null, phase: 'dialogue' });
    addChoices(event, index, null);
    for (const page of elements(get(event, 'pageArray'))) {
      const pageIndex = get(page, 'index')?.value;
      if (typeof pageIndex !== 'string') continue;
      add(get(page, 'text'), ['event', index, pageIndex, 'text'], { event: index, page: pageIndex, field: 'text' }, true);
      addLines(page, 'lineArray', ['dialogue', index, pageIndex], { event: index, page: pageIndex, phase: 'dialogue' });
      addChoices(page, index, pageIndex);
    }
  }
  for (const table of tables) {
    if (table === 'restEnding') {
      const ending = restEnding(tree);
      for (const field of choiceFields) add(get(ending, field), ['rest-exit', field], { restOption: 'exit', field });
      addRestResult(ending, 'exit');
      continue;
    }
    for (const entry of entriesOf(tree, table)) {
      const index = get(entry, 'index')?.value;
      if (typeof index !== 'string') continue;
      if (table === 'abilityArray') {
        add(get(entry, 'text'), ['ability', index], { ability: index, form: 'base' });
        add(get(get(entry, 'brokenForm'), 'text'), ['ability', index], { ability: index, form: 'broken' });
      } else if (table === 'restOptionArray') {
        for (const field of choiceFields) add(get(entry, field), ['rest', index, field], { restOption: index, field });
        addRestResult(entry, index);
      } else if (table === 'tooltipTextArray') {
        add(get(entry, 'text'), ['tooltip', index], { key: index });
      } else if (descriptionKinds.has(table)) {
        const kind = descriptionKinds.get(table);
        add(get(entry, 'description'), [kind, index], { kind, key: index, field: 'description' });
      } else {
        addEvent(entry, index);
        for (const variant of elements(get(entry, 'brokenVariantArray'))) addEvent(variant, index);
      }
    }
  }
  return [...result.values()];
}

export function previewReplacement(row, binding, translated) {
  let index = 0;
  const text = binding.pieces.map(piece => piece.fixed ?? translated[index++]).join('');
  const tagsMatch = !binding.rich ||
    JSON.stringify(text.match(richTags)) === JSON.stringify(binding.original.match(richTags));
  if (JSON.stringify(keyTokens(text)) !== JSON.stringify(binding.placeholders) || !tagsMatch ||
      hasMarkup(binding.rich ? text.replace(richTags, '') : text)) {
    throw new Error(`Changed Honeycomb preview placeholders or injected markup: ${row.id}`);
  }
  return text === binding.original ? undefined : [binding.key, text];
}

const runtimeFiles = {
  ability: `${directory}/honeycomb-abilities.js`,
  map: `${directory}/honeycomb-overlays-map.js`,
  tooltip: `${directory}/honeycomb-tooltip.js`,
  entities: `${directory}/honeycomb-entities.js`,
  status: `${directory}/honeycomb-content-statuses.js`,
  choices: `${directory}/honeycomb-choices.js`,
};

export function previewRendererEdits(readSource, kinds, generated) {
  const output = new Map();
  function wrap(path, anchor, expression, prefix, expected = 1, suffix = ')') {
    const source = readSource(path);
    const offset = anchor.indexOf(expression);
    if (offset < 0 || anchor.lastIndexOf(expression) !== offset) throw new Error(`Ambiguous preview expression: ${anchor}`);
    const hits = [];
    let at = source.indexOf(anchor);
    while (at >= 0) {
      hits.push(at + offset);
      at = source.indexOf(anchor, at + anchor.length);
    }
    if (hits.length !== expected) throw new Error(`Unexpected Honeycomb preview call in ${path}: ${anchor}`);
    const edits = output.get(path) ?? [];
    for (const start of hits) {
      const end = start + expression.length;
      if (prefix) edits.push({ start, end: start, value: prefix });
      edits.push({ start: end, end, value: suffix });
    }
    output.set(path, edits);
  }
  if (kinds.has('ability')) wrap(runtimeFiles.ability, 'return definition.text;', 'definition.text',
    'honeycomb.vnrHcPreviewText(["ability", definition.index], ');
  function speech(value, prefix, expected = 1) {
    wrap(runtimeFiles.map, `honeycomb.eventOverlay.say(${value})`, value, prefix, expected);
  }
  if (kinds.has('event')) {
    const title = 'honeycomb.vnrHcPreviewText(["event", event.index, null, "name"], ';
    speech('event.name', title);
    wrap(runtimeFiles.map, '{ alt: event.name }', 'event.name', title, 2);
    speech('page.text', 'honeycomb.vnrHcPreviewText(["event", event.index, honeycomb.eventOverlay.pageIndex, "text"], ');
  }
  if (kinds.has('choice') || kinds.has('rest') || kinds.has('rest-exit')) {
    const choice = field => `honeycomb.vnrHcChoiceText(event.index, honeycomb.eventOverlay.pageIndex, choice, choiceIndex, "${field}", `;
    speech('choice.text', choice('text'));
    speech('choice.previewText', choice('previewText'), 2);
    speech('honeycomb.eventOverlay.previewText(choice)', choice('previewText'));
    speech('choice.unmetText', choice('unmetText'));
  }
  if (kinds.has('result') || kinds.has('rest-result')) {
    const result = 'honeycomb.vnrHcPreviewText(event.isRest == true ? ["rest-result"] : ["result", event.index], ';
    speech('honeycomb.eventOverlay.leadText', result);
    wrap(runtimeFiles.map, 'var saidResult = honeycomb.eventOverlay.say(resultText);', 'resultText', result);
  }
  if (kinds.has('dialogue') || kinds.has('result-line')) {
    const map = runtimeFiles.map;
    wrap(map, 'honeycomb.eventOverlay.renderDialogue = function (event) {', '(event', '', 1, ', scope');
    wrap(map, 'honeycomb.eventOverlay.renderDialogue(page)', '(page', '', 1,
      ', ["dialogue", event.index, page === event ? null : page.index]');
    wrap(map, 'honeycomb.eventOverlay.renderDialogue({ lineArray: resultChoice.resultLineArray })',
      '{ lineArray: resultChoice.resultLineArray }', '', 1,
      ', ["result-line", event.index, honeycomb.eventOverlay.resultChoicePosition.page, ' +
        'typeof resultChoice.index === "string" ? resultChoice.index : honeycomb.eventOverlay.resultChoicePosition.choice]');
    speech('line.text', 'honeycomb.vnrHcPreviewText([...scope, lineIndex, "text"], ', 2);
    wrap(map, 'honeycomb.escapeText(honeycomb.eventOverlay.say(line.speaker))', 'line.speaker',
      'honeycomb.vnrHcPreviewText([...scope, lineIndex, "speaker"], ');
  }
  if (kinds.has('tooltip')) {
    const tooltip = runtimeFiles.tooltip;
    wrap(tooltip, 'honeycomb.tooltip.text = function (index, values) {', 'values', '', 1, ', canonical');
    wrap(tooltip, 'return String(template).replace(', 'template',
      'canonical === true ? template : honeycomb.vnrHcPreviewText(["tooltip", index], ');
    // The forced outcome stores this English message in combat state. Its overlay formats it separately.
    wrap(runtimeFiles.entities, 'honeycomb.tooltip.text("relic.ruined")', '"relic.ruined"', '', 1, ', undefined, true');
  }
  for (const [kind, path] of [['status-description', runtimeFiles.status], ['mechanic-description', runtimeFiles.entities]]) {
    if (kinds.has(kind)) wrap(path, 'return String(definition.description).replace(', 'definition.description',
      `honeycomb.vnrHcPreviewText(["${kind}", definition.index], `);
  }
  if (kinds.has('keyword-description')) {
    const keyword = 'honeycomb.vnrHcPreviewText(["keyword-description", keyword.index], ';
    wrap(runtimeFiles.tooltip, 'honeycomb.escapeText(keyword.description)', 'keyword.description', keyword);
    wrap(runtimeFiles.tooltip, 'honeycomb.escapeText(keyword.description == null ? "" : keyword.description)',
      'keyword.description == null ? "" : keyword.description', keyword);
  }
  if (generated) {
    const prefix = 'honeycomb.vnrHcReadPreview(() => ';
    const ability = 'honeycomb.describeEffectArray(definition.effectArray, { targetMode: definition.targetMode })';
    wrap(runtimeFiles.ability, ability, ability, prefix);
    speech('honeycomb.describeEffectArray(effectArray == null ? [] : effectArray)', prefix);
    speech('honeycomb.describeEffectArray([entry])', prefix);
    const preview = 'honeycomb.describeEffectArray(choice.effectArray)';
    wrap(runtimeFiles.map, `return ${preview};`, preview, prefix);
    wrap(runtimeFiles.choices, 'honeycomb.escapeText(honeycomb.describeEffectArray(entry.effectArray))',
      'honeycomb.describeEffectArray(entry.effectArray)', prefix);
  }
  return output;
}
