import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { calendarDeleteEdits, calendarMenuSpans } from '../tools/calendar-menu.mjs';
import { buildEdits } from '../tools/localization-adapter.mjs';

test('Free Duel deck deletion keeps its two-step state when labels are localized', () => {
  const source = `duelistHost.freeDuelScreen = {
  show: function (ui, mine, args, deck) {
    var del = ui.button("Delete", mine, function () {
      if (del.textContent != "Delete") return args.onDelete(deck.key);
      del.textContent = "Tap again to delete";
    }, "small");
    return del;
  },
};
duelistHost.unrelated = function (ui) { ui.button("Outside", null, null); };`;
  const labels = calendarMenuSpans(source);
  assert.deepEqual(labels.map(row => row.original), ['Tap again to delete', 'Delete']);
  assert(labels.every(row => row.deleteLabel));
  const replacements = labels.flatMap(({ original, ...row }) =>
    buildEdits({ ...row, id: original }, { mode: 'js-literal', pieces: [{ text: original }] }, ['حذف'], new Map()));
  const edits = [...replacements, ...calendarDeleteEdits(source)].sort((a, b) => b.start - a.start);
  const patched = edits.reduce((code, { start, end, value }) => code.slice(0, start) + value + code.slice(end), source);
  const render = runInNewContext(patched + '\nduelistHost.freeDuelScreen.show', { duelistHost: {} });
  const ids = [];
  const ui = { button: (textContent, _, click) => ({ textContent, click }) };
  const args = { onDelete: key => ids.push(key) };
  const first = render(ui, {}, args, { key: 'player:17' });
  const second = render(ui, {}, args, { key: 'player:28' });
  first.click();
  second.click();
  assert.deepEqual(ids, []);
  assert.equal(first.textContent, 'حذف');
  first.click();
  assert.deepEqual(ids, ['player:17']);
  second.click();
  assert.deepEqual(ids, ['player:17', 'player:28']);
});
