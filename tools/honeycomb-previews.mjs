import { createHash } from 'node:crypto';
import { parseScript } from './source-syntax.mjs';
import { staticText } from './honeycomb-authored.mjs';
import { definitions } from './honeycomb-grouped.mjs';

const directory = 'scripts/misc/honeycomb';
export const previewSources = [
  [`${directory}/honeycomb-content-abilities.js`, ['abilityArray']],
  [`${directory}/honeycomb-content-enemies.js`, ['enemyArray']],
  [`${directory}/honeycomb-content-map.js`, ['eventArray', 'restOptionArray']],
  [`${directory}/honeycomb-content-tutorial.js`, ['tutorialEventArray', 'enemyArray']],
  [`${directory}/honeycomb-content-lust-events.js`, ['lustEventContentArray']],
  [`${directory}/honeycomb-progression.js`, ['restEnding']],
  [`${directory}/honeycomb-text-tooltips.js`, ['tooltipTextArray']],
  [`${directory}/honeycomb-content-statuses.js`, ['statusArray']],
  [`${directory}/honeycomb-content-characters.js`, ['characterArray', 'mechanicArray', 'relicArray', 'equipmentArray']],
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
const itemTables = new Set(['relicArray', 'equipmentArray']);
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
  const itemKeys = new Set();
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
      return existing;
    }
    const pieces = original.split(rich ? /(\n|<\/?[bi]>|<br\s*\/?>)/g : /(\n)/g)
      .map((part, index) => index % 2 === 0 && part.trim() ? { text: part } : { fixed: part });
    if (!pieces.some(piece => piece.text)) return;
    const record = {
      row: {
        id, path, start: message.spans[0].start, end: message.spans.at(-1).end,
        line: node.loc.start.line, reason: 'honeycomb-preview-message', context,
      },
      binding: { mode: 'honeycomb-preview', kind: scope[0], key, original, pieces,
        placeholders: keyTokens(original), staticSpans: message.spans, ...(rich && { rich }) },
    };
    result.set(id, record);
    return record;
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
    const isEntity = table === 'enemyArray' || table === 'characterArray';
    const entries = isEntity ? definitions(tree, table).values() : entriesOf(tree, table);
    for (const entry of entries) {
      const index = get(entry, 'index')?.value;
      if (typeof index !== 'string') continue;
      if (table === 'abilityArray') {
        add(get(entry, 'name'), ['ability-name', index], { ability: index, form: 'base', field: 'name' });
        add(get(get(entry, 'brokenForm'), 'name'), ['ability-name', index], { ability: index, form: 'broken', field: 'name' });
        add(get(entry, 'text'), ['ability', index], { ability: index, form: 'base' });
        add(get(get(entry, 'brokenForm'), 'text'), ['ability', index], { ability: index, form: 'broken' });
      } else if (isEntity) {
        const kind = table === 'enemyArray' ? 'enemy' : 'character';
        add(get(entry, 'name'), ['entity-name', kind, index], { kind, key: index, field: 'name' });
      } else if (table === 'restOptionArray') {
        for (const field of choiceFields) add(get(entry, field), ['rest', index, field], { restOption: index, field });
        addRestResult(entry, index);
      } else if (table === 'tooltipTextArray') {
        add(get(entry, 'text'), ['tooltip', index], { key: index });
      } else if (descriptionKinds.has(table)) {
        const kind = descriptionKinds.get(table);
        add(get(entry, 'description'), [kind, index], { kind, key: index, field: 'description' });
        if (table === 'statusArray') add(get(entry, 'holderWord'), ['holder-word', index],
          { kind: 'holder-word', key: index, field: 'holderWord' });
      } else if (itemTables.has(table)) {
        if (itemKeys.has(index)) throw new Error(`Duplicate Honeycomb item index: ${index}`);
        itemKeys.add(index);
        const itemField = field => add(get(entry, field), ['item', index, field], { item: index, table, field });
        itemField('name');
        const description = itemField('description');
        const drawback = staticText(get(entry, 'drawback'));
        if (description && drawback?.value.trim() && description.binding.original.includes(drawback.value)) {
          // The reward renderer shows the separate field only if the original description omits it.
          description.row.context.includesDrawback = true;
          description.binding.staticSpans.push(...drawback.spans);
        } else {
          itemField('drawback');
        }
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

export function itemChoiceText(entry, item, lookup) {
  if (item == null || item.iconPath !== entry.iconPath || item.description !== entry.description ||
      typeof item.name !== 'string' || typeof entry.name !== 'string' || !entry.name.startsWith(item.name)) return entry;
  const priceSuffix = entry.name.slice(item.name.length);
  if (priceSuffix !== '' && !/^ -- [0-9]+$/.test(priceSuffix)) return entry;
  return {
    name: lookup(['item', item.index, 'name'], item.name) + priceSuffix,
    description: lookup(['item', item.index, 'description'], item.description),
  };
}

const runtimeFiles = {
  ability: `${directory}/honeycomb-abilities.js`,
  map: `${directory}/honeycomb-overlays-map.js`,
  tooltip: `${directory}/honeycomb-tooltip.js`,
  entities: `${directory}/honeycomb-entities.js`,
  status: `${directory}/honeycomb-content-statuses.js`,
  choices: `${directory}/honeycomb-choices.js`,
  ui: `${directory}/honeycomb-ui.js`,
  reward: `${directory}/honeycomb-overlays-combat.js`,
  party: `${directory}/honeycomb-overlays-partymenu.js`,
  team: `${directory}/honeycomb-scene-teambuilding.js`,
  review: `${directory}/honeycomb-scene-title.js`,
  combat: `${directory}/honeycomb-scene-combat.js`,
};

export function entityNameRendererEdits(wrap) {
  const path = file => `${directory}/honeycomb-${file}.js`;
  const canonical = 'honeycomb.entityName = function (entity) {';
  wrap(path('content-enemies'), canonical, canonical, `honeycomb.vnrHcDefinitionName = function (kind, index, original) {
  return honeycomb.vnrHcPreviewText(["entity-name", kind, index], original);
};
honeycomb.vnrHcEntityName = function (entity) {
  const found = honeycomb.entityDefinition(entity);
  return found == null ? "" : honeycomb.vnrHcDefinitionName(found.kind, found.definition.index, found.definition.name);
};

`, 1, '');
  for (const [file, anchor] of [
    ['tooltip', 'var name = honeycomb.entityName(entity);'],
    ['scene-combat-upright', 'var name = honeycomb.entityName(entity);'],
  ]) wrap(path(file), anchor, 'honeycomb.entityName(entity)', 'honeycomb.vnrHcEntityName(entity) ?? ', 1, '');

  for (const [file, anchor, definition, kind = '"character"', expected = 1] of [
    ['scene-combat', 'className: "hcFighterArt",\n\t\talt: definition.name', 'definition', 'found.kind'],
    ['scene-combat', `hcFighterFeetName">' + honeycomb.escapeText(definition.name)`, 'definition', 'found.kind'],
    ['ui', 'definition.name + (definition.className == null', 'definition', 'found.kind'],
    ['ui', 'honeycomb.escapeText(character.name)', 'character'],
    ['ui', `"item.wornBy", { name: character.name }`, 'character'],
    ['ui', `hcPartyWindowName">' + honeycomb.escapeText(definition.name)`, 'definition'],
    ['ui', `hcDetailName">' + honeycomb.escapeText(definition.name)`, 'definition'],
    ['ui', `honeycomb.escapeAttribute(definition.name + " -- "`, 'definition'],
    ['ui', '{ alt: definition.name }', 'definition', '"character"', 2],
    ['ui', 'className: "hcPartyMenuFaceArt", alt: definition == null ? "" : definition.name', 'definition'],
    ['ui', 'className: "hcShareFace", alt: definition.name', 'definition'],
    ['ui', 'className: "hcXpFace", alt: definition.name', 'definition'],
    ['scene-teambuilding', `hcRosterName">' + honeycomb.escapeText(definition.name)`, 'definition'],
    ['scene-teambuilding', `hcDetailName">' + honeycomb.escapeText(definition.name)`, 'definition'],
    ['scene-teambuilding', 'title="Drag onto the party strip to place \' + honeycomb.escapeAttribute(definition.name)', 'definition'],
    ['scene-teambuilding', 'className: "hcTeamPortraitArt", alt: definition.name', 'definition'],
    ['scene-teambuilding', 'className: "hcWearerFaceArt", alt: definition.name', 'definition'],
    ['scene-teambuilding', '{ name: definition.name }', 'definition'],
    ['overlays-partymenu', 'className: "hcPartyCardImage", alt: definition.name', 'definition'],
    ['overlays-partymenu', `hcPartyCardName">' + honeycomb.escapeText(definition.name)`, 'definition'],
    ['overlays-combat', 'className: "hcPartyCardImage", alt: definition.name', 'definition', 'found.kind'],
    ['overlays-combat', `hcPartyCardName">' + honeycomb.escapeText(definition.name)`, 'definition', 'found.kind'],
    ['overlays-combat', `hcDetailName">' + honeycomb.escapeText(definition.name)`, 'definition', 'found.kind'],
    ['overlays-combat', `"An ally") : found.definition.name`, 'found.definition', 'found.kind'],
    ['overlays-broken', `honeycomb.escapeText(character == null ? "" : character.name)`, 'character'],
    ['overlays-map', `honeycomb.escapeText(character == null ? entry.characterIndex : character.name)`, 'character'],
    ['overlays-map', `hcShopOutfitWho">' + honeycomb.escapeText(character.name)`, 'character'],
    ['map', 'return enemy == null ? enemyIndex : enemy.name;', 'enemy', '"enemy"'],
    ['map', 'bossTitle = boss.name;', 'boss', '"enemy"'],
    ['scene-title', 'className: "hcTitleFigureArt", alt: definition.name', 'definition'],
    ['scene-title', '{ alt: enemy.name }', 'enemy', '"enemy"'],
    ['scene-title', `honeycomb.escapeText(enemy.name) + "</h3>"`, 'enemy', '"enemy"'],
    ['scene-title', `hcReviewPlateName">' + honeycomb.escapeText(shown.name)`, 'shown', '"enemy"'],
    ['scene-title', `"review.heirloomOf", { name: heirloomOwner.name }`, 'heirloomOwner'],
    ['tooltip', `character == null ? "" : character.name)`, 'character'],
    ['tooltip', `"card.owner", { name: definition.name }`, 'definition'],
    ['gallery', 'className: "hcGalleryTileArtImage", alt: character.name', 'character', '"character"', 2],
    ['gallery', `hcGalleryTileName">' + honeycomb.escapeText(character.name)`, 'character'],
    ['gallery', `honeycomb.escapeText(character.name + ": " + (outfit`, 'character'],
    ['gallery', `hcRosterName">' + honeycomb.escapeText(definition.name)`, 'definition'],
    ['gallery', `honeycomb.escapeAttribute(definition.name + "'s scenes")`, 'definition'],
    ['gallery', 'name: rosterArray[ownerPosition].name, order: ownerPosition', 'rosterArray[ownerPosition]'],
    ['gallery', 'groupName: rosterArray[position].name, groupOrder:', 'rosterArray[position]'],
  ]) wrap(path(file), anchor, `${definition}.name`, `honeycomb.vnrHcDefinitionName(${kind}, ${definition}.index, `, expected);
  wrap(path('gallery'), 'honeycomb.escapeText(page.name)', 'page.name',
    'honeycomb.vnrHcDefinitionName("character", page.characterIndex, ', 2);
  const effects = path('effects');
  const resolver = 'honeycomb.enemyNameFor = function (enemyIndex) {';
  wrap(effects, resolver, resolver, `function vnrHcEntityOperand(original, kind, index) {
  if (vnrHcFrames) {
    const localized = honeycomb.vnrHcDefinitionName(kind, index, original);
    if (localized !== original) vnrHcFrames.push({ english: original, localized });
  }
  return original;
}

`, 1, '');
  for (const [anchor, definition, kind] of [
    ['return definition == null ? enemyIndex : definition.name;', 'definition', '"enemy"'],
    ['return into == null ? "" : "Promote it into " + into.name', 'into', '"enemy"'],
    ['return into == null ? "" : "Every Broken piece stands up as a " + into.name', 'into', '"enemy"'],
    ['var name = definition == null ? String(entry.enemy != null ? entry.enemy : entry.character) : definition.name', 'definition',
      'entry.enemy != null ? "enemy" : "character"'],
    ['"Summon " + (definition == null ? entry.character : definition.name)', 'definition', '"character"'],
    ['return character == null ? "that party member" : character.name;', 'character', '"character"'],
    ['var against = enemy == null ? "" : " against " + enemy.name;', 'enemy', '"enemy"'],
    ['return enemy == null ? enemyIndex : enemy.name;', 'enemy', '"enemy"'],
    ['(character == null ? entry.character : character.name) + " joins the party."', 'character', '"character"'],
  ]) wrap(effects, anchor, `${definition}.name`, 'vnrHcEntityOperand(', 1, `, ${kind}, ${definition}.index)`);
}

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
      if (suffix) edits.push({ start: end, end, value: suffix });
    }
    output.set(path, edits);
  }
  if (kinds.has('ability')) wrap(runtimeFiles.ability, 'return definition.text;', 'definition.text',
    'honeycomb.vnrHcPreviewText(["ability", definition.index], ');
  if (kinds.has('ability-name')) {
    for (const [path, anchor, object] of [
      [runtimeFiles.tooltip, 'honeycomb.tooltip.heading(definition.name, honeycomb.tuning.ui.tooltipColor.item, chargeText)', 'definition'],
      [runtimeFiles.team, "honeycomb.escapeText(ability.name)", 'ability'],
      [runtimeFiles.reward, 'say.strong(ability == null ? line.ability : ability.name)', 'ability'],
      [runtimeFiles.reward, 'say.strong(ability.name)', 'ability'],
      [runtimeFiles.combat, 'honeycomb.escapeText(ability.definition.name)', 'ability.definition'],
    ]) wrap(path, anchor, `${object}.name`, `honeycomb.vnrHcPreviewText(["ability-name", ${object}.index], `);
  }
  if (kinds.has('entity-name')) entityNameRendererEdits(wrap);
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
  if (kinds.has('item')) addItemEdits(wrap);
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

function addItemEdits(wrap) {
  const { tooltip, ui, reward, map, party, team, review, combat, choices } = runtimeFiles;
  function item(path, anchor, field, expected = 1) {
    const split = field.lastIndexOf('.');
    const object = field.slice(0, split);
    const property = field.slice(split + 1);
    wrap(path, anchor, field, `honeycomb.vnrHcPreviewText(["item", ${object}.index, "${property}"], `, expected);
  }
  function escaped(path, field, expected = 1) {
    item(path, `honeycomb.escapeText(${field})`, field, expected);
  }
  item(tooltip, 'honeycomb.tooltip.heading(definition.name, rarity == null ?', 'definition.name', 2);
  item(tooltip, `'<div class="hcTooltipBody">' + honeycomb.escapeText(definition.description) + "</div>" +`, 'definition.description');
  item(tooltip, `markup += '<div class="hcTooltipBody">' + honeycomb.escapeText(definition.description) + "</div>";`, 'definition.description');
  for (const object of ['relic', 'equipment', 'piece']) {
    escaped(ui, `${object}.name`, object === 'piece' ? 2 : 1);
    escaped(ui, `${object}.description`);
  }
  wrap(ui, 'honeycomb.escapeText(piece.description == null ? "" : piece.description)',
    'piece.description == null ? "" : piece.description', 'honeycomb.vnrHcPreviewText(["item", piece.index, "description"], ');
  item(reward, 'label: item.name, detail:', 'item.name');
  item(reward, 'detail: item.description', 'item.description');
  item(reward, 'honeycomb.tooltip.text("victory.relicRow", { name: single.name })', 'single.name');
  item(reward, `'<div class="hcRewardValue hcGold">' + honeycomb.escapeText(definition.name)`, 'definition.name');
  item(reward, `'<div class="hcTiny hcMuted">' + honeycomb.escapeText(definition.description)`, 'definition.description');
  escaped(reward, 'definition.drawback');
  item(reward, 'say.strong(relic == null ? line.relic : relic.name)', 'relic.name');
  item(map, 'honeycomb.escapeText(relic == null ? "Nothing left to find" : relic.name)', 'relic.name');
  item(map, 'honeycomb.escapeText(note == null ? relic.description : note)', 'relic.description');
  item(map, `'<div class="hcGrow"><div>' + honeycomb.escapeText(definition.name)`, 'definition.name');
  item(map, `'<div class="hcTiny hcMuted">' + honeycomb.escapeText(definition.description)`, 'definition.description');
  for (const field of ['relic.name', 'piece.name', 'worn.definition.name']) escaped(party, field);
  escaped(team, 'equipment.name');
  item(team, 'honeycomb.escapeText(unlocked ? equipment.name : "???")', 'equipment.name');
  item(team, 'active ? equipment.description : honeycomb.tooltip.text', 'equipment.description');
  item(team, 'honeycomb.tooltip.text("equipment.overCapacity") : equipment.description))', 'equipment.description');
  item(review, 'honeycomb.escapeText(known ? definition.name : "???")', 'definition.name');
  item(review, `'<div class="hcReviewPlateName">' + honeycomb.escapeText(definition.name)`, 'definition.name');
  item(review, `'<div class="hcReviewPlateText">' + honeycomb.escapeText(definition.description)`, 'definition.description', 2);
  item(combat, 'relic == null ? entry.relic : relic.name) + " acquired."', 'relic.name');

  // These choices copy item text into a request. Match the stock fields and retain the quoted price.
  const option = `markup += '<div class="hcChoiceOption">';`;
  wrap(choices, option, option,
    `const displayItem = (${itemChoiceText.toString()})(entry, honeycomb.itemDefinition(entry.index), honeycomb.vnrHcPreviewText);\n\t\t`, 1, '');
  wrap(choices, 'honeycomb.escapeText(entry.name)', 'entry.name', 'displayItem.name ?? ', 1, '');
  wrap(choices, 'honeycomb.escapeText(entry.description)', 'entry.description', 'displayItem.description ?? ', 1, '');
}
