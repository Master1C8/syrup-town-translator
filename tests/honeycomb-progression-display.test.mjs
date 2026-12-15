import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { progressionContent, progressionDisplayBindings, progressionDisplayEdits, progressionDisplayReplacement,
  vnrProgressionLabelLines } from '../tools/honeycomb-progression-display.mjs';

const splice = (source, edits) => edits.toSorted((a, b) => b.start - a.start)
  .reduce((text, { start, end, value }) => text.slice(0, start) + value + text.slice(end), source);

test('progression displays translate graph labels and review text while retaining stock nodes', () => {
  const source = `honeycomb.characterArray = [{index:'hero', progressionTree:{nodeArray:[
    {index:'heroStart', name:'Start', description:'Hero advances.', formerName:'Old', formerDescription:'Old effect.',
      requiresArray:['heroGate'], exclusiveGroup:'routeA'},
    {index:'heroGate', name:'Gate', description:'Open the gate.'}
  ]}}];
  honeycomb.treeSlotArray = [{index:'Start', name:'Start slot'}];`;
  const screen = `
honeycomb.progressionScreen = {};
honeycomb.progressionScreen.labelLineArray = function (name) { return [name]; };
honeycomb.progressionScreen.renderNode = function (node, view, shut) {
  var lineArray = honeycomb.progressionScreen.labelLineArray(node.name);
  var markup = honeycomb.tooltip.heading(node.name, view.selected);
  var shutNameArray = [];
  shutNameArray.push(shut.name);
  var note = (node == null ? "A rank" : node.name);
  return {lineArray, markup, shutNameArray, note};
};
honeycomb.progressionScreen.nodeDescriptionMarkup = function (node) {
  var markup = honeycomb.escapeText(node.description == null ? "" : node.description);
  return [markup, honeycomb.nodeKeywordArray(node)];
};`;
  const review = `
honeycomb.compendium = {nodeCardHead: (slot, name, cost) => [slot, name, cost], nodeCostText: () => 5};
honeycomb.compendium.generic = function (entry, sameCost, costArray) {
  var holderArray = entry.holderArray;
  var descriptions = holderArray.map(function (holder) {
    var words = String(holder.node.description == null ? "" : holder.node.description).split(holder.character.name).join("the character");
    return words.charAt(0).toUpperCase() + words.slice(1);
  });
  return [honeycomb.compendium.nodeCardHead(entry.slot.name, entry.name, sameCost ? costArray[0] : ""), descriptions];
};
honeycomb.compendium.one = function (entry) {
  var node = entry.node;
  if (node == null) return '<div>' + honeycomb.escapeText(entry.slot.name) + "</div>";
  return [honeycomb.compendium.nodeCardHead(entry.slot == null ? null : entry.slot.name, node.name, honeycomb.compendium.nodeCostText(node)),
    honeycomb.escapeText(node.description == null ? "" : node.description), honeycomb.escapeText(node.formerName),
    honeycomb.escapeText(node.formerDescription)];
};`;
  const { entries, controls } = progressionDisplayBindings(source);
  assert.equal(entries.length, 7);
  assert([...controls.values()].includes('honeycomb-progression-prerequisite'));
  const translations = new Map([
    ['honeycomb-progression-node:heroStart:name', 'Начало'],
    ['honeycomb-progression-node:heroStart:description', 'герой & союзник'],
    ['honeycomb-progression-node:heroStart:formerName', 'Раньше'],
    ['honeycomb-progression-node:heroStart:formerDescription', 'Старый эффект'],
    ['honeycomb-progression-slot:Start:name', 'Первый узел'],
  ]);
  const labels = entries.filter(({ row }) => translations.has(row.id))
    .map(({ row, binding }) => progressionDisplayReplacement(row, binding, [translations.get(row.id)]));
  const paths = new Map([
    ['scripts/misc/honeycomb/honeycomb-overlays-progression.js', screen],
    ['scripts/misc/honeycomb/honeycomb-scene-title.js', review],
  ]);
  const edits = progressionDisplayEdits(path => paths.get(path), labels, 'ru');
  const honeycomb = {
    escapeText: value => value.replaceAll('&', '&amp;'),
    nodeKeywordArray: node => node.description,
    tooltip: { heading: name => name },
  };
  runInNewContext(source + '\n' + [...paths].map(([path, text]) => splice(text, edits.get(path))).join('\n'), { honeycomb });
  const [node, gate] = honeycomb.characterArray[0].progressionTree.nodeArray;
  const [slot] = honeycomb.treeSlotArray;
  assert.deepEqual(Array.from(honeycomb.progressionScreen.nodeDescriptionMarkup(node)), ['герой &amp; союзник', 'Hero advances.']);
  const graph = honeycomb.progressionScreen.renderNode(node, { selected: true }, gate);
  assert.equal(graph.markup, 'Начало');
  assert.equal(graph.note, 'Начало');
  assert.equal(graph.shutNameArray[0], 'Gate');
  assert.deepEqual(JSON.parse(JSON.stringify(honeycomb.compendium.one({ node, slot }))),
    [['Первый узел', 'Начало', 5], 'герой &amp; союзник', 'Раньше', 'Старый эффект']);
  assert.deepEqual(JSON.parse(JSON.stringify(honeycomb.compendium.generic(
    { holderArray: [{ node, character: { name: 'Hero' } }], slot, name: 'Start' }, true, [5]))),
  [['Первый узел', 'Начало', 5], ['герой & союзник']]);
  assert.equal(node.name, 'Start');
  assert.equal(node.requiresArray[0], 'heroGate');
  assert.equal(node.exclusiveGroup, 'routeA');
});

test('long unspaced progression labels split without changing their graphemes', () => {
  const label = '始まりの古い約束と新しい未来';
  const lines = vnrProgressionLabelLines(label, [label], 'ja');
  assert.equal(lines.length, 2);
  assert.equal(lines.join(''), label);
  assert.deepEqual(vnrProgressionLabelLines('日本', ['日本'], 'ja'), ['日本']);
});
