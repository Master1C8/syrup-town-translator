import { parseScript } from './source-syntax.mjs';

export const duelistSubmittedDecks = 'scripts/misc/duelist/player-decks.js';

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
  const names = new Map();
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
      const art = card.get('art');
      const picture = design.get('pic');
      if (!Number.isSafeInteger(id) || id < 1 || typeof name?.value !== 'string' || !name.value.trim() ||
          (art && typeof art.value !== 'string') ||
          (picture && typeof picture.value !== 'string')) throw new Error(`Unexpected stock Duelist card: ${deck}:${id}`);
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
      names.set(`${start}:${end}`, row.id);
      if (picture) preserved.set(`${picture.start + 1}:${picture.end - 1}`, 'duelist-submission-card-art-path');
      // The stock duel path registers the picture but never passes the creator's art notes to the card entry.
      if (art) preserved.set(`${art.start + 1}:${art.end - 1}`, 'duelist-submission-creator-art-note');
      entries.push({ row, binding: { mode: 'duelist-card-name', code, pieces: [{ text: name.value.trim() }] } });
    }
  }
  return { entries, names, preserved };
}
