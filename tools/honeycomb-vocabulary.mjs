import { honeycombEffects, messageFor } from './honeycomb-display.mjs';
import { parseScript } from './source-syntax.mjs';

function displayAssignment(program, name) {
  const match = program.body.find(({ expression }) => expression?.type === 'AssignmentExpression' &&
    expression.left.object?.name === 'honeycomb' && expression.left.property?.name === name);
  if (!match) throw new Error(`Missing Honeycomb vocabulary source: ${name}`);
  return match.expression.right;
}

const propertyName = node => node.key?.name ?? node.key?.value;

export function honeycombVocabularyBindings(source) {
  const program = parseScript(source);
  const units = displayAssignment(program, 'collectionUnitMap');
  const entries = [];
  const preserved = [{ id: 'honeycomb-unit:canonical-table', path: honeycombEffects, start: units.start, end: units.end,
    raw: source.slice(units.start, units.end), role: 'preserve-exactly', reason: 'canonical-honeycomb-collection-words' }];
  for (const collection of units.properties) {
    const key = propertyName(collection);
    for (const field of collection.value.properties) {
      const form = propertyName(field);
      const node = field.value;
      if (!['singular', 'plural'].includes(form) || node.type !== 'Literal' || typeof node.value !== 'string') {
        throw new Error(`Unexpected Honeycomb collection unit: ${key}.${form}`);
      }
      const start = node.start + 1;
      const end = node.end - 1;
      entries.push({ row: { id: `honeycomb-unit:${key}:${form}`, path: honeycombEffects, start, end,
        line: node.loc.start.line, reason: 'honeycomb-collection-unit', context: { collection: key, form } },
      binding: { mode: 'honeycomb-collection-unit', pieces: [{ text: node.value }], staticSpans: [{ start, end }] } });
    }
  }
  const who = displayAssignment(program, 'describeWho');
  const subjects = new Map([['"you"', 'source'], ['"the target"', 'target'], ['"the " + modeIndex', 'unknown']]);
  for (const statement of who.body.body) {
    const node = statement.argument ?? statement.consequent?.argument;
    if (!node) continue;
    const key = subjects.get(source.slice(node.start, node.end));
    if (!key) continue;
    const { text, staticSpans, operands } = messageFor(node, source);
    entries.push({ row: { id: `honeycomb-subject:${key}`, path: honeycombEffects, start: node.start, end: node.end,
      line: node.loc.start.line, reason: 'honeycomb-subject-message', context: { subject: key } },
    binding: { mode: 'honeycomb-effect-display', pieces: [{ text }], staticSpans, operands,
      placeholders: operands.map((_, index) => `{arg${index + 1}}`) } });
  }
  if (entries.filter(({ row }) => row.context.subject).length !== subjects.size) throw new Error('Unexpected Honeycomb subject wording');
  return { entries, preserved };
}

export function honeycombUnitReplacement(row, binding, text) {
  if (text === binding.pieces[0].text) return undefined;
  if (/[{}⟨⟩<>]/u.test(text)) throw new Error(`Injected markup in Honeycomb collection unit: ${row.id}`);
  return [`${row.context.collection}:${row.context.form}`, text.trim()];
}

export function honeycombVocabularyEdits(source, units, subjects) {
  const edits = [];
  if (subjects) {
    const { body } = displayAssignment(parseScript(source), 'describeWho');
    edits.push({ start: body.start + 1, end: body.start + 1, value: '\n  return vnrHcPhrase(() => {' },
      { start: body.end - 1, end: body.end - 1, value: '  });\n' });
  }
  if (!units.length) return edits;
  const map = JSON.stringify(units).replaceAll('<', '\\u003c');
  const at = source.indexOf('honeycomb.collectionUnitMap = {');
  if (at < 0) throw new Error('Missing Honeycomb collection unit table');
  edits.push({ start: at, end: at, value: `const vnrHcUnits = new Map(${map});
function vnrHcUnit(collection, form, english) {
  const localized = vnrHcUnits.get(collection + ':' + form);
  if (vnrHcFrames && localized !== undefined) vnrHcFrames.push({ english, localized });
  return english;
}
` });
  for (const form of ['singular', 'plural']) {
    const anchor = `unit.${form}`;
    const start = source.indexOf(anchor);
    if (start < 0 || start !== source.lastIndexOf(anchor)) throw new Error(`Unexpected Honeycomb collection unit caller: ${form}`);
    edits.push({ start, end: start, value: `vnrHcUnit(value.collection, ${JSON.stringify(form)}, ` },
      { start: start + anchor.length, end: start + anchor.length, value: ')', order: -1 });
  }
  return edits;
}
