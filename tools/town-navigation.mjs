import { createHash } from 'node:crypto';
import { full } from 'acorn-walk';
import { parseScript } from './source-syntax.mjs';
import { staticText } from './honeycomb-authored.mjs';
import { characterDisplayReplacement } from './character-display.mjs';
import { displayTextPieces } from './inventory-display.mjs';

export const townLocations = 'scripts/gameplay/locations.js';
const encounters = 'scripts/gameplay/encounters.js';
const sceneWriter = 'scripts/gameplay/scenewriting.js';
const story = 'scripts/gameplay/data.story.js';
const hyena = 'scripts/characters/hyena.js';
const windows = 'scripts/menus/windows.js';
const saves = 'scripts/gameplay/savedata.js';
const title = 'scripts/gameplay/title.js';
const shortcutPrefix = 'Go straight back to ';
const separator = ' - ';
const clockStock = '"Day "+data.player.day+" - "+data.player.time';
const clockFormat = 'Day {day} - {period}';
const progressStock = '"<br>" + countAllScenes()[0] + " of " + countAllScenes()[1] + " scenes"';
const progressFormat = '{found} of {total} scenes';
const tasteStock = '`<p class = "centeredText">`+disabledCount+` of `+characterTotal+` characters have been disabled, and will not appear!</p>`';
const tasteFormat = '{disabled} of {total} characters have been disabled, and will not appear!';
const timeSlots = new Set(['Morning', 'Evening', 'Night']);
const formatSlots = { shortcut: ['location'], map: ['location', 'encounter'], clock: ['day', 'period'],
  'save-progress': ['found', 'total'], 'taste-filter': ['disabled', 'total'] };
const controls = /(<br\s*\/?\s*>|<\/?[bi]>|\b[a-z][\w]*[FL]\b|\bSCENE\b|\*\w+|\{\w+\}|\r?\n)/g;
const get = (node, name) => node?.properties?.findLast(property =>
  property.type === 'Property' && !property.computed && (property.key.name ?? property.key.value) === name)?.value;
const value = node => staticText(node)?.value;

function encounterText(node, owner) {
  const message = staticText(node);
  if (message) return message;
  if (owner && node?.type === 'MemberExpression' && !node.computed &&
      node.object.name === 'character' && node.property.name === 'index') {
    return { value: owner, spans: [] };
  }
  if (node?.type === 'BinaryExpression' && node.operator === '+') {
    const left = encounterText(node.left, owner);
    const right = encounterText(node.right, owner);
    if (left && right) return { value: left.value + right.value, spans: [...left.spans, ...right.spans] };
  }
}

export function townNavigationBindings(readSource, characterPaths, additionalPlaces = []) {
  const entries = new Map();
  const unbound = [];
  function add(path, scope, key, field, node, original = staticText(node)) {
    if (!original?.value.trim() || !original.spans.length || original.value.replace(controls, '').includes('<')) return;
    const rule = scope === 'format' ? formatSlots[key] : [];
    const pieces = (rule.length ? [{ text: original.value }] : displayTextPieces(original.value, controls))
      .filter(piece => piece.text || piece.fixed);
    if (!pieces.some(piece => piece.text)) return;
    const lookup = JSON.stringify([scope, key, field, original.value]);
    const spans = original.spans.map(span => ({ ...span, path }));
    if (entries.has(lookup)) {
      entries.get(lookup).binding.staticSpans.push(...spans);
      return;
    }
    const id = `town-navigation:${createHash('sha256').update(lookup).digest('hex').slice(0, 24)}`;
    entries.set(lookup, {
      row: { id, path, start: spans[0].start, end: spans.at(-1).end, line: node.loc.start.line,
        reason: 'town-navigation-display', context: { scope, key, field } },
      binding: { mode: 'town-navigation', key: lookup, original: original.value, placeholders: rule, pieces, staticSpans: spans },
    });
  }
  for (const [path, key, stock, format, fragments, count = 1] of [
    [windows, 'clock', clockStock, clockFormat, ['"Day ']],
    [saves, 'save-progress', progressStock, progressFormat, ['" of ', '" scenes']],
    [title, 'taste-filter', tasteStock, tasteFormat, ['` of ', '` characters have been disabled, and will not appear!'], 2],
  ]) {
    const source = readSource(path);
    let occurrences = 0;
    for (let start = source.indexOf(stock); start >= 0; start = source.indexOf(stock, start + stock.length)) {
      const line = source.slice(0, start).split('\n').length;
      const spans = fragments.map(fragment => {
        const from = start + stock.indexOf(fragment);
        return { start: from + 1, end: from + fragment.length };
      });
      add(path, 'format', key, 'text', { loc: { start: { line } } }, { value: format, spans });
      occurrences++;
    }
    if (occurrences !== count) throw new Error('Unexpected town display format: ' + key);
  }
  const passage = parseScript(readSource(sceneWriter)).body.find(node => node.id?.name === 'passTime');
  const seenTimes = new Set();
  full(passage, node => {
    if (node.type !== 'SwitchCase' || !timeSlots.has(node.test?.value)) return;
    const time = node.test.value;
    if (seenTimes.has(time)) throw new Error(`Duplicate town clock period: ${time}`);
    seenTimes.add(time);
    add(sceneWriter, 'period', time, 'name', node.test);
  });
  if (seenTimes.size !== timeSlots.size) throw new Error('Missing canonical town clock periods');
  const declarations = path => parseScript(readSource(path)).body.flatMap(node => node.declarations ?? []);
  const places = declarations(townLocations);
  for (const table of ['locationArray', 'fakeLocationArray']) {
    const locations = places.find(d => d.id.name === table)?.init?.elements;
    if (!locations) throw new Error(`Missing stock location table: ${table}`);
    for (const place of locations) {
      const id = value(get(place, 'index'));
      add(townLocations, 'place', id, 'name', get(place, 'name'));
      for (const button of get(place, 'buttons')?.elements ?? []) {
        const target = value(get(button, 'target'));
        const type = value(get(button, 'type'));
        const node = get(button, 'name');
        if (!target || !['location', 'fake'].includes(type)) throw new Error('Unexpected stock location button');
        if (type === 'fake') add(townLocations, 'encounter', JSON.stringify(['system', target]), 'name', node);
        else add(townLocations, 'location-button', target, 'name', node);
      }
    }
  }
  for (const { path, key, name, text } of additionalPlaces) add(path, 'place', key, 'name', name, text);
  for (const path of [encounters, ...characterPaths]) {
    const nodes = declarations(path);
    const initial = path === encounters;
    const owner = value(get(nodes.find(node => node.id.name === 'character')?.init, 'index'));
    const records = nodes.find(node => node.id.name === (initial ? 'initialEncounterArray' : 'encounterArray'))?.init?.elements;
    if (!records || (!initial && !owner)) throw new Error(`Unexpected encounter definitions: ${path}`);
    for (const record of records) {
      const actor = initial ? value(get(record, 'character')) : owner;
      const type = value(get(record, 'type'));
      const id = encounterText(get(record, 'index'), owner)?.value;
      if (!actor || !id || type === 'walking') continue;
      for (const field of type === 'button' ? ['name'] : ['name', 'altName']) {
        const node = get(record, field);
        const message = encounterText(node, owner);
        if (node && !message) unbound.push({ path, line: node.loc.start.line, field });
        if (message) add(path, 'encounter', JSON.stringify([actor, id]), field, node, message);
      }
    }
  }

  for (const path of [townLocations, story]) {
    full(parseScript(readSource(path)), node => {
      if (node.type !== 'CallExpression' || node.callee.type !== 'Identifier') return;
      const args = node.arguments;
      if (node.callee.name === 'printLocationButton' && value(args[0]) === 'Use Map' && value(args[3]) === 'map') {
        add(path, 'location-button', 'map', 'name', args[0]);
      }
      if (node.callee.name === 'printLocationButton' && path === story && value(args[0]) === 'Go Back') {
        add(path, 'house-back', 'house', 'name', args[0]);
      }
      if (node.callee.name === 'printEncounterButton' && value(args[0]) === 'fashionista' &&
          value(args[1]) === 'statusQuoNo') {
        add(path, 'encounter', JSON.stringify(['fashionista', 'statusQuoNo']), 'name', args[2]);
      }
    });
  }
  full(parseScript(readSource(hyena)), node => {
    if (node.type === 'VariableDeclarator' && node.id.name === 'tourEncounter') {
      add(hyena, 'tour', 'hyena', 'name', get(node.init, 'name'));
    }
  });
  for (const [path, key, constant, format] of [
    [sceneWriter, 'shortcut', shortcutPrefix, shortcutPrefix + '{location}'],
    [encounters, 'map', separator, '{location}' + separator + '{encounter}'],
  ]) {
    let count = 0;
    full(parseScript(readSource(path)), node => {
      if (node.type !== 'Literal' || node.value !== constant) return;
      // The map separator also occurs in unrelated screens in the same file.
      const source = readSource(path);
      if (key === 'map' && !source.slice(node.start - 36, node.start).endsWith('locationArray[locationIndex].name + ')) return;
      const text = staticText(node);
      add(path, 'format', key, 'text', node, { ...text, value: format });
      count++;
    });
    if (count !== 1) throw new Error(`Unexpected navigation format: ${key}`);
  }
  return { entries: [...entries.values()], unbound };
}

export function townNavigationReplacement(row, binding, translated) {
  if (binding.pieces.filter(piece => piece.text?.trim()).every((piece, index) => piece.text === translated[index])) return;
  if (!binding.placeholders.length) return characterDisplayReplacement(row, binding, translated);
  const [text] = translated;
  const tokens = text.match(/\{\w+\}/g) ?? [];
  if (JSON.stringify(tokens.toSorted()) !== JSON.stringify(binding.placeholders.map(token => `{${token}}`).toSorted()) ||
      /[{}]/.test(text.replace(/\{\w+\}/g, ''))) throw new Error(`Changed town navigation placeholders: ${row.id}`);
  const parts = text.split(/(\{\w+\})/);
  const pieces = parts.map((part, index) => index % 2 ? { fixed: part } : { text: part });
  return characterDisplayReplacement(row, { ...binding, pieces }, parts.filter((_, index) => index % 2 === 0));
}

export function townNavigationEdits(readSource, translations) {
  const output = new Map();
  function add(path, anchor, edit, count = 1) {
    const source = readSource(path);
    const edits = output.get(path) ?? [];
    let occurrences = 0;
    for (let at = source.indexOf(anchor); at >= 0; at = source.indexOf(anchor, at + anchor.length)) {
      edits.push(edit(at));
      occurrences++;
    }
    if (occurrences !== count) throw new Error(`Unexpected town navigation consumer in ${path}: ${anchor}`);
    output.set(path, edits);
  }
  function replace(path, prefix, original, suffix, replacement) {
    add(path, prefix + original + suffix, at => ({
      start: at + prefix.length, end: at + prefix.length + original.length, value: replacement,
    }));
  }
  function insert(path, anchor, body, count = 1) {
    add(path, anchor, at => ({ start: at + anchor.length, end: at + anchor.length, value: body }), count);
  }
  function wrap(path, prefix, original, suffix, before, after, count = 1) {
    add(path, prefix + original + suffix, at => ({
      start: at + prefix.length, end: at + prefix.length, value: before,
    }), count);
    add(path, prefix + original + suffix, at => ({
      start: at + prefix.length + original.length, end: at + prefix.length + original.length, value: after,
    }), count);
  }
  const labels = JSON.stringify(translations).replaceAll('<', '\\u003c');
  const hasTasteCount = translations.some(([key]) => key === JSON.stringify(['format', 'taste-filter', 'text', tasteFormat]));
  const tasteRenderer = hasTasteCount ? `function vnrTownTasteCount(original) {
  const pattern = vnrTownText('format', 'taste-filter', 'text', ${JSON.stringify(tasteFormat)});
  return original.replace(/^(<p class = "centeredText">)(\\d+) of (\\d+) characters have been disabled, and will not appear!(<\\/p>)$/,
    (_, start, disabled, total, end) => start + pattern.replace(/\\{(disabled|total)\\}/g, (_, slot) => slot === 'disabled' ? disabled : total) + end);
}
` : '';
  add(townLocations, 'var locationArray = [', at => ({ start: at, end: at, value: `
const vnrTownLabels = new Map(${labels});
function vnrTownText(scope, key, field, original) {
  return vnrTownLabels.get(JSON.stringify([scope, key, field, original]))?.html ?? original;
}
function vnrTownPlace(place) {
  return vnrTownText('place', place.index, 'name', place.name);
}
function vnrTownEncounter(owner, scene, field, original) {
  if (typeof original !== 'string') return original;
  if (owner === 'hyena' && typeof scene === 'string' && scene.startsWith('tour-') && field === 'name') {
    return vnrTownText('tour', owner, field, original);
  }
  return vnrTownText('encounter', JSON.stringify([owner, scene]), field, original);
}
function vnrTownMap(place, caption, fallback) {
  const label = vnrTownPlace(place);
  const pattern = vnrTownText('format', 'map', 'text', '{location} - {encounter}');
  if (label === place.name && pattern === '{location} - {encounter}') return fallback;
  return pattern.replace(/\\{(location|encounter)\\}/g, (_, key) => key === 'location' ? label : caption);
}
function vnrTownShortcut(label) {
  const prefix = ${JSON.stringify(shortcutPrefix)};
  if (label === prefix) return label;
  const pattern = vnrTownText('format', 'shortcut', 'text', prefix + '{location}');
  return pattern.replace('{location}', () => label.slice(prefix.length));
}
function vnrTownClock(original) {
  const parsed = /^Day (\\d+) - (Morning|Evening|Night)$/.exec(original);
  if (!parsed) return original;
  const [, day, period] = parsed;
  const label = vnrTownText('period', period, 'name', period);
  const pattern = vnrTownText('format', 'clock', 'text', ${JSON.stringify(clockFormat)});
  return pattern.replace(/\\{(day|period)\\}/g, (_, slot) => slot === 'day' ? day : label);
}
function vnrTownSaveDate(original) {
  const pattern = vnrTownText('format', 'save-progress', 'text', ${JSON.stringify(progressFormat)});
  if (pattern === ${JSON.stringify(progressFormat)}) return original;
  return original.replace(/<br>(\\d+) of (\\d+) scenes(?=(?: \\([VC]\\))*$)/,
    (_, found, total) => '<br>' + pattern.replace(/\\{(found|total)\\}/g, (_, slot) => slot === 'found' ? found : total));
}
${tasteRenderer}` }));
  wrap(windows, "document.getElementById('titleDay').innerHTML = ", clockStock, ';', 'vnrTownClock(', ')');
  wrap(saves, 'document.getElementById(buttonName).innerHTML += ', 'datePrint', ';', 'vnrTownSaveDate(', ')');
  if (hasTasteCount) {
    wrap(title, "document.getElementById('buttonArea').innerHTML += ", tasteStock, ';', 'vnrTownTasteCount(', ')', 2);
  }
  insert(townLocations, 'function printLocationButton(name, top, left, target) {',
    "\n\tname = vnrTownText('location-button', target, 'name', name);");
  insert(encounters, 'function printEncounterButton(character, scene, text, top, left) {',
    "\n\ttext = vnrTownEncounter(character, scene, 'name', text);");
  insert(encounters, 'function printEncounterTab(name, scene, text, altImage, altName, altColor) {',
    "\n\taltName = vnrTownEncounter(name, scene, 'altName', altName);");
  wrap(encounters, 'var encounterName = ', 'globalEncounterArray[number].name',
    ';\r\n\t\t\tif (globalEncounterArray[number].type == "button")',
    "vnrTownEncounter(globalEncounterArray[number].character, globalEncounterArray[number].index, 'name', ", ')');
  wrap(encounters, 'encounterName = ', 'locationArray[locationIndex].name + " - " + encounterName', ';',
    'vnrTownMap(locationArray[locationIndex], encounterName, ', ')');
  wrap(townLocations, 'printEncounterTab(encounter.character, encounter.index, ', 'encounter.name', ', encounter.altImage',
    "vnrTownEncounter(encounter.character, encounter.index, 'name', ", ')');
  replace(sceneWriter, 'shortcutName += ', 'locationArray[locationIndex].name', ';', 'vnrTownPlace(locationArray[locationIndex])');
  replace(sceneWriter, 'writeFunction(shortcutLine, ', 'shortcutName', ');', 'vnrTownShortcut(shortcutName)');
  const houseBack = /printLocationButton\(\s*"Go Back",\s*65,\s*15,\s*data\.player\.location,\s*\);/
    .exec(readSource(story))?.[0];
  if (!houseBack) throw new Error('Unexpected character-house exit');
  const labelStart = houseBack.indexOf('"Go Back"');
  wrap(story, houseBack.slice(0, labelStart), '"Go Back"', houseBack.slice(labelStart + '"Go Back"'.length),
    'vnrTownText("house-back", "house", "name", ', ')');
  return output;
}
