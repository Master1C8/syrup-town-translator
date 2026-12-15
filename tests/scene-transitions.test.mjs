import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { characterDisplayReplacement } from '../tools/character-display.mjs';
import { sceneTransitionBindings, sceneTransitionEdits } from '../tools/scene-transitions.mjs';
import { scriptedSceneChoices } from '../tools/scripted-scene-choices.mjs';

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

test('scripted choice labels follow the original parsed handler, color and requirement check', () => {
  const path = 'scripts/gameplay/title.js';
  const input = `writeHTML(\`button Go back!; writeScene('intro0') color red;\`);
writeHTML(\`button Continue; renameCharacter('intro2')\`);
writeHTML(\`button Continue; renameCharacter('intro2')\`);`;
  const scripted = scriptedSceneChoices(path, input);
  const { entries, displaySpans } = sceneTransitionBindings([], scripted.records);
  assert.equal(entries.length, 2);
  assert.equal(displaySpans.size, 3);
  assert.equal(scripted.preserved.length, 3);
  const labels = entries.map(({ row, binding }) => characterDisplayReplacement(row, binding, [row.context.target.includes('intro0') ? 'رجوع' : 'متابعة']));
  const fixture = `
function writeHTML(text, container) {
  if (!allowed) return;
  const [command, func, name, color] = text;
  const target = func;
  switch (command) {
    case "trans":
      writeFunction("writeScene('"+data.player.currentCharacter+"', '"+target+"')", name, color);
      break;
    case "mtrans":
      writeFunction("writeScene('"+data.player.currentCharacter+"', '"+target+"')", name, color);
      break;
    case "button":
      writeFunction(func, name, color);
      break;
    case "func":
      writeFunction(func, name);
      break;
    case "cancel":
      writeFunction("writeScene('"+data.player.currentCharacter+"', 'cancel')", "Go back");
      break;
    case "event": break;
  }
}`;
  labels.push([JSON.stringify(['func', 'uploadModThumbnail()', 'Upload mod thumbnail']), { html: 'Upload alias' }]);
  labels.push([JSON.stringify(['cancel', 'cancel', 'Go back']), { html: 'Cancel alias' }]);
  const edits = sceneTransitionEdits(fixture, labels);
  const patched = edits.toSorted((a, b) => b.start - a.start)
    .reduce((text, edit) => text.slice(0, edit.start) + edit.value + text.slice(edit.end), fixture);
  const calls = [];
  const context = { data: { player: { currentCharacter: 'owner' } }, allowed: true, writeFunction: (...args) => calls.push(args) };
  const invoke = runInNewContext(patched + '\nwriteHTML', context);
  invoke(['button', "writeScene('intro0')", 'Go back!', 'red']);
  invoke(['button', "renameCharacter('intro2')", 'Continue']);
  invoke(['button', "differentAction('intro2')", 'Continue']);
  invoke(['func', 'uploadModThumbnail()', ' Upload mod thumbnail']);
  invoke(['func', 'uploadModThumbnail()', ' Change mod thumbnail']);
  invoke(['cancel']);
  context.allowed = false;
  invoke(['button', "writeScene('intro0')", 'Go back!', 'red']);
  assert.deepEqual(calls, [
    ["writeScene('intro0')", 'رجوع', 'red'],
    ["renameCharacter('intro2')", 'متابعة', undefined],
    ["differentAction('intro2')", 'Continue', undefined],
    ['uploadModThumbnail()', 'Upload alias'],
    ['uploadModThumbnail()', ' Change mod thumbnail'],
    ["writeScene('owner', 'cancel')", 'Cancel alias'],
  ]);
});
