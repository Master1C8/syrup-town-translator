import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { diagnosticBindings, diagnosticMessageEdits, diagnosticRendererEdits } from '../tools/diagnostic-display.mjs';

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
