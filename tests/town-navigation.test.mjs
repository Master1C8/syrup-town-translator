import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { townLocations, townNavigationBindings, townNavigationEdits, townNavigationReplacement } from '../tools/town-navigation.mjs';

test('translated navigation composes map and shortcut text without changing destination or scene IDs', () => {
  const encounterFile = 'scripts/gameplay/encounters.js';
  const sceneFile = 'scripts/gameplay/scenewriting.js';
  const storyFile = 'scripts/gameplay/data.story.js';
  const hyenaFile = 'scripts/characters/hyena.js';
  const sources = new Map([
    [townLocations, `
var locationArray = [{index:'town', name:'Town & Hall', buttons: [{name:'Home', target:'house', type:'location'}]}];
var fakeLocationArray = [{index:'museum', buttons:[{name:'Gallery', target:'gallery', type:'fake'}]}];
function printLocationButton(name, top, left, target) {calls.push([name, target]);}
function checkForFakeLocationEncounters(encounter) {
  printEncounterTab(encounter.character, encounter.index, encounter.name, encounter.altImage, encounter.altName);
}`],
    [encounterFile, `
const initialEncounterArray = [
  {character:'system', index:'gallery', name:'Gallery'},
  {character:'system', index:'visit', name:'Visit', altName:'Guide'}
];
function printEncounterButton(character, scene, text, top, left) {calls.push([text, character, scene]);}
function printEncounterTab(name, scene, text, altImage, altName, altColor) {calls.push([text, name, scene, altName]);}
function checkForEncounters() {
  var encounterName = globalEncounterArray[number].name;
			if (globalEncounterArray[number].type == "button") {
    printEncounterButton(globalEncounterArray[number].character, globalEncounterArray[number].index, globalEncounterArray[number].name);
  } else {
    encounterName = locationArray[locationIndex].name + " - " + encounterName;
    printEncounterTab(globalEncounterArray[number].character, globalEncounterArray[number].index, encounterName, "", "Guide");
  }
}`.replaceAll('\n', '\r\n')],
    [sceneFile, `
function printShortcuts() {
  var shortcutLine = "changeLocation('town')";
  var shortcutName = "Go straight back to "
  shortcutName += locationArray[locationIndex].name;
  writeFunction(shortcutLine, shortcutName);
}`],
    [storyFile, `
function back() {
  printEncounterButton("fashionista", "statusQuoNo", "Go Back", 65, 15);
  printLocationButton(
    "Go Back",
    65,
    15,
    data.player.location,
  );
}`],
    [hyenaFile, `var character = {index:'hyena'}; var encounterArray = [
      {index:'town', name:character.index + 'F is here'}
    ]; var tourEncounter = {name:'And this here is the...'};`],
  ]);
  const read = path => sources.get(path);
  const { entries, unbound } = townNavigationBindings(read, [hyenaFile]);
  assert.deepEqual(unbound, []);
  const find = (scope, original) => entries.find(({ row, binding }) => row.context.scope === scope && binding.original === original);
  const gallery = find('encounter', 'Gallery');
  assert.equal(gallery.binding.staticSpans.length, 2);
  const map = find('format', '{location} - {encounter}');
  const translation = [
    [find('place', 'Town & Hall'), ['Place & Hall']],
    [find('location-button', 'Home'), ['Maison']],
    [find('encounter', 'Visit'), ['Visite']],
    [find('encounter', 'Guide'), ['Guide localisé']],
    [find('encounter', 'hyenaF is here'), [' est ici']],
    [gallery, ['Galerie']],
    [map, ['{encounter} à {location}']],
    [find('format', 'Go straight back to {location}'), ['{location} retour']],
    [find('house-back', 'Go Back'), ['Retour maison']],
  ].map(([{ row, binding }, text]) => townNavigationReplacement(row, binding, text));
  assert.throws(() => townNavigationReplacement(map.row, map.binding, ['{location} {location}']), /placeholders/);
  assert.throws(() => townNavigationReplacement(map.row, map.binding, ['SCENE {location} {encounter}']), /substitutions/);
  const edits = townNavigationEdits(read, translation);
  const program = [...sources].map(([path, source]) => (edits.get(path) ?? []).toSorted((a, b) => b.start - a.start)
    .reduce((text, { start, end, value }) => text.slice(0, start) + value + text.slice(end), source)).join('\n');
  const calls = [];
  const sandbox = { calls, number: 0, locationIndex: 0, data: { player: { location: 'town' } },
    globalEncounterArray: [{ character: 'system', index: 'visit', name: 'Visit' }],
    writeFunction: (command, label) => calls.push([command, label]) };
  runInNewContext(program, sandbox);
  sandbox.printLocationButton('Home', 50, 10, 'house');
  sandbox.printLocationButton('Home', 50, 10, 'modDestination');
  sandbox.checkForEncounters();
  sandbox.checkForFakeLocationEncounters({ character: 'hyena', index: 'town', name: 'hyenaF is here' });
  sandbox.printEncounterButton('system', 'gallery', 'Gallery');
  sandbox.printShortcuts();
  sandbox.back();
  assert.deepEqual(calls.map(call => Array.from(call)), [
    ['Maison', 'house'], ['Home', 'modDestination'],
    ['Visite à Place &amp; Hall', 'system', 'visit', 'Guide localisé'],
    ['hyenaF est ici', 'hyena', 'town', undefined],
    ['Galerie', 'system', 'gallery'],
    ["changeLocation('town')", 'Place &amp; Hall retour'],
    ['Go Back', 'fashionista', 'statusQuoNo'], ['Retour maison', 'town'],
  ]);
  assert.equal(sandbox.globalEncounterArray[0].name, 'Visit');
  assert.equal(sandbox.locationArray[0].name, 'Town & Hall');
});
