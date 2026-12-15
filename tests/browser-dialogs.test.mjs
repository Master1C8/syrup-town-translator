import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { browserDialogBindings, browserDialogEdits } from '../tools/browser-dialogs.mjs';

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
