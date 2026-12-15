import { parseScript } from './source-syntax.mjs';

export const honeycombEnemyRules = 'scripts/misc/honeycomb/honeycomb-content-enemies.js';

const recipes = {
  'subject.enemyFront': 'the front enemy',
  'subject.enemyBack': 'the back enemy',
  'subject.partyFront': 'the front party member',
  'subject.partyBack': 'the back party member',
  'subject.lustiest': 'the party member with the most Lust',
  'subject.behind': 'the enemy behind {enemy}',
  'subject.healthiest': 'the healthiest other enemy',
  'status.has': '{who} has {status}',
  'status.lacks': '{who} has no {status}',
  'status.is': '{who} is {status}',
  'status.isNot': '{who} is not {status}',
  'status.minimum': '{who} has {count} or more {status}',
  'status.below': '{who} has fewer than {count} {status}',
  'debuff.yes': '{who} has a debuff',
  'debuff.no': '{who} has no debuffs',
  'broken.yes': '{who} is Broken',
  'broken.no': '{who} is not Broken',
  'rank.front': '{who} is at the front',
  'rank.notFront': '{who} is not at the front',
  'rank.back': '{who} is at the back',
  'rank.notBack': '{who} is not at the back',
  'rank.place': '{who} is in place {rank}',
  'rank.notPlace': '{who} is not in place {rank}',
  'rank.fromBack': '{who} is in place {rank} from the back',
  'rank.notFromBack': '{who} is not in place {rank} from the back',
  'party.yes': '{who} is in the party',
  'party.no': '{who} is not in the party',
  'boss.yes': 'this is a boss fight',
  'boss.no': 'this is not a boss fight',
  'fellow.broken': 'another enemy is Broken',
  'fellow.noneBroken': 'no other enemy is Broken',
  'intent.attack': '{who} intends to attack',
  'intent.noAttack': '{who} does not intend to attack',
  'intent.fellow': 'another enemy intends {cards}',
  'intent.noFellow': 'no other enemy intends {cards}',
  'intent.was': '{who} just intended {cards}',
  'intent.wasNot': '{who} did not just intend {cards}',
  'intent.awake': '{who} has just woken up',
  'intent.notAwake': '{who} did not just wake up',
  'lastTurn.used': '{who} used {cards} last turn',
  'lastTurn.notUsed': '{who} did not use {cards} last turn',
  'health.hurt': '{who} is hurt',
  'health.full': '{who} has full health',
  'health.less': '{who} is below {share} health',
  'health.lessOrEqual': '{who} is at or below {share} health',
  'health.greater': '{who} is above {share} health',
  'health.greaterOrEqual': '{who} is at or above {share} health',
  'lust.less': '{who} is less than {share} to Broken',
  'lust.lessOrEqual': '{who} is at most {share} to Broken',
  'lust.greater': '{who} is more than {share} to Broken',
  'lust.greaterOrEqual': '{who} is at least {share} to Broken',
  'share.halfway': 'halfway',
  'share.lust': '{percent} of the way',
  'turn.equal': 'it is turn {turn}',
  'turn.first': 'it is the first turn',
  'turn.less': 'it is before turn {turn}',
  'turn.greater': 'it is after turn {turn}',
  'turn.greaterOrEqual': 'it is turn {turn} or later',
  'turn.lessOrEqual': 'it is turn {turn} or earlier',
  'fellow.alone': '{who} is the only enemy left',
  'fellow.notAlone': '{who} is not the only enemy left',
  'fellow.exists': 'there is another enemy',
};

const tokens = text => (text.match(/\{\w+\}/gu) ?? []).sort();

export function intentRuleBindings(source) {
  const assignments = new Map(parseScript(source).body.map(node => node.expression)
    .filter(expr => expr?.type === 'AssignmentExpression' && expr.left.object?.name === 'honeycomb')
    .map(expr => [expr.left.property?.name, expr.right]));
  const preserved = ['describeMoveRule', 'moveRuleWords', 'moveRuleWho', 'moveRuleArray', 'moveRuleCount'].map(key => {
    const node = assignments.get(key);
    if (!node) throw new Error('Missing canonical Honeycomb intent rule: ' + key);
    return { id: 'honeycomb-intent-source:' + key, path: honeycombEnemyRules, start: node.start, end: node.end,
      raw: source.slice(node.start, node.end), role: 'preserve-exactly', reason: 'canonical-honeycomb-intent-rules' };
  });
  const anchor = assignments.get('moveRuleArray');
  const entries = Object.entries(recipes).map(([key, text]) => ({
    row: { id: 'honeycomb-intent-rule:' + key, path: honeycombEnemyRules, start: anchor.start, end: anchor.end,
      line: anchor.loc.start.line, reason: 'honeycomb-intent-rule-template', context: { rule: key } },
    binding: { mode: 'honeycomb-intent-rule', key, pieces: [{ text }], placeholders: tokens(text) },
  }));
  return { entries, preserved };
}

export function intentRuleReplacement(row, binding, text) {
  if (text === binding.pieces[0].text) return;
  if (/[{}⟨⟩<>]/u.test(text.replace(/\{\w+\}/gu, '')) ||
      JSON.stringify(tokens(text)) !== JSON.stringify(binding.placeholders)) {
    throw new Error('Changed Honeycomb intent placeholders or injected markup: ' + row.id);
  }
  return [binding.key, text];
}

export function vnrHcIntentRule(condition, enemy, locale, labels, game) {
  const number = new Intl.NumberFormat(locale);
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 });
  const pick = (key, variables = {}) => labels.get(key)?.replace(/\{(\w+)\}/gu, (_, slot) => variables[slot] ?? '');
  const list = (items, type) => {
    if (items.some(item => !item) || typeof Intl.ListFormat !== 'function') return;
    return new Intl.ListFormat(locale, { type }).format(items);
  };
  const definitionName = (kind, index) => {
    const definition = game.findDefinition(kind === 'enemy' ? game.enemyArray : game.characterArray, index);
    return game.vnrHcDefinitionName?.(kind, index, definition?.name) ?? definition?.name ?? index;
  };
  const self = definitionName('enemy', enemy.index);
  const subjects = { frontAlly: 'enemyFront', backAlly: 'enemyBack', frontEnemy: 'partyFront', backEnemy: 'partyBack',
    lustiestEnemy: 'lustiest', allyBehind: 'behind', healthiestOtherAlly: 'healthiest' };
  function who(of) {
    if (of == null || of === 'source') return self;
    if (of.index === 'partyCharacter') return definitionName('character', of.character);
    return typeof of === 'string' && Object.hasOwn(subjects, of) ? pick('subject.' + subjects[of], { enemy: self }) : undefined;
  }
  const cards = ids => list((ids ?? []).map(id => {
    const card = game.findDefinition(game.cardArray, id);
    return game.vnrHcCardName?.(card) ?? card?.name ?? id;
  }), 'disjunction');
  // Leave the complete condition with the stock renderer if a template or operand is absent.
  const phrase = (key, slots) => Object.values(slots).every(value => value !== undefined && value !== '')
    ? pick(key, slots) : undefined;
  function compare(rule, negated) {
    const { left, right } = rule;
    if (left == null || typeof right !== 'number') return;
    const op = negated ? game.moveRuleWords.flipMap[rule.operation] : rule.operation;
    if (left.index === 'healthFraction' || left.index === 'lustFraction') {
      const subject = who(left.of);
      if (left.index === 'healthFraction' && right === 1) {
        if (op === 'less') return phrase('health.hurt', { who: subject });
        if (op === 'equal' || op === 'greaterOrEqual') return phrase('health.full', { who: subject });
        return;
      }
      const health = left.index === 'healthFraction';
      const share = health ? percent.format(right) : right === 0.5 ? pick('share.halfway') : pick('share.lust', { percent: percent.format(right) });
      return phrase((health ? 'health.' : 'lust.') + op, { who: subject, share });
    }
    if (left.index === 'combatStat' && left.stat === 'turnNumber') {
      if ((op === 'lessOrEqual' || op === 'equal') && right === 1 || op === 'less' && right === 2) return pick('turn.first');
      return pick('turn.' + op, { turn: number.format(right) });
    }
    if (left.index !== 'targetCount') return;
    if (left.mode === 'allAllies') {
      if ((op === 'lessOrEqual' || op === 'equal') && right === 1 || op === 'less' && right === 2) return phrase('fellow.alone', { who: self });
      if (op === 'greaterOrEqual' && right === 2 || op === 'greater' && right === 1) return phrase('fellow.notAlone', { who: self });
    }
    if ((left.mode === 'otherAllies' || left.mode === 'healthiestOtherAlly') && op === 'greaterOrEqual' && right === 1) return pick('fellow.exists');
  }
  function render(rule, negated = false, parentType) {
    if (rule == null || typeof rule !== 'object') return;
    if (rule.invert === true) negated = !negated;
    const condition = rule.index;
    if (condition === 'not') return render(rule.condition, !negated, parentType);
    if (condition === 'allOf' || condition === 'anyOf') {
      const type = (condition === 'allOf') !== negated ? 'conjunction' : 'disjunction';
      const parts = (rule.conditionArray ?? []).map(part => render(part, negated, type));
      const result = list(parts, type);
      if (result) return parentType && parentType !== type && parts.length > 1 ? '(' + result + ')' : result;
      return;
    }
    if (condition === 'compare') return compare(rule, negated);
    const subject = who(rule.of);
    if (condition === 'hasStatus') {
      const status = game.findDefinition(game.statusArray, rule.status);
      const original = status?.name ?? rule.status;
      const name = (typeof vnrHcStatusLabel === 'function' ? vnrHcStatusLabel(status) : undefined) ?? original;
      if (rule.minimumStacks > 1) return phrase(negated ? 'status.below' : 'status.minimum',
        { who: subject, count: number.format(rule.minimumStacks), status: name });
      const key = /ed$/u.test(original) ? (negated ? 'status.isNot' : 'status.is') : (negated ? 'status.lacks' : 'status.has');
      return phrase(key, { who: subject, status: name });
    }
    if (condition === 'hasDebuff') return phrase(negated ? 'debuff.no' : 'debuff.yes', { who: subject });
    if (condition === 'isBroken') return phrase(negated ? 'broken.no' : 'broken.yes', { who: subject });
    if (condition === 'atRank') {
      const form = rule.rank === 0 ? (rule.fromBack ? 'Back' : 'Front') : (rule.fromBack ? 'FromBack' : 'Place');
      const key = 'rank.' + (negated ? 'not' + form : form[0].toLowerCase() + form.slice(1));
      return phrase(key, { who: subject, rank: number.format(rule.rank + 1) });
    }
    if (condition === 'partyContains') return phrase(negated ? 'party.no' : 'party.yes', { who: definitionName('character', rule.character) });
    if (condition === 'bossFight') return pick(negated ? 'boss.no' : 'boss.yes');
    if (condition === 'allyFallen') return pick(negated ? 'fellow.noneBroken' : 'fellow.broken');
    if (condition === 'intentType' && rule.type === 'damage') return phrase(negated ? 'intent.noAttack' : 'intent.attack', { who: subject });
    if (condition === 'teammateIntends') return phrase(negated ? 'intent.noFellow' : 'intent.fellow', { cards: cards(rule.cardArray) });
    if (condition === 'intentWas') {
      if ((rule.cardArray ?? []).every(id => id === 'intentAsleep')) return phrase(negated ? 'intent.notAwake' : 'intent.awake', { who: subject });
      return phrase(negated ? 'intent.wasNot' : 'intent.was', { who: subject, cards: cards(rule.cardArray) });
    }
    if (condition === 'playedLastTurn') return phrase(negated ? 'lastTurn.notUsed' : 'lastTurn.used', { who: subject, cards: cards(rule.cardArray) });
  }
  return render(condition);
}

export function intentRuleEdits(source, labels, locale) {
  const entry = 'honeycomb.moveConditionText = function (definition, move)';
  const wrapper = '{ rule: rule }';
  const start = source.indexOf(entry);
  const at = source.indexOf(wrapper);
  if (start < 0 || start !== source.lastIndexOf(entry) || at < start ||
      at !== source.lastIndexOf(wrapper)) throw new Error('Unexpected Honeycomb intent rule display boundary');
  const slot = at + '{ rule: '.length;
  const dictionary = JSON.stringify(labels).replaceAll('<', '\\u003c');
  return [
    { start, end: start, value: 'const vnrHcIntentLabels = new Map(' + dictionary + ');\n' + vnrHcIntentRule.toString() + '\n' },
    { start: slot, end: slot, value: 'vnrHcIntentRule(move.condition, definition, ' +
      JSON.stringify(locale) + ', vnrHcIntentLabels, honeycomb) ?? ' },
  ];
}
