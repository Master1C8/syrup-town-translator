import { full } from 'acorn-walk';
import { duelistStrings, messageSlots, uiDictionary } from './duelist-display.mjs';
import { duelistAnimations, duelistDuel } from './duelist-live-display.mjs';
import { duelistLog } from './duelist-log.mjs';
import { parseScript } from './source-syntax.mjs';

export const duelistRecord = 'scripts/misc/duelist/engine/js/engine/record.js';
const duelistCage = 'scripts/misc/duelist/engine/js/ui/cage.js';
const consumers = new Map([[duelistAnimations, 7], [duelistLog, 4], [duelistCage, 5], [duelistDuel, 5]]);

export function duelistEventBindings(source) {
  const table = uiDictionary(source).properties.find(property => property.key?.name === 'events')?.value;
  if (table?.type !== 'ObjectExpression') throw new Error('Missing Duelist event table');
  const entries = [];
  function visit(node, keys) {
    if (node.type === 'ObjectExpression' && keys.length <= 1) {
      for (const property of node.properties) {
        if (property.type !== 'Property' || property.computed || property.key.type !== 'Identifier') {
          throw new Error('Unexpected property in Duelist event table');
        }
        visit(property.value, [...keys, property.key.name]);
      }
      return;
    }
    if (node.type !== 'Literal' || typeof node.value !== 'string' || !node.value.trim() ||
        (keys.length === 2 && !['yours', 'foe'].includes(keys[1]))) throw new Error(`Unexpected Duelist event: ${keys.join('.')}`);
    const [event, variant] = keys;
    entries.push({
      row: { id: `duelist-event:${keys.join('.')}`, path: duelistStrings, start: node.start + 1, end: node.end - 1,
        line: node.loc.start.line, reason: 'duelist-event-display', context: { event, variant } },
      binding: { mode: 'duelist-event-display', pieces: [{ text: node.value }], placeholders: messageSlots(node.value) },
    });
  }
  visit(table, []);
  return { entries, protectedTable: { id: 'duelist-event:canonical-table', path: duelistStrings,
    start: table.start, end: table.end, raw: source.slice(table.start, table.end),
    role: 'preserve-exactly', reason: 'canonical-duelist-export-event-table' } };
}

export function duelistEventReplacement(row, binding, text) {
  if (text === binding.pieces[0].text) return;
  if (/[<>]/u.test(text)) throw new Error(`Unexpected markup in Duelist event: ${row.id}`);
  if (JSON.stringify(messageSlots(text)) !== JSON.stringify(binding.placeholders)) {
    throw new Error(`Changed format placeholders for ${row.id}`);
  }
  return { ...row.context, text: text.trim() };
}

export function duelistEventEdits(readSource, replacements) {
  const alias = new Map();
  for (const { event, variant, text } of replacements) {
    alias.set(event, variant ? { ...alias.get(event), [variant]: text } : text);
  }
  const source = readSource(duelistStrings);
  const dictionary = JSON.stringify([...alias]);
  const insertion = `
DL.displayEvent = (function () {
  const localized = new Map(${dictionary});
  return function (key) {
    const stock = DL.S.events[key];
    const text = localized.get(key);
    return text && typeof text === 'object' ? { ...stock, ...text } : text ?? stock;
  };
})();
`;
  const result = [[duelistStrings, [{ start: source.length, end: source.length, value: insertion }]]];
  for (const [path, count] of consumers) {
    const source = readSource(path);
    const edits = [];
    full(parseScript(source), node => {
      if (node.type !== 'MemberExpression' || source.slice(node.object.start, node.object.end) !== 'DL.S.events') return;
      const key = node.computed ? source.slice(node.property.start, node.property.end) : JSON.stringify(node.property.name);
      edits.push({ start: node.start, end: node.end, value: `DL.displayEvent(${key})` });
    });
    if (edits.length !== count) throw new Error(`Unexpected Duelist event display references: ${path} (${edits.length})`);
    result.push([path, edits]);
  }
  return result;
}
