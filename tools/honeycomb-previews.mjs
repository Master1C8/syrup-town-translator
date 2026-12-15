import { createHash } from 'node:crypto';
import { full } from 'acorn-walk';
import { parseScript } from './source-syntax.mjs';
import { staticText } from './honeycomb-authored.mjs';
import { definitions } from './honeycomb-grouped.mjs';
import { definitionLabelEdits, definitionLabelTables } from './honeycomb-definition-labels.mjs';

const directory = 'scripts/misc/honeycomb';
const optionResult = '"Choose " + (countWord == null ? entry.pickCount : countWord) + ": " + pieceArray.join(", or ") + "."';
const optionFormat = 'Choose {count}: {options}.';
const summonLimit = 'honeycomb.tuning.chessmaster.regularSlotCount';
const collectionFormat = '{group} {rarity}';
export const previewSources = [
  [`${directory}/honeycomb-content-abilities.js`, ['abilityArray']],
  [`${directory}/honeycomb-content-enemies.js`, ['enemyArray', 'encounterArray']],
  [`${directory}/honeycomb-content-map.js`, ['eventArray', 'restOptionArray']],
  [`${directory}/honeycomb-content-tutorial.js`, ['tutorialEventArray', 'enemyArray', 'encounterArray']],
  [`${directory}/honeycomb-content-lust-events.js`, ['lustEventContentArray', 'encounterArray']],
  [`${directory}/honeycomb-progression.js`, ['restEnding', 'collectionFormat']],
  [`${directory}/honeycomb-text-tooltips.js`, ['tooltipTextArray']],
  [`${directory}/honeycomb-content-statuses.js`, ['statusArray']],
  [`${directory}/honeycomb-content-characters.js`, ['characterArray', 'mechanicArray', 'relicArray', 'equipmentArray', 'relicRarityArray', 'effectOptions']],
  [`${directory}/honeycomb-content-cards.js`, ['keywordArray', 'cardTypeArray', 'cardTagArray', 'effectOptions']],
  [`${directory}/honeycomb-state.js`, ['resourceArray']],
  [`${directory}/honeycomb-tuning.js`, ['displayTuning']],
  [`${directory}/honeycomb-choices.js`, ['effectOptionFormat']],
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

function matchingNode(tree, predicate, label) {
  const matches = [];
  full(tree, node => { if (predicate(node)) matches.push(node); });
  if (matches.length !== 1) throw new Error(`Unexpected Honeycomb ${label}`);
  return matches[0];
}

function summonDescription(source, tree = parseScript(source)) {
  const summon = entriesOf(tree, 'keywordArray').find(entry => get(entry, 'index')?.value === 'summonPiece');
  const description = get(summon, 'description');
  function read(node) {
    const text = staticText(node);
    if (text) return text;
    if (source.slice(node.start, node.end) === summonLimit) return { value: '{count}', spans: [] };
    if (node.type !== 'BinaryExpression' || node.operator !== '+') throw new Error('Unexpected Summon description operand');
    const left = read(node.left);
    const right = read(node.right);
    return { value: left.value + right.value, spans: [...left.spans, ...right.spans] };
  }
  const message = read(description);
  if (message.value.split('{count}').length !== 2) throw new Error('Unexpected Summon description limit');
  return { description, message };
}

function outfitLines(text) {
  return text.split(/\.\s+(?=[A-Z0-9+\-])/).map(line => line.trim()).filter(Boolean)
    .map(line => /[.!?]$/.test(line) ? line : line + '.');
}

export function outfitTermDefinitions(readSource) {
  const table = (file, field) => definitions(parseScript(readSource(`${directory}/honeycomb-content-${file}.js`)), field);
  const abilities = new Map();
  for (const [key, entry] of table('abilities', 'abilityArray')) {
    const owner = get(entry, 'characterIndex')?.value;
    const name = staticText(get(entry, 'name'))?.value;
    if (!owner || !name) continue;
    const list = abilities.get(owner) ?? [];
    list.push({ key, name, kind: 'ability' });
    abilities.set(owner, list);
  }
  const cards = new Map([...table('cards', 'cardArray')].map(([key, entry]) => [key, staticText(get(entry, 'name'))?.value]));
  return { abilities, cards };
}

function outfitDescription(node, owner, additions, terms) {
  const parts = node?.type === 'ArrayExpression' ? node.elements.map(staticText) : [staticText(node)];
  if (!parts.length || parts.some(part => !part)) return;
  const lines = node.type === 'ArrayExpression' ? parts.map(part => part.value) : outfitLines(parts[0].value);
  const known = new Map();
  for (const term of [...(terms.abilities.get(owner) ?? []), ...additions.map(key => ({ key, name: terms.cards.get(key), kind: 'card' }))]) {
    if (term.name && !known.has(term.name)) known.set(term.name, term);
  }
  const names = [...known.keys()].sort((left, right) => right.length - left.length);
  const pattern = names.length && new RegExp('\\b(' + names.map(name => name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')\\b', 'g');
  const links = [];
  const value = lines.map(line => pattern ? line.replace(pattern, match => {
    links.push(known.get(match));
    return `{term${links.length}}`;
  }) : line).join('\n');
  return { english: lines.join('\n'), links, value, spans: parts.flatMap(part => part.spans) };
}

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

export function previewBindings(path, source, tables, outfitTerms) {
  const tree = parseScript(source);
  const result = new Map();
  const itemKeys = new Set();
  function add(node, scope, context, rich = false, message = staticText(node)) {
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
    if (table === 'displayTuning') {
      const labels = matchingNode(tree, node => keyOf(node) === 'cardCollectionLabels', 'collection labels').value;
      for (const field of ['starter', 'broken', 'other', 'neutral']) {
        add(get(labels, field), ['collection-label', field], { table: 'cardCollectionLabels', field });
      }
      const rarities = get(labels, 'rarityArray');
      for (const field of ['starter', 'common', 'uncommon', 'rare', 'special']) {
        add(get(rarities, field), ['collection-rarity', field], { table: 'cardCollectionLabels.rarityArray', field });
      }
      const ranks = matchingNode(tree, node => keyOf(node) === 'exposureRankArray', 'exposure ranks').value;
      for (const rank of elements(ranks)) {
        add(get(rank, 'name'), ['exposure-rank-name'], { table: 'exposureRankArray', rank: get(rank, 'rank')?.value });
      }
      continue;
    }
    if (table === 'effectOptionFormat') {
      const matches = [];
      full(tree, node => {
        if (node.type === 'ReturnStatement' && source.slice(node.argument?.start, node.argument?.end) === optionResult) {
          matches.push(node.argument);
        }
      });
      if (matches.length !== 1) throw new Error('Unexpected Honeycomb option description');
      const spans = [];
      full(matches[0], part => {
        if (part.type === 'Literal' && typeof part.value === 'string') spans.push({ start: part.start + 1, end: part.end - 1 });
      });
      add(matches[0], ['effect-option-format'], { effect: 'chooseOption', field: 'format' }, false,
        { value: optionFormat, spans });
      continue;
    }
    if (table === 'effectOptions') {
      full(tree, effect => {
        if (get(effect, 'index')?.value !== 'chooseOption' || get(effect, 'optionArray')?.type !== 'ArrayExpression') return;
        add(get(effect, 'prompt'), ['effect-option-prompt'], { effect: 'chooseOption', field: 'prompt' });
        for (const option of elements(get(effect, 'optionArray'))) {
          const index = get(option, 'index')?.value;
          if (typeof index !== 'string') continue;
          for (const field of ['name', 'description']) {
            add(get(option, field), ['effect-option', index, field], { option: index, field });
          }
        }
      });
      continue;
    }
    if (table === 'restEnding') {
      const ending = restEnding(tree);
      for (const field of choiceFields) add(get(ending, field), ['rest-exit', field], { restOption: 'exit', field });
      addRestResult(ending, 'exit');
      continue;
    }
    if (table === 'collectionFormat') {
      const join = matchingNode(tree, node => node.type === 'BinaryExpression' &&
        source.slice(node.start, node.end) === 'group.label + " " + suffix', 'collection heading format');
      add(join, ['collection-format'], { table: 'cardCollectionLabels', field: 'format' }, false,
        { value: collectionFormat, spans: staticText(join.left.right).spans });
      continue;
    }
    const isEntity = table === 'enemyArray' || table === 'characterArray';
    const entries = isEntity || table === 'encounterArray' ? definitions(tree, table).values() : entriesOf(tree, table);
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
        if (kind === 'character') {
          for (const outfit of elements(get(entry, 'outfitArray'))) {
            const key = get(outfit, 'index')?.value;
            if (typeof key !== 'string') continue;
            const context = { character: index, outfit: key };
            add(get(outfit, 'name'), ['outfit-name', key], context);
            const description = get(outfit, 'description');
            if (!outfitTerms || !description) continue;
            const additions = elements(get(outfit, 'cardAdditionArray')).map(entry => get(entry, 'index')?.value);
            const template = outfitDescription(description, index, additions, outfitTerms);
            if (!template) continue;
            add(description, ['outfit-description', key, template.english, template.links.map(term => [term.kind, term.key])],
              { ...context, links: template.links.map((term, offset) => ({ placeholder: `{term${offset + 1}}`, ...term })) }, false, template);
          }
        }
      } else if (table === 'encounterArray') {
        add(get(entry, 'name'), ['encounter-name', index], { encounter: index, field: 'name' });
      } else if (table === 'restOptionArray') {
        for (const field of choiceFields) add(get(entry, field), ['rest', index, field], { restOption: index, field });
        addRestResult(entry, index);
      } else if (table === 'tooltipTextArray') {
        add(get(entry, 'text'), ['tooltip', index], { key: index });
      } else if (definitionLabelTables.has(table)) {
        const { kind, fields } = definitionLabelTables.get(table);
        for (const field of fields) add(get(entry, field), [kind, index, field], { table, key: index, field });
      } else if (descriptionKinds.has(table)) {
        const kind = descriptionKinds.get(table);
        const context = { kind, key: index, field: 'description' };
        if (table === 'keywordArray' && index === 'summonPiece') {
          const { description, message } = summonDescription(source, tree);
          add(description, ['summon-description-format'], context, false, message);
        } else {
          add(get(entry, 'description'), [kind, index], context);
        }
        if (table === 'mechanicArray') {
          for (const orb of elements(get(entry, 'orbArray'))) {
            const key = get(orb, 'index')?.value;
            if (typeof key !== 'string') continue;
            for (const field of ['name', 'description']) {
              add(get(orb, field), ['mechanic-orb', index, key, field], { mechanic: index, orb: key, field });
            }
          }
        }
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
  if (kinds.has('encounter-name')) {
    for (const [path, anchor] of [
      [runtimeFiles.map, 'honeycomb.escapeText(encounter == null ? "" : encounter.name)'],
      [runtimeFiles.reward, 'honeycomb.tooltip.text("enemySheet.title") : encounter.name)'],
    ]) wrap(path, anchor, 'encounter.name', 'honeycomb.vnrHcPreviewText(["encounter-name", encounter.index], ');
    wrap(`${directory}/honeycomb-effects.js`, '? "something" : encounter.name) + "."', 'encounter.name',
      'honeycomb.vnrHcPreviewOperand(["encounter-name", encounter.index], ');
  }
  if (kinds.has('effect-option-prompt')) wrap(runtimeFiles.choices,
    '"Choose " + kind.name : request.prompt)', 'request.prompt',
    'request.index === "option" ? honeycomb.vnrHcPreviewText(["effect-option-prompt"], ', 1, ') : request.prompt');
  if (kinds.has('effect-option') || kinds.has('effect-option-format')) addEffectOptionEdits(wrap, kinds);
  if (kinds.has('outfit-name')) addOutfitNameEdits(wrap);
  if (kinds.has('outfit-description')) addOutfitDescriptionEdits(wrap);
  if (['outfit-name', 'collection-label', 'collection-rarity', 'collection-format'].some(kind => kinds.has(kind))) {
    addCollectionEdits(wrap, kinds);
  }
  if (kinds.has('exposure-rank-name')) addExposureRankEdits(wrap);
  definitionLabelEdits(wrap, kinds);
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
  if (kinds.has('keyword-description') || kinds.has('summon-description-format')) {
    let keyword = 'honeycomb.vnrHcPreviewText(["keyword-description", keyword.index], ';
    if (kinds.has('summon-description-format')) {
      keyword = 'honeycomb.vnrHcKeywordDescription(keyword, ';
      const anchor = 'honeycomb.tooltip.keywordPanel = function (keyword) {';
      const template = summonDescription(readSource(`${directory}/honeycomb-content-cards.js`)).message.value;
      wrap(runtimeFiles.tooltip, anchor, anchor, `honeycomb.vnrHcKeywordDescription = function (keyword, original) {
  if (keyword.index === "summonPiece") {
    const template = ${JSON.stringify(template)};
    const count = String(${summonLimit});
    if (template.replace("{count}", () => count) === original) {
      return honeycomb.vnrHcPreviewText(["summon-description-format"], template).replace("{count}", () => count);
    }
  }
  return honeycomb.vnrHcPreviewText(["keyword-description", keyword.index], original);
};

`, 1, '');
    }
    wrap(runtimeFiles.tooltip, 'honeycomb.escapeText(keyword.description)', 'keyword.description', keyword);
    wrap(runtimeFiles.tooltip, 'honeycomb.escapeText(keyword.description == null ? "" : keyword.description)',
      'keyword.description == null ? "" : keyword.description', keyword);
  }
  if (kinds.has('mechanic-orb')) {
    for (const [field, anchor] of [
      ['name', 'honeycomb.tooltip.heading(orb.name, definition.colorHint, definition.name)'],
      ['description', 'honeycomb.escapeText(orb.description)'],
    ]) wrap(runtimeFiles.tooltip, anchor, `orb.${field}`,
      `honeycomb.vnrHcPreviewText(["mechanic-orb", definition.index, orb.index, "${field}"], `);
  }
  if (kinds.has('item')) addItemEdits(wrap, kinds);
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

function addCollectionEdits(wrap, kinds) {
  const path = `${directory}/honeycomb-progression.js`;
  wrap(path, 'honeycomb.cardCollectionGroup = function (card) {', '(card', '', 1, ', vnrHcDisplay');
  wrap(path, 'honeycomb.cardCollectionHeading = function (card) {', '(card', '', 1, ', vnrHcDisplay');
  if (kinds.has('collection-label')) {
    for (const field of ['starter', 'broken', 'other', 'neutral']) {
      const label = `labels.${field}`;
      wrap(path, `label: ${label}`, label, `vnrHcDisplay ? honeycomb.vnrHcPreviewText(["collection-label", "${field}"], `,
        1, `) : ${label}`);
    }
    const neutral = 'honeycomb.tuning.ui.cardCollectionLabels.neutral';
    wrap(runtimeFiles.review, `index: "neutral", name: ${neutral}`, neutral,
      'honeycomb.vnrHcPreviewText(["collection-label", "neutral"], ');
  }
  if (kinds.has('outfit-name')) {
    const outfit = 'outfitArray[scanIndex]';
    wrap(path, `label: ${outfit}.name`, `${outfit}.name`,
      `vnrHcDisplay ? honeycomb.vnrHcPreviewText(["outfit-name", ${outfit}.index], `, 1, `) : ${outfit}.name`);
  }
  const base = 'var group = honeycomb.cardCollectionGroup(card);';
  wrap(path, base, base, '', 1, '\n\tconst vnrHcLabel = vnrHcDisplay ? honeycomb.cardCollectionGroup(card, true).label : group.label;');
  // Group boundaries and early exits still use the original labels. Format only the displayed heading.
  wrap(path, 'return group.label;', 'group.label', 'vnrHcDisplay ? vnrHcLabel : ', 1, '');
  const result = 'suffix == null ? group.label : group.label + " " + suffix';
  const template = `honeycomb.vnrHcPreviewText(["collection-format"], ${JSON.stringify(collectionFormat)})`;
  const rarity = kinds.has('collection-rarity') ?
    'honeycomb.vnrHcPreviewText(["collection-rarity", card.rarity], suffix)' : 'suffix';
  wrap(path, `return ${result};`, result,
    `vnrHcDisplay ? (suffix == null ? vnrHcLabel : ${template}.replace(/\\{(group|rarity)\\}/g, (_, key) => key === "group" ? vnrHcLabel : ${rarity})) : `,
    1, '');
  wrap(runtimeFiles.ui, 'honeycomb.escapeText(groupLabel)', 'groupLabel', 'honeycomb.cardCollectionHeading(card, true) ?? ', 1, '');
}

function addExposureRankEdits(wrap) {
  for (const [file, anchor, expression = 'rank.name'] of [
    ['gallery', 'queueEntry.rank : rank.name'],
    ['overlays-map', 'rank == null ? null : rank.name'],
    ['tooltip', '"weakness.noRankAside") : rank.name'],
    ['tooltip', 'rankName: rank.name'],
    ['tooltip', 'honeycomb.tooltip.heading(rank.name, honeycomb.tuning.ui.tooltipColor.lust'],
    ['lust-events', '"Rank " + rankNumber : rank.name'],
    ['ui', 'rank: source.rankOf.rank', 'source.rankOf.rank'],
  ]) wrap(`${directory}/honeycomb-${file}.js`, anchor, expression,
    'honeycomb.vnrHcPreviewText(["exposure-rank-name"], ');
}

function addEffectOptionEdits(wrap, kinds) {
  const { choices, reward } = runtimeFiles;
  if (kinds.has('effect-option')) {
    for (const field of ['name', 'description']) {
      const item = kinds.has('item') ? `displayItem === entry ? ` : '';
      wrap(choices, `honeycomb.escapeText(entry.${field})`, `entry.${field}`,
        `${item}honeycomb.vnrHcPreviewText(["effect-option", entry.index, "${field}"], `, 1,
        kinds.has('item') ? `) : displayItem.${field}` : ')');
    }
    wrap(reward, 'say.strong(line.text == null ? line.option : line.text)', 'line.text == null ? line.option : line.text',
      'honeycomb.vnrHcPreviewText(["effect-option", line.option, "name"], ');
  }
  const list = 'var pieceArray = [];\n\t\t\tvar list = entry.optionArray';
  wrap(choices, list, 'var pieceArray = [];', '', 1, '\n\t\t\tconst vnrHcOptions = honeycomb.vnrHcOptionParts();');
  const literal = 'String(option.description)';
  const fallback = 'honeycomb.describeEffectArray(option.effectArray)';
  const branch = `option.description != null ? ${literal}\n\t\t\t\t\t: ${fallback}`;
  wrap(choices, branch, branch, 'honeycomb.vnrHcReadOption(vnrHcOptions, option, () => ');
  wrap(choices, `return ${optionResult};`, optionResult, 'honeycomb.vnrHcFinishOptions(', 1,
    ', pieceArray, vnrHcOptions, entry.pickCount ?? 1)');
}

function addOutfitNameEdits(wrap) {
  const path = name => `${directory}/honeycomb-${name}.js`;
  for (const [file, anchor, outfit = 'outfit'] of [
    ['scene-teambuilding', 'return outfit.name;'],
    ['scene-teambuilding', 'tier: 1, alt: outfit.name'],
    ['scene-teambuilding', 'unlocked ? outfit.name : "???"'],
    ['scene-teambuilding-upright', 'alt: unlocked ? outfit.name : ""'],
    ['scene-teambuilding-upright', 'honeycomb.escapeText(outfit.name)'],
    ['ui', 'honeycomb.escapeText(outfit.name)'],
    ['ui', '"the outfit worn now" : outfit.name'],
    ['overlays-map', 'tier: 1, alt: outfit.name'],
    ['overlays-map', 'honeycomb.escapeText(outfit.name)'],
    ['gallery', 'alt: row.outfit.name', 'row.outfit'],
    ['gallery', 'honeycomb.escapeText(row.outfit.name)', 'row.outfit'],
    ['gallery', 'viewer.outfitIndex : outfit.name'],
    ['progression', 'member.outfitIndex : outfit.name'],
  ]) wrap(path(file), anchor, `${outfit}.name`, `honeycomb.vnrHcPreviewText(["outfit-name", ${outfit}.index], `);
  wrap(path('progression'), 'nameFor: function (outfitKey) {', 'outfitKey', '', 1, ', vnrHcDisplay');
  wrap(path('progression'), 'character.name + ": " + outfit.name;', 'outfit.name',
    '(vnrHcDisplay ? honeycomb.vnrHcPreviewText(["outfit-name", outfit.index], ', 1, ') : outfit.name)');
  wrap(path('scene-title'), 'kind.nameFor(allArray[entryIndex])', 'allArray[entryIndex]', '', 1, ', true');
}

function addOutfitDescriptionEdits(wrap) {
  const path = `${directory}/honeycomb-state.js`;
  const heading = 'var markup = \'<ul class="hcOutfitBullets\'';
  wrap(path, heading, heading, `const vnrHcLines = (${localizedOutfitLines.toString()})(outfit, lineArray, termArray);
\t`, 1, '');
  const markup = 'honeycomb.linkTermsMarkup(lineArray[lineIndex], termArray)';
  wrap(path, markup, markup, '(vnrHcLines?.[lineIndex] ?? ');
  wrap(path, 'honeycomb.linkTermsMarkup = function (text, termArray) {', 'text, termArray', '', 1, ', vnrHcSlot');
  const stock = `return '<span class="hcHelpText"' + honeycomb.tooltip.attributes(term.kind, term.key) + ">" + match + "</span>";`;
  wrap(path, stock, 'return ', 'if (vnrHcSlot) return vnrHcSlot(match, term);\n\t\t', 1, '');
}

function localizedOutfitLines(outfit, lines, terms) {
  const links = [];
  const template = lines.map(line => honeycomb.linkTermsMarkup(line, terms, (escaped, term) => {
    links.push({ escaped, term });
    return `{term${links.length}}`;
  })).join('\n').replace(/&(?:amp|lt|gt);/g, value => ({ '&amp;': '&', '&lt;': '<', '&gt;': '>' })[value]);
  const scope = ['outfit-description', outfit.index, lines.join('\n'), links.map(({ term }) => [term.kind, term.key])];
  const localized = honeycomb.vnrHcPreviewText(scope, template);
  if (localized === template) return;
  return localized.split('\n').map(line => honeycomb.escapeText(line).replace(/\{term(\d+)\}/g, (_, index) => {
    const { escaped, term } = links[Number(index) - 1];
    const alias = term.kind === 'card' ? honeycomb.vnrHcCardName?.(honeycomb.findDefinition(honeycomb.cardArray, term.key)) :
      honeycomb.vnrHcPreviewText(['ability-name', term.key], term.name);
    const name = alias === undefined ? escaped : honeycomb.escapeText(alias);
    return '<span class="hcHelpText"' + honeycomb.tooltip.attributes(term.kind, term.key) + '>' + name + '</span>';
  }));
}

function addItemEdits(wrap, kinds) {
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
  if (!kinds.has('effect-option')) {
    wrap(choices, 'honeycomb.escapeText(entry.name)', 'entry.name', 'displayItem.name ?? ', 1, '');
    wrap(choices, 'honeycomb.escapeText(entry.description)', 'entry.description', 'displayItem.description ?? ', 1, '');
  }
}
