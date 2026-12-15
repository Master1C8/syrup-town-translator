import { parseScript } from './source-syntax.mjs';
import { staticText } from './honeycomb-authored.mjs';

const directory = 'scripts/misc/duelist';
export const calendarSeries = `${directory}/nnn2026.js`;
const prototypeData = `${directory}/engine/js/data/duelists.js`;
const prebuiltData = `${directory}/engine/js/data/prebuilt.js`;
const demoData = `${directory}/engine/js/data/demo.js`;
export const deckBrowser = `${directory}/engine/js/ui/decks.js`;
const keyOf = property => property.type === 'Property' && !property.computed
  ? property.key.name ?? property.key.value : undefined;
const get = (object, key) => object?.type === 'ObjectExpression'
  ? object.properties.findLast(property => keyOf(property) === key)?.value : undefined;

function table(readSource, path, field) {
  const expression = parseScript(readSource(path)).body.map(node => node.expression).find(node =>
    node?.type === 'AssignmentExpression' && node.left.object?.name === 'DL' && node.left.property?.name === field);
  if (expression?.right.type !== 'ObjectExpression') throw new Error(`Missing stock deck table: ${field}`);
  return expression.right;
}

function cardReference(node) {
  if (node?.type === 'MemberExpression' && !node.computed && node.property.name === 'name' &&
      node.object.type === 'MemberExpression' && !node.object.computed &&
      node.object.object?.object?.name === 'DL' && node.object.object?.property?.name === 'CARDS') {
    return node.object.property.name;
  }
}

export function freeDuelDeckBindings(readSource) {
  const series = parseScript(readSource(calendarSeries)).body.flatMap(node => node.declarations ?? [])
    .find(node => node.id.name === 'nnn2026');
  const deckTable = get(get(series?.init, 'freeDuel'), 'decks');
  if (deckTable?.type !== 'ArrayExpression') throw new Error('Missing Calendar deck list');
  const prebuilt = table(readSource, prebuiltData, 'PREBUILT_DECKS');
  const extra = table(readSource, prebuiltData, 'PREBUILT_EXTRA');
  const prototype = table(readSource, prototypeData, 'PROTOTYPE_DECKS');
  const deckKeys = new Set();
  const entries = [];
  const inheritedCards = new Map();
  for (const deck of deckTable.elements) {
    const key = staticText(get(deck, 'key'))?.value;
    const reference = staticText(get(deck, 'deck'))?.value;
    if (!key || deckKeys.has(key)) throw new Error(`Unexpected or duplicate Calendar deck: ${key}`);
    deckKeys.add(key);
    const [kind, ref] = reference?.split(':') ?? [];
    const deckPath = kind === 'proto' ? prototypeData : prebuiltData;
    const base = kind === 'proto' ? get(prototype, ref) : kind === 'pre' ? get(prebuilt, ref) : undefined;
    const override = get(extra, reference);
    if (reference && !base) throw new Error(`Unknown stock deck reference: ${reference}`);
    for (const field of ['name', 'blurb']) {
      const own = get(deck, field);
      const inheritedOverride = get(override, field);
      const authored = own ?? inheritedOverride ?? get(base, field);
      const path = own ? calendarSeries : inheritedOverride ? prebuiltData : deckPath;
      const original = staticText(authored);
      if (!original?.value.trim()) {
        if (field === 'blurb' && !authored) continue;
        const code = cardReference(authored) ?? (!authored && staticText(get(deck, 'card'))?.value);
        if (field !== 'name' || !code) throw new Error(`Unresolved stock deck field: ${key}.${field}`);
        inheritedCards.set(key, code);
        continue;
      }
      if (original.spans.length !== 1) throw new Error(`Unexpected stock deck text expression: ${key}.${field}`);
      const [span] = original.spans;
      entries.push({
        row: { ...span, id: `free-duel-deck:${key}:${field}`, path, line: authored.loc.start.line,
          reason: 'free-duel-stock-deck-display', context: { key, field, reference } },
        binding: { mode: 'free-duel-deck', key, field, pieces: [{ text: original.value }] },
      });
    }
  }
  return { entries, inheritedCards };
}

export function freeDuelDeckEdits(source, labels) {
  const name = 'duelistHost.freeDuelName = function (deck) {';
  const at = source.indexOf(name);
  if (at < 0 || at !== source.lastIndexOf(name)) throw new Error('Unexpected Free Duel name handler');
  const data = JSON.stringify(labels).replaceAll('<', '\\u003c');
  const edits = [{ start: at, end: at, value: `const vnrStockDeckLabels = new Map(${data});
function vnrStockDeckText(deck, field, original) {
    if (duelistHost.series !== nnn2026 || !nnn2026.freeDuel.decks.includes(deck)) return original;
    return vnrStockDeckLabels.get(JSON.stringify([deck.key, field, original])) ?? original;
}

` }];
  function wrap(anchor, prefix, field) {
    const offset = source.indexOf(anchor);
    if (offset < 0 || offset !== source.lastIndexOf(anchor)) throw new Error(`Unexpected Free Duel display: ${field}`);
    const start = offset + prefix.length;
    const end = offset + anchor.length - 1;
    edits.push({ start, end: start, value: `vnrStockDeckText(deck, "${field}", ` },
      { start: end, end, value: ')' });
  }
  wrap('return deck.name || (DL.CARDS[deck.card] || {}).name || (DL.DEMO.decks[deck.key] || {}).name || deck.key;',
    'return ', 'name');
  wrap('blurb: deck.blurb || "",', 'blurb: ', 'blurb');
  return edits;
}

export function deckBrowserBindings(readSource, calendarDecks) {
  const prebuilt = table(readSource, prebuiltData, 'PREBUILT_DECKS');
  const extra = table(readSource, prebuiltData, 'PREBUILT_EXTRA');
  const prototype = table(readSource, prototypeData, 'PROTOTYPE_DECKS');
  const demo = get(table(readSource, demoData, 'DEMO'), 'decks');
  if (demo?.type !== 'ObjectExpression') throw new Error('Missing stock demo deck table');

  const inheritedCards = new Map();
  const links = new Map();
  const duplicateSpans = [];
  for (const [kind, records, path] of [
    ['proto', prototype, prototypeData], ['pre', prebuilt, prebuiltData], ['demo', demo, demoData],
  ]) {
    for (const field of records.properties) {
      const key = keyOf(field);
      if (!key || field.value.type !== 'ObjectExpression') throw new Error('Unexpected standalone deck record');
      const ref = `${kind}:${key}`;
      const override = get(extra, ref);
      for (const name of ['name', 'blurb']) {
        const replacement = get(override, name);
        const node = replacement ?? get(field.value, name);
        if (name === 'blurb' && !node) continue;
        const original = staticText(node);
        if (!original?.value.trim()) {
          const code = cardReference(node);
          if (name !== 'name' || !code) throw new Error(`Unresolved browser deck field: ${ref}.${name}`);
          inheritedCards.set(ref, code);
          continue;
        }
        const link = calendarDecks.entries.find(({ row, binding }) =>
          row.context.field === name &&
          (row.context.reference === ref || (kind === 'demo' && row.context.key === key)) &&
          binding.pieces[0].text === original.value);
        if (!link || links.has(link.row.id) || original.spans.length !== 1) {
          throw new Error(`Unresolved browser deck alias: ${ref}.${name}`);
        }
        links.set(link.row.id, JSON.stringify([ref, name, original.value]));
        const [span] = original.spans;
        const source = replacement ? prebuiltData : path;
        if (link.row.path !== source || link.row.start !== span.start || link.row.end !== span.end) {
          duplicateSpans.push({ ...span, path: source, bindingId: link.row.id });
        }
      }
    }
  }
  return { links, duplicateSpans, inheritedCards };
}

export function deckBrowserEdits(source, labels) {
  const start = 'DL.ui.screens.decks = (function () {';
  const at = source.indexOf(start);
  if (at < 0 || at !== source.lastIndexOf(start)) throw new Error('Unexpected standalone deck screen');
  const offset = at + start.length;
  const dictionary = JSON.stringify(labels).replaceAll('<', '\\u003c');
  const edits = [{ start: offset, end: offset, value: `
const vnrDeckBrowserLabels = new Map(${dictionary});
function vnrDeckBrowserText(deck, field, original) {
  if (deck.mod) return original;
  return vnrDeckBrowserLabels.get(JSON.stringify([deck.ref, field, original])) ?? original;
}
` }];
  const find = 'return p ? { ref: ref, mine: false, name: p.name,';
  const from = source.indexOf(find);
  const end = source.indexOf('} : null;', from);
  if (from < 0 || from !== source.lastIndexOf(find) || end < from) throw new Error('Unexpected prebuilt deck view model');
  for (const field of ['name', 'blurb']) {
    const expression = `p.${field}`;
    const position = source.indexOf(expression, from);
    if (position < from || position >= end) throw new Error(`Missing deck browser field: ${field}`);
    edits.push({ start: position, end: position, value: `vnrDeckBrowserText(p, "${field}", ` },
      { start: position + expression.length, end: position + expression.length, value: ')' });
  }
  return edits;
}
