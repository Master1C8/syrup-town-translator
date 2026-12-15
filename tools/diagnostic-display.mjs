import { createHash } from 'node:crypto';
import { fullAncestor } from 'acorn-walk';
import { browserDialogParts } from './browser-dialogs.mjs';
import { displayTextPieces } from './inventory-display.mjs';
import { parseScript } from './source-syntax.mjs';

export const diagnosticSource = 'scripts/index.js';
const valueSlot = '{value}';
const nameTokens = /(\b(?:mayor|shopkeep|carpenter)F\b)/u;
const escapeDiagnosticText = text => text.replace(/[&<>?!]/gu, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '?': '&#63;', '!': '&#33;',
})[char]);
const js = value => JSON.stringify(value).replaceAll('<', '\\u003c');

export function diagnosticBindings(source) {
  const diagnose = parseScript(source).body.find(node => node.type === 'FunctionDeclaration' && node.id.name === 'diagnostic');
  const branch = diagnose?.body.body.find(node => node.type === 'SwitchStatement' && node.discriminant.name === 'goof');
  const sink = diagnose?.body.body.find(node => node.type === 'ExpressionStatement' &&
    node.expression.callee?.name === 'writeSpecial' && node.expression.arguments[0]?.name === 'message')?.expression.arguments[0];
  if (!branch || !sink) throw new Error('Missing v14 diagnostic switch or display');
  const entries = [];
  const preserved = [];
  const aliases = new Map();
  for (const choice of branch.cases) {
    const key = choice.test?.value ?? 'default';
    let ordinal = 0;
    fullAncestor(choice, (node, _, ancestors) => {
      if (node.type !== 'AssignmentExpression' || node.left.name !== 'message') return;
      if (node.operator !== '=' || ancestors.at(-2)?.type !== 'ExpressionStatement') {
        throw new Error('Unexpected diagnostic message assignment: ' + key);
      }
      const value = node.right;
      const { start, end } = value;
      const raw = source.slice(start, end);
      const stock = browserDialogParts(value);
      if (!stock || stock.some(part => /[<>{}\r\n]/u.test(part.text ?? ''))) {
        throw new Error('Unexpected diagnostic message text: ' + key);
      }
      const id = 'diagnostic-display:' + createHash('sha256').update(key).digest('hex').slice(0, 16) + ':' + ++ordinal;
      preserved.push({ id: id + ':source', path: diagnosticSource, start, end, raw, role: 'preserve-exactly',
        reason: 'canonical-diagnostic-message' });
      if (value.value === 'renamingRoom') return;
      const original = stock.map(part => part.text ?? valueSlot).join('');
      const parts = original.split(valueSlot);
      if (parts.length > 2) throw new Error('Unexpected diagnostic operand count: ' + key);
      const operand = stock.find(part => part.operand)?.operand;
      const placeholders = operand ? [valueSlot] : [];
      const pieces = displayTextPieces(original, nameTokens);
      for (const part of stock) if (part.text) aliases.set(`${part.start}:${part.end}`, id);
      entries.push({ row: { id, path: diagnosticSource, start, end, line: value.loc.start.line,
        reason: 'diagnostic-display-message', context: { code: key, outcome: ordinal } },
        binding: { mode: 'diagnostic-display', original, pieces, placeholders, assignment: [node.start, node.end],
          ...(operand && { operandEdgeLengths: parts.map(text => text.length),
            operands: [{ expression: source.slice(operand.start, operand.end) }] }) } });
    });
  }
  return { entries, preserved, aliases, declaration: diagnose.body.start + 1, sink };
}

export function diagnosticMessageEdits(row, binding, translated) {
  let index = 0;
  const parts = binding.pieces.map(piece => piece.fixed ?? translated[index++]);
  const text = parts.join('');
  if (text === binding.original) return [];
  if (text.split(valueSlot).length !== binding.placeholders.length + 1 || /[{}]/u.test(text.replace(valueSlot, ''))) {
    throw new Error('Changed diagnostic display placeholder: ' + row.id);
  }
  const display = parts.map((part, i) => binding.pieces[i].text === undefined ? part : escapeDiagnosticText(part)).join('');
  const [start, end] = binding.assignment;
  // Keep the original assignment and capture its evaluated value once for the display call.
  return [{ start, end: start, value: 'vnrDiagnosticCopy = [' },
    { start: end, end, value: `, ${js(display)}, ${js(binding.operandEdgeLengths ?? null)}]` }];
}

export function diagnosticRendererEdits(binding) {
  const { declaration, sink } = binding;
  const helper = function vnrDiagnosticText(copy, text) {
    if (!copy || copy[0] !== text) return text;
    const [, display, edges] = copy;
    if (!edges) return display;
    const value = text.slice(edges[0], text.length - edges[1]);
    return display.replace('{value}', () => escapeDiagnosticText(value));
  };
  return [
    { start: declaration, end: declaration, value: `\n\tlet vnrDiagnosticCopy;\n\tconst escapeDiagnosticText = ${escapeDiagnosticText.toString()};\n\t${helper.toString()}\n` },
    { start: sink.start, end: sink.start, value: 'vnrDiagnosticText(vnrDiagnosticCopy, ' },
    { start: sink.end, end: sink.end, value: ')' },
  ];
}
