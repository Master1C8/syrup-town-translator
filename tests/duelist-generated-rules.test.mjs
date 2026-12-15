import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { displayTriggerLabel, generatedRuleBindings, generatedRuleEdits, generatedRuleRuntimeEdits, triggerRuleBindings } from '../tools/duelist-generated-rules.mjs';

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
  function parts(d) {
    if (d.readParts) return d.readParts.parts.map(p => ({ ...p, effects: [9] }));
    if (d.words) return d.words.map(wordsPart);
    var out = [];
    var last = null;
    (d.effects || []).forEach(function (e, i) {
      var lb = e.label;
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

function makeText() {
  const rows = generatedRuleBindings(fixture);
  const target = ['{arg1} points added.', 'Pause.', '{arg1} points spent.', 'Guarded.', '{arg1} point gain.'];
  const edits = rows.flatMap(({ row, binding }, index) => generatedRuleEdits(row, binding, [target[index]]));
  edits.push(...generatedRuleRuntimeEdits(fixture, true));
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
