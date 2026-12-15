import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { statusDisplayBindings, statusDisplayReplacement, statusFormatterEdits } from '../tools/honeycomb-statuses.mjs';
import { honeycombStatuses } from '../tools/honeycomb-grouped.mjs';
import { previewBindings, previewRendererEdits, previewReplacement } from '../tools/honeycomb-previews.mjs';

test('Honeycomb status descriptions preserve live overrides, and localized highlights skip markup', () => {
  const source = `
honeycomb.statusArray = [
  { index: "poison", name: "Poison", description: "Lose {count} health, not {floor}.", isDebuff: true, count: 3, floor: 1 },
  { index: "ward", name: "Ward", description: "Protects its holder.", isDebuff: false },
];
honeycomb.statusDescription = function (definition) {
  if (definition == null || definition.description == null) return "";
  return String(definition.description).replace(/\\{(\\w+)\\}/g, (whole, field) =>
    field === "count" ? String(honeycomb.statusNumber(definition, field)) : String(definition[field] ?? whole));
};`;
  const { entries, preserved } = statusDisplayBindings(source);
  assert.equal(entries.length, 1);
  assert.equal(source.slice(preserved.start, preserved.end), preserved.raw);
  assert.throws(() => statusDisplayReplacement(entries[0].row, entries[0].binding, '{floor}'), /Injected markup/);
  const { row, binding } = previewBindings(honeycombStatuses, source, ['statusArray']).find(({ row }) => row.context.key === 'poison');
  const translation = previewReplacement(row, binding, ['下限{floor}，失去{count}生命。']);
  const statusPreview = new Map([translation]);
  const edits = [...statusFormatterEdits(source, [], [['honeycomb-group-status:poison', ['Poison', '中毒']]]),
    ...previewRendererEdits(() => source, new Set(['status-description']), false).get(honeycombStatuses)];
  const code = edits.toSorted((a, b) => b.start - a.start).reduce((text, { start, value }) => text.slice(0, start) + value + text.slice(start), source);
  assert.equal(code.slice(preserved.start, preserved.end), preserved.raw);
  const honeycomb = {
    statusNumber: (definition, field) => definition.index === 'poison' && field === 'count' ? 7 : definition[field],
    findDefinition: (list, key) => list.find(row => row.index === key),
    escapeText: text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;'),
    vnrHcPreviewText: (scope, text) => statusPreview.get(JSON.stringify([...scope, text])) ?? text,
  };
  const frames = [];
  const context = { honeycomb, vnrHcFrames: frames };
  runInNewContext(code, context);
  const [poison, ward] = honeycomb.statusArray;
  assert.equal(honeycomb.statusDescription(poison), '下限1，失去7生命。');
  assert.equal(honeycomb.statusDescription(ward), 'Protects its holder.');
  assert.equal(context.vnrHcStatusLabel(undefined), undefined);
  assert.equal(poison.name, 'Poison');
  assert.equal(poison.count, 3);
  assert.equal(context.vnrHcStatusRecord('poison', poison), 'poison');
  assert.deepEqual({ ...frames[0] }, { english: 'poison', localized: '中毒' });
  const word = { status: true, index: 'poison', name: 'Poison', description: honeycomb.statusDescription(poison) };
  assert.equal(context.vnrHcStatusKeyword(word).name, '中毒');
  assert.equal(context.vnrHcStatusKeyword(word).description, '下限1，失去7生命。');
  assert.equal(context.vnrHcStatusHighlight('<span title="中毒">施加中毒和 Poison</span>', word, /\b(Poison)\b/g, '<b>$1</b>'),
    '<span title="中毒">施加<b>中毒</b>和 <b>Poison</b></span>');
  assert.equal(context.vnrHcStatusHighlight('Ward', { status: true, index: 'ward', name: 'Ward' }, /\b(Ward)\b/g, '<b>$1</b>'), undefined);
});
