import { createHash } from 'node:crypto';
import { fullAncestor } from 'acorn-walk';
import { parseScript } from './source-syntax.mjs';
import { staticText } from './honeycomb-authored.mjs';
import { displayTriggerLabel } from './duelist-generated-rules.mjs';

const objectKey = p => p.type === 'Property' && !p.computed && p.kind === 'init' ? p.key.name ?? p.key.value : undefined;
const get = (object, key) => object?.type === 'ObjectExpression'
  ? object.properties.findLast(p => objectKey(p) === key)?.value : undefined;
const elements = node => node?.type === 'ArrayExpression' ? node.elements : [];
const fixedTokens = /("[^"]+"|\{\w+\}|["{}])/g;

function splitWords(original) {
  const options = original.split(' • ');
  const head = options.shift();
  let insideQuote = false;
  let split = -1;
  // Mirror the stock words format's last colon outside quotes.
  for (let index = 0; index < head.length - 2; index++) {
    if (head[index] === '"') insideQuote = !insideQuote;
    if (!insideQuote && head.slice(index, index + 2) === ': ') split = index;
  }
  return split < 0 ? ['', head, ...options] : [head.slice(0, split), head.slice(split + 2), ...options];
}

export function cardRuleBinding(code, field, text) {
  const values = field === 'part' ? splitWords(text) : [text];
  const groups = values.map(value => value.split(fixedTokens)
    .map((part, i) => i % 2 || !part.trim() ? { fixed: part } : { text: part }));
  const pieces = groups.flatMap((group, i) => [
    ...(i ? [{ fixed: field === 'part' && i === 1 ? (values[0] ? ': ' : '') : ' • ' }] : []),
    ...group,
  ]);
  if (!pieces.some(piece => piece.text)) return;
  const key = JSON.stringify([code, field, ...values]);
  return { mode: 'duelist-card-rule', code, field, values, key, groups, pieces };
}

export function cardRuleBindings(path, source) {
  const cards = [];
  const tree = parseScript(source);
  fullAncestor(tree, node => {
    if (node.type === 'CallExpression' && node.callee.type === 'MemberExpression' && !node.callee.computed &&
        node.callee.object.name === 'DL' && node.callee.property.name === 'addCards' &&
        node.arguments[0]?.type === 'ObjectExpression') {
      for (const entry of node.arguments[0].properties) cards.push([objectKey(entry), entry.value]);
    }
    // The v14 Magica module builds its table in a local cards object.
    if (path.endsWith('/magica.js') && node.type === 'AssignmentExpression' && node.operator === '=' &&
        node.left.type === 'MemberExpression' && !node.left.computed && node.left.object.name === 'cards') {
      cards.push([node.left.property.name, node.right]);
    }
  });
  const records = new Map();
  for (const [code, card] of cards) {
    if (typeof code !== 'string' || card?.type !== 'ObjectExpression' ||
        card.properties.some(p => objectKey(p) === undefined)) continue;
    function add(node, field, context) {
      const literal = staticText(node);
      if (!literal?.value.trim() || /[\r\n]/u.test(literal.value)) return;
      const binding = cardRuleBinding(code, field, literal.value);
      if (!binding) return;
      const { key } = binding;
      if (records.has(key)) {
        records.get(key).binding.staticSpans.push(...literal.spans);
        return;
      }
      const id = 'duelist-card-rule:' + createHash('sha256').update(key).digest('hex').slice(0, 24);
      records.set(key, {
        row: { id, path, start: literal.spans[0].start, end: literal.spans.at(-1).end,
          line: node.loc.start.line, reason: 'duelist-card-rule-display', context: { code, field, sourceField: context } },
        binding: { ...binding, staticSpans: literal.spans },
      });
    }
    for (const line of elements(get(card, 'words'))) add(line, 'part', 'words');
    const passive = get(card, 'passive');
    for (const line of passive?.type === 'ArrayExpression' ? elements(passive) : [passive]) add(line, 'body', 'passive');
    for (const effect of elements(get(card, 'effects'))) {
      const given = get(effect, 'given');
      add(get(given, 'label'), 'granted-label', 'effects.given.label');
      add(get(given, 'body'), 'granted-body', 'effects.given.body');
      for (const grant of elements(get(effect, 'give'))) {
        add(get(grant, 'label'), 'granted-label', 'effects.give.label');
        add(get(grant, 'text'), 'granted-body', 'effects.give.text');
        if (get(grant, 'do')?.value === 'chooseOne') {
          for (const option of elements(get(grant, 'options'))) add(get(option, 'text'), 'granted-option', 'effects.give.options.text');
        }
      }
      if (get(effect, 'silent')?.value === true || get(effect, 'on')?.value === 'step') continue;
      add(get(effect, 'label'), 'label', 'effects.label');
      add(get(effect, 'text'), 'body', 'effects.text');
      if (get(effect, 'do')?.value === 'chooseOne') {
        for (const option of elements(get(effect, 'options'))) add(get(option, 'text'), 'option', 'effects.options.text');
      }
    }
    for (const aura of elements(get(card, 'auras'))) {
      if (get(aura, 'quiet')?.value !== true && !passive) add(get(aura, 'text'), 'body', 'auras.text');
    }
    for (const part of elements(get(card, 'extraParts'))) {
      add(get(part, 'label'), 'label', 'extraParts.label');
      add(get(part, 'body'), 'body', 'extraParts.body');
      for (const option of elements(get(part, 'options'))) add(option, 'option', 'extraParts.options');
    }
    for (const [owner, field, sourceField] of [
      ['equip', 'body', 'text'], ['equip', 'label', 'bonusLabel'], ['equip', 'body', 'bonusText'],
      ['graveCut', 'body', 'text'],
    ]) add(get(get(card, owner), sourceField), field, owner + '.' + sourceField);
  }
  return [...records.values()];
}

export function cardRuleReplacement(row, binding, translated) {
  if (translated.some(text => /["{}]/u.test(text))) throw new Error(`Changed Duelist card rule control tokens: ${row.id}`);
  let index = 0;
  const values = binding.groups.map(group => group.map(piece => piece.fixed ?? translated[index++]).join(''));
  if (values.every((value, i) => value === binding.values[i])) return;
  return [binding.key, values];
}

export function displayRulePart(words, code, part) {
  if (part.given || part.givenBy?.length) {
    const giver = part.vnrGrantCode;
    if (!giver) return part;
    const field = (key, text) => words.get(JSON.stringify([giver, 'granted-' + key, text]))?.[0] ?? text;
    return { ...part, label: field('label', part.label), body: field('body', part.body),
      options: part.options?.map(text => field('option', text)) };
  }
  if (!code) return part;
  const optionValues = part.options || [];
  const exact = words.get(JSON.stringify([code, 'part', part.label || '', part.body, ...optionValues]));
  if (exact) return { ...part, label: exact[0], body: exact[1], options: part.options && exact.slice(2) };
  const field = (key, text) => words.get(JSON.stringify([code, key, text]))?.[0] ?? text;
  return { ...part, label: field('label', part.label), body: field('body', part.body),
    options: part.options?.map(text => field('option', text)) };
}

export function cardRuleRendererEdits(source, words, { generated = false, triggers = [] } = {}) {
  const edits = [];
  function before(anchor, text, offset = 0) {
    const at = source.indexOf(anchor);
    if (at < 0 || source.lastIndexOf(anchor) !== at) throw new Error(`Unexpected Duelist rule renderer: ${anchor}`);
    edits.push({ start: at + offset, end: at + offset, value: text });
  }
  const module = 'DL.cardview = (function () {';
  const dictionary = JSON.stringify(words).replaceAll('<', '\\u003c');
  before(module, `\n  const vnrRuleWords = new Map(${dictionary});\n  ${displayRulePart.toString()}\n`, module.length);
  if (triggers.length) {
    const labels = JSON.stringify(triggers).replaceAll('<', '\\u003c');
    before(module, `\n  const vnrTriggerLabels = new Map(${labels});\n  ${displayTriggerLabel.toString()}\n`, module.length);
  }
  before('var out = { name: d.name, lines: [], related: related(d)', 'vnrRuleCode: c.code, ', 'var out = { '.length);
  for (const anchor of ['return { hidden: true, name: inHand ? K.inHand : K.faceDown, lines: lines, parts: parts,',
    'return { hidden: true, name: DL.S.known.faceDown, lines: [DL.superRules(d).name], parts: parts,']) {
    before(anchor, 'vnrRuleCode: c.code, ', 'return { '.length);
  }
  before("if (withText) writeText(txt, { parts: d.parts }, 'info-key');", 'vnrRuleCode: d.vnrRuleCode, ',
    'if (withText) writeText(txt, { '.length);
  const granted = "equipGiven.push({ label: x.given.label, body: x.given.body, key: 'given',";
  before(granted, 'vnrGrantCode: eq.code, ', 'equipGiven.push({ '.length);
  const extras = 'DL.text.parts({ super: d.super, effects: g.at.map(function (i) { return extra[i]; }) })';
  before(extras, 'let vnrGrantDefinition;\n          ');
  before(extras, 'vnrGrantDefinition = ', 'DL.text.parts('.length);
  before('parts.push(Object.assign({}, p, { givenBy: by, effects:', 'vnrRuleSource: vnrGrantDefinition, vnrGrantCode: g.by, ',
    'parts.push(Object.assign({}, p, { '.length);
  const flags = 'parts = parts.concat(DL.text.parts({ super: d.super, flags: newFlags })';
  before(flags, 'let vnrFlagDefinition;\n        ');
  before(flags, 'vnrFlagDefinition = ', 'parts = parts.concat(DL.text.parts('.length);
  before('Object.assign({}, p, { givenBy: flagByBody[p.body] || [] })', 'vnrRuleSource: vnrFlagDefinition, ',
    'Object.assign({}, p, { '.length);
  before("      if (p.label) ui.el('b', '', line, p.label + ':');",
    "      line.dir = 'auto';\n      const vnrSourcePart = p;\n      p = displayRulePart(vnrRuleWords, info.vnrRuleCode, p);\n" +
    (generated ? '      p = DL.text.vnrRuleDisplay(p.vnrRuleSource ?? DL.CARDS[info.vnrRuleCode], p, vnrSourcePart);\n' : '') +
    (triggers.length ? '      p = displayTriggerLabel(vnrTriggerLabels, vnrSourcePart, p);\n' : ''));
  return edits;
}
