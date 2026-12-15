import { parse } from 'acorn';
import { honeycombLeadingDescriptors, validateDescriptionPlaceholders } from './honeycomb-display.mjs';

// The selector is an already evaluated string operand of the original formatter.
const leadingVariants = new Map([
  ['honeycomb-effect:cleanse:1', [1, 'Remove all statuses', 'Remove all negative statuses', 'all', 'negative']],
  ['honeycomb-effect:gainResource:2', [1, 'Lose ', 'Gain ', 'lose', 'gain']],
  ['honeycomb-value:resource:describe:1', [1, 'your total ', 'your ', 'maximum', 'current']],
  ['honeycomb-value:debuffCount:describe:1', [1, 'the debuff stacks on ', 'the number of debuffs on ', 'stacks', 'count']],
  ['honeycomb-value:debuffCount:describePer:1', [1, 'debuff stack on ', 'debuff on ', 'stacks', 'count']],
]);
const embeddedVariants = new Map([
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
  ['honeycomb-effect:takeChest:2', [2, '.', '" and " + relic.name + "."', 'gold-only', null]],
  ['honeycomb-value:eventTimesSeen:describe:1', [1, ' this run', '', 'run', 'default']],
  ['honeycomb-condition:atRank:describe:1', [2, 'back', 'front', 'back', 'front']],
  ['honeycomb-condition:atRank:describe:2', [3, 'back', 'front', 'back', 'front']],
  ['honeycomb-condition:onSide:describe:1', [1, 'an ally', 'an enemy', 'ally', 'enemy']],
]);

export function honeycombVariantBindings(supported, source) {
  const parents = new Map(honeycombLeadingDescriptors(source, new Set(leadingVariants.keys()))
    .map(entry => [entry.row.id, entry]));
  const entries = [];
  for (const [parent, [slot, consequent, alternate, trueKey, falseKey]] of [...embeddedVariants, ...leadingVariants]) {
    if (supported.has(parent) && parents.has(parent)) throw new Error('Duplicate Honeycomb variant parent: ' + parent);
    const descriptor = supported.get(parent) ?? parents.get(parent);
    const operand = descriptor?.binding.operands[slot - 1];
    if (!operand) throw new Error('Missing Honeycomb variant descriptor: ' + parent);
    const { expression, start } = operand;
    const node = parse(expression, { ecmaVersion: 'latest' }).body[0]?.expression;
    const actualAlternate = node?.alternate && (falseKey === null
      ? expression.slice(node.alternate.start, node.alternate.end) : node.alternate.value);
    if (node?.type !== 'ConditionalExpression' || node.consequent.value !== consequent ||
        actualAlternate !== alternate || node.end !== expression.length) {
      throw new Error('Unexpected Honeycomb variant selector: ' + parent);
    }
    const token = '{arg' + slot + '}';
    const placeholders = descriptor.binding.placeholders.filter(key => key !== token);
    for (const [branch, key] of [[node.consequent, trueKey], [node.alternate, falseKey]]) {
      if (key === null) continue;
      const span = { start: start + branch.start + 1, end: start + branch.end - 1 };
      const original = descriptor.binding.pieces[0].text.replace(token, () => branch.value);
      const row = { ...descriptor.row, ...span, id: parent + ':variant:' + key,
        reason: 'honeycomb-description-variant', context: { ...descriptor.row.context, parent, variant: key } };
      const staticSpans = branch === node.consequent && parents.has(parent)
        ? [span, ...descriptor.binding.staticSpans] : [span];
      entries.push({ row, binding: { mode: 'honeycomb-description-variant', parent, selector: slot - 1,
        english: branch.value, pieces: [{ text: original }], placeholders, staticSpans } });
    }
  }
  return { entries, parents };
}

export function honeycombVariantReplacement(row, binding, text) {
  if (text === binding.pieces[0].text) return;
  validateDescriptionPlaceholders(row, binding, text);
  return [binding.selector, binding.english, text];
}
