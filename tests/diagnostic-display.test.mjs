import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { buildEdits } from '../tools/localization-adapter.mjs';
import { diagnosticBindings, diagnosticMessageEdits, diagnosticRendererEdits, diagnosticTabBindings } from '../tools/diagnostic-display.mjs';

const source = `let message;
function diagnostic(goof) {
  switch (goof) {
    case 'guide':
      mark('known')
      message = 'Try mayorF.'
      break;
    case 'alias': message = 'Try mayorF.'; break;
    case 'rename': message = 'renamingRoom'; break;
    default:
      message = 'Code Failed: ' + getInput();
      if (goof === 'supporter') message = 'Subscriber found!';
      if (!message.includes('Subscriber found!')) mark('unknown');
  }
  writeSpecial(message);
  if (message === 'renamingRoom') mark('rename');
  return message;
}`;

test('diagnostic display leaves the original branch and stored message in control', () => {
  const diagnostic = diagnosticBindings(source);
  const branches = diagnostic.entries.map(entry => entry.row.context.code);
  assert.deepEqual(branches, ['guide', 'alias', 'default', 'default']);
  const [guide, alias, failure] = diagnostic.entries;
  assert.notEqual(guide.row.id, alias.row.id);
  assert.deepEqual(guide.binding.pieces, [{ text: 'Try ' }, { fixed: 'mayorF' }, { text: '.' }]);
  assert.deepEqual(failure.binding.placeholders, ['{value}']);
  assert.deepEqual(diagnosticMessageEdits(guide.row, guide.binding, ['Try ', '.']), []);
  assert.throws(() => diagnosticMessageEdits(failure.row, failure.binding, ['Missing operand']), /placeholder/u);
  const edits = [
    ...diagnosticRendererEdits(diagnostic),
    ...diagnosticMessageEdits(guide.row, guide.binding, ['QA ', '!']),
    ...diagnosticMessageEdits(failure.row, failure.binding, ['{value} — QA?']),
  ];
  const patched = edits.sort((a, b) => b.start - a.start)
    .reduce((script, { start, end, value }) => script.slice(0, start) + value + script.slice(end), source);
  const marks = [];
  const display = [];
  let inputCalls = 0;
  const context = {
    getInput: () => { inputCalls++; return '<example>'; },
    mark: key => marks.push(key),
    writeSpecial: text => display.push(text),
  };
  runInNewContext(patched, context);
  assert.equal(context.diagnostic('guide'), 'Try mayorF.');
  assert.equal(context.diagnostic('alias'), 'Try mayorF.');
  assert.equal(context.diagnostic('invalid'), 'Code Failed: <example>');
  assert.equal(context.diagnostic('supporter'), 'Subscriber found!');
  assert.equal(context.diagnostic('rename'), 'renamingRoom');
  assert.deepEqual(display, ['QA mayorF&#33;', 'Try mayorF.', '&lt;example&gt; — QA&#63;', 'Subscriber found!', 'renamingRoom']);
  assert.deepEqual(marks, ['known', 'unknown', 'rename']);
  assert.equal(inputCalls, 2);
});

test('diagnostic tab text keeps the input phrases, controls, and branch-selected action', () => {
  const source = `function location(room, enabled) {
    switch (room) {
      case 'townHall':
        if (enabled) printEncounterTab('mayor', 'chPronounsToggle', 'Enabled', '', 'FUCKING PRONOUNS Mode', 'green');
        else printEncounterTab('mayor', 'chPronounsToggle', 'Disabled', '', 'FUCKING PRONOUNS Mode', 'red');
        printEncounterTab('mayor', 'chName', 'Rename', '', 'New Name', 'green');
        break;
      default: printEncounterTab('mayor', 'chName', 'Outside', '', 'Other', 'red');
    }
  }`;
  const binding = diagnosticTabBindings(source, new Set(['fucking pronouns', 'new name']));
  const targets = ['Включено', '(без местоимений)', 'Выключено', '(без местоимений)', 'Переименовать'];
  assert.equal(binding.entries.length, targets.length);
  assert.deepEqual(binding.preserved.filter(row => row.reason === 'displayed-cheat-input').map(row => row.raw),
    ['FUCKING PRONOUNS', 'FUCKING PRONOUNS', 'New Name']);
  const edits = binding.entries.flatMap(({ row, binding }, index) => buildEdits(row, binding, [targets[index]], new Map()));
  const patched = edits.sort((a, b) => b.start - a.start)
    .reduce((script, { start, end, value }) => script.slice(0, start) + value + script.slice(end), source);
  const tabs = [];
  const context = { printEncounterTab: (...args) => tabs.push(args) };
  runInNewContext(patched, context);
  context.location('townHall', true);
  context.location('townHall', false);
  context.location('outside', true);
  assert.deepEqual(tabs, [
    ['mayor', 'chPronounsToggle', 'Включено', '', 'FUCKING PRONOUNS (без местоимений)', 'green'],
    ['mayor', 'chName', 'Переименовать', '', 'New Name', 'green'],
    ['mayor', 'chPronounsToggle', 'Выключено', '', 'FUCKING PRONOUNS (без местоимений)', 'red'],
    ['mayor', 'chName', 'Переименовать', '', 'New Name', 'green'],
    ['mayor', 'chName', 'Outside', '', 'Other', 'red'],
  ]);
});
