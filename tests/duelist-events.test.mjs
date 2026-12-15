import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { duelistStrings } from '../tools/duelist-display.mjs';
import { duelistEventBindings, duelistEventEdits, duelistEventReplacement, duelistRecord } from '../tools/duelist-events.mjs';
import { duelistAnimations, duelistDuel } from '../tools/duelist-live-display.mjs';
import { duelistLog } from '../tools/duelist-log.mjs';

test('Duelist event aliases preserve the canonical export, partial variants and unknown event keys', () => {
  const source = `DL.S = { events: {
    discard: '{player} discards {card}',
    hand: { yours: 'Your hand', foe: 'Their hand' },
    untouched: 'Same in every view'
  } };`;
  const { entries, protectedTable } = duelistEventBindings(source);
  const byId = new Map(entries.map(entry => [entry.row.id, entry]));
  const override = (id, text) => {
    const { row, binding } = byId.get(`duelist-event:${id}`);
    return duelistEventReplacement(row, binding, text);
  };
  assert.throws(() => override('discard', '{player} بدل {player}'), /Changed format placeholders/);
  assert.throws(() => override('hand.yours', '<i>أنت</i>'), /Unexpected markup/);
  assert.equal(override('hand.foe', 'Their hand'), undefined);
  const cage = 'scripts/misc/duelist/engine/js/ui/cage.js';
  const consumer = count => `key => [DL.S.events[key],${'DL.S.events.discard,'.repeat(count - 1)}]`;
  const sources = new Map([[duelistStrings, source], [duelistAnimations, consumer(7)], [duelistLog, consumer(4)],
    [cage, consumer(5)], [duelistDuel, consumer(5)], [duelistRecord, 'key => DL.S.events[key]']]);
  const projected = new Map(duelistEventEdits(path => sources.get(path), [
    override('discard', '{card} من {player}'), override('hand.yours', 'يدك'),
  ]));
  assert.ok(!projected.has(duelistRecord));
  function output(path) {
    return projected.get(path).toSorted((a, b) => b.start - a.start)
      .reduce((text, { start, end, value }) => text.slice(0, start) + value + text.slice(end), sources.get(path));
  }
  const dictionary = output(duelistStrings);
  assert.equal(dictionary.slice(protectedTable.start, protectedTable.end), protectedTable.raw);
  const context = { DL: {} };
  runInNewContext(dictionary, context);
  Object.freeze(context.DL.S.events.hand);
  Object.freeze(context.DL.S.events);
  for (const path of [duelistAnimations, duelistLog, cage, duelistDuel]) {
    const view = runInNewContext(output(path), context);
    assert.deepEqual({ ...view('hand')[0] }, { yours: 'يدك', foe: 'Their hand' });
    assert.equal(view('discard')[0], '{card} من {player}');
    assert.equal(view('discard')[1], '{card} من {player}');
    assert.equal(view('unknown-event')[0], undefined);
    assert.equal(view('untouched')[0], 'Same in every view');
  }
  const canonical = runInNewContext(sources.get(duelistRecord), context);
  assert.equal(canonical('discard'), '{player} discards {card}');
  assert.equal(canonical('hand').yours, 'Your hand');
});
