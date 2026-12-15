import { simple } from 'acorn-walk';
import { parseScript } from './source-syntax.mjs';
import { definitions } from './honeycomb-grouped.mjs';
import { honeycombCards, honeycombEffects } from './honeycomb-display.mjs';

export const keywordTooltip = 'scripts/misc/honeycomb/honeycomb-tooltip.js';
const characterContent = 'scripts/misc/honeycomb/honeycomb-content-characters.js';
const property = (object, name) => object?.properties?.find(part => (part.key?.name ?? part.key?.value) === name)?.value;
const span = (path, node) => ({ path, start: node.start + 1, end: node.end - 1 });

export function honeycombKeywordLines(cards, effects, characters) {
  const program = parseScript(cards);
  const line = program.body.find(({ expression }) => expression?.left?.object?.name === 'honeycomb' &&
    expression.left.property?.name === 'cardTextKeywordLineArray')?.expression.right;
  const keywords = definitions(program, 'keywordArray');
  const exhaust = definitions(parseScript(effects), 'effectArray').get('exhaustSelf');
  const literal = property(exhaust, 'describe')?.body?.body[0]?.argument;
  if (line?.elements?.length !== 7 || literal?.value !== 'Exhaust.') throw new Error('Unexpected Honeycomb keyword line');
  const headings = line.elements.map(node => {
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
  const mechanics = characters ? definitions(parseScript(characters), 'mechanicArray') : new Map();
  const used = new Set(headings.map(({ row }) => row.context.keyword));
  const labels = [];
  for (const [path, definitions] of [[honeycombCards, keywords], [characterContent, mechanics]]) {
    for (const [key, definition] of definitions) {
      if (used.has(key)) continue;
      const name = property(definition, 'name');
      if (name?.type !== 'Literal' || typeof name.value !== 'string' || !name.value.trim()) continue;
      const display = span(path, name);
      labels.push({ row: { ...display, id: `honeycomb-keyword-label:${key}`, line: name.loc.start.line,
        reason: 'honeycomb-keyword-display-name', context: { keyword: key, heading: false } },
      binding: { mode: 'honeycomb-keyword-heading', pieces: [{ text: name.value }], staticSpans: [display] } });
      used.add(key);
    }
  }
  return [...headings, ...labels];
}

export function honeycombKeywordReplacement(row, binding, target) {
  if (target === binding.pieces[0].text) return;
  if (/[<>⟨⟩{}]/u.test(target)) throw new Error('Unexpected markup in Honeycomb keyword heading: ' + row.id);
  return [binding.pieces[0].text, target.trim(), row.context.keyword, row.context.heading !== false];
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
  const titles = [];
  const tooltipTree = parseScript(tooltip);
  const panel = tooltipTree.body.find(({ expression }) => expression?.left?.object?.property?.name === 'tooltip' &&
    expression.left.property?.name === 'keywordPanel');
  if (!panel) throw new Error('Missing Honeycomb keyword panel');
  simple(panel, {
    CallExpression(node) {
      if (tooltip.slice(node.start, node.end) === 'honeycomb.escapeText(keyword.name)') titles.push(node.arguments[0]);
    },
  });
  if (titles.length !== 1) throw new Error('Missing Honeycomb keyword panel heading');
  simple(tooltipTree, {
    CallExpression(node) {
      const title = node.arguments[0]?.alternate;
      if (node.callee.object?.object?.name === 'honeycomb' && node.callee.object?.property?.name === 'tooltip' &&
          node.callee.property?.name === 'heading' && title && tooltip.slice(title.start, title.end) === 'keyword.name') {
        titles.push(title);
      }
    },
  });
  return {
    cards: [
      { start: formatter.start, end: formatter.start, value: `
${vnrHcKeywordHeadline.toString()}
const vnrHcHeadlineNames = new Map(${JSON.stringify(labels.filter(([, , , heading]) => heading !== false)).replaceAll('<', '\\u003c')});
const vnrHcHeadlineKeys = new Map(${JSON.stringify(labels.map(([name, translation, key]) => [key, [name, translation]])).replaceAll('<', '\\u003c')});
function vnrHcHeadlineName(original, key) {
  const pair = vnrHcHeadlineKeys.get(key);
  return pair?.[0] === original ? pair[1] : original;
}
` },
      { start: argument.start, end: argument.start, value: 'vnrHcKeywordHeadline(' },
      { start: argument.end, end: argument.end, value: ', honeycomb.cardTextKeywordLineArray, vnrHcHeadlineNames, honeycomb.escapeText)' },
    ],
    tooltip: titles.flatMap(title => [
      { start: title.start, end: title.start, value: 'vnrHcHeadlineName(' },
      { start: title.end, end: title.end, value: ', keyword.index)' },
    ]),
  };
}
