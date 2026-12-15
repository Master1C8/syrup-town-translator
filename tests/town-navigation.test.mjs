import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { townLocations, townNavigationBindings, townNavigationEdits, townNavigationReplacement } from '../tools/town-navigation.mjs';

test('town display aliases preserve navigation keys, time state and saved progress', () => {
  const encounterFile = 'scripts/gameplay/encounters.js';
  const sceneFile = 'scripts/gameplay/scenewriting.js';
  const storyFile = 'scripts/gameplay/data.story.js';
  const windowsFile = 'scripts/menus/windows.js';
  const saveFile = 'scripts/gameplay/savedata.js';
  const titleFile = 'scripts/gameplay/title.js';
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
function passTime() {
  switch (data.player.time) {
    case "Morning": data.player.time = "Evening"; break;
    case "Evening": data.player.time = "Night"; break;
    case "Night": break;
  }
}
function printShortcuts() {
  var shortcutLine = "changeLocation('town')";
  var shortcutName = "Go straight back to "
  shortcutName += locationArray[locationIndex].name;
  writeFunction(shortcutLine, shortcutName);
}`],
    [windowsFile, `function updateMenu() {
  document.getElementById('titleDay').innerHTML = "Day "+data.player.day+" - "+data.player.time;
}`],
    [saveFile, `function saveProgress() {
  return "<br>" + countAllScenes()[0] + " of " + countAllScenes()[1] + " scenes";
}
function showSavedDate(datePrint) {
  const buttonName = 'saveDate';
  document.getElementById(buttonName).innerHTML += datePrint;
}`],
    [titleFile, `function showTaste(disabledCount, characterTotal, vegetarian) {
  if (vegetarian) {
    document.getElementById('buttonArea').innerHTML += \`<p class = "centeredText">\`+disabledCount+\` of \`+characterTotal+\` characters have been disabled, and will not appear!</p>\`;
  } else {
    document.getElementById('buttonArea').innerHTML += \`<p class = "centeredText">\`+disabledCount+\` of \`+characterTotal+\` characters have been disabled, and will not appear!</p>\`;
  }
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
  const taste = find('format', '{disabled} of {total} characters have been disabled, and will not appear!');
  assert.equal(taste.binding.staticSpans.length, 4);
  const translation = [
    [find('place', 'Town & Hall'), ['Place & Hall']],
    [find('location-button', 'Home'), ['Maison']],
    [find('encounter', 'Visit'), ['Visite']],
    [find('encounter', 'Guide'), ['Guide localisé']],
    [find('encounter', 'hyenaF is here'), [' est ici']],
    [gallery, ['Galerie']],
    [map, ['{encounter} à {location}']],
    [find('format', 'Go straight back to {location}'), ['{location} retour']],
    [find('format', 'Day {day} - {period}'), ['{period} • day {day}']],
    [find('period', 'Morning'), ['Morning label']],
    [find('period', 'Evening'), ['Evening label']],
    [find('format', '{found} of {total} scenes'), ['Scenes {found}/{total}']],
    [taste, ['Всего {total}, скрыто {disabled}']],
    [find('house-back', 'Go Back'), ['Retour maison']],
  ].map(([{ row, binding }, text]) => townNavigationReplacement(row, binding, text));
  assert.throws(() => townNavigationReplacement(map.row, map.binding, ['{location} {location}']), /placeholders/);
  assert.throws(() => townNavigationReplacement(map.row, map.binding, ['SCENE {location} {encounter}']), /substitutions/);
  const edits = townNavigationEdits(read, translation);
  const program = [...sources].map(([path, source]) => (edits.get(path) ?? []).toSorted((a, b) => b.start - a.start)
    .reduce((text, { start, end, value }) => text.slice(0, start) + value + text.slice(end), source)).join('\n');
  const calls = [];
  const titleDay = {};
  const saveDate = { innerHTML: '' };
  const buttonArea = { innerHTML: '' };
  const sandbox = { calls, number: 0, locationIndex: 0, data: { player: { location: 'town', day: 2, time: 'Morning' } },
    document: { getElementById: id => ({ titleDay, saveDate, buttonArea })[id] },
    countAllScenes: () => [1, 2],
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
  sandbox.updateMenu();
  assert.equal(titleDay.innerHTML, 'Morning label • day 2');
  assert.equal(sandbox.data.player.time, 'Morning');
  sandbox.passTime();
  sandbox.updateMenu();
  assert.equal(titleDay.innerHTML, 'Evening label • day 2');
  assert.equal(sandbox.data.player.time, 'Evening');
  sandbox.data.player.time = 'A mod time';
  sandbox.updateMenu();
  assert.equal(titleDay.innerHTML, 'Day 2 - A mod time');
  const stored = sandbox.saveProgress();
  assert.equal(stored, '<br>1 of 2 scenes');
  sandbox.showSavedDate('date' + stored + ' (V)');
  assert.equal(saveDate.innerHTML, 'date<br>Scenes 1/2 (V)');
  sandbox.showSavedDate('a mod date');
  assert.ok(saveDate.innerHTML.endsWith('a mod date'));
  sandbox.showTaste(2, 17, true);
  sandbox.showTaste(0, 17, false);
  assert.equal(buttonArea.innerHTML, '<p class = "centeredText">Всего 17, скрыто 2</p><p class = "centeredText">Всего 17, скрыто 0</p>');
});
