import { fullAncestor } from 'acorn-walk';
import { parseScript } from './source-syntax.mjs';

const owners = new Set(['deckReveal', 'freeDuelScreen', 'opponentsScreen', 'showFreeDuel', 'storyDuel', 'showOpponents']);
const deleteLabels = new Set(['Delete', 'Tap again to delete']);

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
      if (owner === 'freeDuelScreen' && key === 'label') add(node.value);
    }
    if (node.type === 'AssignmentExpression' && node.left.object?.name === 'del' &&
        node.left.property?.name === 'textContent' && node.right.value === 'Tap again to delete') add(node.right);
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
