import { simple } from 'acorn-walk';
import { parseFragment } from 'parse5';
import { browserDialogParts } from './browser-dialogs.mjs';
import { definitions } from './honeycomb-grouped.mjs';
import { parseScript } from './source-syntax.mjs';

const base = 'scripts/misc/honeycomb/';
export const progressionMessagesScreen = base + 'honeycomb-overlays-progression.js';
export const progressionRules = base + 'honeycomb-progression.js';
const stock = new Map([
  [progressionMessagesScreen, [
    ['summary', `'<div class="hcTreeSummaryLine hcTiny hcMuted">' + takenCount + " taken &middot; " + openCount + " open &middot; " + honeycomb.progression.spentOn(characterIndex) + " invested</div>"`,
      ['taken', 'open', 'invested'], '<div class="hcTreeSummaryLine hcTiny hcMuted">', '</div>'],
    ['rank', '"Rank " + view.rank + " / " + view.rankMaximum', ['rank', 'maximum']],
    ['lock-branch', `'<div class="hcTooltipNote hcTooltipWarning">Taking this locks off: ' + honeycomb.escapeText(shutNameArray.join(", ")) + "</div>"`,
      ['nodes'], '<div class="hcTooltipNote hcTooltipWarning">', '</div>'],
    ['free-price', '"Free"', []],
    ['price', 'cost + " XP"', ['cost']],
    ['free-cost', '"Free."', []],
    ['cost-personal', '"Costs " + cost + " XP, all from " + name + "."', ['cost', 'pool']],
    ['cost-global', '"Costs " + cost + " XP, from the global pool."', ['cost']],
    ['cost-split', '"Costs " + cost + " XP: " + own + " from " + name + ", " + (cost - own) + " from the global pool."',
      ['cost', 'personal', 'pool', 'global']],
    ['refund', '(node == null ? "A rank" : node.name) + " given back. Refunded " + undone.refunded + " XP."', ['node', 'refund']],
    ['reset-refund', '"Every node given back. " + refunded + " XP returned."', ['refund']],
    ['reset-empty', '"Nothing to reset."', []],
  ]],
  [progressionRules, [
    ['refused-choice', '"Locked: " + view.excludedBy.name + " was chosen instead. Give it back to open this."', ['node']],
    ['refused-sealed', '"Sealed off by an earlier choice."', []],
  ]],
]);
const placeholder = /\{([a-z]+)\}/gu;
const compact = source => source.replace(/\r?\n[\t ]*/g, ' ');
const textContent = html => parseFragment(html).childNodes.map(node => node.value ?? '').join('');
const field = (entry, name) => entry.properties.find(part => (part.key?.name ?? part.key?.value) === name)?.value;

export function progressionMessageBindings(path, source) {
  const tree = parseScript(source);
  const specs = new Map(stock.get(path).map(spec => [spec[1], spec]));
  const entries = new Map();
  function add(key, node, keys, prefix = '', suffix = '', refusalIndex) {
    const parts = browserDialogParts(node);
    if (!parts) throw new Error('Missing Honeycomb progression message expression: ' + key);
    const spans = [];
    const operands = [];
    let original = parts.map(part => {
      if (part.text !== undefined) {
        spans.push({ start: part.start, end: part.end });
        return part.text;
      }
      const { start, end } = part.operand;
      const label = keys[operands.length];
      operands.push({ start, end, label });
      return '{' + label + '}';
    }).join('');
    if (keys.length !== operands.length || !original.startsWith(prefix) || !original.endsWith(suffix)) {
      throw new Error('Unexpected progression message shape: ' + key);
    }
    if (prefix) original = textContent(original.slice(prefix.length, -suffix.length));
    const id = 'honeycomb-progression-message:' + key;
    if (entries.has(id)) throw new Error('Duplicate progression message: ' + id);
    entries.set(id, { row: { id, path, start: node.start, end: node.end, line: node.loc.start.line,
      reason: 'honeycomb-progression-message', context: { message: key } },
    binding: { mode: 'honeycomb-progression-message', original, pieces: [{ text: original }], placeholders: keys,
      operands, prefix, suffix, refusalIndex, staticSpans: spans } });
  }
  function candidate(node) {
    const spec = specs.get(compact(source.slice(node.start, node.end)));
    if (!spec) return;
    const [key, , keys, prefix, suffix] = spec;
    add(key, node, keys, prefix, suffix);
  }
  simple(tree, { Literal: candidate, BinaryExpression: candidate });
  if (entries.size !== specs.size) throw new Error('Missing stock Honeycomb progression message: ' + path);
  if (path === progressionRules) {
    const refusals = definitions(tree, 'progressionRefusalArray');
    if (refusals.size !== 7) throw new Error('Unexpected stock Honeycomb refusal table');
    for (const [key, node] of refusals) add('refused-' + key, field(node, 'text'), [], '', '', key);
  }
  return [...entries.values()];
}

export function progressionMessageReplacement(row, binding, text) {
  if (text === binding.original) return;
  const labels = [...text.matchAll(placeholder)].map(match => match[1]).sort();
  if (/[{}<>]/u.test(text.replace(placeholder, '')) ||
      JSON.stringify(labels) !== JSON.stringify(binding.placeholders.toSorted())) {
    throw new Error('Changed Honeycomb progression message placeholders: ' + row.id);
  }
  return { row, binding, text };
}

export function progressionMessageEdits(source, selected) {
  const edits = [];
  const refusals = [];
  for (const { row, binding, text } of selected) {
    if (binding.refusalIndex !== undefined) {
      refusals.push([JSON.stringify([binding.refusalIndex, binding.original]), text]);
      continue;
    }
    const { operands, prefix, suffix } = binding;
    const recipe = prefix ? 'honeycomb.escapeText(' + JSON.stringify(text) + ')' : JSON.stringify(text);
    const expression = 'const vnrProgressionMessage = ' + recipe +
      '.replace(/\\{([a-z]+)\\}/g, (_, label) => vnrProgressionValues[label]);';
    edits.push({ start: row.start, end: row.start,
      value: '(() => { const vnrProgressionValues = {}; const vnrProgressionEnglish = (' });
    for (const { start, end, label } of operands) {
      edits.push({ start, end: start, value: '(vnrProgressionValues.' + label + ' = (' },
        { start: end, end, value: '))' });
    }
    edits.push({ start: row.end, end: row.end,
      value: '); if (Object.values(vnrProgressionValues).some(value => value !== null && typeof value === "object")) return vnrProgressionEnglish; ' +
        expression + ' return ' + JSON.stringify(prefix) + ' + vnrProgressionMessage + ' +
        JSON.stringify(suffix) + '; })()' });
  }
  if (refusals.length) {
    const anchor = 'honeycomb.progression.refusalText = function (reasonIndex) {';
    const at = source.indexOf(anchor);
    const stockReturn = 'return mapping == null ? "" : mapping.text;';
    const start = source.indexOf(stockReturn, at);
    if (at < 0 || start < 0 || source.indexOf(stockReturn, start + stockReturn.length) >= 0) {
      throw new Error('Unexpected Honeycomb progression refusal renderer');
    }
    edits.push({ start: at, end: at, value: 'const vnrProgressionRefusals = new Map(' + JSON.stringify(refusals) + ');\n' },
      { start: start + stockReturn.indexOf('mapping.text'), end: start + stockReturn.indexOf('mapping.text'),
        value: 'vnrProgressionRefusals.get(JSON.stringify([reasonIndex, mapping.text])) ?? ' });
  }
  return edits;
}
