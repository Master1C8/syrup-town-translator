import { parseScript } from './source-syntax.mjs';
import { full, fullAncestor } from 'acorn-walk';

export const duelistStrings = 'scripts/misc/duelist/engine/js/core/strings.js';
export const duelistRules = 'scripts/misc/duelist/engine/js/engine/rules.js';
export const duelistTitle = 'scripts/misc/duelist/engine/js/ui/title.js';
export const duelistDom = 'scripts/misc/duelist/engine/js/ui/dom.js';
const uiDirectory = 'scripts/misc/duelist/engine/js/ui/';
const uiTextArguments = new Map([['button', 0], ['el', 3], ['toast', 0], ['refuse', 0]]);
const isUi = node => node?.type === 'MemberExpression' && !node.computed &&
  node.object.name === 'DL' && node.property.name === 'ui';

export const duelistMenuSource = path => path === 'scripts/misc/duelist/duelist-host.js' ||
  path.startsWith(uiDirectory) && path.endsWith('.js') && !path.endsWith('/perftest.js');

// These groups feed display consumers such as ui/log.js and ui/faces.js.
// Other groups also feed save migrations, deck creation and rule authoring.
const displayGroups = new Set(['log', 'facesCompare', 'helpPhone', 'decks', 'clashTags', 'handChanged', 'terrainBox', 'known', 'reasons']);
const reviewedMenuGroups = new Set(['title', 'mods', 'volume', 'difficulty', 'controls', 'pick', 'choice', 'help', 'creator']);
const reviewedMenuLabels = new Set(['theirTurnChoices', 'theirTurnChoicesTip']);
const deckSaveStrings = new Set(['starter', 'creatorFolder', 'deckName', 'folderName', 'copyName']);
const displayLabels = new Set([
  'loadScreen', 'handWarn', 'handFullWarn', 'yourTurn', 'enemyTurn', 'win', 'lose', 'draw',
  'originalStats', 'replayButton', 'replayLost', 'replayDone', 'replayBad', 'saveReplay',
  'givenBy', 'effectDisabled', 'scout', 'pushedHome', 'gainedKeyword', 'paidLife', 'paidLifeHidden', 'countdown',
]);

export const messageSlots = text => [...text.matchAll(/\{\w+\}/g)].map(match => match[0]).sort();

export function uiDictionary(source) {
  const dictionaries = parseScript(source).body.map(statement => statement.expression).filter(expression =>
    expression?.type === 'AssignmentExpression' && expression.operator === '=' &&
    expression.left.type === 'MemberExpression' && !expression.left.computed &&
    expression.left.object.name === 'DL' && expression.left.property.name === 'S',
  );
  if (dictionaries.length !== 1 || dictionaries[0].right.type !== 'ObjectExpression') {
    throw new Error('Unexpected Duelist UI dictionary');
  }
  return dictionaries[0].right;
}

export function duelistDeckSaveSpans(source) {
  const decks = uiDictionary(source).properties.find(property => (property.key?.name ?? property.key?.value) === 'decks');
  return new Set(decks?.value.properties.filter(property => deckSaveStrings.has(property.key?.name ?? property.key?.value))
    .map(property => `${property.value.start + 1}:${property.value.end - 1}`) ?? []);
}

export function duelistTextSizeSpans(source) {
  const sizes = uiDictionary(source).properties.find(property => (property.key?.name ?? property.key?.value) === 'textSizes');
  if (sizes?.value.type !== 'ArrayExpression') throw new Error('Missing Duelist text-size setting keys');
  return new Set(sizes.value.elements.map(value => `${value.start + 1}:${value.end - 1}`));
}

export function duelistReasonFallbacks(source, rules) {
  const reasons = uiDictionary(source).properties.find(property => (property.key?.name ?? property.key?.value) === 'reasons')?.value;
  if (reasons?.type !== 'ObjectExpression' || !reasons.properties.length) throw new Error('Missing Duelist action refusal dictionary');
  const seen = new Set(reasons.properties.map(property => property.key?.name ?? property.key?.value));
  const insert = reasons.properties.at(-1).end;
  const entries = [];
  full(parseScript(rules), node => {
    if (node.type !== 'CallExpression' || node.callee.name !== 'no') return;
    const code = node.arguments[0];
    if (code?.type !== 'Literal' || typeof code.value !== 'string' || seen.has(code.value)) return;
    seen.add(code.value);
    entries.push({
      row: { id: `duelist-ui:reasons.${code.value}`, path: duelistStrings, start: insert, end: insert,
        line: reasons.loc.end.line, reason: 'duelist-action-refusal-fallback',
        context: { key: code.value, sourcePath: duelistRules, sourceLine: code.loc.start.line } },
      binding: { mode: 'duelist-refusal-fallback', pieces: [{ text: code.value }] },
    });
  });
  return entries;
}

export function* duelistUiBindings(source) {
  const ids = new Set();
  function* visit(value, path) {
    if (value.type === 'ObjectExpression') {
      for (const property of value.properties) {
        if (property.type !== 'Property' || property.computed || property.kind !== 'init') continue;
        const key = property.key.name ?? property.key.value;
        if (!path.length && !displayGroups.has(key) && !displayLabels.has(key) &&
            !reviewedMenuGroups.has(key) && !reviewedMenuLabels.has(key)) continue;
        if (path.length === 1 && path[0] === 'creator' && key !== 'check') continue;
        if (path.length === 1 && path[0] === 'decks' && deckSaveStrings.has(key)) continue;
        if (path.length === 1 && path[0] === 'known' && (key === 'paid' || key === 'hideCosts')) continue;
        // turnsLeft uses an English plural suffix and needs a locale-aware renderer.
        if (path.length === 1 && path[0] === 'countdown' && key !== 'card') continue;
        yield* visit(property.value, [...path, key]);
      }
    } else if (value.type === 'ArrayExpression' && path[0] === 'help') {
      for (const [index, child] of value.elements.entries()) {
        if (child) yield* visit(child, [...path, String(index)]);
      }
    } else if (value.type === 'Literal' && typeof value.value === 'string' && value.value.trim()) {
      const key = path.join('.');
      const id = `duelist-ui:${key}`;
      if (ids.has(id)) throw new Error(`Duplicate Duelist UI key: ${id}`);
      ids.add(id);
      const reviewedMenu = reviewedMenuGroups.has(path[0]) || reviewedMenuLabels.has(path[0]);
      const plain = reviewedMenu || ['known', 'terrainBox', 'reasons'].includes(path[0]);
      yield {
        row: { id, path: duelistStrings, start: value.start + 1, end: value.end - 1,
          line: value.loc.start.line, reason: 'duelist-ui-message', context: { key } },
        binding: { mode: 'js-message', pieces: [{ text: value.value }], placeholders: messageSlots(value.value),
          ...(plain && { plain: true }) },
      };
    }
  }
  yield* visit(uiDictionary(source), []);
}

export function duelistMenuLiterals(path, source, controls = new Set()) {
  const tree = parseScript(source);
  const literals = [];
  const aliases = new Set();
  full(tree, node => {
    if (node.type === 'VariableDeclarator' && node.id.name === 'ui') aliases.add(isUi(node.init));
    if (node.type === 'AssignmentExpression' && node.left.name === 'ui') aliases.add(isUi(node.right));
    if (node.params?.some(parameter => parameter.name === 'ui')) aliases.add(false);
  });
  function add(label) {
    if (label?.type === 'ConditionalExpression') {
      add(label.consequent);
      add(label.alternate);
    } else if (label?.type === 'Literal' && typeof label.value === 'string' && /\p{L}/u.test(label.value)) {
      literals.push({ start: label.start + 1, end: label.end - 1, line: label.loc.start.line, text: label.value });
    }
  }
  function preserve(node) {
    if (node?.type === 'Literal' && typeof node.value === 'string') controls.add(`${node.start + 1}:${node.end - 1}`);
    if (node?.type === 'ConditionalExpression') {
      preserve(node.consequent);
      preserve(node.alternate);
    }
    if (node?.type === 'BinaryExpression' && node.operator === '+') {
      preserve(node.left);
      preserve(node.right);
    }
  }
  const usesUiAlias = path === duelistTitle || path === duelistDom || aliases.has(true) && !aliases.has(false);
  fullAncestor(tree, (node, _, parents) => {
    if (node.type !== 'CallExpression' || node.callee.type !== 'MemberExpression' || node.callee.computed) return;
    const { object, property } = node.callee;
    if (isUi(object) || object.name === 'ui' && usesUiAlias) {
      if (property.name === 'el') {
        preserve(node.arguments[0]);
        preserve(node.arguments[1]);
      }
      if (path === duelistDom && !parents.some(parent =>
        parent.type === 'Property' && !parent.computed && parent.key?.name === 'help')) return;
      add(node.arguments[uiTextArguments.get(property.name)]);
    } else if (path === duelistTitle && object.name === 'window' && property.name === 'confirm') {
      add(node.arguments[0]);
    }
  });
  return literals;
}

export function duelistPhoneHelp(source) {
  const dictionary = uiDictionary(source);
  const valueFor = key => dictionary.properties.find(row => (row.key?.name ?? row.key?.value) === key)?.value;
  const replacements = valueFor('phoneWords');
  const help = valueFor('help');
  if (replacements?.type !== 'ArrayExpression' || help?.type !== 'ArrayExpression') {
    throw new Error('Missing Duelist phone help wording');
  }
  const wordSpans = new Set();
  const pairs = replacements.elements.map(pair => {
    if (pair?.type !== 'ArrayExpression' || pair.elements.length !== 2 ||
        pair.elements.some(node => node?.type !== 'Literal' || typeof node.value !== 'string')) {
      throw new Error('Unexpected Duelist phone wording pair');
    }
    for (const node of pair.elements) wordSpans.add(`${node.start + 1}:${node.end - 1}`);
    return pair.elements.map(node => node.value);
  });
  const entries = help.elements.flatMap((page, i) => {
    const lines = page.properties.find(row => row.key?.name === 'lines')?.value?.elements;
    if (!lines) throw new Error(`Missing Duelist help page: ${i}`);
    return lines.flatMap((line, j) => {
      if (line?.type !== 'Literal' || typeof line.value !== 'string') throw new Error('Unexpected Duelist help paragraph');
      const text = pairs.reduce((value, [before, after]) => value.replaceAll(before, after), line.value);
      if (text === line.value) return [];
      const key = `help.${i}.lines.${j}`;
      return [{
        row: { id: `duelist-ui:${key}.phone`, path: duelistStrings, start: line.start + 1, end: line.end - 1,
          line: line.loc.start.line, reason: 'duelist-ui-phone-help', context: { key, page: i, paragraph: j } },
        binding: { mode: 'duelist-phone-help', pieces: [{ text }], placeholders: messageSlots(text) },
      }];
    });
  });
  return { entries, wordSpans };
}

export function duelistPhoneHelpEdits(source, lines) {
  function insert(anchor, offset, value) {
    const at = source.indexOf(anchor);
    if (at < 0 || source.lastIndexOf(anchor) !== at) throw new Error(`Unexpected Duelist help renderer: ${anchor}`);
    const start = at + offset;
    return { start, end: start, value };
  }
  const dictionary = JSON.stringify(lines).replaceAll('<', '\\u003c');
  const help = 'help: function () {';
  const each = 'DL.S.help[i].lines.forEach(function (line';
  const paragraph = "ui.el('p', '', page, ";
  const formatter = paragraph + 'ui.phoneWords(line.replace(';
  return [
    insert(help, help.length, `\n    const vnrPhoneParagraphs = new Map(${dictionary});`),
    insert(each, each.length, ', index'),
    insert(formatter, 0,
      'const vnrPhoneParagraph = vnrPhoneParagraphs.get(i + ":" + index);\n        '),
    insert(formatter, paragraph.length,
      'ui.phone() && vnrPhoneParagraph !== undefined ? vnrPhoneParagraph.replace(/\\{(\\w+)\\}/g, (_, key) => fill[key]) : '),
  ];
}
