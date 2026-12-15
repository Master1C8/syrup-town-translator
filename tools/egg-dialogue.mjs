import { displayTextPieces } from './inventory-display.mjs';
import { parseScript } from './source-syntax.mjs';

export const eggDialogueSource = 'scripts/index.js';

export function eggDialogueBindings(source) {
  const array = parseScript(source).body.flatMap(node => node.declarations ?? [])
    .find(node => node.id.name === 'eggyLines')?.init;
  if (array?.type !== 'ArrayExpression') throw new Error('Missing v14 Egg dialogue array');
  const preserved = [];
  const entries = array.elements.map((literal, index) => {
    const start = literal.start + 1;
    const end = literal.end - 1;
    const raw = source.slice(start, end);
    const quote = source[literal.start];
    if (literal.type !== 'Literal' || literal.value !== raw || !['"', "'"].includes(quote) ||
        /[<>]/u.test(raw.replaceAll('<br>', ''))) throw new Error('Unexpected v14 Egg dialogue: ' + index);
    const id = 'egg-dialogue:' + (index + 1);
    for (const tag of raw.matchAll(/<br>/gu)) {
      const from = start + tag.index;
      preserved.push({ id: `${id}:break:${from}`, path: eggDialogueSource, start: from, end: from + tag[0].length,
        raw: tag[0], role: 'preserve-exactly', reason: 'egg-dialogue-line-break' });
    }
    return { row: { id, path: eggDialogueSource, start, end, line: literal.loc.start.line,
      reason: 'egg-dialogue', context: { index } },
      binding: { mode: 'egg-dialogue', quote, pieces: displayTextPieces(raw, /(<br>)/u) } };
  });
  return { entries, preserved };
}
