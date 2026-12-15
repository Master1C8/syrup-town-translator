import { simple } from 'acorn-walk';
import { staticText } from './honeycomb-authored.mjs';
import { inventoryReplacement } from './inventory-display.mjs';
import { parseScript } from './source-syntax.mjs';
import { addSceneMarker } from './scene-markers.mjs';

export const grottoSource = 'scripts/misc/test.js';
export const grottoEventSource = 'scripts/gameplay/encounters.js';
const eventName = 'eventContainer.events[eventIndex].name';
const orbTemplate = '`t ${' + eventName + '}...`';
const roomBar = 'writeBar("player", targetLocation.name, digHealth, maxDigHealth)';

const property = (node, key) => node?.properties?.findLast(part =>
  part.type === 'Property' && !part.computed && (part.key.name ?? part.key.value) === key)?.value;
const table = (tree, variable) => tree.body.flatMap(statement => statement.declarations ?? [])
  .find(declaration => declaration.id.name === variable)?.init;

function title(record, path) {
  const key = staticText(property(record, 'index'))?.value;
  const name = property(record, 'name');
  const text = staticText(name);
  if (!/^[\w-]+$/u.test(key ?? '') || text?.spans.length !== 1 || !text.value.trim() ||
      /[<>;\r\n]|\bSCENE\b|\b[a-z][\w]*[FL]\b|[!?][a-z]/u.test(text.value)) {
    throw new Error('Unexpected Grotto title: ' + path + ':' + key);
  }
  return { path, key, name, text };
}

function displayCalls(source, tree) {
  function find(scope, callee, matches) {
    const body = tree.body.find(node => node.type === 'FunctionDeclaration' && node.id.name === scope);
    if (!body) throw new Error('Missing Grotto display function: ' + scope);
    const nodes = [];
    simple(body, {
      CallExpression(node) {
        if (node.callee.type === 'Identifier' && node.callee.name === callee && matches(node)) nodes.push(node);
      },
    });
    if (nodes.length !== 1) throw new Error('Unexpected Grotto display call: ' + callee);
    return nodes[0];
  }
  const orb = find('grottoScene', 'writeHTML', node => {
    const [argument] = node.arguments;
    return argument?.type === 'TemplateLiteral' && source.slice(argument.start, argument.end) === orbTemplate;
  }).arguments[0];
  const room = find('grottoMove', 'writeBar', node => source.slice(node.start, node.end) === roomBar).arguments[1];
  return { orb, room };
}

export function grottoBindings(source, eventSource) {
  const tree = parseScript(source);
  const rooms = table(tree, 'grottoLocations')?.elements?.map(record => title(record, grottoSource));
  const events = table(parseScript(eventSource), 'initialEventArray')?.elements?.find(record =>
    staticText(property(record, 'index'))?.value === 'player');
  const clues = property(events, 'events')?.elements?.filter(record =>
    staticText(property(record, 'image'))?.value.startsWith('misc/grotto/')).map(record => title(record, grottoEventSource));
  if (rooms?.length !== 25 || clues?.length !== 9 || new Set(rooms.map(room => room.key)).size !== rooms.length ||
      new Set(clues.map(clue => clue.key)).size !== clues.length) throw new Error('Unexpected Syrup Town v14 Grotto tables');
  const { orb } = displayCalls(source, tree);
  const entries = clues.map(({ key, name, text }) => {
    const [{ start, end }] = text.spans;
    return { row: { id: 'grotto-event-title:' + key, path: grottoEventSource, start, end, line: name.loc.start.line,
      reason: 'grotto-event-title', context: { event: key, display: 'ruinsOrb' } },
    binding: { mode: 'grotto-event-title', key: [key, 't ' + text.value + '...'], original: text.value,
      pieces: [{ text: text.value }] } };
  });
  return { rooms, entries, orb };
}

export function grottoReplacement(row, binding, translated, markers) {
  const label = inventoryReplacement(row, binding, translated);
  if (!label) return;
  const marker = addSceneMarker(markers, label[1].html);
  return [JSON.stringify(binding.key), 't ' + marker + '...'];
}

export function grottoEdits(source, labels, localizeRooms) {
  const edits = [];
  const tree = parseScript(source);
  const { orb, room } = displayCalls(source, tree);
  if (labels.length) {
    const start = tree.body.find(node => node.type === 'FunctionDeclaration' && node.id.name === 'grottoScene').start;
    const dictionary = JSON.stringify(labels);
    edits.push(
      { start, end: start, value: `const vnrGrottoClues = new Map(${dictionary});
function vnrGrottoClue(original, index) {
    return vnrGrottoClues.get(JSON.stringify([index, original])) ?? original;
}

` },
      { start: orb.start, end: orb.start, value: 'vnrGrottoClue(' },
      { start: orb.end, end: orb.end, value: ', eventContainer.events[eventIndex].index)' },
    );
  }
  if (localizeRooms) {
    edits.push({ start: room.start, end: room.start, value: 'vnrTownText("place", targetLocation.index, "name", ' },
      { start: room.end, end: room.end, value: ')' });
  }
  return edits;
}
