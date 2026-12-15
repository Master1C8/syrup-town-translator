import { parseScript } from './source-syntax.mjs';

export const duelistStrings = 'scripts/misc/duelist/engine/js/core/strings.js';

// These groups feed display consumers such as ui/log.js and ui/faces.js.
// Other groups also feed save migrations, deck creation and rule authoring.
const displayGroups = new Set(['log', 'facesCompare', 'helpPhone']);
const displayLabels = new Set([
  'loadScreen', 'handWarn', 'handFullWarn', 'yourTurn', 'enemyTurn', 'win', 'lose', 'draw',
  'originalStats', 'replayButton', 'replayLost', 'replayDone', 'replayBad', 'saveReplay',
  'givenBy',
]);

export const messageSlots = text => [...text.matchAll(/\{\w+\}/g)].map(match => match[0]).sort();

export function* duelistUiBindings(source) {
  const dictionaries = parseScript(source).body.map(statement => statement.expression).filter(expression =>
    expression?.type === 'AssignmentExpression' && expression.operator === '=' &&
    expression.left.type === 'MemberExpression' && !expression.left.computed &&
    expression.left.object.name === 'DL' && expression.left.property.name === 'S',
  );
  if (dictionaries.length !== 1 || dictionaries[0].right.type !== 'ObjectExpression') {
    throw new Error('Unexpected Duelist UI dictionary');
  }
  const ids = new Set();
  function* visit(object, path) {
    for (const property of object.properties) {
      if (property.type !== 'Property' || property.computed || property.kind !== 'init') continue;
      const key = property.key.name ?? property.key.value;
      const value = property.value;
      const parts = [...path, key];
      if (!path.length && !displayGroups.has(key) && !displayLabels.has(key)) continue;
      if (value.type === 'ObjectExpression') yield* visit(value, parts);
      if (value.type !== 'Literal' || typeof value.value !== 'string' || !value.value.trim()) continue;
      const id = `duelist-ui:${parts.join('.')}`;
      if (ids.has(id)) throw new Error(`Duplicate Duelist UI key: ${id}`);
      ids.add(id);
      yield {
        row: {
          id, path: duelistStrings, start: value.start + 1, end: value.end - 1,
          line: value.loc.start.line, reason: 'duelist-ui-message', context: { key: parts.join('.') },
        },
        binding: { mode: 'js-message', pieces: [{ text: value.value }], placeholders: messageSlots(value.value) },
      };
    }
  }
  yield* visit(dictionaries[0].right, []);
}
