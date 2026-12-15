import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { characterDisplayReplacement } from '../tools/character-display.mjs';
import { sceneTransitionBindings, sceneTransitionEdits } from '../tools/scene-transitions.mjs';

test('transition labels share exact display bindings while scene requirements and targets remain canonical', () => {
  const rows = [
    'trans next; Ask playerF <i>again</i> !flag player visited;',
    'trans next; Ask playerF <i>again</i> ?trust player 1;',
    'mtrans next; Ask playerF <i>again</i>',
    'trans elsewhere; Ask playerF <i>again</i>',
    'trans future; Mixed; unknown directive',
  ].map((raw, index) => ({ reason: 'scene-control', id: String(index), raw, path: 'test.js', start: 0, line: index + 1 }));
  const { entries, occurrences, unresolved } = sceneTransitionBindings(rows);
  assert.equal(entries.length, 3);
  assert.equal(occurrences.length, 4);
  assert.equal(occurrences[0].bindingId, occurrences[1].bindingId);
  assert.deepEqual(unresolved, ['4']);

  const { row, binding } = entries[0];
  assert.throws(() => characterDisplayReplacement(row, binding, ['Ask otherF ', 'again']), /control tokens/);
  const replacement = characterDisplayReplacement(row, binding, ['اسأل ', ' مرة أخرى &']);
  const fixture = `
function writeHTML(text, container) {
  const [, command, target, name] = /^(m?trans) ([\\w-]+);(.*?)\\s*(?:[!?]flag player visited;)?$/.exec(text);
  if (text.includes('!flag player visited;') && data.player.visited) return;
  const color = 'green';
  switch (command) {
    case "trans":
      writeFunction("writeScene('"+data.player.currentCharacter+"', '"+target+"')", name, color);
      break;
    case "mtrans":
      writeFunction("writeScene('"+data.player.currentCharacter+"', '"+target+"')", name, color);
      break;
    case "event": break;
  }
}
`;
  const edits = sceneTransitionEdits(fixture, [replacement]);
  assert(edits.every(edit => edit.start === edit.end));
  const patched = edits.toSorted((a, b) => b.start - a.start).reduce(
    (source, { start, value }) => source.slice(0, start) + value + source.slice(start), fixture);
  const capture = [];
  const data = { player: { currentCharacter: 'owner', visited: false } };
  const invoke = runInNewContext(patched + '\nwriteHTML', {
    data, writeFunction: (...values) => capture.push(values),
  });
  invoke(rows[0].raw);
  invoke(rows[2].raw);
  invoke(rows[3].raw);
  data.player.visited = true;
  invoke(rows[0].raw);
  assert.deepEqual(capture, [
    ["writeScene('owner', 'next')", 'اسأل playerF <i> مرة أخرى &amp;</i>', 'green'],
    ["writeScene('owner', 'next')", ' Ask playerF <i>again</i>', 'green'],
    ["writeScene('owner', 'elsewhere')", ' Ask playerF <i>again</i>', 'green'],
  ]);
});
