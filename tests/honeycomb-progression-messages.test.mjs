import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { progressionRules, progressionMessageBindings, progressionMessageEdits,
  progressionMessageReplacement, vnrProgressionRouteText } from '../tools/honeycomb-progression-messages.mjs';
import { browserDialogParts } from '../tools/browser-dialogs.mjs';
import { parseScript } from '../tools/source-syntax.mjs';

const splice = (source, edits) => edits.toSorted((a, b) => b.start - a.start)
  .reduce((text, { start, end, value }) => text.slice(0, start) + value + text.slice(end), source);

test('progression refusal messages retain table keys and interpolate the selected node once', () => {
  const rows = ['taken', 'maxed', 'excluded', 'unreachable', 'cost', 'condition', 'missing']
    .map(index => ({ index, text: 'Stock ' + index }));
  const source = `
honeycomb.progressionRefusalArray = ${JSON.stringify(rows)};
honeycomb.progression.refusalText = function (reasonIndex) {
  var mapping = honeycomb.findDefinition(honeycomb.progressionRefusalArray, reasonIndex);
  return mapping == null ? "" : mapping.text;
};
honeycomb.progression.describeRefusal = function (view) {
  if (view.reason === "excluded" && view.excludedBy != null) {
    return "Locked: " + view.excludedBy.name + " was chosen instead. Give it back to open this.";
  }
  if (view.sealed) return "Sealed off by an earlier choice.";
  return honeycomb.progression.refusalText(view.reason);
};`;
  const bindings = progressionMessageBindings(progressionRules, source);
  const choice = bindings.find(entry => entry.row.context.message === 'refused-choice');
  assert.throws(() => progressionMessageReplacement(choice.row, choice.binding, 'Blocked {name}'),
    /Changed Honeycomb progression message placeholders/);
  const translations = new Map([['refused-choice', '{node} blocks this route.'], ['refused-taken', 'Already held.']]);
  const selected = bindings.filter(({ row }) => translations.has(row.context.message))
    .map(({ row, binding }) => progressionMessageReplacement(row, binding, translations.get(row.context.message)));
  const honeycomb = { progression: {}, findDefinition: (table, key) => table.find(row => row.index === key) ?? null };
  runInNewContext(splice(source, progressionMessageEdits(source, selected)), { honeycomb });
  let reads = 0;
  const node = { get name() { reads++; return 'Oak'; } };
  assert.equal(honeycomb.progression.describeRefusal({ reason: 'excluded', excludedBy: node }), 'Oak blocks this route.');
  assert.equal(reads, 1);
  assert.equal(honeycomb.progression.describeRefusal({ reason: 'taken' }), 'Already held.');
  assert.equal(honeycomb.progression.describeRefusal({ reason: 'missing' }), 'Stock missing');
  assert.equal(honeycomb.progression.refusalText('unknown'), '');
  assert.deepEqual(JSON.parse(JSON.stringify(honeycomb.progressionRefusalArray)), rows);
});

test('a progression HTML message escapes translated text and evaluates its stock values once', () => {
  const source = `function summary() {
    return '<div class="hcTreeSummaryLine">' + readTaken() + " taken " + readOpen() + " open</div>";
  }`;
  const expression = parseScript(source).body[0].body.body[0].argument;
  const [taken, open] = browserDialogParts(expression).filter(part => part.operand).map(part => part.operand);
  const row = { id: 'summary-fixture', start: expression.start, end: expression.end };
  const binding = {
    original: '{taken} taken {open} open', prefix: '<div class="hcTreeSummaryLine">', suffix: '</div>',
    placeholders: ['taken', 'open'], operands: [
      { start: taken.start, end: taken.end, label: 'taken' },
      { start: open.start, end: open.end, label: 'open' },
    ],
  };
  const selected = progressionMessageReplacement(row, binding, '{open} & {taken}');
  const reads = [];
  const context = { readTaken: () => (reads.push('taken'), 2), readOpen: () => (reads.push('open'), 3),
    honeycomb: { escapeText: text => text.replaceAll('&', '&amp;') } };
  runInNewContext(splice(source, progressionMessageEdits(source, [selected])), context);
  assert.equal(context.summary(), '<div class="hcTreeSummaryLine">3 &amp; 2</div>');
  assert.deepEqual(reads, ['taken', 'open']);
});

test('route hints select locale plural forms and preserve the original missing-form fallback', () => {
  const locale = 'ar-u-nu-arab';
  const plural = new Intl.PluralRules(locale);
  const numbers = new Intl.NumberFormat(locale);
  const formats = new Map([['two', 'مسافة {count}'], ['few', 'خطوات: {count} &']]);
  const escape = value => value.replaceAll('&', '&amp;');
  assert.equal(vnrProgressionRouteText('stock', 2, formats, plural, numbers, escape), '<div class="hcTooltipNote">مسافة ٢</div>');
  assert.equal(vnrProgressionRouteText('stock', 3, formats, plural, numbers, escape), '<div class="hcTooltipNote">خطوات: ٣ &amp;</div>');
  assert.equal(vnrProgressionRouteText('stock', 1, formats, plural, numbers, escape), 'stock');
  formats.set('other', '{count} خطوة');
  assert.equal(vnrProgressionRouteText('stock', 1, formats, plural, numbers, escape), '<div class="hcTooltipNote">١ خطوة</div>');

  const source = `function hint(route) {
    return '<div class="hcTooltipNote">' + route.stepCount + " step" + (route.stepCount === 1 ? "" : "s") +
      " away &mdash; the way is lit.</div>";
  }`;
  const expression = parseScript(source).body[0].body.body[0].argument;
  const count = browserDialogParts(expression).find(part => part.operand).operand;
  const context = { honeycomb: { escapeText: escape } };
  const row = { start: expression.start, end: expression.end, context: { plural: 'two' } };
  const binding = { route: { start: count.start, end: count.end } };
  runInNewContext(splice(source, progressionMessageEdits(source, [{ row, binding, text: 'مسافة {count}' }], locale)), context);
  let reads = 0;
  assert.equal(context.hint({ get stepCount() { reads++; return 2; } }), '<div class="hcTooltipNote">مسافة ٢</div>');
  assert.equal(reads, 2);
  assert.equal(context.hint({ stepCount: 1 }), '<div class="hcTooltipNote">1 step away &mdash; the way is lit.</div>');
});
