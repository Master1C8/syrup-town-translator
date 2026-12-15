import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { intentRuleBindings, intentRuleEdits, intentRuleReplacement } from '../tools/honeycomb-intent-rules.mjs';

test('enemy intent templates localize display conditions while the canonical rule and timing wrapper stay in control', () => {
  const source = `
honeycomb.moveConditionText = function (definition, move) {
  var rule = honeycomb.describeMoveRule(move.condition, { self: definition.name });
  if (rule === "it is the first turn") return honeycomb.tooltip.text("moveCondition.opening");
  return honeycomb.tooltip.text(move.priority ? "moveCondition.always" : "moveCondition.only", { rule: rule });
};
honeycomb.describeMoveRule = function (condition) { return condition.original; };
honeycomb.moveRuleWords = { flipMap: { less: "greaterOrEqual" } };
honeycomb.moveRuleWho = function () {};
honeycomb.moveRuleArray = {};
honeycomb.moveRuleCount = function () {};
`;
  const records = intentRuleBindings(source);
  assert.equal(records.preserved.length, 5);
  const status = records.entries.find(({ row }) => row.id === 'honeycomb-intent-rule:status.has');
  assert.throws(() => intentRuleReplacement(status.row, status.binding, '{who} {who} {status}'), /Changed Honeycomb intent placeholders/);
  assert.deepEqual(intentRuleReplacement(status.row, status.binding, '{status} → {who}'), ['status.has', '{status} → {who}']);
  const edits = intentRuleEdits(source, [
    ['status.has', '{status} → {who}'],
    ['status.below', '{who} under {count} {status}'],
    ['broken.no', '{who} stays intact'],
    ['fellow.exists', 'another enemy is here'],
    ['health.greaterOrEqual', '{who} has at least {share} HP'],
    ['intent.fellow', 'another enemy plans {cards}'],
    ['subject.enemyFront', 'Front foe'],
  ], 'en');
  const patched = edits.toSorted((a,b) => b.start - a.start)
    .reduce((text, edit) => text.slice(0, edit.start) + edit.value + text.slice(edit.end), source);
  for (const { raw } of records.preserved) assert(patched.includes(raw));
  const enemy = { index: 'foe', name: 'Foe' };
  const honeycomb = {
    enemyArray: [enemy], statusArray: [{ index: 'heat', name: 'Heat' }],
    cardArray: [{ index: 'strike', name: 'Strike' }, { index: 'guard', name: 'Guard' }],
    findDefinition: (list, id) => list.find(definition => definition.index === id),
    tooltip: { text: (key, value) => key + (value ? ' ' + value.rule : '') },
    vnrHcDefinitionName: (_, index, original) => index === 'foe' ? 'Enemy alias' : original,
    vnrHcCardName: card => card?.index === 'strike' ? 'Attack alias' : card?.name,
  };
  runInNewContext(patched, { honeycomb, vnrHcStatusLabel: status => status?.index === 'heat' ? 'Status alias' : status?.name });
  const display = (condition, priority) => honeycomb.moveConditionText(enemy, { condition, priority });
  const heated = { index: 'hasStatus', status: 'heat', original: 'stock heat' };
  assert.equal(honeycomb.describeMoveRule(heated), 'stock heat');
  assert.equal(display(heated), 'moveCondition.only Status alias → Enemy alias');
  assert.equal(display({ ...heated, of: 'frontAlly', invert: true, minimumStacks: 1200 }, 1),
    'moveCondition.always Front foe under 1,200 Status alias');
  assert.equal(display({ index: 'compare', left: { index: 'healthFraction' }, operation: 'less', right: 0.5, invert: true, original: 'stock health' }),
    'moveCondition.only Enemy alias has at least 50% HP');
  const nested = { index: 'allOf', original: 'stock group', conditionArray: [
    heated, { index: 'anyOf', conditionArray: [
      { index: 'isBroken', invert: true }, { index: 'compare', left: { index: 'targetCount', mode: 'otherAllies' }, operation: 'greaterOrEqual', right: 1 },
    ] },
  ] };
  assert.equal(display(nested), 'moveCondition.only Status alias → Enemy alias and (Enemy alias stays intact or another enemy is here)');
  assert.equal(display({ ...nested, conditionArray: [...nested.conditionArray, { index: 'uncovered' }] }), 'moveCondition.only stock group');
  assert.equal(display({ index: 'teammateIntends', cardArray: ['strike', 'guard'], original: 'stock intents' }),
    'moveCondition.only another enemy plans Attack alias or Guard');
  assert.equal(display({ index: 'compare', original: 'it is the first turn' }), 'moveCondition.opening');
});
