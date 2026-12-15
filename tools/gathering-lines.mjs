import { fullAncestor } from 'acorn-walk';
import { messageSlots } from './duelist-display.mjs';
import { parseScript } from './source-syntax.mjs';

export const gatheringSource = 'scripts/items/pickups.js';
export const gatheringMarkerPrefix = '__VNG_';
const nameSlot = '{character}';

export function gatheringLineBindings(source) {
  const entries = [];
  const keys = new Set();
  fullAncestor(parseScript(source), (node, _, parents) => {
    if (node.type !== 'CallExpression' || node.callee.name !== 'writeHTML' ||
        !parents.some(parent => parent.type === 'FunctionDeclaration' && parent.id.name === 'gatherEvent')) return;
    const [argument] = node.arguments;
    if (argument?.type !== 'BinaryExpression' || argument.operator !== '+' ||
        argument.left.type !== 'BinaryExpression' || argument.left.operator !== '+') return;
    const { left, right } = argument;
    const expression = left.right;
    if (source.slice(expression.start, expression.end) !== 'characterTarget.index') return;
    if (left.left.type !== 'TemplateLiteral' || left.left.expressions.length ||
        right.type !== 'TemplateLiteral' || right.expressions.length) throw new Error('Unexpected gathering name interpolation');
    const [before] = left.left.quasis;
    const [after] = right.quasis;
    const prefix = /(?:^|\n)[\t ]*t (You stumbled onto |With )$/.exec(source.slice(before.start, before.end))?.[1];
    const suffix = /^F([^\r\n]+)/.exec(source.slice(after.start, after.end))?.[1];
    if (!prefix || !suffix || /[<>;\\]|\$\{/u.test(suffix)) throw new Error('Unexpected gathering narration command');
    const branch = parents.findLast(parent => parent.type === 'SwitchCase')?.test?.value ?? 'bonus';
    if (typeof branch !== 'string' || keys.has(branch)) throw new Error(`Duplicate gathering narration: ${branch}`);
    keys.add(branch);
    const first = { start: before.end - prefix.length, end: before.end };
    const last = { start: after.start, end: after.start + 1 + suffix.length };
    const id = `gathering-line:${branch}`;
    const row = { id, path: gatheringSource, start: first.start, end: last.end,
      line: expression.loc.start.line, reason: 'gathering-character-narration', context: { branch } };
    entries.push({ row, binding: { mode: 'gathering-character-narration', pieces: [{ text: prefix + nameSlot + suffix }],
      placeholders: [nameSlot], first, last,
      staticSpans: [{ start: first.start, end: first.start + prefix.trimEnd().length }, last] },
    protectedName: { id: `${id}:character-token`, path: gatheringSource, start: first.end, end: last.start + 1,
      raw: source.slice(first.end, last.start + 1), role: 'preserve-exactly', reason: 'gathering-character-codename' } });
  });
  return entries;
}

export function gatheringLineEdits(row, binding, text, markers) {
  if (text === binding.pieces[0].text) return [];
  const slots = messageSlots(text);
  if (slots.length !== 1 || slots[0] !== nameSlot || text.includes(gatheringMarkerPrefix)) {
    throw new Error(`Invalid character placeholder for ${row.id}`);
  }
  const id = String(markers.size + 1);
  markers.set(id, text.trim().replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;'));
  return [
    { ...binding.first, value: `${gatheringMarkerPrefix}${id}A__` },
    { start: binding.last.start + 1, end: binding.last.end, value: `${gatheringMarkerPrefix}${id}Z__` },
  ];
}
