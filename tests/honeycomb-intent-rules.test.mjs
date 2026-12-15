import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { intentRuleBindings, intentRuleEdits, intentRuleReplacement, vnrHcIntentRule } from '../tools/honeycomb-intent-rules.mjs';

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

test('counted intent rules keep the counted target, negation, filters and card-name keys distinct', () => {
  const enemy = { index: 'foe', name: 'Foe' };
  const moth = { index: 'moth', name: 'Glow Moth' };
  const game = {
    enemyArray: [enemy, moth], characterArray: [], statusArray: [{ index: 'drowsy', name: 'Drowsy' }],
    cardArray: [{ index: 'curse', name: 'Exposed' }],
    moveRuleWords: { flipMap: { equal: 'notEqual', greaterOrEqual: 'less' } },
    findDefinition: (list, index) => list.find(item => item.index === index),
    vnrHcDefinitionName: (kind, index, original) => index === 'moth' ? 'Moth alias' : original,
    vnrHcCardName: card => card == null ? undefined : 'Card alias',
  };
  const labels = new Map([
    ['subject.counted', 'the candidate'], ['group.enemies', 'enemies'], ['group.otherEnemies', 'other enemies'],
    ['count.filtered', '{amount} of {group}: {rule}'], ['count.none', 'none of {group}: {rule}'],
    ['count.some', 'some of {group}: {rule}'], ['count.all', 'all of {group}: {rule}'],
    ['kind.yes', '{who} matches {kind}'], ['kind.no', '{who} excludes {kind}'],
    ['status.has', '{who} has {status}'], ['intent.attack', '{who} plans an attack'],
    ['tag.fey', 'Fey alias'], ['tag.yes', '{who} has tag {tag}'],
    ['amount.less', 'fewer than {number}'], ['amount.greater', 'over {number}'], ['amount.greaterOrEqual', 'at least {number}'],
    ['stat.total', '{amount} {stat} across {group}'], ['stat.temporaryHealth', 'temporary health'],
    ['pile.drawPile', 'draw pile'], ['pile.nameFilter', 'names containing {name}'], ['pile.copies', 'copies of {cards}'],
    ['pile.count', '{amount} {cards} in {pile}'],
  ]);
  const render = rule => vnrHcIntentRule(rule, enemy, 'en', labels, game);
  const kind = { index: 'enemyKind', kindArray: ['moth'] };
  const filter = { index: 'allOf', conditionArray: [
    kind, { index: 'hasTag', of: 'target', tag: 'fey' }, { index: 'hasStatus', of: 'target', status: 'drowsy' },
  ] };
  const count = (condition, operation, right, mode = 'allAllies') => ({
    index: 'compare', left: { index: 'countWhere', mode, condition }, operation, right,
  });
  const filtered = count(filter, 'greaterOrEqual', 2);
  assert.equal(render(filtered), 'at least 2 of enemies: the candidate matches Moth alias, the candidate has tag Fey alias, and the candidate has Drowsy');
  assert.equal(render({ ...filtered, invert: true }), 'fewer than 2 of enemies: the candidate matches Moth alias, the candidate has tag Fey alias, and the candidate has Drowsy');
  assert.equal(render(count({ ...kind, invert: true }, 'equal', 0)), 'none of enemies: the candidate excludes Moth alias');
  assert.equal(render(count(kind, 'greaterOrEqual', 1)), 'some of enemies: the candidate matches Moth alias');
  assert.equal(render(count({ index: 'intentType', of: 'target', type: 'damage' },
    'equal', { index: 'targetCount', mode: 'otherAllies' }, 'otherAllies')), 'all of other enemies: the candidate plans an attack');
  assert.equal(render(count(kind, 'equal', { index: 'targetCount', mode: 'allEnemies' })), undefined);
  const pile = { index: 'pileCardCount', pile: 'drawPile' };
  const pileRule = { index: 'compare', operation: 'greaterOrEqual', right: 3 };
  assert.equal(render({ ...pileRule, left: { ...pile, nameContains: 'Flurry' } }), 'at least 3 names containing Flurry in draw pile');
  const cardFilter = { cardIndexArray: ['curse'] };
  assert.equal(render({ ...pileRule, left: { ...pile, cardFilter } }), 'at least 3 copies of Card alias in draw pile');
  assert.equal(render({ ...pileRule, left: { ...pile, cardFilter: { ...cardFilter, ownedBy: 'target' } } }), undefined);
  assert.equal(render({ index: 'compare', operation: 'greater', right: 20,
    left: { index: 'statTotal', mode: 'allAllies', stat: 'temporaryHealth' } }), 'over 20 temporary health across enemies');
  labels.delete('tag.fey');
  assert.equal(render(filtered), undefined);
});
