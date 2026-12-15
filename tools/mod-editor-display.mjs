import { parseScript } from './source-syntax.mjs';

const fieldLabels = ['label', 'x_label', 'y_label', 'display'];
const dropdowns = new Set(['dropdown', 'dropdownCustom', 'dropdownNoRefresh']);

function property(node, name) {
  if (node?.type !== 'ObjectExpression') return;
  return node.properties.find(field => field.type === 'Property' && !field.computed &&
    (field.key.name ?? field.key.value) === name)?.value;
}

export function modEditorLabels(source) {
  const config = parseScript(source).body.flatMap(node => node.declarations ?? [])
    .find(node => node.id.name === 'tabConfig')?.init;
  if (config?.type !== 'ObjectExpression') throw new Error('Missing v14 mod editor schema');
  const spans = new Map();
  function add(node) {
    if (node?.type !== 'Literal' || typeof node.value !== 'string' ||
        !/\p{L}/u.test(node.value) || /[<>&{}]/u.test(node.value)) return;
    spans.set(`${node.start + 1}:${node.end - 1}`, node.value);
  }
  for (const { value: tab } of config.properties) {
    const card = property(tab, 'card');
    for (const mode of ['overview', 'editor']) {
      const fields = property(card, mode);
      if (fields?.type !== 'ArrayExpression') continue;
      for (const field of fields.elements) {
        for (const key of fieldLabels) {
          const value = property(field, key);
          add(key === 'display' && value?.type === 'ArrowFunctionExpression' ? value.body : value);
        }
        const options = property(field, 'options');
        const values = property(field, 'values');
        // createInputFromType sends the option label to textContent and the separate value to storage.
        if (dropdowns.has(property(field, 'inputType')?.value) && options?.type === 'ArrayExpression' &&
            values?.type === 'ArrayExpression' && options.elements.length === values.elements.length) {
          for (const option of options.elements) add(option);
        }
      }
    }
  }
  return spans;
}
