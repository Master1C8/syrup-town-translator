import { parse } from 'acorn';
import { validateDescriptionPlaceholders } from './honeycomb-display.mjs';

// The selector is an already evaluated string operand of the original formatter.
const variants = new Map([
  ['honeycomb-effect:damage:2', [5, ' have ', ' has ', 'you', 'other']],
  ['honeycomb-effect:spreadStatus:1', [1, '', 'part of ', 'all', 'partial']],
  ['honeycomb-effect:swapHealthAndStatus:1', [2,
    ' Then spend Temporary Health to heal until health is full.', '', 'heal', 'default']],
  ['honeycomb-effect:addCardToPile:1', [3, "the enemies' ", 'your ', 'enemy', 'player']],
  ['honeycomb-effect:summon:1', [3, ' to fight for the party.', ' to fight against the party.', 'party', 'opposition']],
  ['honeycomb-effect:gainMaxHealth:1', [2, ' for the rest of the run.', '.', 'run', 'default']],
  ['honeycomb-effect:stealCard:1', [1, 'discard pile.', 'draw pile.', 'discard', 'draw']],
  ['honeycomb-effect:loseMaxHealth:1', [2, ' for the rest of the run.', '.', 'run', 'default']],
  ['honeycomb-effect:addRandomPoolCard:1', [2, '. It has Exhaust.', '.', 'exhaust', 'default']],
  ['honeycomb-value:eventTimesSeen:describe:1', [1, ' this run', '', 'run', 'default']],
  ['honeycomb-condition:atRank:describe:1', [2, 'back', 'front', 'back', 'front']],
  ['honeycomb-condition:atRank:describe:2', [3, 'back', 'front', 'back', 'front']],
  ['honeycomb-condition:onSide:describe:1', [1, 'an ally', 'an enemy', 'ally', 'enemy']],
]);

export function honeycombVariantBindings(supported) {
  const entries = [];
  for (const [parent, [slot, consequent, alternate, trueKey, falseKey]] of variants) {
    const descriptor = supported.get(parent);
    const operand = descriptor?.binding.operands[slot - 1];
    if (!operand) throw new Error('Missing Honeycomb variant descriptor: ' + parent);
    const { expression, start } = operand;
    const node = parse(expression, { ecmaVersion: 'latest' }).body[0]?.expression;
    if (node?.type !== 'ConditionalExpression' || node.consequent.value !== consequent ||
        node.alternate.value !== alternate || node.end !== expression.length) {
      throw new Error('Unexpected Honeycomb variant selector: ' + parent);
    }
    const token = '{arg' + slot + '}';
    const placeholders = descriptor.binding.placeholders.filter(key => key !== token);
    for (const [branch, key] of [[node.consequent, trueKey], [node.alternate, falseKey]]) {
      const span = { start: start + branch.start + 1, end: start + branch.end - 1 };
      const original = descriptor.binding.pieces[0].text.replace(token, () => branch.value);
      const row = { ...descriptor.row, ...span, id: parent + ':variant:' + key,
        reason: 'honeycomb-description-variant', context: { ...descriptor.row.context, parent, variant: key } };
      entries.push({ row, binding: { mode: 'honeycomb-description-variant', parent, selector: slot - 1,
        english: branch.value, pieces: [{ text: original }], placeholders, staticSpans: [span] } });
    }
  }
  return entries;
}

export function honeycombVariantReplacement(row, binding, text) {
  if (text === binding.pieces[0].text) return;
  validateDescriptionPlaceholders(row, binding, text);
  return [binding.selector, binding.english, text];
}
