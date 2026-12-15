import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { animationMessageEdits } from '../tools/duelist-animation-messages.mjs';

test('animation templates reorder visible values without rewriting or recursively expanding them', () => {
  const source = '(from, to) => from() + " became " + to()';
  const start = source.indexOf('from()');
  const second = source.indexOf('to()');
  const row = { id: 'duelist-animation:transformed' };
  const binding = {
    pieces: [{ text: '{from} became {to}' }],
    placeholders: ['{from}', '{to}'],
    occurrences: [[
      { start, end: start }, { start, end: start + 6, slot: 'from' },
      { start: start + 6, end: second }, { start: second, end: second + 4, slot: 'to' },
      { start: source.length, end: source.length },
    ]],
  };
  assert.deepEqual(animationMessageEdits(row, binding, '{from} became {to}'), []);
  assert.throws(() => animationMessageEdits(row, binding, '{to} ← {to}'), /Changed format placeholders/);
  assert.throws(() => animationMessageEdits(row, binding, '<b>{to}</b> ← {from}'), /Unexpected markup/);
  const alias = [
    { start, end: start, value: 'display(' },
    { start: start + 6, end: start + 6, value: ')' },
  ];
  const edits = animationMessageEdits(row, binding, '{to} ← {from}');
  let end = 0;
  let code = '';
  for (const edit of [...edits, ...alias].sort((a, b) => a.start - b.start || a.end - b.end || (a.order ?? 0) - (b.order ?? 0))) {
    code += source.slice(end, edit.start) + edit.value;
    end = edit.end;
  }
  code += source.slice(end);
  const show = runInNewContext(code, {
    DL: { pick: { fill: (text, map) => text.replace(/\{(\w+)\}/g, (match, key) => map[key] ?? match) } },
    display: value => `[${value}]`,
  });
  const reads = [];
  const value = (key, text) => () => { reads.push(key); return text; };
  assert.equal(show(value('from', '$& {to}'), value('to', 'بيض')), 'بيض ← [$& {to}]');
  assert.deepEqual(reads, ['from', 'to']);
});
