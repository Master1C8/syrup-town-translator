import { createHash } from 'node:crypto';
import { parseScript } from './source-syntax.mjs';

const directory = 'scripts/misc/honeycomb';
export const authoredTables = new Map([
  [`${directory}/honeycomb-content-cards.js`, 'cardArray'],
  [`${directory}/honeycomb-content-enemies.js`, 'enemyCardArray'],
  [`${directory}/honeycomb-content-tutorial.js`, 'tutorialEnemyCardArray'],
]);

const keyOf = property => property.type === 'Property' && !property.computed && property.kind === 'init'
  ? property.key.name ?? property.key.value : undefined;
const get = (object, key) => object?.type === 'ObjectExpression' ?
  object.properties.findLast(property => keyOf(property) === key)?.value : undefined;
const elements = node => node?.type === 'ArrayExpression' ? node.elements : [];
const tokenPattern = /\{(?:holderOf:\w+|\w+:-?\d+)\}/g;
const fingerprint = value => createHash('sha256').update(value).digest('hex');

function table(source, field) {
  const found = parseScript(source).body.map(statement => statement.expression).filter(expression =>
    expression?.type === 'AssignmentExpression' && expression.operator === '=' &&
    expression.left?.type === 'MemberExpression' && !expression.left.computed &&
    expression.left.object.name === 'honeycomb' && expression.left.property.name === field,
  );
  if (found.length !== 1 || found[0].right.type !== 'ArrayExpression') throw new Error(`Unexpected Honeycomb table: ${field}`);
  return found[0].right.elements;
}

export function authoredKeywordNames(cards) {
  return table(cards, 'cardTextKeywordLineArray').map(node => {
    if (node?.type !== 'Literal' || typeof node.value !== 'string') throw new Error('Invalid Honeycomb keyword line');
    return node.value;
  });
}

function authoredBody(source, keywords) {
  let extracted = false;
  const lines = source.split('\n').map(line => {
    const sentences = line.match(/[^.!?]+[.!?]*\s*/g) ?? [];
    return sentences.filter(sentence => {
      const clean = sentence.trim();
      const word = clean.replace(/\.$/u, '');
      if (clean === word || !keywords.includes(word)) return true;
      extracted = true;
      return false;
    }).join('').trim();
  }).filter(Boolean);
  return extracted ? lines.join('\n') : source;
}

export function staticText(node) {
  if (node?.type === 'Literal' && typeof node.value === 'string') {
    return { value: node.value, spans: [{ start: node.start + 1, end: node.end - 1 }] };
  }
  if (node?.type === 'TemplateLiteral' && !node.expressions.length) {
    return { value: node.quasis[0].value.cooked, spans: [{ start: node.start + 1, end: node.end - 1 }] };
  }
  if (node?.type !== 'BinaryExpression' || node.operator !== '+') return;
  const left = staticText(node.left);
  const right = staticText(node.right);
  if (left && right) return { value: left.value + right.value, spans: [...left.spans, ...right.spans] };
}

function* variants(card) {
  yield { definition: card, upgrade: 'base' };
  for (const [step, definition] of elements(get(card, 'upgradeArray')).entries()) {
    yield { definition, upgrade: String(step + 1) };
  }
  for (const path of elements(get(card, 'upgradePathArray'))) {
    const name = get(path, 'index')?.value;
    if (typeof name !== 'string') continue;
    for (const [step, definition] of elements(get(path, 'upgradeArray')).entries()) {
      yield { definition, upgrade: `${name}/${step + 1}` };
    }
  }
}

export function* authoredCardVariants(path, source, usedCodes) {
  for (const card of table(source, authoredTables.get(path))) {
    const code = get(card, 'index')?.value;
    if (typeof code !== 'string' || usedCodes.has(code)) continue;
    usedCodes.add(code);
    for (const { definition, upgrade } of variants(card)) {
      yield { code, upgrade, field: name => get(definition, name) };
    }
  }
}

export function authoredCardBindings(path, source, keywords, usedCodes = new Set()) {
  const groups = new Map();
  for (const { code, upgrade, field: valueOf } of authoredCardVariants(path, source, usedCodes)) {
    for (const field of ['text', 'noteText']) {
      const literal = valueOf(field);
      const message = staticText(literal);
      if (!message) continue;
      const authored = message.value;
      const body = field === 'text' ? authoredBody(authored, keywords) : authored;
      const clean = body.replace(tokenPattern, '');
      const placeholders = body.match(tokenPattern) ?? [];
      if (!/\p{L}/u.test(clean) || /[{}⟨⟩]/u.test(clean) || field === 'noteText' && placeholders.length) continue;
      const id = `honeycomb-card:${code}:${field}:${fingerprint(authored).slice(0, 20)}`;
      let group = groups.get(id);
      if (!group) {
        const pieces = body.split('\n').flatMap((part, index) => [
          ...(index ? [{ fixed: '\n' }] : []), part.trim() ? { text: part } : { fixed: part },
        ]);
        group = {
          row: {
            id, path, start: literal.start + 1, end: literal.end - 1, line: literal.loc.start.line,
            reason: 'honeycomb-authored-card-message', context: { card: code, field, upgrades: [] },
          },
          binding: { mode: 'honeycomb-authored-display', code, field, authored, pieces, placeholders, staticSpans: [] },
        };
        groups.set(id, group);
      } else if (group.binding.authored !== authored) throw new Error(`Honeycomb card ID collision: ${id}`);
      group.row.context.upgrades.push(upgrade);
      group.binding.staticSpans.push(...message.spans);
    }
  }
  return [...groups.values()];
}

export function authoredReplacement(row, binding, translated) {
  let index = 0;
  const body = binding.pieces.map(piece => piece.fixed ?? translated[index++]).join('');
  const matches = body.match(tokenPattern) ?? [];
  if (JSON.stringify([...matches].sort()) !== JSON.stringify([...binding.placeholders].sort()) ||
      /[{}⟨⟩]/u.test(body.replace(tokenPattern, ''))) {
    throw new Error(`Changed Honeycomb card tokens or injected markup: ${row.id}`);
  }
  const canonicalBody = binding.pieces.map(piece => piece.fixed ?? piece.text).join('');
  if (body !== canonicalBody) return {
    key: JSON.stringify([binding.code, binding.field, binding.authored]),
    text: body,
  };
}
