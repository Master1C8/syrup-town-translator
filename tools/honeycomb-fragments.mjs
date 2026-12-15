import { simple } from 'acorn-walk';
import { parseScript } from './source-syntax.mjs';
import { honeycombEffects, messageFor } from './honeycomb-display.mjs';
import { definitions } from './honeycomb-grouped.mjs';

const possession = [['your', '"your"'], ['subject', `who + "'s"`]];
const reviewed = new Map([
  ['valueArray', new Map([
    ['rank', possession], ['missingHealth', possession], ['healthFraction', possession],
  ])],
  ['effectArray', new Map([
    ['damage', [
      ['double', '"Double"'], ['triple', '"Triple"'], ['multiple', '"x" + multiple'],
      ['per', 'sum.termText + " damage" + object'], ['equal', '"damage" + object + " equal to " + sum.termText'],
    ]],
    ['damageIgnoringTemporary', [['self', '" to yourself"']]],
    ['loseHealth', [['plural', '" lose "'], ['singular', '" loses "']]],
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
      const expected = new Map(messages.map(([key, expression]) => [expression, key]));
      const found = new Set();
      const add = node => {
        const key = expected.get(source.slice(node.start, node.end));
        if (!key) return;
        if (found.has(key)) throw new Error('Duplicate Honeycomb fragment: ' + code + ':' + key);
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
