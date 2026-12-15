import { full } from 'acorn-walk';
import { parseScript } from './source-syntax.mjs';
import { definitions, honeycombStatuses } from './honeycomb-grouped.mjs';
import { honeycombCards, honeycombEffects } from './honeycomb-display.mjs';

const base = 'scripts/misc/honeycomb/';

export function statusDisplayBindings(source) {
  const program = parseScript(source);
  const table = program.body.find(({ expression }) => expression?.left?.object?.name === 'honeycomb' &&
    expression.left.property?.name === 'statusArray')?.expression.right;
  if (table?.type !== 'ArrayExpression') throw new Error('Missing Honeycomb status registry');
  const preserved = { id: 'honeycomb-status:canonical-registry', path: honeycombStatuses, start: table.start, end: table.end,
    raw: source.slice(table.start, table.end), role: 'preserve-exactly', reason: 'canonical-honeycomb-status-registry' };
  const entries = [];
  for (const [status, definition] of definitions(program, 'statusArray')) {
    const get = key => definition.properties.findLast(property => property.key?.name === key)?.value;
    const node = get('name');
    if (node?.type !== 'Literal' || typeof node.value !== 'string') throw new Error(`Unexpected Honeycomb status name: ${status}`);
    if (get('isDebuff')?.value === true && !/[{}⟨⟩\r\n]/u.test(node.value)) continue;
    const start = node.start + 1;
    const end = node.end - 1;
    entries.push({ row: { id: `honeycomb-status:${status}:name`, path: honeycombStatuses, start, end,
      line: node.loc.start.line, reason: 'honeycomb-status-display', context: { status, field: 'name' } },
    binding: { mode: 'honeycomb-status-display', pieces: [{ text: node.value }], staticSpans: [{ start, end }] } });
  }
  return { entries, preserved };
}

export function statusDisplayReplacement(row, binding, text) {
  if (text === binding.pieces[0].text) return undefined;
  if (/[{}⟨⟩<>]/u.test(text)) throw new Error(`Injected markup in Honeycomb status name: ${row.id}`);
  return [row.context.status, [binding.pieces[0].text, text.trim()]];
}

export function vnrHcStatusHighlight(piece, keyword, pattern, replacement) {
  if (!keyword.status) return undefined;
  const definition = honeycomb.findDefinition(honeycomb.statusArray, keyword.index);
  const localized = vnrHcStatusLabel(definition);
  if (!localized || localized === keyword.name) return undefined;
  const text = honeycomb.escapeText(localized).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const contiguous = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u.test(localized);
  const word = contiguous ? text : `(?<![\\p{L}\\p{M}\\p{N}_])${text}(?![\\p{L}\\p{M}\\p{N}_])`;
  const match = new RegExp(`${word}|${pattern.source}`, 'gu');
  return piece.split(/(<[^>]*>)/g).map((part, index) => index % 2 ? part :
    part.replace(match, value => replacement.replace('$1', () => value))).join('');
}

function locate(source, anchor) {
  const start = source.indexOf(anchor);
  if (start < 0 || start !== source.lastIndexOf(anchor)) throw new Error(`Unexpected Honeycomb status read: ${anchor}`);
  return start;
}

export function statusFormatterEdits(source, replacements, grouped) {
  const at = locate(source, 'honeycomb.statusDescription = function (definition');
  const map = JSON.stringify([...replacements, ...grouped.map(([key, pair]) => [key.slice('honeycomb-group-status:'.length), pair])])
    .replaceAll('<', '\\u003c');
  const edits = [{ start: at, end: at, value: `const vnrHcStatusLabels = new Map(${map});
function vnrHcStatusLabel(definition) {
  const pair = vnrHcStatusLabels.get(definition?.index);
  return pair && pair[0] === definition.name ? pair[1] : definition?.name;
}
function vnrHcStatusKeyword(keyword) {
  if (!keyword?.status) return keyword;
  const status = honeycomb.findDefinition(honeycomb.statusArray, keyword.index);
  if (!status) return keyword;
  const name = vnrHcStatusLabel(status);
  return name === keyword.name ? keyword : { ...keyword, name };
}
function vnrHcStatusRecord(original, definition) {
  if (vnrHcFrames && definition) {
    const localized = vnrHcStatusLabel(definition);
    if (localized !== definition.name) vnrHcFrames.push({ english: original, localized });
  }
  return original;
}
${vnrHcStatusHighlight.toString()}
` }];
  return edits;
}

export function statusDisplayEdits(readSource, replacements, grouped) {
  const result = new Map([[honeycombStatuses, statusFormatterEdits(readSource(honeycombStatuses), replacements, grouped)]]);
  function editsFor(path) {
    if (!result.has(path)) result.set(path, []);
    return result.get(path);
  }
  function wrap(path, anchor, expression, prefix, suffix) {
    const start = locate(readSource(path), anchor) + anchor.indexOf(expression);
    const end = start + expression.length;
    editsFor(path).push({ start, end: start, value: prefix, order: 1 }, { start: end, end, value: suffix, order: -1 });
  }
  const keywordPanel = 'honeycomb.tooltip.keywordPanel = function (keyword) {';
  const panel = locate(readSource(base + 'honeycomb-tooltip.js'), keywordPanel) + keywordPanel.length;
  editsFor(base + 'honeycomb-tooltip.js').push({ start: panel, end: panel, value: '\n  keyword = vnrHcStatusKeyword(keyword);' });
  wrap(base + 'honeycomb-tooltip.js', 'honeycomb.tooltip.heading(definition.name, definition.colorHint,\r\n\t\t\t\tstacks',
    'definition.name', 'vnrHcStatusLabel(definition) ?? ', '');
  for (const [file, anchor] of [
    ['honeycomb-ui.js', 'honeycomb.escapeText(status.name)'], ['honeycomb-overlays-lab.js', 'honeycomb.escapeText(status.name)'],
    ['honeycomb-scene-title.js', 'startingArray[statusIndex].stacks + " " + status.name'],
    ['honeycomb-overlays-combat.js', 'status == null ? statusIndex : status.name'],
  ]) wrap(base + file, anchor, 'status.name', '(vnrHcStatusLabel(status) ?? ', ')');
  wrap(base + 'honeycomb-scene-title.js', 'honeycomb.escapeText(name) + "</div>" +\r\n\t\t\t\t\t(name !== owned.index',
    'name)', '(owned.table === "statusArray" && definition != null ? vnrHcStatusLabel(definition) : undefined) ?? ', '');
  const cardHighlight = 'piece.replace(pattern, replacement)';
  wrap(honeycombCards, cardHighlight, cardHighlight, 'vnrHcStatusHighlight(piece, keyword, pattern, replacement) ?? (', ')');
  const effects = readSource(honeycombEffects);
  const groupedStart = locate(effects, 'honeycomb.describeInflictionPart = function');
  full(parseScript(effects), node => {
    if (node.type === 'MemberExpression' && node.object.name === 'status' && node.property.name === 'name' && node.start < groupedStart) {
      editsFor(honeycombEffects).push({ start: node.start, end: node.start, value: 'vnrHcStatusRecord(', order: 1 },
        { start: node.end, end: node.end, value: ', status)', order: -1 });
    }
  });
  wrap(honeycombEffects, 'return "stacks of " + value.status;', 'value.status', 'vnrHcStatusRecord(', ', honeycomb.findDefinition(honeycomb.statusArray, value.status))');
  return result;
}
