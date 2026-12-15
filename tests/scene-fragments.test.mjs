import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildEdits } from '../tools/localization-adapter.mjs';
import { reviewSceneFragments } from '../tools/scene-fragments.mjs';

test('generated scene labels bind to display spans while the handler and HTML input persist', () => {
  const sources = new Map([
    ['scripts/items/inventory.js', "writeHTML(`func writeScene('shopkeep', '`+globalShopArray[index].index+`'); Continue`);"],
    ['scripts/misc/modding.js', [
      "t Author Name: <input type='text' id='authorName' value='`+data.player.name+`'>",
      "t New Character's Codename: <input type='text' id='codename' value='`+storageArray.modName+`'>",
    ].join('\r\n')],
    ['scripts/items/pickups.js', [
      'eval writeTaste("misc/`+index+`");',
      't Quoted punctuation: `+index+`");',
    ].join('\n')],
  ]);
  function row(path, scope, id, text, reason = 'scene-unresolved-command', offset = 0) {
    const start = sources.get(path).indexOf(text, offset);
    assert(start >= 0);
    return { id, path, start, end: start + text.length, raw: text, reason, context: { functionName: scope } };
  }
  const inventory = 'scripts/items/inventory.js';
  const modding = 'scripts/misc/modding.js';
  const pickups = 'scripts/items/pickups.js';
  const rows = [
    row(inventory, 'buyItem', 'command', "func writeScene('shopkeep', '"),
    row(inventory, 'buyItem', 'choice', "'); Continue"),
    row(modding, 'moddingShortcut', 'author', "Author Name: <input type='text' id='authorName' value='", 'scene-narration'),
    row(modding, 'moddingShortcut', 'codename', "New Character's Codename: <input type='text' id='codename' value='", 'scene-narration'),
    row(pickups, 'gatherEvent', 'resource', '");'),
    row(pickups, 'gatherEvent', 'punctuation', '");', 'scene-unresolved-command', sources.get(pickups).indexOf('\n')),
  ];
  const { entries, aliases, preserved } = reviewSceneFragments(rows, path => sources.get(path));
  assert.equal(aliases.get('choice'), 'scene-fragment-label:shop-purchase-continue');
  assert.equal(aliases.get('author'), 'scene-fragment-label:mod-author-name');
  assert(preserved.some(item => item.id === 'resource' && item.reason === 'scene-item-art-dispatch'));
  assert(!preserved.some(item => item.id === 'punctuation'));
  const markers = new Map();
  for (const { row, binding } of entries.values()) {
    const original = sources.get(row.path);
    assert.deepEqual(buildEdits(row, binding, [row.raw], markers), []);
    const [edit] = buildEdits(row, binding, ['<ترجمة>'], markers);
    assert(!preserved.some(item => item.path === row.path && item.start < edit.end && edit.start < item.end));
    const replacement = original.slice(0, edit.start) + edit.value + original.slice(edit.end);
    assert.equal(replacement, original.slice(0, row.start) + edit.value + original.slice(row.end));
    assert.equal(markers.get(edit.value), '&lt;ترجمة&gt;');
  }
});
