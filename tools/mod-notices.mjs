import { fullAncestor } from 'acorn-walk';
import { browserDialogParts, modDialogSource } from './browser-dialogs.mjs';
import { parseScript } from './source-syntax.mjs';

const pluralForms = ['zero', 'one', 'two', 'few', 'many', 'other'];
const slots = text => (text.match(/\{(?:count|list)\}/gu) ?? []).sort();
const specifications = [
  ['cleared', 'notifyModsCleared', 'names', 'alert'],
  ['missing', 'warnAboutMissingMods', 'missing', 'alert'],
  ['assigned', 'bulkUploadExpressions', 'assigned', 'initializer'],
  ['skipped', 'bulkUploadExpressions', 'skipped', 'append'],
];

function noticeSites(source) {
  const tree = parseScript(source);
  const result = new Map();
  fullAncestor(tree, (node, _, chain) => {
    const scope = chain.findLast(parent => parent.type === 'FunctionDeclaration')?.id.name;
    let site;
    let message;
    if (node.type === 'CallExpression' && node.callee.name === 'alert') {
      site = 'alert';
      message = node.arguments[0];
    } else if (node.type === 'VariableDeclarator' && node.id.name === 'msg') {
      site = 'initializer';
      message = node.init;
    } else if (node.type === 'AssignmentExpression' && node.operator === '+=' && node.left.name === 'msg') {
      site = 'append';
      message = node.right;
    }
    const spec = specifications.find(([, owner, , kind]) => owner === scope && site === kind);
    if (!spec) return;
    const [key, , list] = spec;
    if (result.has(key)) throw new Error('Multiple stock mod notices: ' + key);
    const parts = browserDialogParts(message);
    if (!parts) throw new Error('Missing stock mod notice: ' + key);
    const count = list + '.length';
    let listExpression;
    let one = '';
    let other = '';
    for (const part of parts) {
      if (part.text !== undefined) {
        one += part.text;
        other += part.text;
        continue;
      }
      const operand = part.operand;
      const raw = source.slice(operand.start, operand.end);
      if (raw === count) {
        one += '{count}';
        other += '{count}';
        continue;
      }
      if (operand.type === 'CallExpression' && operand.callee.object?.name === list &&
          operand.callee.property?.name === 'join' && operand.arguments.length === 1 &&
          operand.arguments[0].type === 'Literal' && typeof operand.arguments[0].value === 'string') {
        listExpression = raw;
        one += '{list}';
        other += '{list}';
        continue;
      }
      const test = operand.test && source.slice(operand.test.start, operand.test.end);
      if (operand.type !== 'ConditionalExpression' || (test !== 'plural' && test !== count + ' === 1') ||
          operand.consequent.type !== 'Literal' || typeof operand.consequent.value !== 'string' ||
          operand.alternate.type !== 'Literal' || typeof operand.alternate.value !== 'string') {
        throw new Error('Unexpected stock mod notice operand: ' + key);
      }
      one += (test === 'plural' ? operand.alternate : operand.consequent).value;
      other += (test === 'plural' ? operand.consequent : operand.alternate).value;
    }
    result.set(key, { key, count, listExpression, start: message.start, end: message.end, line: message.loc.start.line, one, other,
      staticSpans: parts.filter(part => part.text !== undefined).map(({ start, end }) => ({ start, end })) });
  });
  if (result.size !== specifications.length) throw new Error('Incomplete stock mod notice coverage');
  return result;
}

export function modNoticeBindings(source) {
  const entries = [];
  const preserved = [];
  for (const { key, start, end, line, one, other, staticSpans } of noticeSites(source).values()) {
    preserved.push({ id: 'mod-notice:' + key + ':canonical', path: modDialogSource, start, end,
      raw: source.slice(start, end), role: 'preserve-exactly', reason: 'canonical-mod-notice', bindingId: 'mod-notice:' + key + ':other' });
    for (const plural of pluralForms) {
      const original = plural === 'one' ? one : other;
      const pieces = original.split(/(\r\n|\n|\r)/u).map(text => text.trim() ? { text } : { fixed: text });
      entries.push({ row: { id: 'mod-notice:' + key + ':' + plural, path: modDialogSource, start, end, line,
        reason: 'mod-notice-message', context: { notice: key, plural } },
      binding: { mode: 'mod-notice', original, pieces, placeholders: slots(original), staticSpans: plural === 'other' ? staticSpans : [] } });
    }
  }
  return { entries, preserved };
}

export function modNoticeReplacement(row, binding, translated) {
  let index = 0;
  const text = binding.pieces.map(piece => piece.fixed ?? translated[index++]).join('');
  if (text === binding.original) return;
  if (/[{}]/u.test(text.replace(/\{(?:count|list)\}/gu, '')) || JSON.stringify(slots(text)) !== JSON.stringify(binding.placeholders)) {
    throw new Error('Changed mod notice placeholders: ' + row.id);
  }
  return [row.context.notice + ':' + row.context.plural, text];
}

export function vnrModNotice(formats, plurals, numbers, key, count, list, fallback) {
  const text = formats.get(key + ':' + plurals.select(count)) ?? formats.get(key + ':other');
  if (text === undefined) return fallback();
  const entries = list?.();
  return text.replace(/\{(count|list)\}/gu, (_, slot) => slot === 'count' ? numbers.format(count) : entries);
}

export function modNoticeEdits(source, replacements, locale) {
  const data = JSON.stringify(replacements).replaceAll('<', '\\u003c');
  const language = JSON.stringify(locale);
  const edits = [{ start: 0, end: 0, value: vnrModNotice.toString() + '\n' +
    'const vnrModNoticeFormats = new Map(' + data + ');\n' +
    'const vnrModNoticePlurals = new Intl.PluralRules(' + language + ');\n' +
    'const vnrModNoticeNumbers = new Intl.NumberFormat(' + language + ');\n' }];
  const selected = new Set(replacements.map(([key]) => key.split(':')[0]));
  for (const { key, count, listExpression, start, end } of noticeSites(source).values()) {
    if (!selected.has(key)) continue;
    edits.push({ start, end: start, value: 'vnrModNotice(vnrModNoticeFormats, vnrModNoticePlurals, vnrModNoticeNumbers, ' +
      JSON.stringify(key) + ', ' + count + ', ' + (listExpression ? '() => ' + listExpression : 'undefined') + ', () => (' },
    { start: end, end, value: '))' });
  }
  return edits;
}
