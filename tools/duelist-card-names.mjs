import { fullAncestor } from 'acorn-walk';
import { parseScript } from './source-syntax.mjs';

export const duelistCards = 'scripts/misc/duelist/engine/js/data/cards/';
export const duelistCardView = 'scripts/misc/duelist/engine/js/ui/cardview.js';

const propertyKey = property => property.type === 'Property' && !property.computed && property.kind === 'init'
  ? property.key.name ?? property.key.value : undefined;

export function cardNameBindings(source) {
  const bindings = new Map();
  fullAncestor(parseScript(source), node => {
    if (node.type !== 'CallExpression' || node.callee.type !== 'MemberExpression' || node.callee.computed ||
        node.callee.object.name !== 'DL' || node.callee.property.name !== 'addCards' ||
        node.arguments[0]?.type !== 'ObjectExpression') return;
    for (const card of node.arguments[0].properties) {
      const code = propertyKey(card);
      if (typeof code !== 'string' || !code || card.value.type !== 'ObjectExpression') continue;
      const fields = card.value.properties.filter(property => propertyKey(property) === 'name');
      if (fields.length !== 1 || card.value.properties.some(property => propertyKey(property) === undefined)) continue;
      const value = fields[0].value;
      if (value.type !== 'Literal' || typeof value.value !== 'string' || !value.value.trim()) continue;
      bindings.set(`${value.start + 1}:${value.end - 1}`, { code, text: value.value });
    }
  });
  return bindings;
}

export function cardNameRendererEdits(source, names) {
  const edits = [];
  function replace(anchor, fragment, value) {
    const at = source.indexOf(anchor);
    const offset = anchor.indexOf(fragment);
    if (at < 0 || offset < 0 || source.lastIndexOf(anchor) !== at) throw new Error(`Unexpected Duelist card label renderer: ${anchor}`);
    const start = at + offset;
    edits.push({ start, end: start + fragment.length, value });
  }
  function append(anchor, code) {
    const at = source.indexOf(anchor);
    if (at < 0 || source.lastIndexOf(anchor) !== at) throw new Error(`Unexpected Duelist title binding: ${anchor}`);
    edits.push({ start: at + anchor.length, end: at + anchor.length, value: code });
  }
  const dictionary = JSON.stringify(Object.fromEntries(names)).replaceAll('<', '\\u003c');
  append('DL.cardview = (function () {', `
  const vnrCardNames = ${dictionary};
  function displayCardName(code, original) {
    const match = typeof code === 'string' && Object.prototype.hasOwnProperty.call(vnrCardNames, code) && vnrCardNames[code];
    return match && match[0] === original ? match[1] : original;
  }
  function displayRuleNames(text) {
    return typeof text === 'string' ? text.replace(/"([^"]+)"/g,
      (_, original) => '"' + displayCardName(codeByName()[original], original) + '"') : text;
  }`);
  replace('else L.ph = placeholderLook(d, frames);', 'd, frames', 'd, frames, c.entry ? null : c.code');
  replace('placeholderArt(placeholderLook(d, DL.settings.frames));', 'd, DL.settings.frames',
    'd, DL.settings.frames, c.entry ? null : c.code');
  replace('function placeholderLook(d, frames) {', 'd, frames', 'd, frames, code');
  replace('      name: d.name\n', 'd.name', 'displayCardName(code, d.name)');
  replace('var out = { name: d.name, lines: [], related: related(d)', 'd.name', 'displayCardName(c.code, d.name)');
  replace("out.otherName = '/ ' + DL.CARDS[other].name;", 'DL.CARDS[other].name',
    'displayCardName(other, DL.CARDS[other].name)');
  replace("if (i % 2) ui.el('span', 'rule-quote', el, bit);", 'bit', 'displayRuleNames(bit)');
  append('return { face: face, ', 'displayRuleNames: displayRuleNames, ');
  append("    ui.el('div', 'card-ph-name', box, ph.name);",
    "\n    box.lastElementChild.dir = 'auto';\n    box.lastElementChild.style.overflowWrap = 'anywhere';");
  append("    var n = ui.el('div', 'info-name', parent, info.name);", "\n    n.dir = 'auto';");
  return edits;
}
