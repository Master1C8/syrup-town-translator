import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { characterDisplayReplacement } from '../tools/character-display.mjs';
import { changelogBindings, changelogEdits, mailboxBindings } from '../tools/mail-and-changelog.mjs';

test('mailbox subjects bind to exact scene destinations and preserve named credits', () => {
  const source = 'var globalMailboxArray = [{index: "v14", name: "v14 Released by EvilCrucifix", ignore: ["?test;"]}];';
  const [entry] = mailboxBindings(source);
  assert.deepEqual(JSON.parse(entry.binding.key), ['trans', 'v14', 'v14 Released by EvilCrucifix']);
  assert.deepEqual(entry.binding.pieces.filter(piece => piece.fixed?.trim()).map(piece => piece.fixed), ['v14', 'EvilCrucifix']);
  assert.equal(source.slice(entry.controls[0].start, entry.controls[0].end), '?test;');
  const duplicate = source.replace('}];', '}, {index: "v14", name: "Other", ignore: []}];');
  assert.throws(() => mailboxBindings(duplicate), /Unexpected stock mailbox record: v14/);
});

test('changelog projection keeps stock version and formatting decisions and escapes authored text', () => {
  const source = [
    'function writeChangelog(command) {',
    '  var returnString = "";',
    '  switch (command) {',
    '    case "v13": returnString = `',
    '      v13 - Old release',
    '      Changes:',
    "      - Using the 'passion for fashion' cheat",
    '    `; break;',
    '  }',
    '  returnString = returnString.split("\\n");',
    '  for (var returnIndex = 0; returnIndex < returnString.length; returnIndex++) {',
    '    if (returnString[returnIndex].includes(command + " - ")) {',
    '      returnString[returnIndex] = "<p class=\'specialText\'>" + returnString[returnIndex];',
    '    }',
    '    if (/^[^-<].*:$/.test(returnString[returnIndex].trim())) {',
    '      returnString[returnIndex] = "</p><p class=\'rawText\'>" + returnString[returnIndex];',
    '    }',
    '  }',
    '  return returnString.join("<br>") + "</p>";',
    '}',
  ].join('\n');
  const entries = changelogBindings(source);
  assert.deepEqual(entries.map(({ row }) => row.context.kind), ['title', 'heading', 'bullet']);
  const translations = [['إصدار & جديد'], ['التغييرات'], [" Run '", "' here"]];
  const labels = entries.map(({ row, binding }, index) => characterDisplayReplacement(row, binding, translations[index]));
  const edits = changelogEdits(source, labels).toSorted((a, b) => b.start - a.start);
  assert(edits.every(({ start, end }) => start === end));
  const patched = edits.reduce((code, { start, value }) => code.slice(0, start) + value + code.slice(start), source);
  const stock = runInNewContext(source + '\nwriteChangelog');
  const render = runInNewContext(patched + '\nwriteChangelog');
  assert.equal(render('missing'), stock('missing'));
  assert.match(render('v13'), /specialText'> +v13 - إصدار &amp; جديد/);
  assert.match(render('v13'), /rawText'> +التغييرات:/);
  assert.match(render('v13'), /-  Run &#39;passion for fashion&#39; here/);
});
