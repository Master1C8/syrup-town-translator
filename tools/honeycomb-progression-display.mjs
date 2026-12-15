import { simple } from 'acorn-walk';
import { staticText } from './honeycomb-authored.mjs';
import { definitions } from './honeycomb-grouped.mjs';
import { parseScript } from './source-syntax.mjs';

const base = 'scripts/misc/honeycomb/';
export const progressionContent = base + 'honeycomb-content-characters.js';
const progressionScreen = base + 'honeycomb-overlays-progression.js';
const compendium = base + 'honeycomb-scene-title.js';
const keyOf = part => part.key?.name ?? part.key?.value;
const get = (node, key) => node?.properties?.find(part => keyOf(part) === key)?.value;

export function progressionDisplayBindings(source) {
  const tree = parseScript(source);
  const entries = [];
  const preserved = [];
  const controls = new Map();
  const ids = new Set();
  function keep(id, start, end, reason) {
    preserved.push({ id, path: progressionContent, start, end, raw: source.slice(start, end),
      role: 'preserve-exactly', reason });
  }
  function add(scope, record, fields, character, outfit) {
    const key = get(record, 'index')?.value;
    const namespace = 'honeycomb-progression-' + scope + ':' + key;
    if (typeof key !== 'string' || !key || ids.has(namespace)) throw new Error('Invalid progression record: ' + namespace);
    ids.add(namespace);
    for (const field of fields) {
      const node = get(record, field);
      if (!node && field.startsWith('former')) continue;
      const text = staticText(node);
      if (!text || !text.value.trim() || /[<>⟨⟩]/u.test(text.value)) throw new Error('Unexpected progression display field: ' + namespace + ':' + field);
      const id = namespace + ':' + field;
      const start = text.spans[0].start;
      const end = text.spans.at(-1).end;
      for (const range of text.spans) {
        keep(id + ':canonical:' + range.start, range.start, range.end, 'canonical-honeycomb-progression-text');
      }
      entries.push({ row: { id, path: progressionContent, start, end, line: node.loc.start.line,
        reason: 'honeycomb-progression-display', context: { scope, key, field, character, outfit } },
      binding: { mode: 'honeycomb-progression-display', original: text.value, staticSpans: text.spans,
        pieces: text.value.split(/(\r?\n)/u).map((part, i) => i % 2 || !part.trim() ? { fixed: part } : { text: part }) } });
    }
    for (const field of ['index', 'requiresArray', 'exclusiveGroup']) {
      const value = get(record, field);
      if (!value) continue;
      const reason = field === 'index' ? 'honeycomb-progression-key' : 'honeycomb-progression-prerequisite';
      const literals = value.type === 'ArrayExpression' ? value.elements : [value];
      for (const node of literals) {
        if (node?.type !== 'Literal' || typeof node.value !== 'string') {
          throw new Error('Unexpected progression control: ' + namespace + ':' + field);
        }
        const start = node.start + 1;
        const end = node.end - 1;
        controls.set(`${start}:${end}`, reason);
        keep(namespace + ':' + field + ':' + start, start, end, reason);
      }
    }
  }
  for (const [character, definition] of definitions(tree, 'characterArray')) {
    const nodes = get(get(definition, 'progressionTree'), 'nodeArray')?.elements ?? [];
    const fields = ['name', 'description', 'formerName', 'formerDescription'];
    for (const node of nodes) add('node', node, fields, character);
    for (const outfit of get(definition, 'outfitArray')?.elements ?? []) {
      const key = get(outfit, 'index')?.value;
      for (const node of get(outfit, 'treeNodeArray')?.elements ?? []) add('node', node, fields, character, key);
    }
  }
  for (const slot of definitions(tree, 'treeSlotArray').values()) add('slot', slot, ['name']);
  if (!entries.length) throw new Error('Missing Honeycomb progression display records');
  return { entries, preserved, controls };
}

export function progressionDisplayReplacement(row, binding, translated) {
  let index = 0;
  const text = binding.pieces.map(piece => piece.fixed ?? translated[index++]).join('');
  if (text === binding.original) return;
  if (/[<>⟨⟩{}]/u.test(text)) throw new Error('Unexpected Honeycomb progression markup: ' + row.id);
  const { scope, key, field } = row.context;
  return [JSON.stringify([scope, key, field, binding.original]), text];
}

export function vnrProgressionLabelLines(text, stockLines, locale) {
  if (stockLines.length > 1 || !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u.test(text) ||
      typeof Intl.Segmenter !== 'function') return stockLines;
  const graphemes = [...new Intl.Segmenter(locale, { granularity: 'grapheme' }).segment(text)];
  if (graphemes.length < 9) return stockLines;
  const midpoint = graphemes[Math.floor(graphemes.length / 2)].index;
  const words = [...new Intl.Segmenter(locale, { granularity: 'word' }).segment(text)];
  const boundaries = words.slice(1).map(part => part.index);
  const split = boundaries.reduce((best, next) => Math.abs(next - midpoint) < Math.abs(best - midpoint) ? next : best,
    boundaries[0] ?? midpoint);
  return [text.slice(0, split), text.slice(split)];
}

export function progressionDisplayEdits(readSource, replacements, locale) {
  const output = new Map();
  function wrap(path, prefix, expression, suffix, before, after = ')', expected = 1) {
    const source = readSource(path);
    const needle = prefix + expression + suffix;
    const edits = output.get(path) ?? [];
    let count = 0;
    for (let at = source.indexOf(needle); at >= 0; at = source.indexOf(needle, at + needle.length)) {
      const start = at + prefix.length;
      const end = start + expression.length;
      edits.push({ start, end: start, value: before }, { start: end, end, value: after });
      count++;
    }
    if (count !== expected) throw new Error('Unexpected Honeycomb progression display site: ' + needle);
    output.set(path, edits);
  }
  const labels = JSON.stringify(replacements).replaceAll('<', '\\u003c');
  const at = readSource(progressionScreen).indexOf('honeycomb.progressionScreen.labelLineArray = function (name) {');
  if (at < 0) throw new Error('Missing Honeycomb progression label renderer');
  output.set(progressionScreen, [{ start: at, end: at, value: `
const vnrProgressionLabels = new Map(${labels});
function vnrProgressionText(scope, record, field, original) {
  return vnrProgressionLabels.get(JSON.stringify([scope, record?.index, field, original])) ?? original;
}
function vnrProgressionNode(node, field, original) {
  return vnrProgressionText("node", node, field, original);
}
function vnrProgressionSlot(slot, original) {
  return vnrProgressionText("slot", slot, "name", original);
}
function vnrProgressionGenericName(holders, original) {
  const names = [...new Set(holders.map(({ node }) => vnrProgressionNode(node, "name", node.name)))];
  return names.length ? names.join(" / ") : original;
}
function vnrProgressionReviewWords(holder, original) {
  const localized = vnrProgressionNode(holder.node, "description", holder.node.description);
  return localized === holder.node.description ? original : localized;
}
${vnrProgressionLabelLines.toString()}
function vnrProgressionNodeLines(node, original) {
  const text = vnrProgressionNode(node, "name", original);
  const lines = honeycomb.progressionScreen.labelLineArray(text);
  return text === original ? lines : vnrProgressionLabelLines(text, lines, ${JSON.stringify(locale)});
}
` }]);
  const stockLabel = 'var lineArray = honeycomb.progressionScreen.labelLineArray(node.name);';
  const progression = readSource(progressionScreen);
  const labelAt = progression.indexOf(stockLabel);
  if (labelAt < 0 || progression.lastIndexOf(stockLabel) !== labelAt) throw new Error('Unexpected Honeycomb node label call');
  output.get(progressionScreen).push({ start: labelAt, end: labelAt + stockLabel.length,
    value: 'var lineArray = vnrProgressionNodeLines(node, node.name);' });
  wrap(progressionScreen, 'honeycomb.tooltip.heading(', 'node.name', ', view.selected',
    'vnrProgressionNode(node, "name", ');
  wrap(progressionScreen, 'shutNameArray.push(', 'shut.name', ');', 'vnrProgressionNode(shut, "name", ');
  wrap(progressionScreen, '(node == null ? "A rank" : ', 'node.name', ')', 'vnrProgressionNode(node, "name", ');
  wrap(progressionScreen, 'var markup = honeycomb.escapeText(', 'node.description == null ? "" : node.description', ');',
    'vnrProgressionNode(node, "description", ');
  wrap(compendium, 'honeycomb.compendium.nodeCardHead(', 'entry.slot.name', ', entry.name, sameCost',
    'vnrProgressionSlot(entry.slot, ');
  wrap(compendium, 'entry.slot.name, ', 'entry.name', ', sameCost', 'vnrProgressionGenericName(holderArray, ');
  wrap(compendium, 'return ', 'words.charAt(0).toUpperCase() + words.slice(1)', ';', 'vnrProgressionReviewWords(holder, ');
  wrap(compendium, 'honeycomb.escapeText(', 'entry.slot.name', ') + "</div>"', 'vnrProgressionSlot(entry.slot, ');
  wrap(compendium, 'entry.slot == null ? null : ', 'entry.slot.name', ', node.name', 'vnrProgressionSlot(entry.slot, ');
  wrap(compendium, 'entry.slot.name, ', 'node.name', ', honeycomb.compendium.nodeCostText(node)',
    'vnrProgressionNode(node, "name", ');
  for (const [field, expression] of [['description', 'node.description == null ? "" : node.description'],
    ['formerName', 'node.formerName'], ['formerDescription', 'node.formerDescription']]) {
    wrap(compendium, 'honeycomb.escapeText(', expression, ')', 'vnrProgressionNode(node, ' + JSON.stringify(field) + ', ');
  }
  return output;
}
