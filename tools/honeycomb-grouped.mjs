import { fullAncestor } from 'acorn-walk';
import { parseScript } from './source-syntax.mjs';
import { honeycombEffects } from './honeycomb-display.mjs';

export const honeycombStatuses = 'scripts/misc/honeycomb/honeycomb-content-statuses.js';

const recipes = [
  ['apply', 'Apply {list}.'],
  ['apply-target', 'Apply {list} to {target}.'],
  ['damage', 'Deal {damage} damage and apply {list}.'],
  ['damage-target', 'Deal {damage} damage to {target} and apply {list}.'],
  ['lust-part', '{amount} Lust'],
  ['status-part', '{amount} {status}'],
  ['temporary-status-part', '{amount} temporary {status}'],
];

const keyOf = property => property.type === 'Property' && !property.computed && property.kind === 'init'
  ? property.key.name ?? property.key.value : undefined;
const get = (object, key) => object?.type === 'ObjectExpression'
  ? object.properties.findLast(property => keyOf(property) === key)?.value : undefined;
const literal = node => node?.type === 'Literal' && typeof node.value === 'string';
const member = (node, object, property) => node?.type === 'MemberExpression' && !node.computed &&
  node.object.name === object && node.property.name === property;

export function definitions(program, field) {
  const result = new Map();
  fullAncestor(program, node => {
    let entries;
    if (node.type === 'AssignmentExpression' && node.operator === '=' && member(node.left, 'honeycomb', field) &&
        node.right.type === 'ArrayExpression') entries = node.right.elements;
    if (node.type === 'CallExpression' && node.callee.type === 'MemberExpression' && !node.callee.computed &&
        member(node.callee.object, 'honeycomb', field) && node.callee.property.name === 'push') entries = node.arguments;
    for (const entry of entries ?? []) {
      const id = get(entry, 'index');
      if (literal(id) && !result.has(id.value)) result.set(id.value, entry);
    }
  });
  return result;
}

export function expandedTargetText(text, relationWords) {
  return text.replace(/\{(one|bare|many|others|One|Bare|Many|Others)\}/g, (match, key) => {
    const word = get(relationWords, key.toLowerCase());
    if (!literal(word)) return match;
    return key[0] === key[0].toUpperCase() ? word.value[0].toUpperCase() + word.value.slice(1) : word.value;
  });
}

const placeholders = text => text.match(/\{[a-z]+\}/g) ?? [];

function term(path, node, id, original, kind, context) {
  return {
    row: {
      id, path, start: node.start + 1, end: node.end - 1, line: node.loc.start.line,
      reason: 'honeycomb-group-vocabulary', context,
    },
    binding: { mode: 'honeycomb-grouped', kind, key: id, original, pieces: [{ text: original }], placeholders: [] },
  };
}

export function groupedBindings(effects, statuses) {
  const program = parseScript(effects);
  const run = program.body.find(statement => member(statement.expression?.left, 'honeycomb', 'describeInflictionRun'));
  if (!run) throw new Error('Honeycomb grouped description definition missing');
  const result = recipes.map(([key, text]) => ({
    row: {
      id: `honeycomb-grouped:${key}`, path: honeycombEffects, start: run.start, end: run.end,
      line: run.loc.start.line, reason: 'honeycomb-grouped-recipe', context: { group: key },
    },
    binding: { mode: 'honeycomb-grouped', kind: 'recipe', key, original: text, pieces: [{ text }], placeholders: placeholders(text) },
  }));
  const words = definitions(program, 'teamWordArray');
  for (const [mode, definition] of definitions(program, 'targetModeArray')) {
    const object = get(definition, 'textObject');
    if (!literal(object) || !object.value.trim()) continue;
    const relation = get(definition, 'relation')?.value;
    for (const side of ['ally', 'enemy']) {
      const relationWords = get(words.get(side), relation);
      const original = expandedTargetText(object.value, relationWords);
      if (/[{}⟨⟩\r\n]/u.test(original)) continue;
      const key = `${mode}:${side}`;
      result.push(term(honeycombEffects, object, `honeycomb-group-target:${key}`, original, 'target', { mode, side }));
      result.push(term(honeycombEffects, object, `honeycomb-group-recipient:${key}`, `to ${original}`, 'recipient', { mode, side }));
    }
  }
  for (const [status, definition] of definitions(parseScript(statuses), 'statusArray')) {
    const name = get(definition, 'name');
    if (get(definition, 'isDebuff')?.value !== true || !literal(name) || !name.value.trim() ||
        /[{}⟨⟩\r\n]/u.test(name.value)) continue;
    result.push(term(honeycombStatuses, name, `honeycomb-group-status:${status}`, name.value, 'status', { status }));
  }
  return result;
}

export function groupedReplacement(row, binding, translated) {
  if (translated === binding.original) return;
  const matches = placeholders(translated);
  if (JSON.stringify(matches.sort()) !== JSON.stringify(binding.placeholders.slice().sort()) ||
      /[{}⟨⟩<>]/u.test(translated.replace(/\{[a-z]+\}/g, ''))) {
    throw new Error(`Changed Honeycomb grouped placeholders or injected markup: ${row.id}`);
  }
  return binding.kind === 'recipe' ? [binding.key, translated] : [binding.key, [binding.original, translated]];
}

export function vnrHcFormatGroup(config, locale, partArray, entryArray, target, targetMode, side, read) {
  // The source supplies all numeric values and decides which entries belong together.
  // A named target arrives with the original fixed preposition of describeObject("to").
  if (partArray.length !== entryArray.length || partArray.length < 2 ||
      typeof target !== 'string' || (target !== '' && !target.startsWith(' to '))) return;
  const damage = partArray[0].damage === true ? partArray[0].text : null;
  const key = (damage === null ? 'apply' : 'damage') + (target ? '-target' : '');
  const recipe = config.recipe.get(key);
  let changed = recipe !== undefined;
  const readTerm = (terms, key, source) => {
    const pair = terms.get(key);
    return pair?.[0] === source ? pair[1] : source;
  };
  const render = (format, values) => format.replace(/\{([a-z]+)\}/g, (_, name) => values[name]);
  const list = [];
  for (let index = damage === null ? 0 : 1; index < partArray.length; index++) {
    const entry = entryArray[index];
    const part = partArray[index];
    if (!entry || part.damage === true || typeof part.text !== 'string') return;
    if (entry.index === 'lust') {
      const suffix = ' ' + read.keyword('lust');
      const segment = config.recipe.get('lust-part');
      if (!part.text.endsWith(suffix)) return;
      list.push(segment ? render(segment, { amount: part.text.slice(0, -suffix.length) }) : part.text);
      changed ||= segment !== undefined;
    } else if (entry.index === 'applyStatus') {
      const name = read.status(entry.status);
      if (typeof name !== 'string' || !name) return;
      const temporary = entry.temporary === true;
      const suffix = ' ' + (temporary ? read.keyword('temporaryStatus') + ' ' : '') + name;
      const segment = config.recipe.get(temporary ? 'temporary-status-part' : 'status-part');
      if (!part.text.endsWith(suffix)) return;
      const status = readTerm(config.status, 'honeycomb-group-status:' + entry.status, name);
      list.push(segment ? render(segment, { amount: part.text.slice(0, -suffix.length), status })
        : part.text.slice(0, -name.length) + status);
      changed ||= segment !== undefined || status !== name;
    } else return;
  }
  const mode = typeof targetMode === 'string' ? targetMode : targetMode?.index;
  const sourceTarget = target ? target.slice(4) : '';
  const targetKey = mode + ':' + (side ?? 'ally');
  let targetText = target ? readTerm(config.target, 'honeycomb-group-target:' + targetKey, sourceTarget) : '';
  if (target && recipe && config.recipient?.size) {
    const recipient = config.recipient.get('honeycomb-group-recipient:' + targetKey);
    if (recipient?.[0] !== target.slice(1)) return;
    targetText = recipient[1];
  }
  const targetClause = target && !recipe ? read.targetClause?.(sourceTarget, targetMode, side) : undefined;
  if (!changed && targetText === sourceTarget && (targetClause === undefined || targetClause === 'to ' + sourceTarget)) return;
  let listText = list[0];
  if (list.length > 1) {
    if (recipe && typeof Intl.ListFormat !== 'function') return;
    listText = recipe ? new Intl.ListFormat(locale, { type: 'conjunction' }).format(list)
      : list.slice(0, -1).join(', ') + ' and ' + list[list.length - 1];
  }
  const format = recipe ?? (targetClause === undefined ? config.english.get(key) : config.english.get(key).replace('to {target}', '{clause}'));
  return render(format, { damage, list: listText, target: targetText, clause: targetClause });
}

export function groupedRendererEdits(source, config, locale) {
  const program = parseScript(source);
  const run = program.body.find(statement => member(statement.expression?.left, 'honeycomb', 'describeInflictionRun'));
  const statements = run?.expression.right?.body?.body ?? [];
  const text = statements.find(node => node.type === 'VariableDeclaration' && node.declarations[0]?.id.name === 'text');
  const ending = statements.at(-1);
  const targets = [];
  if (text) fullAncestor(text, node => {
    if (node.type === 'CallExpression' && member(node.callee, 'honeycomb', 'describeObject') &&
        node.arguments[0]?.name === 'firstContext' && node.arguments[1]?.value === 'to') targets.push(node);
  });
  if (targets.length !== 2 || ending?.type !== 'ReturnStatement' ||
      !/return\s*\{\s*text:\s*text,\s*count:\s*partArray\.length\s*\}/.test(source.slice(ending.start, ending.end))) {
    throw new Error('Unexpected Honeycomb grouped effect formatter');
  }
  const json = JSON.stringify({ ...config, english: recipes }).replaceAll('<', '\\u003c');
  return [
    { start: run.start, end: run.start, value: `
${vnrHcFormatGroup.toString()}
const vnrHcGroupConfig = Object.fromEntries(Object.entries(${json}).map(([key, entries]) => [key, new Map(entries)]));
` },
    { start: text.start, end: text.start, value: 'let vnrHcGroupTarget;\n\t' },
    ...targets.flatMap(({ start, end }) => [
      { start, end: start, value: '(vnrHcGroupTarget = ' },
      { start: end, end, value: ')' },
    ]),
    { start: ending.start, end: ending.start, value: `if (vnrHcFrames) {
      const localized = vnrHcFormatGroup(vnrHcGroupConfig, ${JSON.stringify(locale)}, partArray,
        effectArray.slice(startIndex, startIndex + partArray.length), vnrHcGroupTarget, firstContext.targetMode,
        firstContext.userSide, {
          keyword: key => honeycomb.keywordName(key),
          status: key => honeycomb.findDefinition(honeycomb.statusArray, key)?.name,
          targetClause: (english, mode, side) =>
            typeof vnrHcTargetClause === 'function' ? vnrHcTargetClause(english, mode, side, 'to') : undefined,
        });
      if (localized !== undefined) vnrHcFrames.push({ english: text, localized });
    }
    ` },
  ];
}
