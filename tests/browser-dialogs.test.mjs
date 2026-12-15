import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { browserDialogBindings, browserDialogEdits, modDialogSource } from '../tools/browser-dialogs.mjs';

test('browser dialog formats reorder display arguments and preserve their evaluation and coercion', () => {
  const source = 'function ask() { return window.confirm(`Rename "\x24{name()}" (sp \x24{code()};)?\\n` + "Target: " + target()); }';
  const { entries, preserved } = browserDialogBindings('fixture.js', source);
  assert.equal(entries.length, 1);
  const [{ row, binding }] = entries;
  assert.deepEqual(binding.placeholders, ['{arg1}', '{arg3}', '{command1}']);
  assert.deepEqual(preserved.map(span => span.raw), ['name()', 'code()', 'target()']);
  assert.throws(() => browserDialogEdits(row, binding, ['{arg3} {arg1}', '{arg1}']), /Changed browser dialog placeholders/);
  const edits = browserDialogEdits(row, binding, ['Destination: {arg3}', 'Rename {arg1} with "{command1}"?']);
  const patched = edits.toSorted((a, b) => b.start - a.start)
    .reduce((text, edit) => text.slice(0, edit.start) + edit.value + text.slice(edit.end), source);
  const run = code => {
    const trace = [];
    const make = key => () => {
      trace.push(key);
      return { [Symbol.toPrimitive](hint) { trace.push(hint); return key === 'name' ? '{arg3}' : key; } };
    };
    const context = { name: make('name'), code: make('code'), target: make('target'),
      window: { confirm: text => (trace.push(text), false) } };
    runInNewContext(code, context);
    assert.equal(context.ask(), false);
    return trace;
  };
  assert.deepEqual(run(patched), ['name', 'string', 'code', 'string', 'target', 'default',
    'Destination: target\nRename {arg3} with "sp code;"?']);
  assert.deepEqual(run(source).slice(0, -1), run(patched).slice(0, -1));
});

test('dialog bindings leave English plural branches and dynamic guard messages outside the generic adapter', () => {
  const source = 'alert(`There are mod\x24{plural ? "s" : ""}`); confirm(settings.message); window.prompt("Your name?", value);';
  const { entries } = browserDialogBindings('fixture.js', source);
  assert.equal(entries.length, 1);
  const [{ row, binding }] = entries;
  assert.deepEqual(browserDialogEdits(row, binding, ['Your name?']), []);
  assert.equal(source.slice(row.end).startsWith(', value)'), true);
});

test('editor deletion confirmations reuse the existing orphan branch and confirm result', () => {
  const source = String.raw`
function createGenericCard(config, isOrphan, targetIndex) {
  let confirmMsg = "Delete this " + config.key + " entry?";
  if (isOrphan) confirmMsg = "Delete the entry and " + targetIndex + "?";
  if (!confirm(confirmMsg)) return "cancelled";
  return isOrphan ? "scene and entry" : "entry";
}
`;
  const { entries, preserved } = browserDialogBindings(modDialogSource, source);
  assert.equal(entries.length, 2);
  assert.deepEqual(preserved.map(row => row.raw), ['config.key', 'targetIndex']);
  const edits = entries.flatMap(({ row, binding }, i) =>
    browserDialogEdits(row, binding, [i ? 'Scene {arg1} will be orphaned' : 'Entry type: {arg1}']));
  const patched = edits.toSorted((a, b) => b.start - a.start)
    .reduce((text, edit) => text.slice(0, edit.start) + edit.value + text.slice(edit.end), source);
  const asked = [];
  const context = { confirm: text => (asked.push(text), asked.length === 2) };
  runInNewContext(patched, context);
  assert.equal(context.createGenericCard({ key: 'events' }, false, 'unused'), 'cancelled');
  assert.equal(context.createGenericCard({ key: 'events' }, true, 'houseIntro'), 'scene and entry');
  assert.deepEqual(asked, ['Entry type: events', 'Scene houseIntro will be orphaned']);
});

test('save export link localizes its label and retains the download data', () => {
  const source = `function saveTXT(data) {
    const downloadLink = {};
    downloadLink.download = 'Syrup.noodle';
    downloadLink.innerHTML = 'Download File';
    downloadLink.href = encode(data);
    return downloadLink;
  }`;
  const { entries } = browserDialogBindings('scripts/gameplay/savedata.js', source);
  assert.equal(entries.length, 1);
  const [{ row, binding }] = entries;
  const [{ start, end, value }] = browserDialogEdits(row, binding, ['Скачать & сохранить']);
  const run = runInNewContext(source.slice(0, start) + value + source.slice(end) + '\nsaveTXT', { encode: JSON.stringify });
  const save = { player: { day: 3 } };
  assert.deepEqual({ ...run(save) }, {
    download: 'Syrup.noodle', innerHTML: 'Скачать &amp; сохранить', href: JSON.stringify(save),
  });
});
