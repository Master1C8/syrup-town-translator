import { full } from 'acorn-walk';
import { duelistAnimations } from './duelist-live-display.mjs';
import { messageSlots } from './duelist-display.mjs';
import { parseScript } from './source-syntax.mjs';

// Each stock expression is emitted only on the playback paths above the animation test table.
// Slots name the original expressions so the localized template can reorder them.
const messages = [
  ['intro', 'Duel!', "'Duel!'"],
  ['equip', 'Equipped {card}', "'Equipped ' + {card}", { card: 'name' }],
  ['equipHidden', 'Equipped a card', "'Equipped a card'"],
  ['handConverted', '{card} is {verb}', "{card} + ' is ' + {verb}",
    { card: 'DL.CARDS[e.snap.code].name', verb: '(cv.handVerb || cv.verb)' }],
  ['attackAgainstDefense', '{atk} ATK  vs  {def} DEF', "{atk} + ' ATK  vs  ' + {def} + ' DEF'",
    { atk: 'e.a.atk', def: 'e.b.def' }],
  ['defenseAgainstAttack', '{def} DEF  vs  {atk} ATK', "{def} + ' DEF  vs  ' + {atk} + ' ATK'",
    { def: 'e.b.def', atk: 'e.a.atk' }],
  ['transformed', '{from} became {to}', "{from} + ' became ' + {to}",
    { from: 'DL.CARDS[e.from].name', to: 'DL.CARDS[e.to].name' }, 5],
  ['noCombination', 'Nothing combines', "'Nothing combines'"],
  ['disabled', '{card}: {effect}', "{card} + ': ' + {effect}",
    { card: 'DL.CARDS[c.code].name', effect: 'DL.S.effectDisabled' }],
  ['trap', 'Trap: {card}', "'Trap: ' + {card}", { card: 'DL.CARDS[e.code].name' }],
  ['activated', '{card}: Activated', "{card} + ': Activated'", { card: 'd.name' }],
  ['fired', '{card}: {effect}', "{card} + ': ' + {effect}",
    { card: 'DL.CARDS[e.code].name', effect: 'part.label' }],
  ['cancelled', '{card} was cancelled!', "{card} + ' was cancelled!'", { card: 'DL.CARDS[e.code].name' }],
  ['converted', '{card} is {verb}', "{card} + ' is ' + {verb}",
    { card: 'DL.CARDS[e.snap.code].name', verb: 'DL.CONVERSIONS[e.key].verb' }],
  ['infested', '{card} is Infested', "{card} + ' is Infested'", { card: 'name' }],
  ['unknownCard', 'The card', "'The card'"],
  ['cannotConvert', '{card} cannot be {verb}', "{card} + ' cannot be ' + {verb}",
    { card: 'name', verb: 'DL.CONVERSIONS[e.key].verb' }],
  ['unnamedCard', 'A card', "'A card'"],
  ['changedSides', '{card} changed sides!', "{card} + ' changed sides!'",
    { card: "(c ? DL.CARDS[c.code].name : 'A card')" }],
  ['prevented', 'The movement was prevented!', "'The movement was prevented!'"],
  ['ritualProgress', '{count} of {need}', "{count} + ' of ' + {need}", { count: 'e.count', need: 'e.need' }],
  ['countdown', '{card}: {status}', "{card} + ': ' + {status}", { card: 'name', status: 'said' }],
  ['ritualComplete', 'Ritual complete!', "'Ritual complete!'"],
  ['chose', '{card}: {option}', "{card} + ': ' + {option}", { card: 'd.name', option: 'lines[e.option]' }],
];

export function animationMessageBindings(source) {
  const endOfPlayback = source.indexOf('var trace = [];');
  if (endOfPlayback < 0) throw new Error('Missing Duelist animation test table');
  const playback = source.slice(0, endOfPlayback);
  const literals = [];
  full(parseScript(source), node => {
    if (node.type === 'Literal' && typeof node.value === 'string' && node.end < endOfPlayback) literals.push(node);
  });
  return messages.map(([key, text, pattern, slots = {}, count = 1]) => {
    const chunks = pattern.split(/\{(\w+)\}/g);
    const original = chunks.map((chunk, i) => i % 2 ? slots[chunk] : chunk).join('');
    const offsets = [];
    for (let offset = playback.indexOf(original); offset >= 0; offset = playback.indexOf(original, offset + original.length)) {
      offsets.push(offset);
    }
    if (offsets.length !== count) throw new Error(`Unexpected Duelist animation message: ${key} (${offsets.length})`);
    const occurrences = offsets.map(start => {
      let offset = start;
      return chunks.map((chunk, index) => {
        const slot = index % 2 ? chunk : undefined;
        const text = slot ? slots[slot] : chunk;
        const span = { start: offset, end: offset + text.length, slot };
        offset += text.length;
        return span;
      });
    });
    const staticSpans = occurrences.flat().filter(span => !span.slot).flatMap(({ start, end }) => literals
      .filter(node => node.start >= start && node.end <= end)
      .map(node => ({ start: node.start + 1, end: node.end - 1 })));
    return {
      row: { id: `duelist-animation:${key}`, path: duelistAnimations, start: offsets[0],
        end: offsets[0] + original.length, reason: 'duelist-animation-message', context: { key, occurrences: count } },
      binding: { mode: 'duelist-animation-message', pieces: [{ text }], placeholders: messageSlots(text),
        occurrences, staticSpans },
    };
  });
}

export function animationMessageEdits(row, binding, text) {
  if (text === binding.pieces[0].text) return [];
  if (/[<>]/u.test(text)) throw new Error(`Unexpected markup in Duelist animation message: ${row.id}`);
  if (JSON.stringify(messageSlots(text)) !== JSON.stringify(binding.placeholders)) {
    throw new Error(`Changed format placeholders for ${row.id}`);
  }
  const literal = JSON.stringify(text.trim());
  if (!binding.placeholders.length) {
    return binding.occurrences.map(([{ start, end }]) => ({ start, end, value: literal }));
  }
  return binding.occurrences.flatMap(occurrence => occurrence.flatMap(({ start, end, slot }, index) => {
    if (slot) return [];
    const last = index === occurrence.length - 1;
    const value = last ? ' })' : `${index === 0 ? `DL.pick.fill(${literal}, { ` : ', '}${occurrence[index + 1].slot}: `;
    // At a shared insertion point, the format call encloses the display alias.
    return [{ start, end, value, order: last ? 1 : -1 }];
  }));
}
