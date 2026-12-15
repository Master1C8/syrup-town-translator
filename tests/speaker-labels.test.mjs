import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { characterDisplayReplacement } from '../tools/character-display.mjs';
import { speakerLabelBindings, speakerLabelEdits } from '../tools/speaker-labels.mjs';

test('speaker aliases are scoped to the acting ID and only applied after portrait resolution', () => {
  const source = 'define notesf = sp foxf; altName Notes;\ndefine notesm = sp foxm; altName Notes;\n' +
    'sp shopkeep; emotion annoyed; altName Disguise; Hello<br>Again\nfoxm altName ???; Hello';
  function row(id, raw, reason) {
    const start = source.indexOf(raw, id === 'foxm' ? source.indexOf('define notesm') : 0);
    return { id, path: 'scene.js', start, end: start + raw.length, raw, reason, line: 1, column: 1,
      protectedTokens: [...raw.matchAll(/<br>/g)].map(token => ({ offset: token.index, value: token[0] })) };
  }
  const bindings = speakerLabelBindings([
    row('foxf', 'Notes', 'scene-speaker-label'),
    row('foxm', 'Notes', 'scene-speaker-label'),
    row('disguise', 'emotion annoyed; altName Disguise; Hello<br>Again', 'scene-dialogue'),
    row('unknown', '???', 'scene-speaker-label'),
  ], () => source);
  assert.equal(bindings.entries.length, 3);
  assert.deepEqual([...bindings.preservedRows], ['unknown']);
  const { row: dialogue } = bindings.dialogueRows[0];
  assert.equal(source.slice(dialogue.start, dialogue.end), 'Hello<br>Again');
  assert.deepEqual(dialogue.protectedTokens, [{ offset: 5, value: '<br>' }]);
  assert.equal(bindings.preserved[2].raw, 'emotion annoyed; altName Disguise; ');
  const { row: label, binding } = bindings.entries[0];
  const replacements = [characterDisplayReplacement(label, binding, ['ملاحظات &'])];

  const fixture = `
function writeSpeech(name, img, text, altName, altColor, secret) {
  const results = [];
  const data = { player: { style: 'syrup', egg: false } };
  const rawNames = [name, 'foxm'];
  for (let i = 0; i < rawNames.length; i++) {
    let rawName = rawNames[i];
    const newSpeaker = { id: rawName, printName: rawName };
    if (secret) newSpeaker.printName = altName || '???';
    else if (i === 0 && altName) newSpeaker.printName = altName;
    if (altColor) newSpeaker.color = altColor;
    newSpeaker.avatarHTML = resolveAvatarHTML(newSpeaker, data.player.style, data.player.egg);
    results.push([newSpeaker.id, newSpeaker.printName, newSpeaker.avatarHTML, newSpeaker.color]);
  }
  return JSON.stringify(results);
}
`;
  const edits = speakerLabelEdits(fixture, replacements).toSorted((a, b) => b.start - a.start);
  const patched = edits.reduce((code, { start, value }) => code.slice(0, start) + value + code.slice(start), fixture);
  const render = runInNewContext(patched + '\nwriteSpeech', {
    resolveAvatarHTML: speaker => `${speaker.id}:${speaker.printName}`,
  });
  assert.deepEqual(JSON.parse(render('foxf', '', '', 'Notes', 'blue', true)), [
    ['foxf', 'ملاحظات &amp;', 'foxf:Notes', 'blue'],
    ['foxm', 'Notes', 'foxm:Notes', 'blue'],
  ]);
  assert.deepEqual(JSON.parse(render('foxf', '', '', '', 'blue', true))[0], ['foxf', '???', 'foxf:???', 'blue']);
});
