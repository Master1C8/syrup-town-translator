import { full } from 'acorn-walk';
import { honeycombEffects, messageFor } from './honeycomb-display.mjs';
import { parseScript } from './source-syntax.mjs';

export const honeycombTags = 'scripts/misc/honeycomb/honeycomb-tags.js';
const abilities = 'scripts/misc/honeycomb/honeycomb-abilities.js';
const progression = 'scripts/misc/honeycomb/honeycomb-progression.js';
const map = 'scripts/misc/honeycomb/honeycomb-overlays-map.js';

const phraseSites = [
  [honeycombEffects, 'compareOperation', 'left + " " + (operationWord == null ? condition.operation : operationWord) + " " + right'],
  [honeycombEffects, 'compareHealth', 'honeycomb.describeWhoIs(condition.left.of, "target") + " " + relation + " " + shareText'],
  [honeycombEffects, 'gate', '"If " + conditionText + ": " + text'],
  [honeycombEffects, 'invert', '"not " + text'],
  [abilities, 'abilityRequirement', '"Requires " + honeycomb.describeCondition(requirement.condition) + "."'],
];

function span(source, anchor) {
  const start = source.indexOf(anchor);
  if (start < 0 || start !== source.lastIndexOf(anchor)) throw new Error(`Unexpected Honeycomb condition source: ${anchor}`);
  return { start, end: start + anchor.length };
}

export function conditionPhrases(readSource) {
  const entries = [];
  for (const path of new Set(phraseSites.map(([path]) => path))) {
    const source = readSource(path);
    const nodes = new Map();
    full(parseScript(source), node => {
      if (node.type === 'BinaryExpression' && node.operator === '+') nodes.set(`${node.start}:${node.end}`, node);
    });
    for (const [, key, original] of phraseSites.filter(([file]) => file === path)) {
      const { start, end } = span(source, original);
      const node = nodes.get(`${start}:${end}`);
      const message = node && messageFor(node, source, 'spaces');
      if (!message) throw new Error(`Missing Honeycomb condition phrase: ${key}`);
      const { text, staticSpans, operands } = message;
      entries.push({ row: { id: `honeycomb-condition-format:${key}`, path, start, end, line: node.loc.start.line,
        reason: 'honeycomb-condition-display-format', context: { conditionFormat: key } },
      binding: { mode: 'honeycomb-effect-display', pieces: [{ text }], staticSpans, operands,
        placeholders: operands.map((_, index) => `{arg${index + 1}}`) } });
    }
  }
  return entries;
}

const wordSites = [
  ['comparison', 'honeycomb.comparisonWordMap = ', 'honeycomb.comparisonWordMap[condition.operation]'],
  ['healthShare', 'honeycomb.healthShareWordMap = ', 'honeycomb.healthShareWordMap[String(condition.right)]'],
  ['healthRelation', null, '{ less: "below", lessOrEqual: "at or below", greater: "above", greaterOrEqual: "at or above" }[condition.operation]'],
];

export function conditionWords(source) {
  const objects = new Map();
  full(parseScript(source), node => { if (node.type === 'ObjectExpression') objects.set(node.start, node); });
  const entries = [];
  const protectedTables = [];
  for (const [group, anchor, expression] of wordSites) {
    const start = anchor ? span(source, anchor).end : span(source, expression).start;
    const table = objects.get(start);
    if (!table) throw new Error(`Missing Honeycomb condition dictionary: ${group}`);
    protectedTables.push({ id: `honeycomb-condition-word:${group}:canonical`, path: honeycombEffects,
      start: table.start, end: table.end, raw: source.slice(table.start, table.end),
      role: 'preserve-exactly', reason: 'canonical-honeycomb-condition-dictionary' });
    const phrases = new Set();
    for (const { key, value } of table.properties) {
      if (value?.type !== 'Literal' || typeof value.value !== 'string') throw new Error(`Unexpected Honeycomb condition word: ${group}`);
      if (phrases.has(value.value)) throw new Error(`Ambiguous Honeycomb condition word: ${group}`);
      phrases.add(value.value);
      const name = key.name ?? key.value;
      const start = value.start + 1;
      const end = value.end - 1;
      entries.push({ row: { id: `honeycomb-condition-word:${group}:${name}`, path: honeycombEffects, start, end,
        line: value.loc.start.line, reason: 'honeycomb-condition-word', context: { group, name } },
      binding: { mode: 'honeycomb-condition-word', pieces: [{ text: value.value }], staticSpans: [{ start, end }] } });
    }
  }
  return { entries, protectedTables };
}

export function conditionWordReplacement(row, binding, text) {
  if (text === binding.pieces[0].text) return undefined;
  if (/[{}⟨⟩<>]/u.test(text)) throw new Error(`Injected markup in Honeycomb condition word: ${row.id}`);
  return [`${row.context.group}:${binding.pieces[0].text}`, text.trim()];
}

export function conditionDisplayEdits(readSource, words) {
  const effects = readSource(honeycombEffects);
  const edits = new Map([[honeycombEffects, []]]);
  const effectEdits = edits.get(honeycombEffects);
  function wrap(target, { start, end }, open, close) {
    target.push({ start, end: start, value: open, order: -1 }, { start: end, end, value: close, order: 1 });
  }
  for (const [path, expression] of [[abilities, 'honeycomb.abilities.requirementText(requirement)'],
    [progression, 'honeycomb.describeCondition(rule.condition)'], [map, 'honeycomb.unmetReason(choice.condition, context)']]) {
    const target = [];
    wrap(target, span(readSource(path), expression), 'honeycomb.vnrHcReadPreview(() => ', ')');
    edits.set(path, target);
  }
  wrap(effectEdits, span(effects, 'definition.unmet(condition, context)'), 'vnrHcPhrase(() => ', ')');
  const invert = span(effects, 'honeycomb.describeCondition = function (condition) {');
  const endOfInvert = span(effects, 'return condition.invert == true ? "not " + text : text;').end;
  wrap(effectEdits, { start: invert.end, end: endOfInvert }, '\n  return vnrHcPhrase(() => {', '\n  });');
  const gate = span(effects, 'var text = definition.describe(entry, entryContext);');
  const textPush = span(effects, 'if (text != null && text !== "") pieceArray.push(text);');
  wrap(effectEdits, { start: gate.start, end: textPush.start }, 'var text = vnrHcPhrase(() => {\n    ', 'return text;\n    });\n    ');
  const requirement = span(readSource(abilities), phraseSites.find(([, key]) => key === 'abilityRequirement')[2]);
  wrap(edits.get(abilities), requirement, 'vnrHcPhrase(() => ', ')');
  if (words.length) {
    const at = span(effects, 'honeycomb.comparisonWordMap = ').start;
    const dictionary = JSON.stringify(words).replaceAll('<', '\\u003c');
    effectEdits.push({ start: at, end: at, value: `const vnrHcConditionWords = new Map(${dictionary});
function vnrHcConditionWord(group, english) {
  const localized = vnrHcConditionWords.get(group + ':' + english);
  if (vnrHcFrames && typeof english === 'string' && localized !== undefined) vnrHcFrames.push({ english, localized });
  return english;
}
` });
    const groups = new Set(words.map(([key]) => key.split(':')[0]));
    for (const [group, , expression] of wordSites) {
      if (groups.has(group)) wrap(effectEdits, span(effects, expression), `vnrHcConditionWord(${JSON.stringify(group)}, `, ')');
    }
  }
  return edits;
}
