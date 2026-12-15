import { parseScript } from './source-syntax.mjs';

export const storySource = 'scripts/gameplay/data.story.js';
const sceneSource = 'scripts/gameplay/scenewriting.js';
const gallerySource = 'scripts/menus/gallery.js';
const logbookSource = 'scripts/menus/logbook.js';
const modSource = 'scripts/misc/modding.js';
const galleryOriginal = 'Recall {arg1}s scenes';
const galleryStock = '"Recall "+data.story[i].fName+"s scenes"';
const glossaryIds = new Map([
  ['mayor', 'angelica'], ['shopkeep', 'bluebell'], ['carpenter', 'cayenne'], ['foxf', 'garnet'], ['foxm', 'jasper'],
  ['wolf', 'sorbet'], ['sadogato', 'sharly'], ['milf', 'mary-lou'], ['nun', 'khanna'], ['mesu', 'marlow'],
  ['fashionista', 'riley'], ['hyena', 'helena'], ['doe', 'nutmeg'], ['mommy', 'cinnamon'], ['deity', 'deity'],
  ['trap', 'thorne'], ['tink', 'tink'],
]);

const declarations = source => parseScript(source).body.flatMap(node => node.declarations ?? []);
const property = (node, key) => node?.properties?.find(p => !p.computed && (p.key.name ?? p.key.value) === key)?.value;

function unique(source, anchor) {
  const at = source.indexOf(anchor);
  if (at < 0 || source.lastIndexOf(anchor) !== at) throw new Error('Unexpected v14 story name source: ' + anchor);
  return at;
}

export function storyNameBindings(readSource, characterPaths) {
  const story = readSource(storySource);
  const defaults = declarations(story).find(node => node.id.name === 'coreCharactersArray')?.init?.elements;
  if (defaults?.length !== glossaryIds.size) throw new Error('Unexpected v14 core character list');
  const entries = new Map();
  const preserved = [];
  const aliases = new Map();
  function link(path, source, span, id) {
    const { start, end } = span;
    aliases.set(`${path}:${start}:${end}`, id);
    preserved.push({ id: `${id}:source:${path}:${start}`, path, start, end, raw: source.slice(start, end),
      role: 'preserve-exactly', reason: 'canonical-story-name' });
  }
  for (const character of defaults) {
    const actor = property(character, 'index')?.value;
    const name = property(character, 'fName');
    const glossary = glossaryIds.get(actor);
    if (!glossary || entries.has(actor) || typeof name?.value !== 'string') throw new Error('Unexpected v14 core name: ' + actor);
    const original = name.value;
    const id = `story-name:${actor}`;
    const row = { id, path: storySource, start: name.start + 1, end: name.end - 1, line: name.loc.start.line,
      reason: 'stock-story-name', context: { actor, glossaryId: 'syrup-' + glossary } };
    entries.set(actor, { row, binding: { mode: 'story-name', key: JSON.stringify([actor, original]), original,
      pieces: [{ text: original }] } });
    link(storySource, story, row, id);
  }
  for (const path of characterPaths) {
    const source = readSource(path);
    const character = declarations(source).find(node => node.id.name === 'character')?.init;
    const actor = property(character, 'index')?.value;
    const name = property(character, 'fName');
    const entry = entries.get(actor);
    if (!entry || name?.value !== entry.binding.original) continue;
    link(path, source, { start: name.start + 1, end: name.end - 1 }, entry.row.id);
  }
  const gallery = readSource(gallerySource);
  const start = unique(gallery, galleryStock);
  const row = { id: 'story-gallery-caption', path: gallerySource, start, end: start + galleryStock.length,
    line: gallery.slice(0, start).split('\n').length, reason: 'story-gallery-caption', context: { scope: 'gallery' } };
  const expression = 'data.story[i].fName';
  const operandStart = start + galleryStock.indexOf(expression);
  const operand = { start: operandStart, end: operandStart + expression.length, conversion: 'addition', expression };
  preserved.push({ id: row.id + ':name', path: gallerySource, start: operand.start, end: operand.end, raw: expression,
    role: 'preserve-exactly', reason: 'canonical-gallery-caption-name' });
  for (const text of ['Recall ', 's scenes']) {
    const at = start + galleryStock.indexOf(text);
    aliases.set(`${gallerySource}:${at}:${at + text.length}`, row.id);
  }
  const format = { row, binding: { mode: 'browser-dialog', original: galleryOriginal, pieces: [{ text: galleryOriginal }],
    placeholders: ['{arg1}'], operands: [operand], controls: [], html: true } };
  return { entries: [...entries.values(), format], preserved, aliases };
}

export function storyNameRenderers(labels) {
  function name(actor, original, html = false) {
    const label = labels.get(JSON.stringify([actor, original]));
    if (!label) return original;
    return html ? label.html : label.plain;
  }
  function operand(character, original, keepOriginal) {
    const label = keepOriginal ? original : name(character.index, original, true);
    if (label === original) return original;
    return (_, offset, text) => text.lastIndexOf('<', offset) > text.lastIndexOf('>', offset) ? original : label;
  }
  return [name, operand];
}

export function storyNameEdits(readSource, translations) {
  const edits = new Map();
  function insert(path, start, value) {
    const list = edits.get(path) ?? [];
    list.push({ start, end: start, value });
    edits.set(path, list);
  }
  function wrap(path, anchor, operand, prefix, suffix = ')') {
    const offset = anchor.indexOf(operand);
    if (offset < 0 || offset !== anchor.lastIndexOf(operand)) throw new Error('Unexpected story name operand: ' + operand);
    const at = unique(readSource(path), anchor) + offset;
    insert(path, at, prefix);
    insert(path, at + operand.length, suffix);
  }
  function display(path, anchor, character, html = true) {
    wrap(path, anchor, character + '.fName', `vnrStoryName(${character}.index, `, html ? ', true)' : ')');
  }
  const dictionary = JSON.stringify(translations).replaceAll('<', '\\u003c');
  insert(storySource, unique(readSource(storySource), 'function loadCoreCharacters() {'),
    `const [vnrStoryName, vnrStoryNameOperand] = (${storyNameRenderers.toString()})(new Map(${dictionary}));\n\n`);
  const scenes = readSource(sceneSource);
  insert(sceneSource, unique(scenes, 'function replaceCodenames(text)') + 'function replaceCodenames(text'.length, ', keepOriginalStoryNames = false');
  wrap(sceneSource, 'text = text.replace(codenameCheck, data.story[codenameIndex].fName);',
    'data.story[codenameIndex].fName', 'vnrStoryNameOperand(data.story[codenameIndex], ', ', keepOriginalStoryNames)');
  for (const anchor of ['transformedEntry.title = replaceCodenames(contentToPrint);',
    'transformedEntry.content = replaceCodenames(contentToPrint);']) {
    const at = unique(readSource(modSource), anchor) + anchor.indexOf(');');
    insert(modSource, at, ', true');
  }
  for (const [path, anchor, character, html] of [
    [sceneSource, 'newSpeaker.printName = speakerHydrated.fName;', 'speakerHydrated'],
    [sceneSource, 'finalName1 = data.story[i].fName;', 'data.story[i]'],
    [sceneSource, 'finalName2 = data.story[i].fName;', 'data.story[i]'],
    [logbookSource, 'var finalName = logbookList[i].fName;', 'logbookList[i]'],
    [logbookSource, 'if (logbookList[i].fName.length > 9)', 'logbookList[i]', false],
    [logbookSource, '` + logbookList[i].fName + `</h3>', 'logbookList[i]'],
    [logbookSource, '`+characterInStory.fName+tabTrust+`', 'characterInStory'],
    [gallerySource, 'galleryFontSize, data.story[i].fName, functionToRun, finalText', 'data.story[i]'],
    [gallerySource, galleryStock, 'data.story[i]'],
    ['scripts/gameplay/encounters.js', 'altName = crown + " " + data.story[z].fName + " " + crown;', 'data.story[z]'],
    ['scripts/misc/duelist/duelist-host.js', 'name: character.fName,', 'character', false],
    [modSource, 'index: data.story[characterIndex].index, name: data.story[characterIndex].fName};', 'data.story[characterIndex]', false],
    [storySource, 'alert("Progress with "+data.story[trustIndex].fName', 'data.story[trustIndex]', false],
    [storySource, 'alert(character.fName+', 'character', false],
    [storySource, '".js) didn\'t load, so "+character.fName+', 'character', false],
  ]) display(path, anchor, character, html);
  fullStoryDropdown(readSource(modSource), insert);
  return edits;
}

function fullStoryDropdown(source, insert) {
  const start = unique(source, 'function getCharacterList() {');
  const body = source.indexOf('data.story.forEach(char => {', start);
  const label = 'label: char.fName, value: char.index';
  const at = source.indexOf(label, body) + 'label: '.length;
  if (body < 0 || at < body || at >= source.indexOf('return characterList.reverse();', start)) {
    throw new Error('Unexpected official character picker');
  }
  insert(modSource, at, 'vnrStoryName(char.index, ');
  insert(modSource, at + 'char.fName'.length, ')');
}
