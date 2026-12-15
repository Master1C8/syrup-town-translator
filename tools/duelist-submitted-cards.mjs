import { cardRuleBinding } from './duelist-card-rules.mjs';
import { parseScript } from './source-syntax.mjs';

export const duelistSubmittedDecks = 'scripts/misc/duelist/player-decks.js';

// The only v14 submitted rule whose displayed wording differs after the stock
// creator's fixer. Match the complete normalized line at the renderer.
const normalizedRules = new Map([
  ['Equip - Monster: Equipped Monster has +1 cost.', 'Equip - Monster: Equipped Monster costs 1 more.'],
]);

function fields(node) {
  if (node?.type !== 'ObjectExpression') throw new Error('Expected a stock Duelist submission object');
  const result = new Map();
  for (const property of node.properties) {
    const key = property.key?.name ?? property.key?.value;
    if (property.type !== 'Property' || property.computed || property.kind !== 'init' ||
        typeof key !== 'string' || result.has(key)) throw new Error('Unexpected stock Duelist submission property');
    result.set(key, property.value);
  }
  return result;
}

export function submittedCardBindings(source) {
  const declarations = parseScript(source).body.flatMap(node => node.declarations ?? [])
    .filter(node => node.id.name === 'duelistPlayerDecks');
  if (declarations.length !== 1) throw new Error('Expected one stock Duelist submissions table');
  const entries = [];
  const displaySpans = new Map();
  const preserved = new Map();
  const codes = new Set();
  for (const [deck, definition] of fields(declarations[0].init)) {
    const custom = fields(definition).get('custom');
    if (!/^[A-Za-z0-9]+$/.test(deck) || custom?.type !== 'ArrayExpression') {
      throw new Error(`Unexpected stock Duelist submission deck: ${deck}`);
    }
    for (const record of custom.elements) {
      const design = fields(record);
      const id = design.get('id')?.value;
      const card = fields(design.get('card'));
      const name = card.get('name');
      const rules = card.get('text');
      const art = card.get('art');
      const picture = design.get('pic');
      if (!Number.isSafeInteger(id) || id < 1 || typeof name?.value !== 'string' || !name.value.trim() ||
          (art && typeof art.value !== 'string') ||
          (picture && typeof picture.value !== 'string') ||
          typeof rules?.value !== 'string') throw new Error(`Unexpected stock Duelist card: ${deck}:${id}`);
      // The host supplies ref "player:" + deck. creator.duelCards strips punctuation from ref.
      const code = `_madeplayer${deck}N${id}`;
      if (codes.has(code)) throw new Error(`Duplicate stock Duelist card code: ${code}`);
      codes.add(code);
      const start = name.start + 1;
      const end = name.end - 1;
      const row = {
        id: `duelist-submitted-card:${deck}:${id}:name`,
        path: duelistSubmittedDecks, start, end, line: name.loc.start.line,
        raw: source.slice(start, end), reason: 'duelist-submitted-card-display-name', context: { deck, cardId: id, code },
      };
      displaySpans.set(`${start}:${end}`, row.id);
      if (picture) preserved.set(`${picture.start + 1}:${picture.end - 1}`, 'duelist-submission-card-art-path');
      // The stock duel path registers the picture but never passes the creator's art notes to the card entry.
      if (art) preserved.set(`${art.start + 1}:${art.end - 1}`, 'duelist-submission-creator-art-note');
      entries.push({ row, binding: { mode: 'duelist-card-name', code, pieces: [{ text: name.value.trim() }] } });

      const rulesStart = rules.start + 1;
      const rulesEnd = rules.end - 1;
      const rulesSpan = `${rulesStart}:${rulesEnd}`;
      const lines = rules.value.replaceAll('\r', '').split('\n').map(line => line.trim().replace(/^-\s+/, '• '));
      const ruleKeys = new Set();
      for (const [index, line] of lines.entries()) {
        if (!line || /^(Recipe|Cook):/i.test(line)) continue;
        for (const [part, original] of line.split('|').entries()) {
          const phrase = original.trim();
          const binding = cardRuleBinding(code, 'part', normalizedRules.get(phrase) ?? phrase);
          if (!binding || ruleKeys.has(binding.key)) continue;
          ruleKeys.add(binding.key);
          const ruleId = `duelist-submitted-card:${deck}:${id}:rule:${index + 1}:${part + 1}`;
          if (!displaySpans.has(rulesSpan)) displaySpans.set(rulesSpan, ruleId);
          entries.push({
            row: {
              id: ruleId, path: duelistSubmittedDecks, start: rulesStart, end: rulesEnd, line: rules.loc.start.line,
              raw: source.slice(rulesStart, rulesEnd), reason: 'duelist-submitted-card-rule-display',
              context: { deck, cardId: id, code, ruleLine: index + 1, part: part + 1 },
            },
            binding,
          });
        }
      }
      if (!ruleKeys.size) preserved.set(rulesSpan, 'duelist-submission-recipe-source');
    }
  }
  return { entries, displaySpans, preserved };
}
