import { full } from 'acorn-walk';
import { honeycombEffects } from './honeycomb-display.mjs';
import { parseScript } from './source-syntax.mjs';

const kinds = new Map([['anyOf', { word: ' or ', type: 'disjunction' }], ['allOf', { word: ' and ', type: 'conjunction' }]]);
const grammar = [
  { key: 'compareMinimum', source: 'subject + (subject === "you" ? " have" : " has") + " any " + left',
    first: node => node.left.left.left, you: '{arg1} have any {arg2}', other: '{arg1} has any {arg2}' },
  { key: 'hasStatus', source: 'who + (who == "you" ? " have " : " has ") + (status == null ? condition.status : status.name)',
    first: node => node.left.left, you: '{arg1} have {arg2}', other: '{arg1} has {arg2}' },
];

function sites(source) {
  const program = parseScript(source);
  const definitions = program.body.find(({ expression }) => expression?.type === 'AssignmentExpression' &&
    expression.left.object?.name === 'honeycomb' && expression.left.property?.name === 'conditionArray')?.expression.right;
  if (definitions?.type !== 'ArrayExpression') throw new Error('Missing Honeycomb compound condition table');
  const lists = new Map();
  const clauses = new Map();
  const negation = [];
  for (const definition of definitions.elements) {
    const name = definition.properties.find(property => property.key?.name === 'index')?.value?.value;
    const body = definition.properties.find(property => property.key?.name === 'describe')?.value?.body;
    if (kinds.has(name)) {
      const returns = [];
      const joins = [];
      let child;
      const declaration = body.body.find(node => node.declarations?.some(row => row.id.name === 'textArray'));
      full(body, node => {
        if (node.type === 'ReturnStatement') returns.push(node.argument);
        if (node.type === 'CallExpression') {
          const original = source.slice(node.start, node.end);
          if (original === 'honeycomb.describeCondition(list[scanIndex])') child = node;
          if (node.callee.property?.name === 'join' && node.arguments[0]?.value === kinds.get(name).word) joins.push(node.arguments[0]);
        }
      });
      const count = name === 'anyOf' ? 2 : 1;
      if (!declaration || !child || returns.length !== count || joins.length !== count) {
        throw new Error(`Unexpected Honeycomb compound condition: ${name}`);
      }
      lists.set(name, { body, declaration, returns, joins, child });
    }
    if (name === 'not') {
      full(body, node => {
        if (node.type === 'CallExpression' && source.slice(node.start, node.end) === 'honeycomb.describeCondition(condition.condition)') negation.push(node);
      });
    }
    if (name === 'compare' || name === 'hasStatus') {
      const spec = grammar.find(row => row.key === (name === 'compare' ? 'compareMinimum' : name));
      full(body, node => {
        if (node.type === 'BinaryExpression' && source.slice(node.start, node.end) === spec.source) clauses.set(spec.key, node);
      });
    }
  }
  if (lists.size !== kinds.size || clauses.size !== grammar.length || negation.length !== 1) {
    throw new Error('Incomplete Honeycomb compound or grammatical condition sources');
  }
  return { lists, clauses, not: negation[0] };
}

export function compoundConditionBindings(source) {
  const { lists, clauses } = sites(source);
  const entries = [];
  const protectedJoins = [];
  for (const [key, { body, joins, returns }] of lists) {
    const staticSpans = joins.map(node => ({ start: node.start + 1, end: node.end - 1 }));
    if (key === 'anyOf') {
      for (const node of returns) full(node, part => {
        if (part.type === 'Literal' && [' are ', ' is '].includes(part.value)) {
          staticSpans.push({ start: part.start + 1, end: part.end - 1 });
        }
      });
    }
    for (const node of returns) {
      protectedJoins.push({ id: `honeycomb-condition-list:${key}:${node.start}:canonical`, path: honeycombEffects,
        start: node.start, end: node.end, raw: source.slice(node.start, node.end),
        role: 'preserve-exactly', reason: 'canonical-honeycomb-condition-join' });
    }
    entries.push({ row: { id: `honeycomb-condition-list:${key}`, path: honeycombEffects, start: body.start, end: body.end,
      line: body.loc.start.line, reason: 'honeycomb-condition-list', context: { key, operator: kinds.get(key).type } },
    binding: { mode: 'honeycomb-condition-list', pieces: [{ text: '{conditions}' }], placeholders: ['{conditions}'], staticSpans } });
  }
  for (const spec of grammar) {
    const node = clauses.get(spec.key);
    for (const [form, text] of [['you', spec.you], ['other', spec.other]]) {
      const staticSpans = [];
      full(node, part => {
        if (part.type === 'Literal' && (typeof part.value === 'string') &&
            (part.value === (form === 'you' ? ' have' : ' has') || part.value === (form === 'you' ? ' have ' : ' has ') ||
            (form === 'other' && part.value === ' any '))) staticSpans.push({ start: part.start + 1, end: part.end - 1 });
      });
      entries.push({ row: { id: `honeycomb-condition-grammar:${spec.key}:${form}`, path: honeycombEffects, start: node.start, end: node.end,
        line: node.loc.start.line, reason: 'honeycomb-condition-grammar', context: { key: spec.key, form } },
      binding: { mode: 'honeycomb-condition-grammar', pieces: [{ text }], placeholders: ['{arg1}', '{arg2}'], staticSpans } });
    }
  }
  return { entries, protectedJoins };
}

export function compoundConditionReplacement(row, binding, text) {
  if (text === binding.pieces[0].text) return undefined;
  const matches = text.match(/\{(?:conditions|arg[12])\}/g) ?? [];
  if (JSON.stringify(matches.sort()) !== JSON.stringify(binding.placeholders) || /[{}⟨⟩<>]/u.test(text.replace(/\{(?:conditions|arg[12])\}/g, ''))) {
    throw new Error(`Changed Honeycomb compound condition placeholders: ${row.id}`);
  }
  const { key, form } = row.context;
  return [form === undefined ? key : `${key}:${form}`, text.trim()];
}

export function compoundConditionEdits(source, listFormats, grammarFormats, locale) {
  const { lists, clauses, not } = sites(source);
  const edits = [];
  const insert = (start, value, order) => edits.push({ start, end: start, value, order });
  const data = JSON.stringify([...listFormats, ...grammarFormats]).replaceAll('<', '\\u003c');
  const at = source.indexOf('honeycomb.conditionArray = [');
  if (at < 0) throw new Error('Missing Honeycomb compound condition insertion point');
  insert(at, `const vnrHcConditionFormats = new Map(${data});
function vnrHcConditionItem(items, condition, read) {
  if (!items) return read();
  const { original, frames } = vnrHcCollect(read, true);
  const localized = typeof original === 'string' ? vnrHcFinish(original, frames, true) : original;
  const operator = condition?.conditionArray?.length > 1 ? condition.index : null;
  items.push({ original, localized, operator, inverted: condition?.invert === true });
  return original;
}
const vnrHcConditionLists = typeof Intl.ListFormat === 'function' ? {
  anyOf: new Intl.ListFormat(${JSON.stringify(locale)}, { type: 'disjunction' }),
  allOf: new Intl.ListFormat(${JSON.stringify(locale)}, { type: 'conjunction' }),
} : {};
function vnrHcConditionList(key, items, invert, english) {
  if (!items?.length || items.some(item => typeof item.original !== 'string' || !item.original.trim())) return english;
  const list = items.map(({ localized, operator, inverted }) =>
    (operator === 'anyOf' || operator === 'allOf') && (operator !== key || inverted) ? '(' + localized + ')' : localized);
  const formatter = vnrHcConditionLists[key];
  const conditions = formatter ? formatter.format(list) : list.join(key === 'anyOf' ? ' or ' : ' and ');
  const pattern = vnrHcConditionFormats.get(key) ?? '{conditions}';
  const rendered = pattern.replace('{conditions}', () => conditions);
  const localized = invert && items.length > 1 ? '(' + rendered + ')' : rendered;
  if (english !== localized) vnrHcFrames.push({ english, localized });
  return english;
}
function vnrHcCompoundNegation(condition, read) {
  if (!vnrHcFrames || !['anyOf', 'allOf'].includes(condition?.index) || !(condition.conditionArray?.length > 1)) return read();
  const { original, frames } = vnrHcCollect(read, true);
  if (original) vnrHcFrames.push({ english: original, localized: '(' + vnrHcFinish(original, frames, true) + ')' });
  return original;
}
function vnrHcConditionGrammar(key, english, values, stockYou, stockOther) {
  if (!values) return english;
  const you = values[0] === 'you';
  const pattern = vnrHcConditionFormats.get(key + ':' + (you ? 'you' : 'other'));
  return pattern === undefined ? english :
    vnrHcDescribe(pattern, english, values, vnrHcFrames, you ? stockYou : stockOther);
}
`);
  for (const [key, { declaration, child, returns }] of lists) {
    insert(declaration.end, '\n    const vnrHcItems = vnrHcFrames ? [] : null;');
    insert(child.start, 'vnrHcConditionItem(vnrHcItems, list[scanIndex], () => ');
    insert(child.end, ')');
    for (const node of returns) {
      insert(node.start, `vnrHcConditionList(${JSON.stringify(key)}, vnrHcItems, condition.invert, `);
      insert(node.end, ')');
    }
  }
  insert(not.start, 'vnrHcCompoundNegation(condition.condition, () => ', 1);
  insert(not.end, ')', -1);
  const active = new Set(grammarFormats.map(([key]) => key.split(':')[0]));
  for (const spec of grammar) {
    if (!active.has(spec.key)) continue;
    const node = clauses.get(spec.key);
    insert(node.start, '(() => { const vnrHcValues = vnrHcFrames ? [] : null; const english = (', -1);
    for (const [index, operand] of [spec.first(node), node.right].entries()) {
      insert(operand.start, `vnrHcCapture(vnrHcValues, ${index}, (`);
      insert(operand.end, '))');
    }
    insert(node.end, `); return vnrHcConditionGrammar(${JSON.stringify(spec.key)}, english, vnrHcValues, ${JSON.stringify(spec.you)}, ${JSON.stringify(spec.other)}); })()`, 1);
  }
  return edits;
}
