import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { displayTriggerLabel, duelistAmountBindings, duelistAmountReplacement, generatedRuleBindings, generatedRuleEdits,
  generatedRuleRuntimeEdits, triggerRuleBindings } from '../tools/duelist-generated-rules.mjs';

const fixture = `
DL.text = (function () {
  var TRIGGERS = { played: 'When played', moved: 'When moved', played: 'When played' };
  var VERBS = {
    add: function (e) { return 'Gain ' + e.amount() + ' points.'; },
    pay: function (e) { return e.special ? 'Wait.' : 'Pay ' + e.amount() + ' points.'; },
  };
  function effectSentence(e, d) {
    if (e.text) return e.text;
    return VERBS[e.do](e);
  }
  function passiveWords(d) {
    var out = [];
    if (d.guard) out.push('Protected.');
    return out;
  }
  function auraWords(d) {
    var out = [];
    if (d.bonus) out.push(' gains ' + d.bonus + ' points.');
    return out;
  }
  function joinTriggers(names) { return names.join(' or '); }
  function countWords(k) {
    var mineWords = k.turns === 1 ? null : k.turns + ' of your turns';
    return mineWords ? 'After ' + mineWords : 'After your next turn';
  }
  function baseLabel(e) {
    var t = e.on;
    if (Array.isArray(t)) return joinTriggers(t.map(function (k) { return TRIGGERS[k]; })) + (e.if && e.if.myTurn ? ' on your turn' : '');
    var words = TRIGGERS[t] || null;
    if (words && e.if && e.if.myTurn && !/on your turn$/.test(words)) words += ' on your turn';
    return words;
  }
  function label(e) {
    var lb = baseLabel(e);
    if (lb && e.once) lb = 'Once per duel: ' + lb;
    if (lb && e.if && e.if.count) lb = countWords(e.if.count) + ': ' + lb;
    return lb;
  }
  function parts(d) {
    if (d.readParts) return d.readParts.parts.map(p => ({ ...p, effects: [9] }));
    if (d.words) return d.words.map(wordsPart);
    var out = [];
    var last = null;
    (d.effects || []).forEach(function (e, i) {
      var lb = label(e);
      if (lb === null) return;
      var into = () => out[out.length - 1].effects.push(i);
      var body = effectSentence(e, d);
      if (lb === last) {
        out[out.length - 1].body += ' ' + body;
        into();
      } else out.push({ label: lb, body: body, key: Array.isArray(e.on) ? e.on.join('+') : e.on === 'converted' ? 'converted:' + (e.conversion || '') : e.on, effects: [i] });
      last = lb;
    });
    var always = d.passive ? [].concat(d.passive) : passiveWords(d).concat(auraWords(d));
    always.forEach(function (w) { out.push({ label: 'Passive', body: w, key: 'passive' }); });
    return out;
  }

  // One written line
  function wordsPart(body) { return { body }; }
  function lines(d) { return parts(d).map(p => p.body); }
  function card(d) { return lines(d).join(' '); }
  return { card: card, parts: parts, lines: lines, effectSentence: effectSentence };
})();
`;

function makeText(labels = false, qualifiedOnly = false) {
  const rows = generatedRuleBindings(fixture);
  const target = new Map([
    ['Gain {arg1} points.', '{arg1} points added.'], ['Wait.', 'Pause.'], ['Pay {arg1} points.', '{arg1} points spent.'],
    ['Protected.', 'Guarded.'], [' gains {arg1} points.', '{arg1} point gain.'],
    ['Once per duel: {arg1}', 'Nur einmal: {arg1}'], ['{arg1}: {arg2}', '{arg2} nach {arg1}'],
    ['After {arg1}', '{arg1} vorbei'], ['{arg1} of your turns', '{arg1} eigenen Zügen'],
  ]);
  const edits = rows.flatMap(({ row, binding }) => {
    const replacement = qualifiedOnly && row.context.labelHelper ? undefined : target.get(binding.pieces[0].text);
    if (labels && row.context.labelHelper && binding.mode === 'duelist-effect-template') {
      return generatedRuleEdits(row, binding, [replacement ?? binding.pieces[0].text], true);
    }
    return replacement && !row.context.labelHelper ? generatedRuleEdits(row, binding, [replacement]) : [];
  });
  const triggers = [['played', 'When played', 'Beim Spielen'], ['moved', 'When moved', 'Beim Bewegen']]
    .map(([key, english, localized]) => [JSON.stringify([key, english]), localized]);
  edits.push(...generatedRuleRuntimeEdits(fixture, {
    passives: true, labels, triggers: qualifiedOnly ? [] : triggers, locale: 'de', ownTurn: 'In deinem Zug: {arg1}',
  }));
  const patched = edits.sort((a, b) => a.start - b.start).reverse().reduce((source, {start, value}) =>
    source.slice(0, start) + value + source.slice(start), fixture);
  const DL = {};
  runInNewContext(patched, { DL });
  return DL.text;
}

test('Duelist generated display retains a compiled part’s English, effect positions and once-evaluated values', () => {
  const text = makeText();
  let calls = 0;
  const amount = () => { calls++; return 8; };
  const card = { effects: [
    { do: 'add', amount, label: 'Effect', on: 'played' },
    { do: 'pay', amount, label: 'Effect', on: 'played' },
  ] };
  const original = text.parts(card);
  assert.equal(calls, 2);
  assert.equal(original[0].body, 'Gain 8 points. Pay 8 points.');
  assert.deepEqual([...original[0].effects], [0, 1]);
  card.readParts = { parts: original };
  const compiled = text.parts(card)[0];
  const shown = text.vnrRuleDisplay(card, compiled);
  assert.equal(shown.body, '8 points added. 8 points spent.');
  assert.deepEqual([...shown.effects], [9]);
  assert.equal(compiled.body, 'Gain 8 points. Pay 8 points.');
  assert.equal(calls, 2);
  assert.equal(text.vnrRuleDisplay({}, compiled), compiled);
  const granted = { ...compiled, givenBy: ['Another card'] };
  assert.equal(text.vnrRuleDisplay(card, granted), granted);
  assert.equal(text.effectSentence(card.effects[0], card), 'Gain 8 points.');
});

test('Duelist localizes a named amount and resource units while the rule engine keeps the original values', () => {
  const source = fixture.replace('  var VERBS = {', `  var AMOUNTS = { selfCost: "this card's cost", lost: 'its cost', discarded: 'its cost' };
  function n(value, unit) { return value + ' ' + unit; }
  var VERBS = {
    amount: function (e) { return 'Gain life equal to ' + AMOUNTS[e.amount] + '.'; },
    mana: function (e) { return 'Gain ' + n(e.amount(), 'mana') + '.'; },`);
  const names = duelistAmountBindings(source);
  const dictionaries = new Map([['duelist-amount:selfCost', 'стоимости этой карты'], ['duelist-amount-unit:mana', '{n} ед. маны']]);
  assert.equal(names.find(({ row }) => row.id === 'duelist-amount:lost').binding.staticSpans.length, 2);
  assert.throws(() => duelistAmountReplacement(names.at(-2).row, names.at(-2).binding, 'ед. маны'), /placeholder/);
  const amounts = names.flatMap(({ row, binding }) => dictionaries.has(row.id) ?
    [duelistAmountReplacement(row, binding, dictionaries.get(row.id))] : []);
  const recipes = { amount: 'Получи жизни в количестве, равном {arg1}.', mana: 'Получи {arg1}.' };
  const edits = generatedRuleBindings(source).flatMap(({ row, binding }) => recipes[row.context.verb] ?
    generatedRuleEdits(row, binding, [recipes[row.context.verb]]) : []);
  edits.push(...generatedRuleRuntimeEdits(source, { amounts, locale: 'ru' }));
  const patched = edits.sort((a, b) => b.start - a.start).reduce((text, { start, value }) =>
    text.slice(0, start) + value + text.slice(start), source);
  const DL = {};
  runInNewContext(patched, { DL });
  let reads = 0;
  const card = { effects: [{ on: 'played', do: 'amount', amount: 'selfCost' },
    { on: 'played', do: 'mana', amount: () => { reads++; return 3; } }] };
  const [part] = DL.text.parts(card);
  assert.equal(reads, 1);
  assert.equal(part.body, "Gain life equal to this card's cost. Gain 3 mana.");
  assert.equal(DL.text.vnrRuleDisplay(card, part).body, 'Получи жизни в количестве, равном стоимости этой карты. Получи 3 ед. маны.');
  assert.deepEqual(Array.from(part.effects), [0, 1]);
});

test('a partial trigger pack carries translated inner phrases through original outer templates', () => {
  const text = makeText(true, true);
  const definition = { effects: [{ do: 'add', amount: () => 1, on: 'played', once: true, if: { myTurn: true } }] };
  const [part] = text.parts(definition);
  assert.equal(part.label, 'Once per duel: When played on your turn');
  assert.equal(text.vnrRuleDisplay(definition, part).label, 'Once per duel: In deinem Zug: When played');
});

test('temporary definitions localize granted rules without changing their attribution or canonical parts', () => {
  const text = makeText();
  const definition = { guard: true, bonus: 4, effects: [
    { do: 'add', amount: () => 8, label: 'Effect', on: 'played' },
  ] };
  const [effect, passive, aura] = text.parts(definition);
  const copied = { ...effect, given: true, givenBy: ['A giver'], vnrRuleSource: definition, effects: [17] };
  const shown = text.vnrRuleDisplay(definition, copied);
  assert.equal(shown.body, '8 points added.');
  assert.deepEqual(shown.givenBy, ['A giver']);
  assert.deepEqual(shown.effects, [17]);
  assert.equal(effect.body, 'Gain 8 points.');
  assert.equal(text.vnrRuleDisplay({}, copied), copied);
  assert.equal(text.vnrRuleDisplay(definition, { ...copied, body: 'Overridden.' }, copied).body, 'Overridden.');
  assert.equal(passive.body, 'Protected.');
  assert.equal(text.vnrRuleDisplay(definition, passive).body, 'Guarded.');
  assert.equal(text.vnrRuleDisplay(definition, aura).body, '4 point gain.');
});

test('trigger labels use the canonical key and exact text, and preserve authored display overrides', () => {
  const bindings = triggerRuleBindings(fixture);
  const played = bindings.find(({ row }) => row.context.key === 'played');
  assert.equal(played.binding.staticSpans.length, 2);
  assert.ok(bindings.some(({ row }) => row.context.key === 'passive'));
  const labels = new Map([[JSON.stringify(['played', 'When played']), 'On play']]);
  const original = { key: 'played', label: 'When played', effects: [3] };
  assert.deepEqual(displayTriggerLabel(labels, original, original), { ...original, label: 'On play' });
  assert.equal(original.label, 'When played');
  const authored = { ...original, label: 'Custom' };
  assert.equal(displayTriggerLabel(labels, original, authored), authored);
  const otherKey = { ...original, key: 'played+moved' };
  assert.equal(displayTriggerLabel(labels, otherKey, otherKey), otherKey);
});

test('qualified and composite trigger translations compose without changing English labels or rule indexes', () => {
  const text = makeText(true);
  const definition = { effects: [{
    do: 'add', amount: () => 5, on: ['played', 'moved'], once: true, if: { myTurn: true, count: { turns: 3 } },
  }] };
  const [part] = text.parts(definition);
  assert.equal(part.label, 'After 3 of your turns: Once per duel: When played or When moved on your turn');
  const shown = text.vnrRuleDisplay(definition, part);
  assert.equal(shown.label, 'Nur einmal: In deinem Zug: Beim Spielen oder Beim Bewegen nach 3 eigenen Zügen vorbei');
  assert.equal(shown.body, '5 points added.');
  assert.deepEqual([...shown.effects], [0]);
  assert.equal(shown.key, 'played+moved');
  const authored = { ...part, label: 'Authored heading' };
  assert.equal(text.vnrRuleDisplay(definition, authored, part).label, authored.label);
  const single = { effects: [{ do: 'pay', amount: () => 1, on: 'played', if: { myTurn: true } }] };
  const [singlePart] = text.parts(single);
  assert.equal(singlePart.label, 'When played on your turn');
  assert.equal(text.vnrRuleDisplay(single, singlePart).label, 'In deinem Zug: Beim Spielen');
});

test('Duelist generated recipes protect placeholder multiplicity and bypass nonprimitive operands', () => {
  const [{ row, binding }] = generatedRuleBindings(fixture);
  assert.throws(() => generatedRuleEdits(row, binding, ['Add points.']), /placeholders/);
  assert.throws(() => generatedRuleEdits(row, binding, ['Add {arg1} and {arg1}.']), /placeholders/);
  const text = makeText();
  let conversions = 0;
  const operand = { toString() { conversions++; return 'six'; } };
  const card = { effects: [{ do: 'add', on: 'played', label: 'Effect', amount: () => operand }] };
  const [part] = text.parts(card);
  assert.equal(text.vnrRuleDisplay(card, part), part);
  assert.equal(part.body, 'Gain six points.');
  assert.equal(conversions, 1);
});
