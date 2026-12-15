import { simple } from 'acorn-walk';
import { parseScript } from './source-syntax.mjs';
import { honeycombEffects, messageFor } from './honeycomb-display.mjs';
import { definitions } from './honeycomb-grouped.mjs';

const possession = [['your', '"your"'], ['subject', `who + "'s"`]];
const reviewed = new Map([
  ['valueArray', new Map([
    ['rank', possession], ['missingHealth', possession], ['healthFraction', possession],
    ['stat', [['default-subject', '"source"']]],
    ['sumOver', [['default-group', '"each of them"']]],
  ])],
  ['conditionArray', new Map([
    ['deckHasCards', [['one-card', '"a"']]],
    ['isDowned', [['default-target', '"target"']]],
    ['isBroken', [['default-target', '"target"']]],
    ['hasDebuff', [['default-target', '"target"']]],
    ['teammateBeaten', [['tag', '" that is a " + condition.tag']]],
  ])],
  ['effectArray', new Map([
    ['damage', [
      ['double', '"Double"'], ['triple', '"Triple"'], ['multiple', '"x" + multiple'],
      ['per', 'sum.termText + " damage" + object'], ['equal', '"damage" + object + " equal to " + sum.termText'],
    ]],
    ['damageIgnoringTemporary', [['self', '" to yourself"']]],
    ['loseHealth', [['plural', '" lose "'], ['singular', '" loses "']]],
    ['spendMechanic', [['all', '"all "']]],
    ['soothe', [['formula-target', '" from" + object'], ['amount-target', '" from" + object']]],
    ['shiftParty', [['command', '"Move"'], ['plural', '" move"'], ['singular', '" moves"']]],
    ['takeChest', [['relic', '" and " + relic.name + "."']]],
    ['duplicateCard', [['default-pile', '"hand"']]],
    ['drawCardsWhere', [['every', '"Draw every "'], ['count', '"Draw " + honeycomb.describeValue(entry.amount) + " "']]],
    ['transferStatuses', [
      ['move', '"Move all "'], ['copy', '"Copy all "'], ['giver', '"them"'],
      ['move-own', '"Move all your "'], ['copy-own', '"Copy all your "'],
    ]],
    ['branch', [['otherwise', '(thenText === "" ? "" : " ") + "Otherwise: " + elseText']]],
    ['upgradeTargetCard', [['levels', '" " + entry.levels + " times"']]],
    ['startCombat', [['unknown-encounter', '"something"']]],
    ['loseRelic', [['unknown-relic', '"a relic"']]],
  ])],
]);

export function honeycombFragmentBindings(source) {
  const tree = parseScript(source);
  const entries = [];
  for (const [table, scopes] of reviewed) {
    const records = definitions(tree, table);
    for (const [code, messages] of scopes) {
      const describe = records.get(code)?.properties.find(node => node.key?.name === 'describe')?.value;
      if (!describe?.body) throw new Error('Missing Honeycomb fragment descriptor: ' + code);
      const expected = new Map();
      for (const [key, expression] of messages) {
        const keys = expected.get(expression) ?? [];
        keys.push(key);
        expected.set(expression, keys);
      }
      const found = new Set();
      const add = node => {
        const expression = source.slice(node.start, node.end);
        const keys = expected.get(expression);
        if (!keys) return;
        const key = keys.shift();
        if (!key) throw new Error('Unexpected duplicate Honeycomb fragment: ' + code + ':' + expression);
        found.add(key);
        const { text, staticSpans, operands } = messageFor(node, source);
        const id = 'honeycomb-fragment:' + code + ':' + key;
        entries.push({
          row: { id, path: honeycombEffects, start: node.start, end: node.end, line: node.loc.start.line,
            reason: 'honeycomb-descriptor-fragment', context: { descriptor: code, fragment: key } },
          binding: { mode: 'honeycomb-effect-display', fragment: true, pieces: [{ text }], staticSpans, operands,
            placeholders: operands.map((_, index) => '{arg' + (index + 1) + '}') },
        });
      };
      simple(describe.body, { Literal: add, BinaryExpression: add });
      if (found.size !== messages.length) throw new Error('Missing reviewed Honeycomb fragments: ' + code);
    }
  }
  return entries;
}
