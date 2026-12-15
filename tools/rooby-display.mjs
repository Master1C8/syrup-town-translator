import { parseScript } from './source-syntax.mjs';

export const roobySource = 'scripts/gameplay/encounters.js';
const glossary = ['little-blue', 'princess', 'miss-catty', 'big-yellow'];
const roles = ['red', 'white', 'black', 'yellow'];

export function roobyBindings(source) {
  const declarations = parseScript(source).body.flatMap(node => node.declarations ?? []);
  const entries = [];
  const preserved = [];
  const aliases = new Map();
  let anchor = 0;
  for (const [table, field] of [['roobyNames', 'name'], ['roobyTitles', 'title']]) {
    const node = declarations.find(declaration => declaration.id.name === table)?.init;
    if (node?.type !== 'ArrayExpression' || node.elements.length !== roles.length) throw new Error('Missing v14 ' + table);
    anchor = Math.max(anchor, node.end);
    for (const [index, element] of node.elements.entries()) {
      if (element?.type !== 'Literal' || typeof element.value !== 'string') throw new Error('Invalid v14 ' + table);
      const original = element.value;
      const start = element.start + 1;
      const end = element.end - 1;
      const id = `rooby-display:${field}:${roles[index]}`;
      const row = { id, path: roobySource, start, end, line: element.loc.start.line, reason: 'rooby-display-name',
        context: { field, actor: 'rooby' + roles[index], glossaryId: 'syrup-' + glossary[index] } };
      preserved.push({ ...row, id: id + ':source', raw: source.slice(start, end), role: 'preserve-exactly',
        reason: 'canonical-rooby-name' });
      entries.push({ row, binding: { mode: 'rooby-display', key: JSON.stringify([field, index, original]), original,
        pieces: [{ text: original }] } });
      aliases.set(`${start}:${end}`, id);
    }
  }
  return { entries, preserved, aliases, anchor };
}

function unique(source, fragment) {
  const start = source.indexOf(fragment);
  if (start < 0 || source.lastIndexOf(fragment) !== start) throw new Error('Unexpected Rooby display source: ' + fragment);
  return start;
}

export function roobyEdits(source, bindings, replacements) {
  const { anchor } = bindings;
  const stock = [{ start: anchor, end: anchor,
    value: ';\nconst vnrStockRoobyNames = roobyNames;\nconst vnrStockRoobyTitles = roobyTitles;' }];
  const at = unique(source, 'function replaceCodenames(text) {');
  const dictionary = JSON.stringify(replacements).replaceAll('<', '\\u003c');
  const scenes = [{ start: at, end: at, value: `const vnrRoobyLabels = new Map(${dictionary});
function vnrRoobyName(index, original) {
  const label = roobyNames === vnrStockRoobyNames &&
    vnrRoobyLabels.get(JSON.stringify(['name', index, original]));
  return label ? () => label.html : original;
}
function vnrRoobyTitle(rawName, image) {
  if (typeof image !== 'string') return;
  const portrait = /(?:^|\\/)artifacts\\/telly\\/rooby\\/rooby-(red|white|black|yellow)1\\.[\\w]+(?:[?#]|$)/u.exec(image);
  if (!portrait || roobyTitles !== vnrStockRoobyTitles) return;
  const index = ${JSON.stringify(roles)}.indexOf(portrait[1]);
  return vnrRoobyLabels.get(JSON.stringify(['title', index, rawName]))?.html;
}

` }];
  for (const [index, role] of roles.entries()) {
    const original = `roobyNames[${index}]`;
    const anchor = `text.replace('rooby${role}F', ${original})`;
    const start = unique(source, anchor) + anchor.indexOf(original);
    const end = start + original.length;
    scenes.push({ start, end: start, value: `vnrRoobyName(${index}, ` }, { start: end, end, value: ')' });
  }
  const portrait = 'newSpeaker.avatarHTML = resolveAvatarHTML(newSpeaker, data.player.style, data.player.egg);';
  const end = unique(source, portrait) + portrait.length;
  scenes.push({ start: end, end, value: `
        if (i === 0 && !secret && !speakerHydrated && rawName !== 'player' && !altName) {
            newSpeaker.printName = vnrRoobyTitle(rawName, img) ?? newSpeaker.printName;
        }
` });
  return { stock, scenes };
}
