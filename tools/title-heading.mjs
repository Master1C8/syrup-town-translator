import { parseScript } from './source-syntax.mjs';

export const titleSource = 'scripts/gameplay/title.js';

function unique(source, fragment) {
  const start = source.indexOf(fragment);
  if (start < 0 || source.lastIndexOf(fragment) !== start) throw new Error('Unexpected v14 title source: ' + fragment);
  return start;
}

export function titleHeadingBinding(source) {
  const declarations = parseScript(source).body.flatMap(node => node.declarations ?? []);
  const value = declarations.find(node => node.id.name === 'title')?.init;
  if (value?.type !== 'Literal' || value.value !== 'Syrup Town') throw new Error('Unexpected v14 title heading');
  const preserved = [];
  const aliases = new Set();
  const controls = new Set();
  for (const name of ['landscapeResult', 'mobileResult']) {
    const layout = declarations.find(node => node.id.name === name)?.init;
    const labels = layout?.elements?.map(slot => slot.elements?.[0].value).join('');
    if (labels !== 'SyrupTownversion') throw new Error('Unexpected v14 title layout: ' + name);
    const { start, end } = layout;
    preserved.push({ id: 'title-heading:' + name, path: titleSource, start, end, raw: source.slice(start, end),
      role: 'preserve-exactly', reason: 'canonical-title-layout' });
    for (const slot of layout.elements) {
      const { start, end, value: label } = slot.elements[0];
      const spans = label === 'version' ? controls : aliases;
      spans.add(`${start + 1}:${end - 1}`);
    }
  }
  const start = value.start + 1;
  const end = value.end - 1;
  const row = { id: 'title-heading', path: titleSource, start, end, line: value.loc.start.line,
    reason: 'animated-title-heading', context: { glossaryId: 'syrup-syrup-town' } };
  aliases.add(`${start}:${end}`);
  preserved.push({ ...row, id: 'title-heading:source', raw: source.slice(start, end),
    role: 'preserve-exactly', reason: 'canonical-title-name' });
  return { row, binding: { mode: 'title-heading', pieces: [{ text: 'Syrup' }, { fixed: ' ' }, { text: 'Town' }] },
    preserved, aliases, controls };
}

function vnrTitleLayout(stock, heading, locale, portrait) {
  const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(locale) : null;
  const originalRows = [stock.slice(0, 5), stock.slice(5, -1)];
  const baseSize = portrait ? 27 : 7;
  const rows = heading.flatMap((line, row) => {
    const slots = originalRows[row];
    const glyphs = segmenter ? [...segmenter.segment(line)].map(part => part.segment) : Array.from(line);
    const [left, right] = [slots[0][1], slots.at(-1)[1]];
    const width = (right - left) * slots.length / (slots.length - 1);
    const step = width / glyphs.length;
    const fontSize = Math.min(baseSize, step * 0.92);
    return glyphs.map((glyph, index) => {
      const sample = slots[Math.round(index * (slots.length - 1) / Math.max(1, glyphs.length - 1))];
      const label = glyph.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
      return [label, left + index * step, sample[2], sample[3], fontSize];
    });
  });
  return [...rows, stock.at(-1)];
}

export function titleHeadingEdits(source, translated, locale) {
  if (translated[0] === 'Syrup' && translated[1] === 'Town') return [];
  const values = JSON.stringify(translated.map(text => text.trim())).replaceAll('<', '\\u003c');
  const selection = "titleResult = window.matchMedia('(orientation: portrait)').matches ? mobileResult : landscapeResult;";
  const start = unique(source, selection) + selection.length;
  const generator = parseScript(source).body.find(node => node.type === 'FunctionDeclaration' && node.id.name === 'generateTitle');
  const loop = generator?.body.body.find(node => node.type === 'ForStatement' &&
    source.slice(node.test?.start, node.test?.end) === 'x < titleResult.length');
  if (!loop) throw new Error('Missing v14 title letter loop');
  return [
    { start: generator.start, end: generator.start, value: vnrTitleLayout.toString() + '\n\n' },
    { start, end: start, value: `\n\ttitleResult = vnrTitleLayout(titleResult, ${values}, ${JSON.stringify(locale)}, titleResult === mobileResult);` },
    { start: loop.end, end: loop.end, value: `
\tfor (const [index, slot] of titleResult.entries()) {
\t\tif (slot[4] != null) document.getElementById('titleLetter' + index).style.fontSize = slot[4] + 'vw';
\t}` },
  ];
}
