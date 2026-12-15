import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { modNoticeBindings, modNoticeEdits, modNoticeReplacement } from '../tools/mod-notices.mjs';

test('mod notice formats select locale plurals and preserve stock messages and list contents on fallback', () => {
  const source = `
function notifyModsCleared(names) {
  const plural = names.length > 1;
  alert("Cleared mod" + (plural ? "s" : "") + ": " + names.join(", "));
}
function warnAboutMissingMods(missing) {
  const plural = missing.length > 1;
  alert("Missing mod" + (plural ? "s" : "") + ": " + missing.join(", "));
}
function bulkUploadExpressions(assigned, skipped) {
  let msg = "Assigned " + assigned.length + (assigned.length === 1 ? " image" : " images");
  if (skipped.length) msg += "\\nSkipped " + skipped.length + ": " + skipped.join(", ");
  alert(msg);
}
`;
  const { entries, preserved } = modNoticeBindings(source);
  assert.equal(entries.length, 24);
  assert.equal(preserved.length, 4);
  const few = entries.find(entry => entry.row.id === 'mod-notice:skipped:few');
  assert.throws(() => modNoticeReplacement(few.row, few.binding, ['{list} {list}']), /Changed mod notice placeholders/);
  const translation = modNoticeReplacement(few.row, few.binding, ['{list} · {count}']);
  const edits = modNoticeEdits(source, [translation, ['missing:two', 'صورتان: {list}'], ['missing:other', 'أخرى: {list}']], 'ar-u-nu-arab');
  const patched = edits.toSorted((a, b) => b.start - a.start)
    .reduce((text, edit) => text.slice(0, edit.start) + edit.value + text.slice(edit.end), source);
  for (const row of preserved) assert(patched.includes(row.raw));
  const messages = [];
  const context = { alert: text => messages.push(text) };
  runInNewContext(patched, context);
  context.notifyModsCleared(['mod-noodle']);
  context.warnAboutMissingMods(['mod-noodle', '{count}']);
  context.warnAboutMissingMods(['mod-noodle', 'other', 'third']);
  context.bulkUploadExpressions([], ['a.webp', 'b.webp', '{count}.webp']);
  context.bulkUploadExpressions(['happy'], ['failed.webp']);
  context.bulkUploadExpressions(['neutral'], []);
  assert.deepEqual(messages, [
    'Cleared mod: mod-noodle',
    'صورتان: mod-noodle, {count}',
    'أخرى: mod-noodle, other, third',
    'Assigned 0 images\na.webp, b.webp, {count}.webp · ٣',
    'Assigned 1 image\nSkipped 1: failed.webp',
    'Assigned 1 image',
  ]);
});
