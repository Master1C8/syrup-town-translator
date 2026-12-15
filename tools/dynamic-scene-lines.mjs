import { simple } from 'acorn-walk';
import { browserDialogParts } from './browser-dialogs.mjs';
import { parseScript } from './source-syntax.mjs';

export const dynamicSceneMarkerPrefix = '__VNDS_';
export const dynamicSceneSources = new Map([
  ['scripts/characters/shopkeep.js', [
    ['shop-money', 'player happy ', ["I've got ", '. Exactly.'], ['data.player.money']],
  ]],
  ['scripts/menus/gallery.js', [
    ['gallery-count', 't ', ['', ' of ', ' scenes unlocked'], ['sceneCount[0]', 'sceneCount[1]']],
  ]],
  ['scripts/misc/modding.js', [
    ['mod-content-count', 't ', ['Total new items: ', '<br>Total new locations: ', ''],
      ['storageArray.customItems.length', 'storageArray.customLocations.length']],
    ['new-character-codename', 't ', ['New character created, codename: ', '.'], ['finalCodename']],
  ]],
  ['scripts/misc/test.js', [
    ['grotto-scenes', 'special ', ['You have ', ' out of ', ' scenes within the grotto unlocked.'],
      ['unlockedScenes', 'totalScenes']],
    ['grotto-shrine', 't ', ['Placing all ', ' cards on the altar, the shrine is filled with a strange light.'],
      ['specialCards.length']],
  ]],
]);

const slot = index => '{arg' + (index + 1) + '}';
const slotPattern = /\{arg\d+\}/gu;

export function dynamicSceneBindings(path, source, definitions = dynamicSceneSources.get(path)) {
  const entries = new Map();
  const preserved = [];
  function add(argument) {
    const parts = browserDialogParts(argument);
    if (!parts) return;
    for (const [key, command, prose, operands] of definitions) {
      const head = command + prose[0];
      for (let index = 0; index + operands.length * 2 < parts.length; index++) {
        const first = parts[index];
        if (first.text === undefined) continue;
        const firstLine = source.slice(first.start, first.end).split(/\r?\n/u).at(-1).trimStart();
        if (firstLine !== head) continue;
        const staticSpans = [{ start: first.end - prose[0].length, end: first.end }];
        for (const [offset, expression] of operands.entries()) {
          const operand = parts[index + offset * 2 + 1]?.operand;
          const next = parts[index + offset * 2 + 2];
          if (!operand || source.slice(operand.start, operand.end) !== expression || next?.text === undefined) break;
          const raw = source.slice(next.start, next.end);
          const actual = offset === operands.length - 1 ? raw.split(/\r?\n/u)[0] : raw;
          if (actual !== prose[offset + 1]) break;
          staticSpans.push({ start: next.start, end: next.start + actual.length });
        }
        if (staticSpans.length !== prose.length) continue;
        const id = 'dynamic-scene:' + key;
        if (entries.has(id)) throw new Error('Duplicate dynamic scene line: ' + id);
        for (let offset = 0; offset < operands.length; offset++) {
          const start = staticSpans[offset].end;
          const end = staticSpans[offset + 1].start;
          preserved.push({ id: id + ':operand:' + (offset + 1), path, start, end, raw: source.slice(start, end),
            role: 'preserve-exactly', reason: 'dynamic-scene-interpolation' });
        }
        const original = prose.map((text, offset) => text + (offset < operands.length ? slot(offset) : '')).join('');
        const pieces = original.split(/(<br>)/u).map(text => text === '<br>' ? { fixed: text } : { text });
        const start = staticSpans[0].start;
        const end = staticSpans.at(-1).end;
        entries.set(id, { row: { id, path, start, end, line: parts[index + 1].operand.loc.start.line,
          reason: 'dynamic-scene-message', context: { command: command.trim(), operands } },
        binding: { mode: 'dynamic-scene', original, pieces, staticSpans, placeholders: operands.map((_, i) => slot(i)) } });
      }
    }
  }
  simple(parseScript(source), {
    CallExpression(node) {
      if (node.callee.type === 'Identifier' && node.callee.name === 'writeHTML') add(node.arguments[0]);
    },
    ObjectExpression(node) {
      if (path !== 'scripts/characters/shopkeep.js' ||
          !node.properties.some(property => property.key?.name === 'index' && property.value?.value === 'moneyLimitIntro')) return;
      add(node.properties.find(property => property.key?.name === 'content')?.value);
    },
  });
  if (entries.size !== definitions.length) throw new Error('Missing reviewed dynamic scene line: ' + path);
  return { entries: [...entries.values()], preserved };
}

export function dynamicSceneEdits(row, binding, translated, markers) {
  let index = 0;
  const text = binding.pieces.map(piece => piece.fixed ?? translated[index++]).join('');
  if (text === binding.original) return [];
  if (/[{}]/u.test(text.replace(slotPattern, '')) || text.includes(dynamicSceneMarkerPrefix) ||
      JSON.stringify((text.match(slotPattern) ?? []).sort()) !== JSON.stringify(binding.placeholders)) {
    throw new Error('Changed dynamic scene placeholders: ' + row.id);
  }
  const id = String(markers.size + 1);
  let part = 0;
  markers.set(id, binding.pieces.map(piece => piece.fixed ??
    translated[part++].replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')).join(''));
  return binding.staticSpans.map((span, i) => ({
    ...span, value: dynamicSceneMarkerPrefix + id + (i === 0 ? 'A' : i === binding.staticSpans.length - 1 ? 'Z' : 'S') + '__',
  }));
}
