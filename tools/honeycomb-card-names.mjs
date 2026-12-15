import { createHash } from 'node:crypto';
import { full } from 'acorn-walk';
import { authoredCardVariants, staticText } from './honeycomb-authored.mjs';
import { honeycombUi } from './honeycomb-card-fit.mjs';
import { parseScript } from './source-syntax.mjs';

const directory = 'scripts/misc/honeycomb';
export const honeycombNameFilters = `${directory}/honeycomb-content-enemies.js`;

export function cardNameFilters(path, source) {
  const tokens = new Set();
  const rows = [];
  full(parseScript(source), node => {
    if (node.type !== 'Property' || node.computed || (node.key.name ?? node.key.value) !== 'nameContains') return;
    const value = node.value.value;
    if (typeof value !== 'string' || !value.trim()) throw new Error('Unexpected Honeycomb name filter');
    const start = node.value.start + 1;
    const end = node.value.end - 1;
    tokens.add(value);
    rows.push({ id: `honeycomb-name-filter:${path}:${start}`, path, start, end, raw: source.slice(start, end),
      role: 'preserve-exactly', reason: 'honeycomb-name-filter-input' });
  });
  return { tokens: [...tokens], rows };
}

const escaped = token => token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const protectedNameParts = tokens => new RegExp(`(${[...tokens.map(escaped), '\\++$'].join('|')})`, 'giu');

export function honeycombNameBindings(path, source, tokens, usedCodes) {
  const groups = new Map();
  const controls = protectedNameParts(tokens);
  for (const { code, upgrade, field } of authoredCardVariants(path, source, usedCodes)) {
    const literal = field('name');
    const authored = staticText(literal);
    if (!authored?.value.trim()) continue;
    const key = JSON.stringify([code, authored.value]);
    let group = groups.get(key);
    if (!group) {
      const pieces = authored.value.split(controls)
        .flatMap((text, index) => !text ? [] : [index % 2 || !text.trim() ? { fixed: text } : { text }]);
      if (!pieces.some(part => part.text)) continue;
      const hash = createHash('sha256').update(key).digest('hex').slice(0, 20);
      group = {
        row: { id: `honeycomb-card-name:${code}:${hash}`, path, start: authored.spans[0].start,
          end: authored.spans.at(-1).end, line: literal.loc.start.line, reason: 'honeycomb-card-display-name',
          context: { card: code, field: 'name', upgrades: [] } },
        binding: { mode: 'honeycomb-card-name', key, original: authored.value, pieces, staticSpans: [] },
      };
      groups.set(key, group);
    }
    group.row.context.upgrades.push(upgrade);
    group.binding.staticSpans.push(...authored.spans);
  }
  return [...groups.values()];
}

export function honeycombNameReplacement(row, binding, translated, tokens) {
  let index = 0;
  const name = binding.pieces.map(piece => {
    if (piece.fixed !== undefined) return piece.fixed;
    const target = translated[index++];
    if (target === piece.text) return target;
    return piece.text.match(/^\s*/u)[0] + target.trim() + piece.text.match(/\s*$/u)[0];
  }).join('');
  if (name === binding.original) return;
  const pattern = protectedNameParts(tokens);
  if (JSON.stringify(name.match(pattern)) !== JSON.stringify(binding.original.match(pattern))) {
    throw new Error(`Changed Honeycomb card-name controls: ${row.id}`);
  }
  return [binding.key, name];
}

export function displayedHoneycombName(labels, card) {
  const original = card?.name;
  if (typeof original !== 'string' || typeof card.index !== 'string') return original;
  return labels.get(JSON.stringify([card.index, original])) ?? original;
}

export function honeycombNameEdits(readSource, translations) {
  const output = new Map();
  function change(path, anchor, edits, count = 1) {
    const source = readSource(path);
    const changes = output.get(path) ?? [];
    let positions = 0;
    for (let start = source.indexOf(anchor); start >= 0; start = source.indexOf(anchor, start + anchor.length)) {
      changes.push(...edits(start, start + anchor.length));
      positions++;
    }
    if (positions !== count) throw new Error(`Unexpected Honeycomb card name consumer in ${path}: ${anchor}`);
    output.set(path, changes);
  }
  function replace(path, before, original, after, value, count = 1) {
    change(path, before + original + after, start => [{
      start: start + before.length, end: start + before.length + original.length, value,
    }], count);
  }
  const dictionary = JSON.stringify(translations).replaceAll('<', '\\u003c');
  change(honeycombUi, 'honeycomb.ui.card = function (resolved, options) {', start => [{
    start, end: start, value: `const vnrHoneycombNames = new Map(${dictionary});\n${displayedHoneycombName.toString()}\n` +
      'honeycomb.vnrHcCardName = card => displayedHoneycombName(vnrHoneycombNames, card);\n\n',
  }]);
  change(honeycombUi, 'var size = honeycomb.ui.cardSize(settings.size, resolved);', (_, end) => [{
    start: end, end, value: '\n\tvar vnrHcName = honeycomb.vnrHcCardName(resolved);',
  }]);
  replace(honeycombUi, 'honeycomb.cardNameFit(', 'resolved.name', ', size)', 'vnrHcName');
  replace(honeycombUi, "'<span class=\"hcCardNameText\">' + honeycomb.escapeText(", 'resolved.name', ')', 'vnrHcName');
  replace(honeycombUi, `honeycomb.placeholderArt(artPath) + '" alt="' + `, 'resolved.name', ` + '">'`, 'honeycomb.escapeAttribute(vnrHcName)');
  replace(honeycombUi, '{ alt: ', 'resolved.name', ',', 'vnrHcName');
  replace(honeycombUi, '{ alt: ', 'resolved.name', ' }', 'vnrHcName');
  const sizeAttribute = `' data-hcCardSize="' + size.index + '"' +`;
  change(honeycombUi, sizeAttribute, (_, end) => [{
    start: end, end, value: `\n    (vnrHcName === resolved.name ? "" :
      ' data-vnr-card-name="' + [size.nameFit.scale, size.nameFit.minimumScale * size.nameFit.scale,
        size.nameFit.wrapScale == null ? 0 : size.nameFit.wrapScale * size.nameFit.scale]
        .map(scale => Number(scale.toFixed(3))).join(",") + '"') +`,
  }]);

  const name = card => `honeycomb.vnrHcCardName(${card})`;
  const combat = `${directory}/honeycomb-overlays-combat.js`;
  replace(combat, 'honeycomb.escapeText(card == null ? "a card" : ', 'card.name', ')', name('card'));
  replace(combat, 'honeycomb.escapeText(', 'card.name', ')', name('card'));
  replace(`${directory}/honeycomb-scene-teambuilding.js`, "'<span class=\"hcGrow\">' + honeycomb.escapeText(", 'card.name', ')', name('card'));
  const tooltip = `${directory}/honeycomb-tooltip.js`;
  replace(tooltip, 'typeName : ', 'heldCard.name', ' + " ("', name('heldCard'));
  replace(tooltip, 'text("card.brokenFrom", { name: ', 'under.name', ' })', name('under'));
  replace(tooltip, 'text("card.cursePanel", { name: ', 'curse.name', ' })', name('curse'));
  return output;
}
