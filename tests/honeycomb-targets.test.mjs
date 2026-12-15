import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { descriptionRendererEdits, honeycombEffects } from '../tools/honeycomb-display.mjs';
import { aimDisplayBindings, aimDisplayEdits, aimDisplayReplacement, targetDisplayBindings, targetDisplayEdits, targetDisplayReplacement } from '../tools/honeycomb-targets.mjs';

function apply(source, edits) {
  let text = '';
  let cursor = 0;
  for (const { start, end, value } of edits.toSorted((a, b) => a.start - b.start || (a.order ?? 0) - (b.order ?? 0))) {
    text += source.slice(cursor, start) + value;
    cursor = end;
  }
  return text + source.slice(cursor);
}

test('Honeycomb resolves side-specific target aliases without changing target definitions or English reads', () => {
  const effects = `
honeycomb.effectArray = [];
honeycomb.teamWordArray = [
  { index: "ally", opponent: { one: "an enemy", bare: "enemy" } },
  { index: "enemy", opponent: { one: "a party member", bare: "party member" } },
];
honeycomb.targetModeArray = [
  { index: "frontEnemy", name: "the {bare} in front", textObject: "the {bare} in front", textSubject: "The {bare} in front", badge: "Front", relation: "opponent", resolve: () => [7] },
  { index: "self", name: "self", relation: "self" },
  { index: "eventSubject", name: "{name}", textObject: "{name}" },
];
honeycomb.targetModeDefinition = mode => honeycomb.targetModeArray.find(row => row.index === (mode.index ?? mode));
honeycomb.targetModeText = function (mode, field, side) {
  const definition = honeycomb.targetModeDefinition(mode);
  return definition?.[field]?.replace("{bare}", side === "enemy" ? "party member" : "enemy") ?? null;
};
honeycomb.describeObject = function (describeContext, preposition) {
  var text = honeycomb.targetModeText(describeContext.targetMode, "textObject", describeContext.userSide);
  if (text == null) return "";
  return (preposition == null || preposition === "" ? " " : " " + preposition + " ") + text;
};
honeycomb.describeSubject = function (describeContext) { return honeycomb.targetModeText(describeContext.targetMode, "textSubject", describeContext.userSide); };
honeycomb.describeWho = function (subject) {
  var mode = honeycomb.targetModeDefinition(subject);
  if (mode != null && typeof mode.nameFor === "function") return mode.nameFor(subject);
  if (mode != null && mode.textObject != null) return mode.textObject;
  if (mode != null && mode.name != null) return mode.name;
  return subject;
};
honeycomb.inspect = entryContext => honeycomb.describeObject(entryContext, "");
honeycomb.transfer = (entry, describeContext) => honeycomb.targetModeText(entry.fromMode, "textObject", describeContext == null ? null : describeContext.userSide);
honeycomb.targetCount = function (value, definition) { return definition == null ? String(value.mode) : definition.name; };
honeycomb.targetPer = function (value, definition) { return definition == null ? null : definition.name; };
honeycomb.sumOver = function (value, mode) { return mode == null || mode.name == null ? "each of them" : mode.name; };
honeycomb.grouped = function (firstContext, list, damagePart) {
	var text = damagePart == null
		? "Apply " + list + honeycomb.describeObject(firstContext, "to") + "."
		: "Deal " + damagePart.text + " damage" + honeycomb.describeObject(firstContext, "to") + " and apply " + list + ".";
  return text;
};
function valueText(value, definition) { return definition.describe(value); }
function perText(value, definition) { return definition.describePer(value); }
function conditionText(condition, definition) { return definition.describe(condition); }
function entryText(entry, entryContext, definition) { return definition.describe(entry, entryContext); }
`;
  const ui = 'scripts/misc/honeycomb/honeycomb-ui.js';
  const tooltip = 'scripts/misc/honeycomb/honeycomb-tooltip.js';
  const source = new Map([[honeycombEffects, effects], [ui,
    'honeycomb.badge = (resolved, userSide) => honeycomb.targetModeText(resolved.targetMode, "badge", userSide);'],
  [tooltip, 'honeycomb.aim = (card, entity) => honeycomb.targetModeText(card.targetMode, "name", entity.side);']]);
  const { entries, preserved } = targetDisplayBindings(effects);
  assert.ok(preserved.some(({ reason }) => reason === 'honeycomb-event-target-name-token'));
  assert.ok(!entries.some(({ row }) => row.context.mode === 'eventSubject'));
  const lookup = new Map(entries.map(entry => [entry.row.id, entry]));
  const pair = (id, value) => {
    const {row, binding} = lookup.get('honeycomb-target'+id);
    return targetDisplayReplacement(row, binding, value);
  };
  const label = [pair(':frontEnemy:name:ally', 'враг впереди'), pair(':frontEnemy:name:enemy', 'передний участник'),
    pair(':frontEnemy:badge:enemy', 'Впереди'), pair(':frontEnemy:textSubject:enemy', 'Передний участник')];
  assert.throws(() => pair('-phrase:to', '{target} {target}'), /Changed Honeycomb target placeholder/);
  const groupedTargets = [['honeycomb-group-target:frontEnemy:enemy', ['the party member in front', 'переднего участника']]];
  for (const grouped of [false, true]) {
    const edits = targetDisplayEdits(path => source.get(path), label, [pair('-phrase:to', 'для {target}')], groupedTargets, grouped);
    edits.get(honeycombEffects).push(...descriptionRendererEdits(effects, '', [], { patchCards: false, nested: true }).effects);
    const honeycomb = {};
    runInNewContext([...edits].map(([path, value]) => apply(source.get(path), value)).join('\n'), { honeycomb });
    const context = { targetMode: { index: 'frontEnemy' }, userSide: 'enemy' };
    const preview = render => honeycomb.vnrHcReadPreview(render);
    assert.equal(honeycomb.targetModeText(context.targetMode, 'name', 'enemy'), 'the party member in front');
    assert.equal(honeycomb.aim(context, { side: 'enemy' }), 'передний участник');
    assert.equal(honeycomb.aim(context, { side: 'ally' }), 'враг впереди');
    assert.equal(honeycomb.badge(context, 'enemy'), 'Впереди');
    assert.equal(honeycomb.badge({ targetMode: 'self' }, 'enemy'), null);
    assert.equal(preview(() => honeycomb.describeSubject(context)), 'Передний участник');
    assert.equal(preview(() => honeycomb.inspect(context)), ' the party member in front');
    assert.equal(preview(() => honeycomb.grouped(context, 'Poison', null)),
      grouped ? 'Apply Poison to the party member in front.' : 'Apply Poison для переднего участника.');
    assert.equal(honeycomb.describeWho('eventSubject'), '{name}');
    assert.deepEqual(Array.from(honeycomb.targetModeDefinition(context.targetMode).resolve()), [7]);
  }
});

test('Honeycomb aim prompts preserve the descriptor and prefer authored movement text', () => {
  const source = `
honeycomb.combatScene.beginAim = function (descriptor) {
  honeycomb.combatScene.pendingAim = descriptor;
  honeycomb.combatScene.markAimTargets();
  honeycomb.combatScene.flashMessage(descriptor.prompt != null ? descriptor.prompt : "Choose a target for " + descriptor.label + ".");
};
honeycomb.combatScene.refusalTextArray = [{ index: 'needsTarget', text: 'Choose a target.' }];
honeycomb.combatScene.refusalText = function (reasonIndex) {
  var mapping = honeycomb.combatScene.refusalTextArray.find(row => row.index === reasonIndex);
  return mapping == null ? "That did not work." : mapping.text;
};
function drag(activation) { return activation.text == null ? "Choose where it moves." : activation.text; }
function tap(activation) { return activation.text == null ? "Choose where it moves." : activation.text; }
`;
  const { entries, preserved } = aimDisplayBindings(source);
  assert.equal(preserved.length, 1);
  const all = new Map(entries.map(entry => [entry.row.context.key, entry]));
  function label(key, text) {
    const { row, binding } = all.get(key);
    return aimDisplayReplacement(row, binding, text);
  }
  assert.throws(() => label('ability', '{ability} {ability}'), /Changed Honeycomb aim placeholders/);
  const messages = [];
  let marks = 0;
  const combatScene = { markAimTargets: () => marks++, flashMessage: text => messages.push(text) };
  const edits = aimDisplayEdits(source, [label('ability', '{ability}: اختر هدفًا.'), label('move', 'اختر مكانًا.'),
    label('refusal:needsTarget', 'اختر هدفًا.'), label('fallback', 'تعذر التنفيذ.')]);
  const vm = { honeycomb: { combatScene } };
  runInNewContext(apply(source, edits), vm);
  const descriptor = { kind: 'ability', label: '$& {ability}', sourceId: 28 };
  combatScene.beginAim(descriptor);
  assert.equal(combatScene.pendingAim, descriptor);
  combatScene.beginAim({ prompt: vm.drag({}) });
  combatScene.beginAim({ prompt: vm.tap({ text: 'A custom prompt.' }) });
  assert.deepEqual(messages, ['$& {ability}: اختر هدفًا.', 'اختر مكانًا.', 'A custom prompt.']);
  assert.equal(marks, 3);
  assert.equal(combatScene.refusalText('needsTarget'), 'اختر هدفًا.');
  assert.equal(combatScene.refusalText('missing'), 'تعذر التنفيذ.');
  assert.equal(combatScene.refusalTextArray[0].text, 'Choose a target.');
});
