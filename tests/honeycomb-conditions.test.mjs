import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { conditionDisplayEdits, conditionPhrases, conditionWordReplacement, conditionWords } from '../tools/honeycomb-conditions.mjs';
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

test('Honeycomb combines condition words, inversion and gates at display time', () => {
  const effects = `
honeycomb.comparisonWordMap = { less: "is less than" };
honeycomb.healthShareWordMap = { "0.5": "half" };
honeycomb.effectArray = [{ describe: () => "Draw a card." }];
honeycomb.conditionArray = [{ index: "compare",
  test: (condition) => condition.left < condition.right,
  describe: function (condition) {
    var left = String(condition.left), right = String(condition.right);
    if (condition.health) {
      var share = honeycomb.healthShareWordMap[String(condition.right)];
      var relation = { less: "below", lessOrEqual: "at or below", greater: "above", greaterOrEqual: "at or above" }[condition.operation];
      var shareText = share + " health";
      return honeycomb.describeWhoIs(condition.left.of, "target") + " " + relation + " " + shareText;
    }
    var operationWord = honeycomb.comparisonWordMap[condition.operation];
    return left + " " + (operationWord == null ? condition.operation : operationWord) + " " + right;
  },
  unmet: function () { return "Need a lower value."; }
}];
honeycomb.testCondition = function (condition) {
  var result = honeycomb.conditionArray[0].test(condition);
  return condition.invert == true ? !result : result;
};
honeycomb.describeValue = function (value) {
  var definition = { describe: String };
  return definition.describe(value);
};
honeycomb.describePer = function (value) {
  var definition = { describePer: String };
  return definition.describePer(value);
};
honeycomb.describeCondition = function (condition) {
  var definition = honeycomb.conditionArray[0];
  var text = definition.describe(condition);
  return condition.invert == true ? "not " + text : text;
};
honeycomb.unmetReason = function (condition, context) {
  if (honeycomb.testCondition(condition)) return "";
  var definition = honeycomb.conditionArray[0];
  return definition.unmet(condition, context) || "";
};
honeycomb.describeEffectArray = function (entry) {
  var entryContext = {}, definition = honeycomb.effectArray[0], pieceArray = [];
  var text = definition.describe(entry, entryContext);
  if (text != null && text !== "" && entry.condition != null) {
    var conditionText = honeycomb.describeCondition(entry.condition);
    if (conditionText !== "") text = "If " + conditionText + ": " + text;
  }
  if (text != null && text !== "") pieceArray.push(text);
  return pieceArray.join(" ");
};`;
  const cards = `honeycomb.cardText = function (resolved) {
    var generated = honeycomb.describeEffectArray(resolved);
    return generated;
  };
  honeycomb.cardTextMarkup = function (resolved, live) {
    var markup = honeycomb.escapeText(honeycomb.cardText(resolved, live, true));
    return markup;
  };`;
  const prefix = 'scripts/misc/honeycomb/';
  const abilities = prefix + 'honeycomb-abilities.js';
  const progression = prefix + 'honeycomb-progression.js';
  const map = prefix + 'honeycomb-overlays-map.js';
  const source = new Map([[honeycombEffects, effects], [abilities, `
honeycomb.abilities = {
  requirementText: function (requirement) { return "Requires " + honeycomb.describeCondition(requirement.condition) + "."; },
  stateText: function (requirement) { return honeycomb.abilities.requirementText(requirement); }
};`], [progression, 'honeycomb.offerLabel = rule => honeycomb.describeCondition(rule.condition);'],
    [map, 'honeycomb.unmetLabel = (choice, context) => honeycomb.unmetReason(choice.condition, context);']]);
  const read = path => source.get(path);
  const word = conditionWords(effects).entries.find(({ row }) => row.id === 'honeycomb-condition-word:comparison:less');
  const display = conditionDisplayEdits(read, [conditionWordReplacement(word.row, word.binding, 'أقل من')]);
  const hook = descriptionRendererEdits(effects, cards, [], { nested: true });
  display.get(honeycombEffects).push(...hook.effects);
  const substitutions = { compareOperation: '{arg2} {arg1} / {arg3}', gate: '{arg2} إذا {arg1}',
    invert: 'ليس {arg1}', abilityRequirement: 'يتطلب {arg1}.', 'compare:unmet:1': 'القيمة مرتفعة.' };
  for (const { row, binding } of [...conditionPhrases(read), ...honeycombConditionBindings(honeycombEffects, effects)]) {
    const key = row.context.conditionFormat ?? row.id.replace('honeycomb-condition:', '');
    if (substitutions[key]) display.get(row.path).push(...descriptionEdits(row, binding, substitutions[key]));
  }
  const honeycomb = { escapeText: text => text };
  const code = [...display].map(([path, edits]) => splice(read(path), edits)).join('\n') + splice(cards, hook.cards);
  runInNewContext(code, { honeycomb });
  const condition = { left: 2, right: 3, operation: 'less', invert: true };
  assert.equal(honeycomb.testCondition(condition), false);
  assert.equal(honeycomb.testCondition({ ...condition, invert: false }), true);
  assert.equal(honeycomb.cardText({ condition }), 'If not 2 is less than 3: Draw a card.');
  assert.equal(honeycomb.cardTextMarkup({ condition }), 'Draw a card. إذا ليس أقل من 2 / 3');
  assert.equal(honeycomb.abilities.requirementText({ condition }), 'Requires not 2 is less than 3.');
  assert.equal(honeycomb.abilities.stateText({ condition }), 'يتطلب ليس أقل من 2 / 3.');
  assert.equal(honeycomb.offerLabel({ condition }), 'ليس أقل من 2 / 3');
  assert.equal(honeycomb.unmetLabel({ condition: { ...condition, left: 4, invert: false } }), 'القيمة مرتفعة.');
  assert.equal(honeycomb.unmetReason({ ...condition, left: 4 }), '');
});
