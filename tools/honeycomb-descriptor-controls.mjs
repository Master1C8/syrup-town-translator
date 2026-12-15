import { simple } from 'acorn-walk';
import { parseScript } from './source-syntax.mjs';
import { definitions } from './honeycomb-grouped.mjs';

const selectors = new Map([
  ['describeAmount', [3, new Set(['damage', 'temporaryHealth', 'lust']), 'honeycomb-preview-amount-kind']],
  ['describeWho', [1, new Set(['target']), 'honeycomb-subject-selector']],
  ['describeWhoIs', [1, new Set(['target']), 'honeycomb-subject-selector']],
  ['describeObject', [1, new Set(['to', 'on', 'from']), 'honeycomb-target-preposition-selector']],
  ['keywordName', [0, new Set(['temporaryHealth', 'lust']), 'honeycomb-keyword-selector']],
]);

export function honeycombDescriptorControls(source) {
  const tree = parseScript(source);
  const gatherLust = definitions(tree, 'effectArray').get('gatherLust');
  const controls = new Map();
  simple(tree, {
    ObjectExpression(node) {
      const property = name => node.properties.find(part => part.key?.name === name)?.value;
      if (!gatherLust || node.start <= gatherLust.start || property('index')?.value !== 'gatherLust') return;
      const body = property('describe')?.body;
      if (!body) return;
      simple(body, {
        Literal(literal) {
          if (['The target', ' takes all the Lust of the rest of their party.'].includes(literal.value)) {
            controls.set(`${literal.start + 1}:${literal.end - 1}`, 'shadowed-honeycomb-effect-description');
          }
        },
      });
    },
    CallExpression(node) {
      const { callee } = node;
      if (callee.type !== 'MemberExpression' || callee.computed || callee.object.name !== 'honeycomb') return;
      const selector = selectors.get(callee.property.name);
      if (!selector) return;
      const [index, values, reason] = selector;
      const argument = node.arguments[index];
      if (argument?.type === 'Literal' && values.has(argument.value)) {
        controls.set(`${argument.start + 1}:${argument.end - 1}`, reason);
      }
    },
  });
  return controls;
}
