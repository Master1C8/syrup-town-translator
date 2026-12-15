import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { characterDisplayBindings, characterDisplayReplacement, characterRendererEdits } from '../tools/character-display.mjs';
import { textInventory } from '../tools/localization-inventory.mjs';

const source = `
var character = { index: 'mayor' };
var achievementArray = [
  { index: 'visit', name: 'Guest', description: 'Meet mayorF.<br>Talk to *boyfriend.', requirements: '?flag player visit;' },
  { index: '1' + character.index + 'Friend', name: 'Friend', description: 'Meet at the hall.' }
];
var logbookArray = [
  "im mayor/a; title First; ?trustMin " + character.index + " 2; Ask mayorF.",
  "im mayor/b; title First; ?flag mayor alternate; Ask mayorF.",
  "im mayor/c; title Third; Supplement; Last clause."
];
`;

function translate(records) {
  return records.map(({ row, binding }) => characterDisplayReplacement(row, binding,
    binding.pieces.filter(piece => piece.text).map(piece => 'Local ' + piece.text)));
}

test('character extraction retains the original command source and binds the effective title and body', () => {
  const { entries, preserved } = characterDisplayBindings('scripts/characters/mayor.js', source);
  assert.equal(entries.length, 8);
  assert.equal(preserved.size, 4);
  const book = entries.filter(({ row }) => row.context.scope === 'logbook');
  const first = book.find(({ binding }) => binding.original === 'First');
  assert.equal(first.binding.staticSpans.length, 2);
  assert.ok(first.binding.staticSpans.every(({ start, end }) => source.slice(start, end) === 'First'));
  assert.ok(book.some(({ binding }) => binding.original === 'Last clause.'));
  assert.ok(!book.some(({ binding }) => binding.original === 'Supplement'));
  const friend = entries.find(({ binding }) => binding.original === 'Friend');
  assert.deepEqual(JSON.parse(friend.row.context.id), ['mayor', '1mayorFriend']);
  const desc = entries.find(({ row }) => row.context.field === 'description');
  assert.deepEqual(desc.binding.pieces.filter(piece => piece.fixed?.trim()).map(piece => piece.fixed),
    ['mayorF', '<br>', '*boyfriend']);
  assert.throws(() => characterDisplayReplacement(desc.row, desc.binding, ['Meet *master', '.', 'Talk to ', '.']),
    /substitutions/);
});

test('a mixed Logbook source row records both displayed fields without adding another translated entry', () => {
  const path = 'scripts/characters/mayor.js';
  const { entries, logbookSegments } = characterDisplayBindings(path, source);
  const original = 'im mayor/b; title First; ?flag mayor alternate; Ask mayorF.';
  const start = source.indexOf(original);
  const end = start + original.length;
  assert.ok(logbookSegments.some(s => s.start === start && s.end === end));
  const linked = entries.filter(({ binding }) => binding.staticSpans.some(s => start <= s.start && s.end <= end));
  assert.deepEqual(linked.map(({ row }) => row.context.field), ['title', 'body']);
  const bindingIds = linked.map(({ row }) => row.id);
  const rawRow = { id: 'mixed', path, start, end, reason: 'html-text' };
  const supported = new Map(linked.map(entry => [entry.row.id, entry]));
  const inventory = textInventory([rawRow], [], [], supported, new Map([[rawRow.id, bindingIds]]));
  assert.deepEqual(inventory.entries, [{ ...rawRow, status: 'patchable', bindingIds }]);
});

test('renderer aliases use source fields while leaving trophy requirements and logbook commands untouched', () => {
  const { entries } = characterDisplayBindings('scripts/characters/mayor.js', source);
  const trophies = `
function checkForAchievements() { return globalAchievementArray[achievementIndex].requirements; }
function trophyFront() {
  return [replaceCodenames(globalAchievementArray[achievementIndex].name),
    replaceCodenames(globalAchievementArray[achievementIndex].description)];
}
function trophyOther() { return [
  globalAchievementArray[achievementIndex].name, globalAchievementArray[achievementIndex].name,
  globalAchievementArray[achievementIndex].name,
  globalAchievementArray[achievementIndex].description, globalAchievementArray[achievementIndex].description,
  globalAchievementArray[achievementIndex].description,
]; }`;
  const books = `
function drawBook() {
  const original = globalLogbookArray[i].content;
  var imageSplit = original.split(';');
  var dialogueName = {}, dialogueText = {};
  for (const clause of imageSplit) {
    const segment = clause.trim();
    if (segment.startsWith('im ') || segment.startsWith('?')) continue;
    if (segment.startsWith('title ')) {
      var contentToPrint = segment.slice(6);
      dialogueName.innerHTML = replaceCodenames(contentToPrint);
    } else {
      var contentToPrint = segment;
      dialogueText.innerHTML = replaceCodenames(contentToPrint);
    }
  }
  return [dialogueName.innerHTML, dialogueText.innerHTML, original];
}`;
  const hooks = characterRendererEdits(path => path.endsWith('trophies.js') ? trophies : books, translate(entries));
  const patch = (text, edits) => edits.toSorted((a, b) => b.start - a.start)
    .reduce((content, { start, value }) => content.slice(0, start) + value + content.slice(start), text);
  const canonical = 'im mayor/a; title First; ?trustMin mayor 2; Ask mayorF.';
  const context = {
    achievementIndex: 0, i: 0,
    globalLogbookArray: [{ index: 'mayor', content: canonical }],
    globalAchievementArray: [{ character: 'mayor', index: 'visit', name: 'Guest',
      description: 'Meet mayorF.<br>Talk to *boyfriend.', requirements: '?flag player visit;' }],
    replaceCodenames: text => text.replaceAll('mayorF', 'Mira'),
  };
  runInNewContext(patch(trophies, hooks.get('scripts/menus/trophies.js')) +
    patch(books, hooks.get('scripts/menus/logbook.js')), context);
  assert.equal(context.checkForAchievements(), '?flag player visit;');
  assert.deepEqual([...context.trophyFront()], ['Local Guest', 'Local Meet MiraLocal .<br>Local Talk to *boyfriendLocal .']);
  assert.deepEqual([...context.drawBook()], ['Local First', 'Local Ask MiraLocal .', canonical]);
  context.globalLogbookArray[0].index = 'another';
  assert.deepEqual([...context.drawBook()], ['First', 'Ask Mira.', canonical]);
});
