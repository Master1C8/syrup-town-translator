import { full } from 'acorn-walk';
import { displayTextPieces } from './inventory-display.mjs';
import { parseScript } from './source-syntax.mjs';

export const modEditorSource = 'scripts/misc/modding.js';
const fieldLabels = ['label', 'x_label', 'y_label', 'display'];
const dropdowns = new Set(['dropdown', 'dropdownCustom', 'dropdownNoRefresh']);
const tooltipTokens = String.raw`<br\s*/?>|&(?:#\d+|#x[\da-fA-F]+|[a-zA-Z]+);|\?location xxx;|'(?:statusQuo|Repeat|Wall|mini|feral)'|#FFFFFF|\b(?:raiseTrust|setTrust|addFlag|removeFlag|eval|F)\b|\([?!]\)|\btrue/false\b`;
const commandTooltipTokens = String.raw`\b(?:SP|TRANS|EVENT|EVAL|T|IM|FINISH|CANCEL|raiseMoney|addItem|changeLocation)\b|\bpassTime\(\)|\((?:sp|t)\)|\b(?:finish|cancel|event)(?= command\b)`;
const tooltipControls = new RegExp(`(${tooltipTokens})`, 'gu');
const commandTooltipControls = new RegExp(`(${tooltipTokens}|${commandTooltipTokens})`, 'gu');

function property(node, name) {
  if (node?.type !== 'ObjectExpression') return;
  return node.properties.find(field => field.type === 'Property' && !field.computed &&
    (field.key.name ?? field.key.value) === name)?.value;
}

function* editorFields(tree) {
  const config = tree.body.flatMap(node => node.declarations ?? [])
    .find(node => node.id.name === 'tabConfig')?.init;
  if (config?.type !== 'ObjectExpression') throw new Error('Missing v14 mod editor schema');
  for (const { value: tab } of config.properties) {
    const card = property(tab, 'card');
    for (const mode of ['overview', 'editor']) {
      const fields = property(card, mode);
      if (fields?.type === 'ArrayExpression') yield* fields.elements;
    }
  }
}

export function modEditorLabels(source) {
  const spans = new Map();
  function add(node) {
    if (node?.type !== 'Literal' || typeof node.value !== 'string' ||
        !/\p{L}/u.test(node.value) || /[<>&{}]/u.test(node.value)) return;
    spans.set(`${node.start + 1}:${node.end - 1}`, node.value);
  }
  for (const field of editorFields(parseScript(source))) {
    for (const key of fieldLabels) {
      const value = property(field, key);
      add(key === 'display' && value?.type === 'ArrowFunctionExpression' ? value.body : value);
    }
    const options = property(field, 'options');
    const values = property(field, 'values');
    // createInputFromType sends the option label to textContent and the separate value to storage.
    if (dropdowns.has(property(field, 'inputType')?.value) && options?.type === 'ArrayExpression' &&
        values?.type === 'ArrayExpression' && options.elements.length === values.elements.length) {
      for (const option of options.elements) add(option);
    }
  }
  return spans;
}

export function modEditorTooltips(source) {
  const tree = parseScript(source);
  const array = tree.body.flatMap(node => node.declarations ?? []).find(node => node.id.name === 'tooltipArray')?.init;
  if (array?.type !== 'ArrayExpression') throw new Error('Missing v14 mod editor tooltips');
  const entries = [];
  const preserved = [];
  function add(node, context, controls = tooltipControls) {
    const value = node?.type === 'Literal' ? node.value :
      node?.type === 'TemplateLiteral' && !node.expressions.length ? node.quasis[0].value.cooked : undefined;
    if (typeof value !== 'string' || !/\p{L}/u.test(value) || /[<>]/u.test(value.replace(/<br\s*\/?>/gu, ''))) return;
    const start = node.start + 1;
    const end = node.end - 1;
    const raw = source.slice(start, end);
    if (raw !== value && (controls !== commandTooltipControls || raw.replaceAll('\\"', '"') !== value)) return;
    const id = `mod-editor-tooltip:${start}:${end}`;
    for (const match of raw.matchAll(controls)) {
      const from = start + match.index;
      preserved.push({ id: `${id}:control:${from}`, path: modEditorSource, start: from, end: from + match[0].length,
        raw: match[0], role: 'preserve-exactly', reason: 'mod-editor-tooltip-token' });
    }
    entries.push({ row: { id, path: modEditorSource, start, end, line: node.loc.start.line,
      reason: 'mod-editor-tooltip', context },
      binding: { mode: 'mod-editor-tooltip', quote: source[node.start], pieces: displayTextPieces(raw, controls) } });
  }
  for (const item of array.elements) add(property(item, 'text'), { source: 'tooltipArray', key: property(item, 'index')?.value });
  for (const field of editorFields(tree)) add(property(field, 'tooltip'), { source: 'tabConfig', key: property(field, 'key')?.value });
  full(tree, node => {
    if (node.type !== 'AssignmentExpression' || node.operator !== '=' || node.left.type !== 'MemberExpression' ||
        node.left.computed || node.left.property.name !== 'tooltip' || node.left.object.type !== 'MemberExpression' ||
        node.left.object.computed || node.left.object.property.name !== 'dataset') return;
    add(node.right, { source: 'dataset.tooltip' });
  });
  const commandHints = tree.body.find(node => node.type === 'FunctionDeclaration' && node.id.name === 'processLine');
  if (commandHints) {
    const display = commandHints.body.body.find(node => node.type === 'ExpressionStatement' &&
      node.expression.type === 'AssignmentExpression' && node.expression.left.object?.name === 'suggestionData' &&
      node.expression.left.property?.name === 'tooltip' && node.expression.right.name === 'tooltipText');
    if (!display) throw new Error('Missing v14 command tooltip display');
    full(commandHints.body, node => {
      if (node.type === 'AssignmentExpression' && node.operator === '=' && node.left.name === 'tooltipText' && node.end < display.start) {
        add(node.right, { source: 'processLine' }, commandTooltipControls);
      }
    });
  }
  return { entries, preserved };
}
