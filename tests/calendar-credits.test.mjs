import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calendarCreditBindings, calendarCreditHint } from '../tools/calendar-credits.mjs';
import { buildEdits } from '../tools/localization-adapter.mjs';

test('calendar credits preserve attribution, markup and formatting delimiters', () => {
  const rows = [
    '# Event 2026', 'playerF | Noodle Jacuzzi',
    '<i>Real</i> Shortstacks | Noodle Jacuzzi (as himself)', 'Salisard (Emotional Support)', 'The End',
  ].map((raw, i) => ({
    id: String(i), raw, start: 0, end: raw.length, reason: 'scene-credits',
    context: { called: 'nnn2026Day', calendarDay: 30 },
  }));
  const credits = calendarCreditBindings(rows);
  assert.deepEqual([...credits.fixedRows], ['1']);
  assert(credits.preserved.some(row => row.raw === 'playerF | Noodle Jacuzzi'));
  assert(credits.preserved.some(row => row.raw === 'Salisard'));
  const translations = [['A & B'], ['New', 'team', '(credit & role)'], [' (Thanks)'], ['End & bye']];
  for (const [index, { row, binding }] of credits.entries.entries()) {
    const translate = translations[index];
    const markers = new Map();
    const edits = buildEdits(row, binding, translate, markers);
    const applied = edits.toReversed().reduce(
      (source, { start, end, value }) => source.slice(0, start) + value + source.slice(end), row.raw,
    ).replace(/__VNRL10N_\d+__/g, token => markers.get(token));
    if (row.id === '0') assert.equal(applied, '# A & B 2026');
    if (row.id === '2') assert.equal(applied, '<i>New</i> team | Noodle Jacuzzi (credit &amp; role)');
    if (row.id === '4') assert.equal(applied, 'End &amp; bye');
    assert.throws(() => buildEdits(row, binding, translate.map(() => 'Injected | role'), new Map()), /delimiters/);
    assert.throws(() => buildEdits(row, binding, translate.map(() => '# Injected heading'), new Map()), /delimiters/);
  }
});

test('the credit hint binding targets only the credit renderer', () => {
  const source = 'duelistHost.other = function () { ui.el("div", "fd-reveal-hint", view, "Click to continue"); };' +
    'duelistHost.rollCredits = function () { ui.el("div", "fd-reveal-hint nnn-credits-hint", view, "Click to continue"); };';
  const span = calendarCreditHint(source);
  assert.equal(span.start, source.lastIndexOf('Click to continue'));
  assert.equal(source.slice(span.start, span.end), 'Click to continue');
});
