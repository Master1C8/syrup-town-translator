import { simple } from 'acorn-walk';
import { parseScript } from './source-syntax.mjs';
import { definitions } from './honeycomb-grouped.mjs';
import { honeycombEffects, validateDescriptionPlaceholders } from './honeycomb-display.mjs';

const reviewed = [
  ['effectArray', 'randomStatus', 'gain', 'nameArray.join(" or ")', 'disjunction', ' or ', 0],
  ['effectArray', 'randomStatus', 'apply', 'nameArray.join(" or ")', 'disjunction', ' or ', 1],
  ['effectArray', 'drawMatchingCards', 'types', 'nameArray.join(" card and a ")', 'repeat', ' card and a '],
  ['effectArray', 'summonEnemy', 'groups', 'entry.groupArray.map(function (group) { return listText(group, "and"); }).join(", or ")',
    'disjunction', ', or '],
  ['effectArray', 'transformChosenCard', 'rarities', 'entry.rarityArray.join(" or ")', 'disjunction', ' or '],
  ['conditionArray', 'enemyKind', 'enemies', '(condition.kindArray || []).map(honeycomb.enemyNameFor).join(" or ")',
    'disjunction', ' or '],
];
const summonJoin = 'nameArray.slice(0, -1).join(", ") + " " + joiner + " " + nameArray[nameArray.length - 1]';
const fields = ['{left}', '{right}'];

function descriptor(table, code) {
  const body = table.get(code)?.properties.find(part => part.key?.name === 'describe')?.value?.body;
  if (!body) throw new Error('Missing Honeycomb list descriptor: ' + code);
  return body;
}

export function honeycombListBindings(source) {
  const tree = parseScript(source);
  const tables = new Map(['effectArray', 'conditionArray'].map(name => [name, definitions(tree, name)]));
  function entry(key, code, type, separator, node, spans, receiver, group = false) {
    return {
      row: { id: 'honeycomb-list:' + code + ':' + key, path: honeycombEffects, start: node.start, end: node.end,
        line: node.loc.start.line, reason: 'honeycomb-description-list', context: { descriptor: code, list: key, type } },
      binding: { mode: 'honeycomb-description-list', pieces: [{ text: '{left}' + separator + '{right}' }],
        placeholders: fields, staticSpans: spans, receiver: receiver && { start: receiver.start, end: receiver.end },
        type, separator, group },
    };
  }
  const span = node => ({ start: node.start + 1, end: node.end - 1 });
  const entries = reviewed.map(([name, code, key, expression, type, separator, ordinal]) => {
    const nodes = [];
    simple(descriptor(tables.get(name), code), {
      CallExpression(node) {
        if (node.callee.property?.name === 'join' && source.slice(node.start, node.end) === expression) nodes.push(node);
      },
    });
    const node = nodes[ordinal ?? 0];
    if (!node || nodes.length !== (ordinal === undefined ? 1 : 2) || node.arguments[0]?.value !== separator) {
      throw new Error('Unexpected Honeycomb list: ' + code + ':' + key);
    }
    return entry(key, code, type, separator, node, [span(node.arguments[0])], node.callee.object);
  });

  const body = descriptor(tables.get('effectArray'), 'summonEnemy');
  let node;
  const terms = new Map();
  simple(body, {
    BinaryExpression(part) {
      if (source.slice(part.start, part.end) === summonJoin) node = part;
    },
    CallExpression(part) {
      if (part.callee.name === 'listText' && ['and', 'or'].includes(part.arguments[1]?.value)) {
        const term = part.arguments[1];
        terms.set(term.value, span(term));
      }
    },
  });
  if (!node || terms.size !== 2) throw new Error('Unexpected Honeycomb summon list formatter');
  const separatorAt = node.start + summonJoin.indexOf('", "');
  for (const [word, type] of [['and', 'conjunction'], ['or', 'disjunction']]) {
    const spans = [terms.get(word)];
    if (word === 'and') spans.push({ start: separatorAt + 1, end: separatorAt + 3 });
    entries.push(entry(word, 'summonEnemy', type, ' ' + word + ' ', node, spans, null, true));
  }
  const overheat = [];
  simple(descriptor(tables.get('conditionArray'), 'cardsOverheated'), {
    CallExpression(part) {
      if (source.slice(part.start, part.end) ===
          'honeycomb.describeCardFilter({ cardIndexArray: condition.cardIndexArray }, 1).replace(/ or /g, ", ")') {
        overheat.push(part);
      }
    },
  });
  if (overheat.length !== 1) throw new Error('Unexpected Honeycomb overheat list renderer');
  const [call] = overheat;
  const overheated = entry('cards', 'cardsOverheated', 'unit', ', ', call, [span(call.arguments[1])], call.callee.object);
  overheated.binding.split = ' or ';
  entries.push(overheated);
  return entries;
}

export function honeycombListReplacement(row, binding, text) {
  if (text === binding.pieces[0].text) return;
  validateDescriptionPlaceholders(row, binding, text, /\{(?:left|right)\}/g);
  return { row, binding, text };
}

export function vnrHcDisplayList(original, items, settings, formatter, frames) {
  if (!frames || !settings || !Array.isArray(items) || items.length < 2) return original;
  const names = [];
  for (let index = 0; index < items.length; index++) {
    const item = Object.getOwnPropertyDescriptor(items, index)?.value;
    if (typeof item !== 'string' || !item) return original;
    names.push(item);
  }
  const last = names.length - 1;
  const separators = names.slice(1).map((_, i) => settings.group && i < last - 1 ? ', ' : settings.separator);
  if (names.map((name, i) => i ? separators[i - 1] + name : name).join('') !== original) return original;
  const edits = vnrHcMatchEdits(original, frames, true);
  const consumed = new Set();
  let offset = 0;
  const localized = names.map((name, i) => {
    const end = offset + name.length;
    const local = edits.filter(edit => edit.start >= offset && edit.end <= end);
    for (const edit of local) consumed.add(original.slice(edit.start, edit.end));
    const value = vnrHcApplyEdits(name, local, offset);
    offset = end + (separators[i]?.length ?? 0);
    return value;
  });
  const combine = (left, right) => settings.text.replace(/\{(left|right)\}/g, (_, side) => side === 'left' ? left : right);
  let result;
  if (settings.type === 'repeat') result = localized.reduce(combine);
  else {
    if (!formatter) return original;
    const parts = formatter.formatToParts(localized);
    const final = parts.findLastIndex(part => part.type === 'element');
    const previous = parts.findLastIndex((part, index) => index < final && part.type === 'element');
    if (previous < 0 || final < 0) return original;
    const left = parts.slice(0, previous + 1).map(part => part.value).join('');
    const right = parts.slice(final).map(part => part.value).join('');
    result = combine(left, right);
  }
  for (let index = frames.length - 1; index >= 0; index--) {
    if (consumed.has(frames[index].english)) frames.splice(index, 1);
  }
  frames.push({ english: original, localized: result });
  return original;
}

export function honeycombListEdits(source, replacements, locale) {
  const edits = [];
  const settings = [];
  const grouped = [];
  for (const { row, binding, text } of replacements) {
    const { type, separator, group } = binding;
    settings.push([row.id, { type, separator, group, text }]);
    if (group) {
      grouped.push(row);
      continue;
    }
    const { receiver } = binding;
    const items = binding.split
      ? 'typeof vnrHcListItems === "string" ? vnrHcListItems.split(' + JSON.stringify(binding.split) + ') : null'
      : 'vnrHcListItems';
    edits.push({ start: row.start, end: row.start, order: 1,
      value: '(() => { let vnrHcListItems; const vnrHcListEnglish = ' },
    { start: receiver.start, end: receiver.start, order: 2, value: '(vnrHcListItems = ' },
    { start: receiver.end, end: receiver.end, order: -2, value: ')' },
    { start: row.end, end: row.end, order: -1,
      value: '; return vnrHcList(vnrHcListEnglish, ' + items + ', ' + JSON.stringify(row.id) + '); })()' });
  }
  if (grouped.length) {
    const [row] = grouped;
    edits.push({ start: row.start, end: row.start, value: 'vnrHcList((' },
      { start: row.end, end: row.end, value: '), nameArray, "honeycomb-list:summonEnemy:" + joiner)' });
  }
  const start = source.indexOf('honeycomb.effectArray = [');
  if (start < 0) throw new Error('Missing Honeycomb list renderer anchor');
  edits.push({ start, end: start, value: `
${vnrHcDisplayList.toString()}
const vnrHcLists = new Map(${JSON.stringify(settings).replaceAll('<', '\\u003c')});
const vnrHcListFormatters = typeof Intl.ListFormat === 'function' ? {
  conjunction: new Intl.ListFormat(${JSON.stringify(locale)}, { type: 'conjunction' }),
  disjunction: new Intl.ListFormat(${JSON.stringify(locale)}, { type: 'disjunction' }),
  unit: new Intl.ListFormat(${JSON.stringify(locale)}, { type: 'unit' }),
} : {};
function vnrHcList(original, items, key) {
  const settings = vnrHcLists.get(key);
  return vnrHcDisplayList(original, items, settings, vnrHcListFormatters[settings?.type], vnrHcFrames);
}
` });
  return edits;
}
