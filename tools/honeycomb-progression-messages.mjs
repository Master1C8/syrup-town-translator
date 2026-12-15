import { simple } from 'acorn-walk';
import { parseFragment } from 'parse5';
import { browserDialogParts } from './browser-dialogs.mjs';
import { definitions } from './honeycomb-grouped.mjs';
import { parseScript } from './source-syntax.mjs';

const base = 'scripts/misc/honeycomb/';
export const progressionMessagesScreen = base + 'honeycomb-overlays-progression.js';
export const progressionRules = base + 'honeycomb-progression.js';
export const progressionReview = base + 'honeycomb-scene-title.js';
export const progressionReviewData = base + 'honeycomb-content-characters.js';
const routePrefix = '<div class="hcTooltipNote">';
const routeSuffix = '</div>';
const routeExpression = `'${routePrefix}' + route.stepCount + " step" + (route.stepCount === 1 ? "" : "s") + " away &mdash; the way is lit.${routeSuffix}"`;
const plurals = ['zero', 'one', 'two', 'few', 'many', 'other'];
const stock = new Map([
  [progressionMessagesScreen, [
    ['summary', `'<div class="hcTreeSummaryLine hcTiny hcMuted">' + takenCount + " taken &middot; " + openCount + " open &middot; " + honeycomb.progression.spentOn(characterIndex) + " invested</div>"`,
      ['taken', 'open', 'invested'], '<div class="hcTreeSummaryLine hcTiny hcMuted">', '</div>'],
    ['rank', '"Rank " + view.rank + " / " + view.rankMaximum', ['rank', 'maximum']],
    ['rank-taken', '"Taken"', []],
    ['lock-branch', `'<div class="hcTooltipNote hcTooltipWarning">Taking this locks off: ' + honeycomb.escapeText(shutNameArray.join(", ")) + "</div>"`,
      ['nodes'], '<div class="hcTooltipNote hcTooltipWarning">', '</div>'],
    ['free-price', '"Free"', []],
    ['price', 'cost + " XP"', ['cost']],
    ['free-cost', '"Free."', []],
    ['cost-pool-fallback', '"their own"', []],
    ['cost-personal', '"Costs " + cost + " XP, all from " + name + "."', ['cost', 'pool']],
    ['cost-global', '"Costs " + cost + " XP, from the global pool."', ['cost']],
    ['cost-split', '"Costs " + cost + " XP: " + own + " from " + name + ", " + (cost - own) + " from the global pool."',
      ['cost', 'personal', 'pool', 'global']],
    ['refund', '(node == null ? "A rank" : node.name) + " given back. Refunded " + undone.refunded + " XP."', ['node', 'refund']],
    ['refund-rank-fallback', '"A rank"', []],
    ['reset-refund', '"Every node given back. " + refunded + " XP returned."', ['refund']],
    ['reset-empty', '"Nothing to reset."', []],
  ]],
  [progressionRules, [
    ['refused-choice', '"Locked: " + view.excludedBy.name + " was chosen instead. Give it back to open this."', ['node']],
    ['refused-sealed', '"Sealed off by an earlier choice."', []],
  ]],
  [progressionReview, [
    ['review-only', `'<div class="hcTiny hcDim">Only ' + honeycomb.escapeText(holderArray.map(function (holder) { return holder.character.name; }).join(", ")) + "</div>"`,
      ['characters'], '<div class="hcTiny hcDim">', '</div>'],
    ['review-outfit', `'<div class="hcTiny hcMuted">Added by the ' + honeycomb.escapeText(entry.outfitName) + " outfit</div>"`,
      ['outfit'], '<div class="hcTiny hcMuted">', '</div>'],
  ]],
  [progressionReviewData, [
    ['review-generic-name', '"Generic nodes"', []],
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
  let route;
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
    const raw = compact(source.slice(node.start, node.end));
    if (path === progressionMessagesScreen && raw === routeExpression) {
      if (route) throw new Error('Duplicate Honeycomb progression route hint');
      route = node;
      return;
    }
    const spec = specs.get(raw);
    if (!spec) return;
    const [key, , keys, prefix, suffix] = spec;
    add(key, node, keys, prefix, suffix);
  }
  simple(tree, { Literal: candidate, BinaryExpression: candidate });
  if (entries.size !== specs.size) throw new Error('Missing stock Honeycomb progression message: ' + path);
  if (path === progressionMessagesScreen) {
    if (!route) throw new Error('Missing stock Honeycomb progression route hint');
    const parts = browserDialogParts(route);
    const [count, agreement] = parts.filter(part => part.operand).map(part => part.operand);
    if (source.slice(count?.start, count?.end) !== 'route.stepCount' ||
        agreement?.type !== 'ConditionalExpression' || agreement.alternate.value !== 's') {
      throw new Error('Unexpected progression step count');
    }
    const staticSpans = parts.filter(part => part.text !== undefined).map(({ start, end }) => ({ start, end }));
    staticSpans.push({ start: agreement.alternate.start + 1, end: agreement.alternate.end - 1 });
    for (const plural of plurals) {
      const id = 'honeycomb-progression-message:route:' + plural;
      const original = '{count} ' + (plural === 'one' ? 'step' : 'steps') + ' away — the way is lit.';
      entries.set(id, { row: { id, path, start: route.start, end: route.end, line: route.loc.start.line,
        reason: 'honeycomb-progression-message', context: { message: 'route', plural } },
      binding: { mode: 'honeycomb-progression-message', original, pieces: [{ text: original }], placeholders: ['count'],
        route: { start: count.start, end: count.end }, staticSpans: plural === 'other' ? staticSpans : [] } });
    }
  }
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

export function vnrProgressionRouteText(english, count, formats, pluralRule, numberFormat, escape) {
  const recipe = formats.get(pluralRule.select(count)) ?? formats.get('other');
  return recipe === undefined ? english : '<div class="hcTooltipNote">' +
    escape(recipe.replace('{count}', () => numberFormat.format(count))) + '</div>';
}

export function progressionMessageEdits(source, selected, locale = 'en') {
  const edits = [];
  const refusals = [];
  const routes = [];
  for (const { row, binding, text } of selected) {
    if (binding.route) {
      routes.push({ row, binding, text });
      continue;
    }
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
  if (routes.length) {
    const [{ row, binding }] = routes;
    const formats = JSON.stringify(routes.map(entry => [entry.row.context.plural, entry.text])).replaceAll('<', '\\u003c');
    const language = JSON.stringify(locale);
    edits.push({ start: 0, end: 0, value: vnrProgressionRouteText.toString() + '\n' +
      'const vnrProgressionRouteFormats = new Map(' + formats + ');\n' +
      'const vnrProgressionRoutePlural = new Intl.PluralRules(' + language + ');\n' +
      'const vnrProgressionRouteNumber = new Intl.NumberFormat(' + language + ');\n' },
    { start: row.start, end: row.start, value: '(() => { let vnrProgressionSteps; const english = (' },
    { start: binding.route.start, end: binding.route.start, value: '(vnrProgressionSteps = ' },
    { start: binding.route.end, end: binding.route.end, value: ')' },
    { start: row.end, end: row.end, value: '); return vnrProgressionRouteText(english, vnrProgressionSteps, ' +
      'vnrProgressionRouteFormats, vnrProgressionRoutePlural, vnrProgressionRouteNumber, honeycomb.escapeText); })()' });
  }
  return edits;
}
