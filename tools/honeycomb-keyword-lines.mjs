import { simple } from 'acorn-walk';
import { parseScript } from './source-syntax.mjs';
import { definitions } from './honeycomb-grouped.mjs';
import { honeycombCards, honeycombEffects } from './honeycomb-display.mjs';

export const keywordTooltip = 'scripts/misc/honeycomb/honeycomb-tooltip.js';
const property = (object, name) => object?.properties?.find(part => part.key?.name === name)?.value;
const span = (path, node) => ({ path, start: node.start + 1, end: node.end - 1 });

export function honeycombKeywordLines(cards, effects) {
  const program = parseScript(cards);
  const line = program.body.find(({ expression }) => expression?.left?.object?.name === 'honeycomb' &&
    expression.left.property?.name === 'cardTextKeywordLineArray')?.expression.right;
  const keywords = definitions(program, 'keywordArray');
  const exhaust = definitions(parseScript(effects), 'effectArray').get('exhaustSelf');
  const literal = property(exhaust, 'describe')?.body?.body[0]?.argument;
  if (line?.elements?.length !== 7 || literal?.value !== 'Exhaust.') throw new Error('Unexpected Honeycomb keyword line');
  return line.elements.map(node => {
    const name = node.value;
    const same = [...keywords].filter(([, value]) => property(value, 'name')?.value === name);
    if (typeof name !== 'string' || same.length !== 1) throw new Error('Unexpected Honeycomb keyword name: ' + name);
    const [[key, definition]] = same;
    const display = span(honeycombCards, property(definition, 'name'));
    const spans = [span(honeycombCards, node), display];
    if (name === 'Exhaust') spans.push(span(honeycombEffects, literal));
    return { row: { ...display, id: 'honeycomb-keyword-line:' + key, line: node.loc.start.line,
      reason: 'honeycomb-keyword-heading', context: { keyword: key } },
    binding: { mode: 'honeycomb-keyword-heading', pieces: [{ text: name }], staticSpans: spans } };
  });
}

export function honeycombKeywordReplacement(row, binding, target) {
  if (target === binding.pieces[0].text) return;
  if (/[<>⟨⟩{}]/u.test(target)) throw new Error('Unexpected markup in Honeycomb keyword heading: ' + row.id);
  return [binding.pieces[0].text, target.trim(), row.context.keyword];
}

export function vnrHcKeywordHeadline(markup, stock, names, escape) {
  const breakAt = markup.indexOf('<br>');
  const end = breakAt < 0 ? markup.length : breakAt;
  const line = markup.slice(0, end);
  const pattern = /([ \t]*)(?:(<span class="hcKeyword" style="[^"]*">)([^<]+)(<\/span>)|([^<.]+))\./gu;
  let cursor = 0;
  let result = '';
  for (const match of line.matchAll(pattern)) {
    const [raw, whitespace, open, wrapped, close, bare] = match;
    const name = wrapped ?? bare;
    if (match.index !== cursor || !stock.includes(name)) return markup;
    const translated = names.get(name);
    result += translated === undefined ? raw : whitespace + (open ?? '') + escape(translated) + (close ?? '') + '.';
    cursor += raw.length;
  }
  return cursor === line.length ? result + markup.slice(end) : markup;
}

export function honeycombKeywordEdits(cards, tooltip, labels) {
  const tree = parseScript(cards);
  const formatter = tree.body.find(({ expression }) => expression?.left?.object?.name === 'honeycomb' &&
    expression.left.property?.name === 'cardTextMarkup');
  const argument = formatter?.expression.right.body.body.at(-1)?.argument;
  if (argument?.name !== 'markup') throw new Error('Missing Honeycomb keyword markup formatter');
  let title;
  const tooltipTree = parseScript(tooltip);
  const panel = tooltipTree.body.find(({ expression }) => expression?.left?.object?.property?.name === 'tooltip' &&
    expression.left.property?.name === 'keywordPanel');
  if (!panel) throw new Error('Missing Honeycomb keyword panel');
  simple(panel, {
    CallExpression(node) {
      if (tooltip.slice(node.start, node.end) === 'honeycomb.escapeText(keyword.name)') title = node.arguments[0];
    },
  });
  if (!title) throw new Error('Missing Honeycomb keyword panel heading');
  return {
    cards: [
      { start: formatter.start, end: formatter.start, value: `
${vnrHcKeywordHeadline.toString()}
const vnrHcHeadlineNames = new Map(${JSON.stringify(labels).replaceAll('<', '\\u003c')});
const vnrHcHeadlineKeys = new Map(${JSON.stringify(labels.map(([name, , key]) => [key, name])).replaceAll('<', '\\u003c')});
function vnrHcHeadlineName(original, key) {
  return vnrHcHeadlineKeys.get(key) === original ? vnrHcHeadlineNames.get(original) ?? original : original;
}
` },
      { start: argument.start, end: argument.start, value: 'vnrHcKeywordHeadline(' },
      { start: argument.end, end: argument.end, value: ', honeycomb.cardTextKeywordLineArray, vnrHcHeadlineNames, honeycomb.escapeText)' },
    ],
    tooltip: [
      { start: title.start, end: title.start, value: 'vnrHcHeadlineName(' },
      { start: title.end, end: title.end, value: ', keyword.index)' },
    ],
  };
}
