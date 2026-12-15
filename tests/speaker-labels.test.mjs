import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { characterDisplayReplacement } from '../tools/character-display.mjs';
import { speakerLabelBindings, speakerLabelEdits } from '../tools/speaker-labels.mjs';
import { roobyBindings, roobyEdits } from '../tools/rooby-display.mjs';

test('speaker aliases are scoped to the acting ID and only applied after portrait resolution', () => {
  const source = 'define notesf = sp foxf; altName Notes;\ndefine notesm = sp foxm; altName Notes;\n' +
    'sp shopkeep; emotion annoyed; altName Disguise; Hello<br>Again\nfoxm altName ???; Hello\n' +
    'define intro = sp Stranger; im portrait.webp;';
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
  ], () => source, [row('intro', 'define intro = sp Stranger; im portrait.webp;', 'scene-control')]);
  assert.equal(bindings.entries.length, 4);
  assert.deepEqual([...bindings.preservedRows], ['unknown']);
  const { row: dialogue } = bindings.dialogueRows[0];
  assert.equal(source.slice(dialogue.start, dialogue.end), 'Hello<br>Again');
  assert.deepEqual(dialogue.protectedTokens, [{ offset: 5, value: '<br>' }]);
  assert.equal(bindings.preserved[2].raw, 'emotion annoyed; altName Disguise; ');
  const { row: label, binding } = bindings.entries[0];
  const stranger = bindings.entries.find(entry => entry.row.context.actor === 'Stranger');
  assert.equal(stranger.row.context.glossaryId, 'syrup-stranger');
  assert.equal(bindings.bindings.get('intro:name'), stranger.row.id);
  const replacements = [characterDisplayReplacement(label, binding, ['ملاحظات &']),
    characterDisplayReplacement(stranger.row, stranger.binding, ['Незнакомец'])];

  const fixture = `
function writeSpeech(name, img, text, altName, altColor, secret) {
  const results = [];
  const data = { player: { style: 'syrup', egg: false } };
  const rawNames = [name, 'foxm'];
  for (let i = 0; i < rawNames.length; i++) {
    let rawName = rawNames[i];
    const newSpeaker = { id: rawName, printName: rawName };
    const speakerHydrated = img === 'custom';
    if (speakerHydrated) newSpeaker.printName = 'Custom';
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
  assert.deepEqual(JSON.parse(render('Stranger', '', '', '', '', false))[0].slice(0, 3), ['Stranger', 'Незнакомец', 'Stranger:Stranger']);
  assert.equal(JSON.parse(render('Stranger', 'custom', '', '', '', false))[0][1], 'Custom');
  assert.equal(JSON.parse(render('Stranger', '', '', 'Guard', '', false))[0][1], 'Guard');
  assert.equal(JSON.parse(render('Stranger', '', '', '', '', true))[0][1], '???');
});

test('Rooby captions and dialogue names localize separately and preserve restoration overrides', () => {
  const stock = `var roobyNames = ['One', 'Same', 'Three', 'Four'];
var roobyTitles = ['First', 'Same', 'Third', 'Fourth'];
function restore(values) { roobyNames = values; roobyTitles = values; }`;
  const scenes = `function replaceCodenames(text) {
    text = text.replace('roobyredF', roobyNames[0]);
    text = text.replace('roobywhiteF', roobyNames[1]);
    text = text.replace('roobyblackF', roobyNames[2]);
    text = text.replace('roobyyellowF', roobyNames[3]);
    return text;
  }
  function writeSpeech(name, img, text, altName, altColor) {
    const i = 0, rawName = name, secret = false, speakerHydrated = false;
    const data = {player: {style: 'syrup', egg: false}};
    const newSpeaker = {id: rawName, printName: altName || rawName};
    newSpeaker.avatarHTML = resolveAvatarHTML(newSpeaker, data.player.style, data.player.egg);
    return newSpeaker.printName + '/' + newSpeaker.avatarHTML;
  }`;
  const rooby = roobyBindings(stock);
  assert.equal(rooby.entries.length, 8);
  const targets = new Map([['rooby-display:name:white', 'QA $&'], ['rooby-display:title:white', 'QA title']]);
  const labels = rooby.entries.filter(({ row }) => targets.has(row.id)).map(({ row, binding }) =>
    characterDisplayReplacement(row, binding, [targets.get(row.id)]));
  const edits = roobyEdits(scenes, rooby, labels);
  const patch = (src, changes) => changes.toSorted((a, b) => b.start - a.start)
    .reduce((text, { start, end, value }) => text.slice(0, start) + value + text.slice(end), src);
  const context = { resolveAvatarHTML: speaker => speaker.id };
  runInNewContext(patch(stock, edits.stock) + '\n' + patch(scenes, edits.scenes), context);
  const portrait = 'images-webp/artifacts/telly/rooby/rooby-white1.webp';
  assert.equal(context.replaceCodenames('roobywhiteF'), 'QA $&amp;');
  assert.equal(context.writeSpeech('Same', portrait), 'QA title/Same');
  assert.equal(context.writeSpeech('Same', 'images-webp/other.webp'), 'Same/Same');
  assert.equal(context.writeSpeech('Same', portrait, '', 'Override'), 'Override/Same');
  context.restore(['Restored', 'Same', 'Restored', 'Restored']);
  assert.equal(context.replaceCodenames('roobywhiteF'), 'Same');
  assert.equal(context.writeSpeech('Same', portrait), 'Same/Same');
});
