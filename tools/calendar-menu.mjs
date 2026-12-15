import { fullAncestor } from 'acorn-walk';
import { parseScript } from './source-syntax.mjs';

export const calendarDays = 'scripts/misc/duelist/nnn2026-days.js';
const owners = new Set(['deckReveal', 'freeDuelScreen', 'opponentsScreen', 'showFreeDuel', 'storyDuel', 'showOpponents', 'showList']);
const deleteLabels = new Set(['Delete', 'Tap again to delete']);
const plurals = ['zero', 'one', 'two', 'few', 'many', 'other'];
const formats = [
  { key: 'episodeDay', stock: '"Day " + episode.day', values: '{day: episode.day}', other: 'Day {day}' },
  { key: 'deckWins', stock: 'deck.wins == 1 ? "1 win" : deck.wins + " wins"',
    values: '{count: deck.wins}', count: 'deck.wins', one: '{count} win', other: '{count} wins' },
  { key: 'opponentWins', stock: 'opp.wins == 1 ? "1 Free Duel win" : opp.wins + " Free Duel wins"',
    values: '{count: opp.wins}', count: 'opp.wins', one: '{count} Free Duel win', other: '{count} Free Duel wins' },
  { key: 'allDecks', partialKey: 'availableDecks',
    stock: 'open + (open < list.length ? " of " + list.length : "") + (list.length == 1 ? " deck" : " decks")',
    values: '{open, total: list.length}', count: 'list.length', one: '{total} deck', other: '{total} decks',
    partialOne: '{open} of {total} deck', partialOther: '{open} of {total} decks' },
  { key: 'opponentsDefeated', stock: 'beaten.length + " of " + opponents.length + " defeated"',
    values: '{count: beaten.length, total: opponents.length}', other: '{count} of {total} defeated' },
  { key: 'storyOpponent', stock: '"Your opponent ◆ " + DL.DUELISTS[opponent].name',
    values: '{opponent: DL.DUELISTS[opponent].name}', other: 'Your opponent ◆ {opponent}' },
];

function formatOffset(source, stock) {
  const at = source.indexOf(stock);
  if (at < 0 || at !== source.lastIndexOf(stock)) throw new Error(`Unexpected Free Duel format: ${stock}`);
  return at;
}

const slots = text => text.match(/\{[a-z]+\}/g) ?? [];

export function calendarMenuFormats(path, source) {
  const entries = [];
  const spans = [];
  for (const format of formats) {
    const { key, partialKey, stock, count } = format;
    const start = formatOffset(source, stock);
    const end = start + stock.length;
    const line = source.slice(0, start).split('\n').length;
    spans.push({ start, end, raw: stock });
    for (const name of partialKey ? [key, partialKey] : [key]) {
      for (const plural of count ? plurals : ['other']) {
        const singular = plural === 'one';
        const text = name === partialKey
          ? singular ? format.partialOne : format.partialOther
          : singular ? format.one : format.other;
        const id = `calendar-format:${name}:${plural}`;
        entries.push({ row: { id, path, start, end, line, reason: 'free-duel-display-format', context: { format: name, plural } },
          binding: { mode: 'calendar-format', pieces: [{ text }], placeholders: slots(text) } });
      }
    }
  }
  return { entries, spans };
}

export function calendarFormatReplacement(row, binding, text) {
  if (JSON.stringify(slots(text).toSorted()) !== JSON.stringify(binding.placeholders.toSorted()) ||
      /[{}]/.test(text.replace(/\{[a-z]+\}/g, ''))) throw new Error(`Changed Free Duel format placeholders: ${row.id}`);
  if (text === binding.pieces[0].text) return;
  return [`${row.context.format}:${row.context.plural}`, text.trim()];
}

export function calendarFormatEdits(source, translations, locale) {
  const dictionary = JSON.stringify(translations).replaceAll('<', '\\u003c');
  const at = formatOffset(source, 'duelistHost.showFreeDuel = function () {');
  const edits = [{ start: at, end: at, value: `const vnrFreeDuelFormats = new Map(${dictionary});
const vnrFreeDuelPlural = new Intl.PluralRules(${JSON.stringify(locale)});
const vnrFreeDuelNumber = new Intl.NumberFormat(${JSON.stringify(locale)});
function vnrFreeDuelText(key, values, count, fallback) {
    const category = count === null ? 'other' : vnrFreeDuelPlural.select(count);
    const pattern = vnrFreeDuelFormats.get(key + ':' + category) ?? vnrFreeDuelFormats.get(key + ':other');
    if (pattern === undefined) return fallback();
    return pattern.replace(/\\{([a-z]+)\\}/g, (_, slot) => {
        const value = values[slot];
        return typeof value === 'number' ? vnrFreeDuelNumber.format(value) : String(value);
    });
}

` }];
  const active = new Set(translations.map(([key]) => key.split(':')[0]));
  for (const { key, partialKey, stock, values, count } of formats) {
    if (!active.has(key) && !active.has(partialKey)) continue;
    const name = partialKey ? `(open < list.length ? "${partialKey}" : "${key}")` : JSON.stringify(key);
    const start = formatOffset(source, stock);
    const end = start + stock.length;
    edits.push({ start, end: start, value: `vnrFreeDuelText(${name}, ${values}, ${count ?? 'null'}, () => (` },
      { start: end, end, value: '))' });
  }
  return edits;
}

export function calendarMenuSpans(source) {
  const spans = [];
  fullAncestor(parseScript(source), (node, _, parents) => {
    const owner = parents.findLast(part => part.type === 'AssignmentExpression' &&
      part.left.object?.name === 'duelistHost' && owners.has(part.left.property?.name))?.left.property.name;
    if (!owner) return;
    const add = literal => {
      if (literal?.type !== 'Literal' || typeof literal.value !== 'string' || !/\p{L}/u.test(literal.value)) return;
      spans.push({ start: literal.start + 1, end: literal.end - 1, original: literal.value,
        deleteLabel: owner === 'freeDuelScreen' && deleteLabels.has(literal.value) });
    };
    if (node.type === 'CallExpression' && node.callee.object?.name === 'ui') {
      if (node.callee.property?.name === 'button') add(node.arguments[0]);
      if (node.callee.property?.name === 'el') {
        const label = node.arguments[3];
        if (label?.type === 'ConditionalExpression' && label.alternate.type === 'Literal') {
          add(label.consequent);
          add(label.alternate);
        } else add(label);
      }
    }
    if (node.type === 'Property' && !node.computed) {
      const key = node.key.name ?? node.key.value;
      if (['showFreeDuel', 'storyDuel', 'showOpponents'].includes(owner) && ['title', 'sub'].includes(key)) add(node.value);
      if (['freeDuelScreen', 'showList'].includes(owner) && key === 'label') add(node.value);
    }
    if (node.type === 'AssignmentExpression' && node.left.object?.name === 'del' &&
        node.left.property?.name === 'textContent' && node.right.value === 'Tap again to delete') add(node.right);
  });
  return spans;
}

export function calendarEpisodeNameSpans(source) {
  const spans = new Set();
  fullAncestor(parseScript(source), node => {
    if (node.type !== 'CallExpression' || node.callee.name !== 'nnn2026Day' ||
        !Number.isInteger(node.arguments[0]?.value) || node.arguments[1]?.type !== 'ObjectExpression') return;
    const name = node.arguments[1].properties.find(property => !property.computed &&
      (property.key?.name ?? property.key?.value) === 'name')?.value;
    if (name?.type === 'Literal' && typeof name.value === 'string' && name.value.trim()) {
      spans.add(`${name.start + 1}:${name.end - 1}`);
    }
  });
  return spans;
}

export function calendarDeleteEdits(source) {
  const create = 'var del = ui.button("Delete", mine, function () {';
  const state = 'if (del.textContent != "Delete") return args.onDelete(deck.key);';
  const confirmation = 'del.textContent = "Tap again to delete";';
  const starts = [create, state, confirmation].map(anchor => {
    const at = source.indexOf(anchor);
    if (at < 0 || at !== source.lastIndexOf(anchor)) throw new Error('Unexpected stock deck deletion control');
    return at;
  });
  if (!(starts[0] < starts[1] && starts[1] < starts[2])) throw new Error('Unexpected stock deck deletion order');
  const condition = starts[1] + 'if ('.length;
  return [
    { start: starts[0], end: starts[0], value: 'var vnrDeleteState = "Delete";\r\n\t\t\t\t' },
    { start: condition, end: condition + 'del.textContent'.length, value: 'vnrDeleteState' },
    { start: starts[2], end: starts[2], value: 'vnrDeleteState = "";\r\n\t\t\t\t\t' },
  ];
}
