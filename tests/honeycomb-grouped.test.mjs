import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { groupedBindings, groupedRendererEdits, groupedReplacement, vnrHcFormatGroup } from '../tools/honeycomb-grouped.mjs';

const config = {
  recipe: [
    ['damage-target', '{target} : {list}, {damage}.'],
    ['apply', '{list}.'],
    ['lust-part', 'L {amount}'],
    ['status-part', 'S {status}: {amount}'],
    ['temporary-status-part', 'T {status}: {amount}'],
  ],
  target: [['honeycomb-group-target:front:ally', ['the enemy in front', 'cible']]],
  status: [['honeycomb-group-status:poison', ['Poison', 'toxine']]],
};
const read = {
  keyword: key => key === 'lust' ? 'Lust' : 'Temporary',
  status: key => key === 'poison' ? 'Poison' : undefined,
};

test('grouped display retains all three live amounts while localizing list punctuation and targets', () => {
  const mapped = Object.fromEntries(Object.entries(config).map(([key, entries]) => [key, new Map(entries)]));
  const parts = [{ damage: true, text: '⟨up:13⟩' }, { damage: false, text: '⟨down:4⟩ Lust' },
    { damage: false, text: '2 Temporary Poison' }];
  const entries = [{ index: 'damage' }, { index: 'lust' }, { index: 'applyStatus', status: 'poison', temporary: true }];
  assert.equal(vnrHcFormatGroup(mapped, 'fr', parts, entries, ' to the enemy in front', { index: 'front' }, 'ally', read),
    'cible : L ⟨down:4⟩ et T toxine: 2, ⟨up:13⟩.');
  assert.equal(vnrHcFormatGroup(mapped, 'fr', parts.slice(1), entries.slice(1), '', null, 'ally', read),
    'L ⟨down:4⟩ et T toxine: 2.');
  assert.equal(vnrHcFormatGroup(mapped, 'fr', parts, entries, ' toward the enemy', 'front', 'ally', read), undefined);
  assert.equal(vnrHcFormatGroup(mapped, 'fr', parts.slice(1), entries, '', null, 'ally', read), undefined);
});

test('target wording for the two sides has separate IDs and templates require exact placeholders', () => {
  const effects = `honeycomb.targetModeArray = [{index:"front", textObject:"the front {bare}", relation:"opponent"}];
    honeycomb.teamWordArray = [{index:"ally", opponent:{bare:"enemy"}}, {index:"enemy", opponent:{bare:"party member"}}];
    honeycomb.describeInflictionRun = function () {}; `;
  const statuses = 'honeycomb.statusArray = [{index:"poison", name:"Poison", isDebuff:true}, {index:"positive", name:"Positive"}];';
  const rows = groupedBindings(effects, statuses);
  const find = id => rows.find(({ row }) => row.id === id);
  assert.equal(find('honeycomb-group-target:front:ally').binding.original, 'the front enemy');
  assert.equal(find('honeycomb-group-target:front:enemy').binding.original, 'the front party member');
  assert.equal(find('honeycomb-group-recipient:front:ally').binding.original, 'to the front enemy');
  assert.equal(find('honeycomb-group-recipient:front:enemy').binding.original, 'to the front party member');
  assert.equal(find('honeycomb-group-status:positive'), undefined);
  const { row, binding } = find('honeycomb-grouped:damage-target');
  assert.throws(() => groupedReplacement(row, binding, '{list} {damage}'), /Changed Honeycomb grouped placeholders/);
  assert.deepEqual(groupedReplacement(row, binding, '{list} / {target} / {damage}'), ['damage-target', '{list} / {target} / {damage}']);
});

test('Russian grouped effects use authored recipient cases and preserve the stock result for an unknown wording', () => {
  const locale = 'ru';
  const group = {
    recipe: new Map([['damage-target', 'Нанести {target} {damage} урона и наложить эффекты — {list}.'],
      ['lust-part', '{amount} ед. похоти'], ['temporary-status-part', '{status} ×{amount} (временно)']]),
    status: new Map([['honeycomb-group-status:poison', ['Poison', 'Яд']]]),
    target: new Map(),
    recipient: new Map([
      ['honeycomb-group-recipient:front:ally', ['to the enemy in front', 'первому врагу в строю']],
      ['honeycomb-group-recipient:front:enemy', ['to the party member in front', 'первому бойцу группы в строю']],
    ]),
  };
  const parts = [{ damage: true, text: '⟨up:7⟩' }, { damage: false, text: '4 Lust' },
    { damage: false, text: '2 Temporary Poison' }];
  const entries = [{ index: 'damage' }, { index: 'lust' }, { index: 'applyStatus', status: 'poison', temporary: true }];
  const format = (target, side) => vnrHcFormatGroup(group, locale, parts, entries, target, 'front', side, read);
  assert.equal(format(' to the enemy in front', 'ally'),
    'Нанести первому врагу в строю ⟨up:7⟩ урона и наложить эффекты — 4 ед. похоти и Яд ×2 (временно).');
  assert.equal(format(' to the party member in front', 'enemy'),
    'Нанести первому бойцу группы в строю ⟨up:7⟩ урона и наложить эффекты — 4 ед. похоти и Яд ×2 (временно).');
  assert.equal(format(' to the enemy in front', 'enemy'), undefined);
});

test('grouped display shares a localized target clause when its own recipe is absent', () => {
  const parts = [{ damage: true, text: '7' }, { damage: false, text: '1 Poison' }];
  const entries = [{ index: 'damage' }, { index: 'applyStatus', status: 'poison' }];
  const stock = { recipe: new Map(), status: new Map(), target: new Map(),
    english: new Map([['damage-target', 'Deal {damage} damage to {target} and apply {list}.']]) };
  const helpers = { ...read, targetClause: () => 'sur la cible' };
  assert.equal(vnrHcFormatGroup(stock, 'fr', parts, entries, ' to the enemy in front', 'front', 'ally', helpers),
    'Deal 7 damage sur la cible and apply 1 Poison.');
  const override = { ...stock, recipe: new Map([['damage-target', '{target}: {damage} / {list}.']]) };
  assert.equal(vnrHcFormatGroup(override, 'fr', parts, entries, ' to the enemy in front', 'front', 'ally', helpers),
    'the enemy in front: 7 / 1 Poison.');
});

test('the grouped hooks record a display candidate and preserve the canonical return value and count', () => {
  const source = `honeycomb.describeInflictionRun = function (effectArray, startIndex, firstContext) {
    const partArray = effectArray.slice(startIndex).map(entry => entry.part);
    if (partArray.length < 2) return null;
    const damagePart = partArray[0].damage ? partArray[0] : null;
    const list = partArray.slice(damagePart ? 1 : 0).map(part => part.text).join(" and ");
    var text = damagePart == null
      ? "Apply " + list + honeycomb.describeObject(firstContext, "to") + "."
      : "Deal " + damagePart.text + " damage" + honeycomb.describeObject(firstContext, "to") + " and apply " + list + ".";
    return { text: text, count: partArray.length };
  };`;
  let previous = 0;
  let instrumented = '';
  for (const edit of groupedRendererEdits(source, config, 'fr').sort((a, b) => a.start - b.start)) {
    assert.equal(edit.start, edit.end);
    instrumented += source.slice(previous, edit.start) + edit.value;
    previous = edit.end;
  }
  instrumented += source.slice(previous);
  const frames = [];
  const context = {
    vnrHcFrames: frames,
    honeycomb: {
      describeObject: () => ' to the enemy in front',
      keywordName: read.keyword,
      statusArray: [],
      findDefinition: (_, key) => ({ name: read.status(key) }),
    },
  };
  runInNewContext(instrumented, context);
  const entries = [{ index: 'damage', part: { damage: true, text: '7' } },
    { index: 'applyStatus', status: 'poison', part: { damage: false, text: '1 Poison' } }];
  const target = { targetMode: 'front', userSide: 'ally' };
  const original = context.honeycomb.describeInflictionRun(entries, 0, target);
  assert.equal(original.text, 'Deal 7 damage to the enemy in front and apply 1 Poison.');
  assert.equal(original.count, 2);
  assert.equal(frames[0].localized, 'cible : S toxine: 1, 7.');
  context.vnrHcFrames = null;
  assert.equal(context.honeycomb.describeInflictionRun(entries, 0, target).text, original.text);
  assert.equal(frames.length, 1);
  assert.equal(context.honeycomb.describeInflictionRun(entries, 1, target), null);
});
