import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { forecastDisplayEdits, forecastReplacement } from '../tools/honeycomb-forecast.mjs';

test('Honeycomb forecast labels preserve canonical folding, amounts, and chance flags', () => {
  const source = `
honeycomb.forecast.causeName = function (cause) {
  const card = honeycomb.cards[cause.via];
  if (card) return card.name;
  const ability = honeycomb.abilities[cause.via];
  if (ability) return ability.name;
  if (cause.damageType) {
    const status = honeycomb.statuses[cause.damageType];
    if (status) return status.name;
    return cause.damageType.charAt(0).toUpperCase() + cause.damageType.slice(1);
  }
  const found = cause.sourceId && honeycomb.entities[cause.sourceId];
  if (found) return found.definition.name;
  return "Something";
};
honeycomb.forecast.causeLineArray = function (causes) {
  const folded = [];
  for (const cause of causes) {
    const text = honeycomb.forecast.causeName(cause);
    const existing = folded.find(line => line.text === text && line.chance === cause.chance);
    if (existing) { existing.amount += cause.amount; continue; }
    folded.push({ text: text, amount: cause.amount, chance: cause.chance });
  }
  return folded.sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
};`;
  const tooltip = `
honeycomb.tooltipLabel = line => line.chance
  ? honeycomb.chance({ cause: line.text }) : honeycomb.escapeText(line.text);`;
  const read = path => path.endsWith('forecast.js') ? source : tooltip;
  const generic = forecastReplacement({ id: 'unknown' }, { key: 'unknown', pieces: [{ text: 'Something' }] }, '不明');
  const code = [...forecastDisplayEdits(read, [['lifeLoss', '代償'], generic])]
    .map(([path, edits]) => edits.toSorted((a, b) => b.start - a.start)
      .reduce((text, edit) => text.slice(0, edit.start) + edit.value + text.slice(edit.end), read(path))).join('\n');
  const honeycomb = {
    forecast: {},
    cards: { strike: { name: 'Strike' }, jab: { name: 'Jab' }, echo: { name: 'Strike', alias: '別名' } },
    abilities: { focus: { index: 'focus', name: 'Focus' } },
    statuses: { poison: { name: 'Poison' } },
    entities: { one: { kind: 'enemy', definition: { index: 'bug', name: 'Bug' } } },
    vnrHcCardName: card => card.alias ?? '打撃',
    vnrHcPreviewText: (scope, original) => ({ 'ability-name,focus,Focus': '集中', 'entity-name,enemy,bug,Bug': '虫' })[[...scope, original].join(',')] ?? original,
    escapeText: text => text.replaceAll('&', '&amp;'),
    chance: ({ cause }) => `~${cause}`,
  };
  runInNewContext(code, { honeycomb, vnrHcStatusLabel: () => '毒' });
  const attack = (via, amount, chance = false) => ({ via, amount, chance });
  const results = honeycomb.forecast.causeLineArray([
    attack('strike', -2), attack('jab', -3), attack('echo', -4), attack('strike', -1, true),
    attack('focus', 2), { damageType: 'poison', amount: -1 }, { damageType: 'lifeLoss', amount: -1 },
    { sourceId: 'one', amount: -1 }, { amount: -1 },
  ]);
  assert.deepEqual(Array.from(results, row => [row.text, row.amount, honeycomb.tooltipLabel(row)]), [
    ['Strike', -6, '打撃'], ['Jab', -3, '打撃'], ['Focus', 2, '集中'], ['Strike', -1, '~打撃'],
    ['Poison', -1, '毒'], ['LifeLoss', -1, '代償'], ['Bug', -1, '虫'], ['Something', -1, '不明'],
  ]);
  assert.equal(honeycomb.forecast.causeName({ damageType: 'poison' }), 'Poison');
  assert.equal(honeycomb.forecast.causeName({ damageType: 'custom' }, true), 'Custom');
  assert.equal(honeycomb.forecast.causeName({ damageType: 'unknown' }, true), 'Unknown');
  assert.equal(honeycomb.tooltipLabel({ text: 'Unknown & unnamed' }), 'Unknown &amp; unnamed');
  assert.throws(() => forecastReplacement({ id: 'lifeLoss' }, { pieces: [{ text: 'LifeLoss' }] }, '<b>代償</b>'),
    /Injected markup in Honeycomb forecast label/);
});
