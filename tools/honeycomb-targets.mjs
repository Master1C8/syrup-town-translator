import { parseScript } from './source-syntax.mjs';
import { honeycombEffects } from './honeycomb-display.mjs';
import { definitions, expandedTargetText } from './honeycomb-grouped.mjs';

const fields = ['name', 'textObject', 'textSubject', 'badge'];
export const honeycombAim = 'scripts/misc/honeycomb/honeycomb-scene-combat.js';
const prefixes = new Map([['bare', '{target}'], ['to', 'to {target}'], ['from', 'from {target}'], ['on', 'on {target}']]);
const get = (object, key) => object?.properties?.findLast(property => !property.computed &&
  (property.key.name ?? property.key.value) === key)?.value;

export function targetDisplayBindings(source) {
  const program = parseScript(source);
  const entries = [];
  const preserved = [];
  const teams = definitions(program, 'teamWordArray');
  for (const [side, node] of teams) {
    preserved.push({ id: `honeycomb-target-team:${side}:canonical`, path: honeycombEffects, start: node.start, end: node.end,
      raw: source.slice(node.start, node.end), role: 'preserve-exactly', reason: 'canonical-honeycomb-target-team' });
  }
  for (const [mode, definition] of definitions(program, 'targetModeArray')) {
    const relation = get(definition, 'relation')?.value;
    for (const field of fields) {
      const node = get(definition, field);
      if (node?.type !== 'Literal' || typeof node.value !== 'string' || !node.value.trim()) continue;
      const start = node.start + 1;
      const end = node.end - 1;
      preserved.push({ id: `honeycomb-target:${mode}:${field}:canonical`, path: honeycombEffects, start, end, raw: source.slice(start, end),
        role: 'preserve-exactly', reason: mode === 'eventSubject' ? 'honeycomb-event-target-name-token' : 'canonical-honeycomb-target-field' });
      if (field === 'textObject') continue; // The existing grouped target entries also supply ordinary object labels.
      for (const [side, vocabulary] of teams) {
        const text = expandedTargetText(node.value, get(vocabulary, relation));
        if (/[{}⟨⟩\r\n]/u.test(text)) continue;
        entries.push({ row: { id: `honeycomb-target:${mode}:${field}:${side}`, path: honeycombEffects, start, end,
          line: node.loc.start.line, reason: 'honeycomb-target-label', context: { mode, field, side } },
        binding: { mode: 'honeycomb-target-label', pieces: [{ text }] } });
      }
    }
  }
  const anchor = source.indexOf('honeycomb.describeObject = function');
  if (anchor < 0 || teams.size !== 2) throw new Error('Unexpected Honeycomb target vocabulary');
  for (const [key, text] of prefixes) {
    entries.push({ row: { id: `honeycomb-target-phrase:${key}`, path: honeycombEffects, start: anchor, end: anchor,
      line: source.slice(0, anchor).split('\n').length, reason: 'honeycomb-target-phrase', context: { preposition: key } },
    binding: { mode: 'honeycomb-target-phrase', pieces: [{ text }], placeholders: ['{target}'] } });
  }
  return { entries, preserved };
}

export function targetDisplayReplacement(row, binding, text) {
  if (text === binding.pieces[0].text) return undefined;
  if (binding.mode === 'honeycomb-target-phrase') {
    if ((text.match(/\{target\}/g)?.length ?? 0) !== 1 || /[{}⟨⟩<>]/u.test(text.replace('{target}', ''))) {
      throw new Error(`Changed Honeycomb target placeholder: ${row.id}`);
    }
    return [row.context.preposition, text.trim()];
  }
  if (/[{}⟨⟩<>]/u.test(text)) throw new Error(`Injected markup in Honeycomb target label: ${row.id}`);
  const { mode, field, side } = row.context;
  return [JSON.stringify([mode, field, side]), [binding.pieces[0].text, text.trim()]];
}

export function aimDisplayBindings(source) {
  const table = parseScript(source).body.find(({ expression }) => expression?.type === 'AssignmentExpression' &&
    expression.left.object?.object?.name === 'honeycomb' && expression.left.object.property?.name === 'combatScene' &&
    expression.left.property?.name === 'refusalTextArray')?.expression.right;
  if (table?.type !== 'ArrayExpression') throw new Error('Missing Honeycomb combat refusal messages');
  const entries = [];
  const preserved = [{ id: 'honeycomb-aim:canonical-refusals', path: honeycombAim, start: table.start, end: table.end,
    raw: source.slice(table.start, table.end), role: 'preserve-exactly', reason: 'canonical-honeycomb-aim-refusals' }];
  function add(key, spans, text, placeholders = []) {
    const { start, end } = spans[0];
    entries.push({ row: { id: `honeycomb-aim:${key}`, path: honeycombAim, start, end,
      line: source.slice(0, start).split('\n').length, reason: 'honeycomb-aim-message', context: { key } },
    binding: { mode: 'honeycomb-aim-message', pieces: [{ text }], placeholders, staticSpans: spans } });
  }
  for (const definition of table.elements) {
    const index = get(definition, 'index')?.value;
    const message = get(definition, 'text');
    if (typeof index !== 'string' || message?.type !== 'Literal' || typeof message.value !== 'string') {
      throw new Error('Unexpected Honeycomb combat refusal');
    }
    add(`refusal:${index}`, [{ start: message.start + 1, end: message.end - 1 }], message.value);
  }
  for (const [key, original, count] of [['move', 'Choose where it moves.', 2], ['fallback', 'That did not work.', 1],
    ['ability', 'Choose a target for ', 1]]) {
    const offsets = [];
    for (let offset = source.indexOf(`"${original}"`); offset >= 0; offset = source.indexOf(`"${original}"`, offset + original.length + 2)) {
      offsets.push({ start: offset + 1, end: offset + original.length + 1 });
    }
    if (offsets.length !== count) throw new Error(`Unexpected Honeycomb aim prompt: ${key}`);
    add(key, offsets, key === 'ability' ? `${original}{ability}.` : original, key === 'ability' ? ['{ability}'] : []);
  }
  return { entries, preserved };
}

export function aimDisplayReplacement(row, binding, text) {
  if (text === binding.pieces[0].text) return undefined;
  if (JSON.stringify(text.match(/\{ability\}/g) ?? []) !== JSON.stringify(binding.placeholders) ||
      /[{}⟨⟩<>]/u.test(text.replace('{ability}', ''))) throw new Error(`Changed Honeycomb aim placeholders: ${row.id}`);
  return [row.context.key, [binding.pieces[0].text, text.trim()]];
}

export function aimDisplayEdits(source, replacements) {
  const at = source.indexOf('honeycomb.combatScene.beginAim = function');
  if (at < 0) throw new Error('Missing Honeycomb aim display');
  const table = JSON.stringify(replacements).replaceAll('<', '\\u003c');
  const edits = [{ start: at, end: at, value: `const vnrHcAimMessages = new Map(${table});
function vnrHcAimText(key, english) {
  const pair = vnrHcAimMessages.get(key);
  if (!pair) return english;
  if (key === 'ability') {
    const prefix = 'Choose a target for ';
    return english.startsWith(prefix) && english.endsWith('.') ?
      pair[1].replace('{ability}', () => english.slice(prefix.length, -1)) : english;
  }
  return english === pair[0] ? pair[1] : english;
}
` }];
  function wrap(expression, before) {
    const start = source.indexOf(expression);
    if (start < 0 || start !== source.lastIndexOf(expression)) throw new Error(`Unexpected Honeycomb aim expression: ${expression}`);
    edits.push({ start, end: start, value: before }, { start: start + expression.length, end: start + expression.length, value: ')' });
  }
  wrap('"Choose a target for " + descriptor.label + "."', 'vnrHcAimText("ability", ');
  const movement = source.indexOf('? descriptor.prompt :');
  if (movement < 0) throw new Error('Missing Honeycomb movement prompt');
  const start = movement + '? '.length;
  const end = start + 'descriptor.prompt'.length;
  edits.push({ start, end: start, value: 'vnrHcAimText("move", ' }, { start: end, end, value: ')' });
  wrap('mapping == null ? "That did not work." : mapping.text', 'vnrHcAimText(mapping == null ? "fallback" : "refusal:" + reasonIndex, ');
  return edits;
}

export function targetDisplayEdits(readSource, labels, phrases, groupedTargets, grouped) {
  const effects = readSource(honeycombEffects);
  const result = new Map([[honeycombEffects, []]]);
  const edits = result.get(honeycombEffects);
  const existing = groupedTargets.map(([id, pair]) => {
    const [, mode, side] = id.split(':');
    return [JSON.stringify([mode, 'textObject', side]), pair];
  });
  const dictionary = JSON.stringify([...labels, ...existing]).replaceAll('<', '\\u003c');
  const recipes = JSON.stringify(phrases).replaceAll('<', '\\u003c');
  const at = effects.indexOf('honeycomb.targetModeText = function');
  if (at < 0) throw new Error('Missing Honeycomb target text renderer');
  edits.push({ start: at, end: at, value: `const vnrHcTargetLabels = new Map(${dictionary});
const vnrHcTargetPhrases = new Map(${recipes});
function vnrHcTargetAlias(english, mode, field, side, raw = false) {
  if (typeof english !== 'string') return english;
  const definition = honeycomb.targetModeDefinition(mode);
  if (!definition) return english;
  const pair = vnrHcTargetLabels.get(JSON.stringify([definition.index, field, side ?? 'ally']));
  if (!pair) return english;
  if (pair[0] === english) return pair[1];
  if (raw && definition[field] === english && honeycomb.targetModeText(mode, field, side) === pair[0]) return pair[1];
  return english;
}
function vnrHcTargetRecord(english, mode, field, side, raw = false) {
  if (vnrHcFrames) {
    const localized = vnrHcTargetAlias(english, mode, field, side, raw);
    if (localized !== english) vnrHcFrames.push({ english, localized });
  }
  return english;
}
function vnrHcTargetClause(text, mode, side, preposition) {
  const target = vnrHcTargetAlias(text, mode, 'textObject', side);
  const phrase = vnrHcTargetPhrases.get(preposition || 'bare');
  return phrase ? phrase.replace('{target}', () => target) : (preposition ? preposition + ' ' : '') + target;
}
function vnrHcTargetObject(english, text, context, preposition, inspectOnly) {
  if (!vnrHcFrames || inspectOnly) return english;
  const localized = vnrHcTargetClause(text, context.targetMode, context.userSide, preposition);
  if (localized !== english.slice(1)) vnrHcFrames.push({ english: english.slice(1), localized });
  return english;
}
` });
  function wrap(path, expression, prefix, suffix, expected = 1) {
    const source = readSource(path);
    const target = result.get(path) ?? [];
    const positions = [];
    for (let offset = source.indexOf(expression); offset >= 0; offset = source.indexOf(expression, offset + expression.length)) positions.push(offset);
    if (positions.length !== expected) throw new Error(`Unexpected Honeycomb target display location: ${expression} (${positions.length})`);
    for (const start of positions) {
      const end = start + expression.length;
      if (prefix) target.push({ start, end: start, value: prefix, order: 1 });
      if (suffix) target.push({ start: end, end, value: suffix, order: -1 });
    }
    result.set(path, target);
  }
  wrap(honeycombEffects, 'honeycomb.describeObject = function (describeContext, preposition', '', ', inspectOnly');
  wrap(honeycombEffects, '(preposition == null || preposition === "" ? " " : " " + preposition + " ") + text',
    'vnrHcTargetObject(', ', text, describeContext, preposition, inspectOnly)');
  wrap(honeycombEffects, 'honeycomb.describeObject(entryContext, ""', '', ', true');
  if (grouped) {
    wrap(honeycombEffects, 'honeycomb.describeObject(firstContext, "to"', '', ', true', 2);
  } else {
    const group = '? "Apply " + list + honeycomb.describeObject(firstContext, "to") + "."\n\t\t: "Deal " + damagePart.text + " damage" + honeycomb.describeObject(firstContext, "to") + " and apply " + list + "."';
    wrap(honeycombEffects, 'damagePart == null\n\t\t' + group, 'vnrHcPhrase(() => ', ')');
  }
  wrap(honeycombEffects, 'honeycomb.targetModeText(describeContext.targetMode, "textSubject", describeContext.userSide)',
    'vnrHcTargetRecord(', ', describeContext.targetMode, "textSubject", describeContext.userSide)');
  wrap(honeycombEffects, 'honeycomb.targetModeText(entry.fromMode, "textObject", describeContext == null ? null : describeContext.userSide)',
    'vnrHcTargetRecord(', ', entry.fromMode, "textObject", describeContext?.userSide)');
  for (const field of ['textObject', 'name']) {
    const anchor = `if (mode != null && mode.${field} != null) return `;
    const offset = effects.indexOf(anchor + `mode.${field}`);
    if (offset < 0 || offset !== effects.lastIndexOf(anchor + `mode.${field}`)) {
      throw new Error(`Unexpected Honeycomb condition subject read: ${field}`);
    }
    const start = offset + anchor.length;
    const end = start + `mode.${field}`.length;
    edits.push({ start, end: start, value: 'vnrHcTargetRecord(' }, { start: end, end, value: `, subject, "${field}", null, true)` });
  }
  wrap(honeycombEffects, 'mode.nameFor(subject)', 'vnrHcTargetRecord(', ', subject, "name", null, true)');
  for (const [prefix, name] of [['String(value.mode) : ', 'definition.name'], ['null : ', 'definition.name'], ['"each of them" : ', 'mode.name']]) {
    const anchor = prefix + name;
    const first = effects.indexOf(anchor);
    if (first < 0 || first !== effects.lastIndexOf(anchor)) throw new Error(`Unexpected Honeycomb numeric target name: ${anchor}`);
    const start = first + prefix.length;
    const end = start + name.length;
    edits.push({ start, end: start, value: 'vnrHcTargetRecord(', order: 1 },
      { start: end, end, value: ', value.mode, "name", null, true)', order: -1 });
  }
  for (const [file, target, field, side] of [['honeycomb-ui.js', 'resolved.targetMode', 'badge', 'userSide'],
    ['honeycomb-tooltip.js', 'card.targetMode', 'name', 'entity.side']]) {
    wrap(`scripts/misc/honeycomb/${file}`, `honeycomb.targetModeText(${target}, "${field}", ${side})`,
      'vnrHcTargetAlias(', `, ${target}, "${field}", ${side})`);
  }
  return result;
}
