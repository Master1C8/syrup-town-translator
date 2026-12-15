import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { descriptionEdits, descriptionRendererEdits, honeycombDescriptionBindings, vnrHcApplyEdits,
  vnrHcMatchEdits } from '../tools/honeycomb-display.mjs';
import { honeycombListEdits, honeycombListReplacement, vnrHcDisplayList } from '../tools/honeycomb-lists.mjs';

function insert(source, edits) {
  let output = '';
  let cursor = 0;
  for (const { start, value } of edits.toSorted((a, b) => a.start - b.start || (a.order ?? 0) - (b.order ?? 0))) {
    output += source.slice(cursor, start) + value;
    cursor = start;
  }
  return output + source.slice(cursor);
}

test('Honeycomb list formatting uses the original list once and composes with the parent descriptor', () => {
  const source = `honeycomb.effectArray = [{index: 'draw', describe: function (entry) {
    return "Draw " + entry.types().join(" or ") + ".";
  }}];`;
  const [descriptor] = honeycombDescriptionBindings(source);
  const call = 'entry.types().join(" or ")';
  const at = source.indexOf(call);
  const row = { id: 'draw-list', start: at, end: at + call.length };
  const binding = { pieces: [{ text: '{left} or {right}' }], placeholders: ['{left}', '{right}'],
    receiver: { start: at, end: at + 'entry.types()'.length }, type: 'disjunction', separator: ' or ' };
  assert.equal(honeycombListReplacement(row, binding, '{left} or {right}'), undefined);
  assert.throws(() => honeycombListReplacement(row, binding, '{left} oder {left}'), /Changed Honeycomb format/);
  const choice = honeycombListReplacement(row, binding, '{left} oder {right}');
  const hooks = descriptionRendererEdits(source, '', [], { patchCards: false });
  const edits = [...hooks.effects, ...honeycombListEdits(source, [choice], 'de'),
    ...descriptionEdits(descriptor.row, descriptor.binding, '{arg1} ziehen.')];
  const scope = { honeycomb: {} };
  runInNewContext(insert(source, edits) + `
function preview(entry) {
  const result = vnrHcCollect(() => honeycomb.effectArray[0].describe(entry), true);
  return vnrHcFinish(result.original, result.frames, true);
}`, scope);
  let reads = 0;
  const card = { types: () => (++reads, ['A', 'B', 'C']) };
  assert.equal(scope.honeycomb.effectArray[0].describe(card), 'Draw A or B or C.');
  assert.equal(scope.preview(card), 'A, B oder C ziehen.');
  assert.equal(reads, 2);
  assert.equal(scope.preview({ types: () => ['A'] }), 'A ziehen.');
});

test('Honeycomb summon groups compose translated member lists and retain stock fallbacks', () => {
  const run = runInNewContext(vnrHcMatchEdits.toString() + '\n' + vnrHcApplyEdits.toString() + '\n' +
    vnrHcDisplayList.toString() + '\nvnrHcDisplayList;');
  const frames = [{ english: 'wolf', localized: 'Wolf' }];
  const settings = { group: true, type: 'conjunction', separator: ' and ', text: '{left} und {right}' };
  const format = new Intl.ListFormat('de', { type: 'conjunction' });
  assert.equal(run('wolf, cat and dog', ['wolf', 'cat', 'dog'], settings, format, frames), 'wolf, cat and dog');
  assert.deepEqual(Array.from(frames, item => item.localized), ['Wolf, cat und dog']);
  const input = [{ toString() { throw new Error('Unexpected conversion'); } }, 'cat'];
  assert.equal(run('wolf and cat', input, settings, format, []), 'wolf and cat');
});
