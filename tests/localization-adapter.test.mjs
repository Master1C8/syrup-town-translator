import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseFragment } from 'parse5';
import { buildEdits, classify, overlaps, rendererEdits, scriptBindings } from '../tools/localization-adapter.mjs';
import { parseScript } from '../tools/source-syntax.mjs';

const row = (path, source, raw, reason, context = {}, protectedTokens = []) => {
  const start = source.indexOf(raw);
  assert.notEqual(start, -1);
  return { id: 'fixture', path, raw, reason, context, start, end: start + raw.length, protectedTokens };
};
const replace = (source, edits) => edits.toReversed().reduce(
  (value, edit) => value.slice(0, edit.start) + edit.value + value.slice(edit.end), source,
);

test('direct HTML template text preserves interpolation and cannot create new tags or JavaScript', () => {
  const source = 'box.innerHTML = `<p>Label</p><button data-key="${key}">${value}</button>`;';
  const item = row('ui.js', source, 'Label', 'html-text', { field: 'innerHTML' });
  const binding = classify(item, source, scriptBindings('ui.js', source, new Set()), []);
  const target = '<b> & `${newKey}>';
  const result = replace(source, buildEdits(item, binding, [target], new Map()));
  const template = parseScript(result).body[0].expression.right;
  assert.deepEqual(template.expressions.map(node => node.name), ['key', 'value']);
  const paragraph = parseFragment(template.quasis[0].value.cooked).childNodes[0];
  assert.equal(paragraph.childNodes.length, 1);
  assert.equal(paragraph.childNodes[0].value, target);
});

test('scene substitutions preserve branches and tags until final renderer expansion', () => {
  const source = 'writeHTML(`\n?flag a; player Hello<br>again\nbutton Next; go()\n`);';
  const item = row('scene.js', source, 'Hello<br>again', 'scene-dialogue',
    { called: 'writeHTML' }, [{ offset: 5, value: '<br>' }]);
  const bindings = scriptBindings('scene.js', source, new Set([source.indexOf('`')]));
  const protectedRanges = [{ start: source.indexOf('?flag'), end: source.indexOf(' player') }];
  const binding = classify(item, source, bindings, protectedRanges);
  const markers = new Map();
  const target = ['مرحبا 123', ' ${a}; <b> '];
  const result = replace(source, buildEdits(item, binding, target, markers));
  assert.equal(result, 'writeHTML(`\n?flag a; player __VNRL10N_1__<br>__VNRL10N_2__\nbutton Next; go()\n`);');
  assert.deepEqual([...markers.values()], ['مرحبا 123', '${a}; &lt;b&gt;']);
  assert.equal(overlaps(protectedRanges, protectedRanges[0].start, item.end), true);
  assert.equal(classify(item, source, bindings, [...protectedRanges, { start: item.start, end: item.end }]), undefined);
  assert.throws(() => buildEdits(item, binding, ['test'], markers), /Invalid translated text parts/);
  assert.deepEqual(buildEdits(item, binding, ['Hello', 'again'], markers), []);
  const renderer = 'function replaceCodenames(text) { return text; }';
  const output = replace(renderer, rendererEdits(renderer, markers));
  assert.match(output, /return text\.replace\(/);
  assert.doesNotThrow(() => parseScript(output));
});

test('an internal key and a concatenated HTML partial are excluded', () => {
  const source = 'box.innerHTML = "<span " + "Label" + suffix; box.textContent = lookup("key");';
  const scripts = scriptBindings('ui.js', source, new Set());
  assert.equal(classify(row('ui.js', source, 'Label', 'html-text', { field: 'innerHTML' }), source, scripts, []), undefined);
  assert.equal(classify(row('ui.js', source, 'key', 'javascript-display', { field: 'textContent' }), source, scripts, []), undefined);
});
