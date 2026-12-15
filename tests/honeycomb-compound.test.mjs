import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { compoundConditionBindings, compoundConditionEdits, compoundConditionReplacement } from '../tools/honeycomb-compound.mjs';
import { descriptionEdits, descriptionRendererEdits, honeycombConditionBindings, honeycombEffects } from '../tools/honeycomb-display.mjs';

function splice(source, edits) {
  let output = '';
  let cursor = 0;
  for (const { start, end, value } of edits.toSorted((a, b) => a.start - b.start || (a.order ?? 0) - (b.order ?? 0))) {
    output += source.slice(cursor, start) + value;
    cursor = end;
  }
  return output + source.slice(cursor);
}

test('compound Honeycomb labels keep each clause, expand shared predicates and preserve logical grouping', () => {
  const source = `
honeycomb.effectArray = [];
honeycomb.conditionArray = [
  { index: 'leaf', test: condition => condition.pass,
    describe: function (condition) {
      if (condition.blank) return '';
      if (condition.target) return "the target is below half health";
      if (condition.self) return "you are below half health";
      return condition.alternate ? "Ready" : "Ready";
    } },
  { index: 'anyOf', test: condition => condition.conditionArray.some(honeycomb.testCondition),
    describe: function (condition) {
      var list = condition.conditionArray;
      var textArray = [];
      for (var scanIndex = 0; scanIndex < list.length; scanIndex++) textArray.push(honeycomb.describeCondition(list[scanIndex]));
      var predicate = null;
      var subjectArray = [];
      for (var i = 0; i < textArray.length; i++) {
        var match = /^(the target|you) (?:is|are) (.+)$/.exec(textArray[i]);
        if (!match || (predicate !== null && predicate !== match[2])) { predicate = null; break; }
        predicate = match[2];
        subjectArray.push(match[1]);
      }
      if (predicate != null && subjectArray.length > 1) {
        return subjectArray.join(" or ") + (subjectArray[subjectArray.length - 1] == "you" ? " are " : " is ") + predicate;
      }
      return textArray.join(" or ");
    } },
  { index: 'allOf', test: condition => condition.conditionArray.every(honeycomb.testCondition),
    describe: function (condition) {
      var list = condition.conditionArray;
      var textArray = [];
      for (var scanIndex = 0; scanIndex < list.length; scanIndex++) textArray.push(honeycomb.describeCondition(list[scanIndex]));
      return textArray.join(" and ");
    } },
  { index: 'not', test: condition => !honeycomb.testCondition(condition.condition),
    describe: function (condition) { return "not " + honeycomb.describeCondition(condition.condition); } },
  { index: 'compare', describe: function (condition) {
      var subject = condition.of === 'target' ? 'the target' : 'you';
      var left = condition.value;
      return subject + (subject === "you" ? " have" : " has") + " any " + left;
    } },
  { index: 'hasStatus', describe: function (condition) {
      var who = condition.of === 'target' ? 'the target' : 'you';
      var status = condition.status;
      return who + (who == "you" ? " have " : " has ") + (status == null ? condition.status : status.name);
    } },
];
honeycomb.testCondition = function (condition) {
  var result = honeycomb.conditionArray.find(row => row.index === condition.index).test(condition);
  return condition.invert === true ? !result : result;
};
honeycomb.describeCondition = function (condition) {
  var definition = honeycomb.conditionArray.find(row => row.index === condition.index);
  var text = definition.describe(condition);
  return condition.invert == true ? "not " + text : text;
};
function describeValue(value, definition) { return definition.describe(value); }
function describePer(value, definition) { return definition.describePer(value); }
function describeEntry(entry, entryContext, definition) { return definition.describe(entry, entryContext); }
`;
  const { entries, protectedJoins } = compoundConditionBindings(source);
  assert.equal(entries.length, 6);
  assert.equal(protectedJoins.length, 3);
  const any = entries.find(({ row }) => row.id.endsWith(':anyOf'));
  assert.throws(() => compoundConditionReplacement(any.row, any.binding, '{conditions} {conditions}'), /Changed Honeycomb compound/);
  const edits = descriptionRendererEdits(source, '', [], { patchCards: false, nested: true }).effects;
  const descriptors = honeycombConditionBindings(honeycombEffects, source).filter(({ row }) => row.context.condition === 'leaf');
  const labels = ['الهدف مصاب', 'أنت مصاب', 'جاهز', 'مستعد'];
  for (const [index, { row, binding }] of descriptors.entries()) edits.push(...descriptionEdits(row, binding, labels[index]));
  edits.push(...compoundConditionEdits(source, [['anyOf', 'إما {conditions}']], [
    ['hasStatus:you', '{arg2} لديك {arg1}'], ['hasStatus:other', '{arg2} عند {arg1}'],
    ['compareMinimum:you', '{arg2} مع {arg1}'], ['compareMinimum:other', '{arg2} لدى {arg1}'],
  ], 'ar'));
  const honeycomb = {};
  runInNewContext(splice(source, edits), { honeycomb });
  const view = condition => honeycomb.vnrHcReadPreview(() => honeycomb.describeCondition(condition));
  const anyOf = conditionArray => ({ index: 'anyOf', conditionArray });
  const allOf = conditionArray => ({ index: 'allOf', conditionArray });
  const leaf = options => ({ index: 'leaf', ...options });
  const or = new Intl.ListFormat('ar', { type: 'disjunction' });
  const and = new Intl.ListFormat('ar', { type: 'conjunction' });
  const compressed = anyOf([leaf({ target: true, pass: true }), leaf({ self: true, pass: false })]);
  assert.equal(honeycomb.describeCondition(compressed), 'the target or you are below half health');
  assert.equal(view(compressed), 'إما ' + or.format(labels.slice(0, 2)));
  assert.equal(honeycomb.testCondition(compressed), true);
  assert.equal(honeycomb.testCondition({ ...compressed, invert: true }), false);
  const repeated = anyOf([leaf({ alternate: true }), leaf({ alternate: false })]);
  const localizedRepeated = 'إما ' + or.format(labels.slice(2));
  assert.equal(honeycomb.describeCondition(repeated), 'Ready or Ready');
  assert.equal(view(repeated), localizedRepeated);
  assert.equal(view(allOf([repeated, leaf({ target: true })])), and.format([`(${localizedRepeated})`, labels[0]]));
  assert.equal(view({ ...repeated, invert: true }), `not (${localizedRepeated})`);
  assert.equal(view({ index: 'not', condition: repeated }), `not (${localizedRepeated})`);
  assert.equal(view(anyOf([])), '');
  assert.equal(view(anyOf([leaf({ blank: true }), leaf({ target: true })])), ' or the target is below half health');
  for (const of of ['source', 'target']) {
    const who = of === 'source' ? 'you' : 'the target';
    const state = { index: 'hasStatus', of, status: { name: 'Sundered' } };
    const comparison = { index: 'compare', of, value: 'Temporary Health' };
    assert.equal(honeycomb.describeCondition(state), `${who} ${of === 'source' ? 'have' : 'has'} Sundered`);
    assert.equal(view(state), `Sundered ${of === 'source' ? 'لديك' : 'عند'} ${who}`);
    assert.equal(view(comparison), `Temporary Health ${of === 'source' ? 'مع' : 'لدى'} ${who}`);
  }
});
