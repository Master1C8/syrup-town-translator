import { createHash } from 'node:crypto';
import { fullAncestor } from 'acorn-walk';
import { parseScript } from './source-syntax.mjs';

export const dialogSources = [
  'scripts/gameplay/diggy.js',
  'scripts/gameplay/data.story.js',
  'scripts/gameplay/savedata.js',
  'scripts/gameplay/title.js',
  'scripts/misc/modding.js',
  ...['deckbuilder', 'duel', 'sound-picker'].map(name => 'scripts/misc/duelist/engine/js/ui/' + name + '.js'),
];
export const modDialogSource = 'scripts/misc/modding.js';

const methods = new Set(['alert', 'confirm', 'prompt']);
const stringLiteral = node => node?.type === 'Literal' && typeof node.value === 'string';
const slots = text => (text.match(/\{(?:arg|command)\d+\}/gu) ?? []).sort();
const lockPattern = /sp \{arg\d+\};|\?location sourceName;|scripts\/characters\/\{arg\d+\}\.js/gu;
const jsString = text => JSON.stringify(text).replaceAll('<', '\\u003c');

function reviewedDomMessage(path, scope, node) {
  if (node.type !== 'AssignmentExpression' || node.operator !== '=' || node.left.type !== 'MemberExpression' ||
      node.left.computed) return;
  const { object, property } = node.left;
  if (path === 'scripts/gameplay/savedata.js' && scope === 'generateSave' && property.name === 'innerHTML' &&
      object.type === 'CallExpression' && object.callee.object?.name === 'document' &&
      object.callee.property?.name === 'getElementById' && object.arguments[0]?.name === 'buttonName' &&
      ['LOAD', 'DELETE'].includes(node.right.value)) return { argument: node.right, html: true };
  if (path === 'scripts/gameplay/savedata.js' && scope === 'saveTXT' && property.name === 'innerHTML' &&
      object.name === 'downloadLink' && node.right.value === 'Download File') return { argument: node.right, html: true };
  if (path === 'scripts/gameplay/diggy.js' && scope === 'diggyPowerTick' && property.name === 'textContent' &&
      object.name === 'chip' && node.right.type === 'ConditionalExpression') return { argument: node.right.consequent, html: false };
}

export function browserDialogParts(node) {
  if (stringLiteral(node)) return [{ text: node.value, start: node.start + 1, end: node.end - 1 }];
  if (node?.type === 'TemplateLiteral') {
    return node.quasis.flatMap((quasi, index) => [
      { text: quasi.value.cooked, start: quasi.start, end: quasi.end },
      ...(index < node.expressions.length ? [{ operand: node.expressions[index], conversion: 'template' }] : []),
    ]);
  }
  if (node?.type !== 'BinaryExpression' || node.operator !== '+') return;
  const left = browserDialogParts(node.left);
  if (left) return [...left, ...(browserDialogParts(node.right) ?? [{ operand: node.right, conversion: 'addition' }])];
  if (stringLiteral(node.right)) return [{ operand: node.left, conversion: 'addition' }, ...browserDialogParts(node.right)];
}

export function browserDialogBindings(path, source) {
  const entries = [];
  const preserved = [];
  const counts = new Map();
  function add(argument, scope, method, dom) {
    const parts = browserDialogParts(argument);
    if (!parts) return;
    // Branches that supply English agreement need a separate pluralized message contract.
    if (parts.some(({ operand }) => operand?.type === 'ConditionalExpression' &&
        stringLiteral(operand.consequent) && stringLiteral(operand.alternate))) return;
    const staticSpans = parts.filter(part => part.text !== undefined);
    if (!staticSpans.some(part => /\p{L}/u.test(part.text)) || staticSpans.some(part => /[{}]/u.test(part.text))) return;
    const operands = [];
    const controls = [];
    const original = parts.map(part => {
      if (part.text !== undefined) return part.text;
      const { start, end } = part.operand;
      operands.push({ start, end, conversion: part.conversion });
      return '{arg' + operands.length + '}';
    }).join('').replace(lockPattern, original => {
      controls.push(original);
      return '{command' + controls.length + '}';
    });
    const key = JSON.stringify([path, scope, method, original]);
    const ordinal = (counts.get(key) ?? 0) + 1;
    counts.set(key, ordinal);
    const id = 'browser-dialog:' + createHash('sha256').update(key).digest('hex').slice(0, 24) + ':' + ordinal;
    for (const [index, { start, end }] of operands.entries()) {
      preserved.push({ id: id + ':operand:' + (index + 1), path, start, end, raw: source.slice(start, end),
        role: 'preserve-exactly', reason: 'browser-dialog-interpolation' });
    }
    const pieces = original.split(/(\r\n|\n|\r)/u).map(text => text.trim() ? { text } : { fixed: text });
    entries.push({ row: { id, path, start: argument.start, end: argument.end, line: argument.loc.start.line,
      reason: dom ? 'dom-display-message' : 'browser-dialog-message', context: { method, scope, controls: controls.length ? controls : undefined } },
      binding: { mode: 'browser-dialog', original, pieces, staticSpans, operands, controls, placeholders: slots(original), ...(dom?.html && { html: true }) } });
  }
  fullAncestor(parseScript(source), (node, _, ancestors) => {
    const scope = ancestors.findLast(part => part.type === 'FunctionDeclaration')?.id.name ?? 'module';
    const dom = reviewedDomMessage(path, scope, node);
    if (dom) add(dom.argument, scope, 'display', dom);
    if (node.type === 'CallExpression' && !node.optional) {
      const { callee } = node;
      const method = callee.type === 'Identifier' ? callee.name :
        callee.type === 'MemberExpression' && !callee.computed && callee.object.name === 'window' ? callee.property.name : undefined;
      if (methods.has(method)) add(node.arguments[0], scope, method);
    }
    if (path !== modDialogSource || scope !== 'createGenericCard') return;
    // Both assignments feed the same confirm call. The existing isOrphan guard selects the message.
    if (node.type === 'VariableDeclarator' && node.id.name === 'confirmMsg') add(node.init, scope, 'confirm');
    if (node.type === 'AssignmentExpression' && node.operator === '=' && node.left.name === 'confirmMsg') add(node.right, scope, 'confirm');
  });
  return { entries, preserved };
}

export function browserDialogEdits(row, binding, translated) {
  let index = 0;
  let text = binding.pieces.map(piece => piece.fixed ?? translated[index++]).join('');
  if (text === binding.original) return [];
  if (/[{}]/u.test(text.replace(/\{(?:arg|command)\d+\}/gu, '')) ||
      JSON.stringify(slots(text)) !== JSON.stringify(binding.placeholders)) {
    throw new Error('Changed browser dialog placeholders: ' + row.id);
  }
  text = text.replace(/\{command(\d+)\}/gu, (_, slot) => binding.controls[Number(slot) - 1]);
  if (binding.html) text = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  if (!binding.operands.length) return [{ start: row.start, end: row.end, value: jsString(text) }];
  const edits = [];
  let cursor = row.start;
  let prefix = '(values => ' + jsString(text) + '.replace(/\\{arg(\\d+)\\}/gu, (_, slot) => values[Number(slot) - 1]))([';
  for (const { start, end, conversion } of binding.operands) {
    const template = conversion === 'template';
    edits.push({ start: cursor, end: start, value: prefix + (template ? '`$' + '{(' : '("" + (') });
    cursor = end;
    prefix = template ? ')}`,' : ')),';
  }
  edits.push({ start: cursor, end: row.end, value: prefix + '])' });
  return edits;
}
