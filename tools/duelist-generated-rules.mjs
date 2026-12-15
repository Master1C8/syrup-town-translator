import { fullAncestor } from 'acorn-walk';
import { alternatives, messageFor } from './honeycomb-display.mjs';
import { parseScript } from './source-syntax.mjs';

export const duelistText = 'scripts/misc/duelist/engine/js/engine/text.js';
const amountUnits = ['mana', 'life'];

export function duelistAmountBindings(source) {
  const phrases = new Map();
  let anchor;
  fullAncestor(parseScript(source), node => {
    if (node.type !== 'VariableDeclarator' || node.id.name !== 'AMOUNTS' || node.init?.type !== 'ObjectExpression') return;
    anchor = node;
    for (const field of node.init.properties) {
      const { value, key } = field;
      if (value.type !== 'Literal' || typeof value.value !== 'string') throw new Error('Unexpected Duelist amount operand');
      const span = { start: value.start + 1, end: value.end - 1 };
      const found = phrases.get(value.value);
      if (found) found.binding.staticSpans.push(span);
      else phrases.set(value.value, {
        row: { id: `duelist-amount:${key.name ?? key.value}`, path: duelistText, ...span, line: value.loc.start.line,
          reason: 'duelist-amount-phrase', context: { amount: key.name ?? key.value } },
        binding: { mode: 'duelist-amount-display', key: JSON.stringify(['phrase', value.value]), pieces: [{ text: value.value }],
          staticSpans: [span], placeholders: [] },
      });
    }
  });
  if (!anchor) throw new Error('Missing Duelist amount definitions');
  const units = amountUnits.map(unit => ({
    row: { id: `duelist-amount-unit:${unit}`, path: duelistText, start: anchor.start, end: anchor.start,
      line: anchor.loc.start.line, reason: 'duelist-amount-unit', context: { unit } },
    binding: { mode: 'duelist-amount-display', key: unit, pieces: [{ text: `{n} ${unit}` }], staticSpans: [], placeholders: ['{n}'] },
  }));
  return [...phrases.values(), ...units];
}

export function duelistAmountReplacement(row, binding, text) {
  if (text === binding.pieces[0].text) return;
  const placeholders = text.match(/\{n\}/g) ?? [];
  if (placeholders.length !== binding.placeholders.length || /[{}<>]/u.test(text.replace(/\{n\}/g, ''))) {
    throw new Error(`Changed Duelist amount placeholder: ${row.id}`);
  }
  return [binding.key, text.trim()];
}

export function triggerRuleBindings(source) {
  const labels = new Map();
  function add(key, node) {
    if (node?.type !== 'Literal' || typeof node.value !== 'string' || !node.value.trim()) return;
    const span = { start: node.start + 1, end: node.end - 1 };
    const prior = labels.get(key);
    labels.set(key, {
      row: { id: `duelist-trigger:${key}`, path: duelistText, ...span, line: node.loc.start.line,
        reason: 'duelist-trigger-display-label', context: { key } },
      binding: { mode: 'duelist-trigger-label', pieces: [{ text: node.value }],
        staticSpans: prior?.binding.pieces[0].text === node.value ? [...prior.binding.staticSpans, span] : [span] },
    });
  }
  fullAncestor(parseScript(source), node => {
    if (node.type === 'VariableDeclarator' && node.id.name === 'TRIGGERS' && node.init?.type === 'ObjectExpression') {
      for (const property of node.init.properties) {
        if (!property.computed && property.type === 'Property') add(property.key.name ?? property.key.value, property.value);
      }
    }
    if (node.type === 'CallExpression' && node.callee.type === 'MemberExpression' &&
        node.callee.object.name === 'out' && node.callee.property.name === 'push' &&
        node.arguments[0]?.type === 'ObjectExpression') {
      const fields = node.arguments[0].properties;
      if (fields.some(field => field.key?.name === 'key' && field.value?.value === 'passive')) {
        add('passive', fields.find(field => field.key?.name === 'label')?.value);
      }
    }
  });
  return [...labels.values()];
}

export function displayTriggerLabel(labels, original, part) {
  const label = labels.get(JSON.stringify([original.key, original.label]));
  return label === undefined || original.label !== part.label ? part : { ...part, label };
}

export function generatedRuleBindings(source) {
  const definitions = [];
  const tree = parseScript(source);
  fullAncestor(tree, node => {
    if (node.type === 'VariableDeclarator' && node.id.name === 'VERBS' && node.init?.type === 'ObjectExpression') {
      definitions.push(node.init);
    }
  });
  if (definitions.length !== 1) throw new Error('Unexpected Duelist generated effect table');
  const rows = [];
  function add(node, id, context) {
    const message = messageFor(node, source, context.labelHelper === 'label');
    if (!message) return;
    const amountKinds = message.operands.map(({ expression }) => {
      if (/^AMOUNTS\[e\.amount\]$/u.test(expression)) return 'phrase';
      return /^n\([^,]+, '(mana|life)'\)$/u.exec(expression)?.[1] ?? null;
    });
    rows.push({
      row: { id, path: duelistText, start: node.start, end: node.end, line: node.loc.start.line,
        reason: 'duelist-effect-display-template', context },
      binding: { mode: 'duelist-effect-template', pieces: [{ text: message.text }],
        operands: message.operands, staticSpans: message.staticSpans,
        placeholders: message.operands.map((_, i) => `{arg${i + 1}}`),
        ...(amountKinds.some(Boolean) && { amountKinds }) },
    });
  }
  for (const property of definitions[0].properties) {
    const key = property.key?.name ?? property.key?.value;
    if (property.type !== 'Property' || property.computed || property.value.type !== 'FunctionExpression') continue;
    const returns = [];
    fullAncestor(property.value.body, (node, _, parents) => {
      if (node.type === 'ReturnStatement' && node.argument &&
          !parents.slice(0, -1).some(parent => /Function/.test(parent.type))) {
        returns.push(...alternatives(node.argument));
      }
    });
    for (const [index, node] of returns.sort((a, b) => a.start - b.start).entries()) {
      add(node, `duelist-effect:${key}:${index + 1}`, { verb: key });
    }
  }
  for (const name of ['label', 'baseLabel', 'countWords']) {
    const candidates = [];
    const ownTurnSpans = [];
    let ownTurnLine;
    fullAncestor(tree, (node, _, parents) => {
      if (!['AssignmentExpression', 'Literal', 'ReturnStatement', 'VariableDeclarator'].includes(node.type)) return;
      const owner = parents.slice(0, -1).findLast(parent => /Function/.test(parent.type));
      if (owner?.type !== 'FunctionDeclaration' || owner.id.name !== name) return;
      if (name === 'label' && node.type === 'AssignmentExpression' && node.operator === '=' && node.left.name === 'lb') {
        candidates.push(...alternatives(node.right));
      } else if (name === 'baseLabel' && node.type === 'Literal' && node.value === ' on your turn') {
        ownTurnSpans.push({ start: node.start + 1, end: node.end - 1 });
        ownTurnLine ??= node.loc.start.line;
      } else if (name === 'countWords' && node.type === 'VariableDeclarator' && node.id.name === 'mineWords') {
        // Keep the return branch IDs stable and expose this assembled operand separately.
        for (const expression of alternatives(node.init)) add(expression, 'duelist-trigger-form:mine-turns', { labelHelper: name });
      } else if (name !== 'label' && node.type === 'ReturnStatement' && node.argument) {
        candidates.push(...alternatives(node.argument));
      }
    });
    candidates.sort((a, b) => a.start - b.start).forEach((expression, i) =>
      add(expression, `duelist-trigger-form:${name}:${i + 1}`, { labelHelper: name }));
    if (ownTurnSpans.length) rows.push({
      row: { id: 'duelist-trigger-form:own-turn', path: duelistText, ...ownTurnSpans[0], line: ownTurnLine,
        reason: 'duelist-trigger-display-template', context: { labelHelper: name } },
      binding: { mode: 'duelist-turn-qualifier', pieces: [{ text: '{arg1} on your turn' }],
        placeholders: ['{arg1}'], staticSpans: ownTurnSpans },
    });
  }
  fullAncestor(tree, node => {
    if (node.type !== 'FunctionDeclaration' || !['passiveWords', 'auraWords'].includes(node.id.name)) return;
    const candidates = [];
    fullAncestor(node.body, call => {
      if (call.type === 'CallExpression' && call.callee.type === 'MemberExpression' &&
          !call.callee.computed && call.callee.object.name === 'out' && call.callee.property.name === 'push' &&
          call.arguments.length === 1 && call.arguments[0].type !== 'SpreadElement') {
        candidates.push(...alternatives(call.arguments[0]));
      }
    });
    candidates.sort((a, b) => a.start - b.start).forEach((expression, i) =>
      add(expression, `duelist-passive:${node.id.name}:${i + 1}`, { helper: node.id.name }));
  });
  return rows;
}

export function generatedRuleTemplate(row, binding, translated) {
  const template = translated[0];
  if (template === binding.pieces[0].text) return;
  const tokens = template.match(/\{arg\d+\}/g) ?? [];
  if (tokens.sort().join(' ') !== [...binding.placeholders].sort().join(' ') ||
      /[{}]/u.test(template.replace(/\{arg\d+\}/g, ''))) {
    throw new Error(`Changed Duelist effect placeholders: ${row.id}`);
  }
  return template;
}

export function generatedRuleEdits(row, binding, translated, useSource = false) {
  const template = generatedRuleTemplate(row, binding, translated) ?? (useSource ? binding.pieces[0].text : undefined);
  if (template === undefined) return [];
  const text = JSON.stringify(template).replaceAll('<', '\\u003c');
  const options = binding.amountKinds ? `, ${Boolean(row.context.labelHelper)}, ${JSON.stringify(binding.amountKinds)}` :
    row.context.labelHelper ? ', true' : '';
  const insert = (start, value) => ({ start, end: start, value });
  return [
    insert(row.start, '(() => { const vnrValues = vnrRuleFrames ? [] : null; const vnrEnglish = ('),
    ...binding.operands.flatMap(({ start, end }, i) => [
      insert(start, `vnrRuleOperand(vnrValues, ${i}, (`), insert(end, '))'),
    ]),
    insert(row.end, `); return vnrRuleCandidate(vnrEnglish, ${text}, vnrValues${options}); })()`),
  ];
}

export function generatedRuleRuntimeEdits(source, {
  passives = false, labels = false, triggers = [], locale = 'en', ownTurn = '{arg1} on your turn', amounts = [],
} = {}) {
  const edits = [];
  function insert(anchor, code, offset = 0) {
    const at = source.indexOf(anchor);
    if (at < 0 || at !== source.lastIndexOf(anchor)) throw new Error(`Unexpected Duelist effect renderer: ${anchor}`);
    edits.push({ start: at + offset, end: at + offset, value: code });
  }
  const start = 'DL.text = (function () {';
  insert(start, `
  let vnrRuleFrames = null;
  const vnrRuleDisplays = new WeakMap();
  const vnrAmountWords = new Map(${JSON.stringify(amounts).replaceAll('<', '\\u003c')});
  function vnrRuleOperand(values, index, value) {
    if (values) values[index] = value;
    return value;
  }
  function vnrAmountText(value, kind) {
    if (typeof value !== 'string') return value;
    if (kind === 'phrase') return vnrAmountWords.get(JSON.stringify([kind, value])) ?? value;
    const recipe = vnrAmountWords.get(kind);
    const parts = recipe && /^([+-]?\\d+(?:\\.\\d+)?) (mana|life)$/.exec(value);
    return parts && parts[2] === kind ? recipe.replace('{n}', () => parts[1]) : value;
  }
  function vnrRuleCandidate(english, recipe, values, compose, amountKinds) {
    if (values && values.every(value => value === null || ['string', 'number', 'boolean', 'undefined'].includes(typeof value))) {
      const localized = recipe.replace(/\\{arg(\\d+)\\}/g, (_, index) => {
        const i = Number(index) - 1;
        const value = values[i];
        const authored = compose ? vnrMatchRule(value, vnrRuleFrames).localized : value;
        return String(vnrAmountText(authored, amountKinds?.[i]));
      });
      vnrRuleFrames.push({ english, localized });
    }
    return english;
  }
  function vnrCollectRule(read) {
    const prior = vnrRuleFrames;
    const frames = vnrRuleFrames = [];
    try {
      return { english: read(), frames };
    } finally { vnrRuleFrames = prior; }
  }
  function vnrMatchRule(english, frames) {
    const matching = frames.filter(frame => frame.english === english);
    return { english, localized: matching.length && matching.every(frame => frame.localized === matching[0].localized)
      ? matching[0].localized : english };
  }
  function vnrRuleCapture(read) {
    const { english, frames } = vnrCollectRule(read);
    return vnrMatchRule(english, frames);
  }
  function vnrRuleKey(part) {
    return JSON.stringify([part.key, part.label, part.body, part.options]);
  }
  function vnrSaveRuleDisplay(definition, parts, candidates, labels) {
    const display = new Map();
    for (const part of parts) {
      const candidate = candidates.get(part);
      const label = labels?.get(part);
      const key = vnrRuleKey(part);
      const previous = display.get(key);
      const body = candidate?.english === part.body ? candidate.localized : part.body;
      const heading = label?.english === part.label ? label.localized : part.label;
      display.set(key, {
        body: previous && previous.body !== body ? part.body : body,
        label: previous && previous.label !== heading ? part.label : heading,
      });
    }
    vnrRuleDisplays.set(definition, display);
  }
  function vnrRuleDisplay(definition, part, original = part) {
    if (!definition || ((part.given || part.givenBy?.length) && part.vnrRuleSource !== definition)) return part;
    const localized = vnrRuleDisplays.get(definition)?.get(vnrRuleKey(original));
    if (!localized) return part;
    const body = part.body === original.body ? localized.body : part.body;
    const label = part.label === original.label ? localized.label : part.label;
    return body === part.body && label === part.label ? part : { ...part, label, body };
  }
`, start.length);
  const words = 'if (d.words) return d.words.map(wordsPart);';
  insert(words, '\n    const vnrPartBodies = new Map();', words.length);
  if (labels) {
    const triggerDictionary = JSON.stringify(triggers).replaceAll('<', '\\u003c');
    insert(start, `
  const vnrTriggerWords = new Map(${triggerDictionary});
  let vnrTriggerList;
  function vnrTriggerWord(key, english) {
    return vnrTriggerWords.get(JSON.stringify([key, english])) ?? english;
  }
  function vnrBaseTrigger(english, key) {
    if (vnrRuleFrames && english) vnrRuleFrames.push({ english, localized: vnrTriggerWord(key, english) });
    return english;
  }
  function vnrJoinedTriggers(english, keys) {
    if (!vnrRuleFrames || keys.length < 2 || typeof Intl.ListFormat !== 'function') return english;
    const original = keys.map(key => TRIGGERS[key]);
    if (original.some(word => typeof word !== 'string')) return english;
    const localized = keys.map((key, i) => vnrTriggerWord(key, original[i]));
    if (localized.some((word, i) => word !== original[i])) {
      vnrTriggerList ??= new Intl.ListFormat(${JSON.stringify(locale)}, { type: 'disjunction' });
      vnrRuleFrames.push({ english, localized: vnrTriggerList.format(localized) });
    }
    return english;
  }
  function vnrOwnTurn(english, base) {
    if (vnrRuleFrames && english !== base) {
      const label = vnrMatchRule(base, vnrRuleFrames).localized;
      const localized = ${JSON.stringify(ownTurn).replaceAll('<', '\\u003c')}.replace('{arg1}', () => label);
      vnrRuleFrames.push({ english, localized });
    }
    return english;
  }
`, start.length);
    insert(words, '\n    const vnrPartLabels = new Map();', words.length);
    const simple = 'var words = TRIGGERS[t] || null;';
    insert(simple, 'vnrBaseTrigger(', 'var words = '.length);
    insert(simple, ', t)', simple.length - 1);
    const singleTurn = "words += ' on your turn';";
    insert(singleTurn, '{ const vnrBase = words; ');
    insert(singleTurn, ' vnrOwnTurn(words, vnrBase); }', singleTurn.length);
    const joined = "if (Array.isArray(t)) return joinTriggers(t.map(function (k) { return TRIGGERS[k]; })) + (e.if && e.if.myTurn ? ' on your turn' : '');";
    insert(joined, 'let vnrCombined;\n    ');
    insert(joined, 'vnrOwnTurn((vnrCombined = vnrJoinedTriggers(', 'if (Array.isArray(t)) return '.length);
    insert(joined, ', t))', joined.indexOf(' + '));
    insert(joined, ', vnrCombined)', joined.length - 1);
    const label = 'var lb = label(e);';
    insert(label, 'let vnrLabel;\n      ');
    // Use a single label calculation. The English value still determines grouping.
    insert(label, '(vnrLabel = vnrRuleCapture(() => ', 'var lb = '.length);
    insert(label, ')).english', label.length - 1);
  }
  // Keep the original call and its English return. Only its display evidence goes into the side cache.
  const effect = 'var body = effectSentence(e, d);';
  insert(effect, 'let vnrBody;\n      ');
  insert(effect, '(vnrBody = vnrRuleCapture(() => ', 'var body = '.length);
  insert(effect, ')).english', effect.length - 1);
  const append = "out[out.length - 1].body += ' ' + body;";
  insert(append, `
        const vnrPart = out[out.length - 1];
        const prefix = vnrPart.body.slice(0, -(body.length + 1));
        const previous = vnrPartBodies.get(vnrPart);
        vnrPartBodies.set(vnrPart, { english: vnrPart.body,
          localized: (previous?.english === prefix ? previous.localized : prefix) + ' ' +
            (vnrBody.english === body ? vnrBody.localized : body) });
`, append.length);
  if (labels) insert(append, `
        const vnrPreviousLabel = vnrPartLabels.get(out[out.length - 1]);
        if (vnrPreviousLabel?.localized !== vnrLabel.localized) vnrPartLabels.delete(out[out.length - 1]);
`, append.length);
  const first = "else out.push({ label: lb, body: body, key: Array.isArray(e.on) ? e.on.join('+') : e.on === 'converted' ? 'converted:' + (e.conversion || '') : e.on, effects: [i] });";
  insert(first, '{ ', 'else '.length);
  insert(first, '\n        vnrPartBodies.set(out[out.length - 1], vnrBody);' +
    (labels ? '\n        vnrPartLabels.set(out[out.length - 1], vnrLabel);' : '') + '\n      }', first.length);
  if (passives) {
    const passive = 'var always = d.passive ? [].concat(d.passive) : passiveWords(d).concat(auraWords(d));';
    insert(passive, 'let vnrPassive;\n    ');
    insert(passive, '(vnrPassive = vnrCollectRule(() => ', 'var always = d.passive ? [].concat(d.passive) : '.length);
    insert(passive, ')).english', passive.length - 1);
    const push = "always.forEach(function (w) { out.push({ label: 'Passive', body: w, key: 'passive' }); });";
    insert(push, ' if (vnrPassive) vnrPartBodies.set(out[out.length - 1], vnrMatchRule(w, vnrPassive.frames));',
      push.indexOf(' }); });') + ' });'.length);
  }
  insert('return out;'+lineEnding(source)+'  }'+lineEnding(source)+lineEnding(source)+'  // One written line',
    `vnrSaveRuleDisplay(d, out, vnrPartBodies${labels ? ', vnrPartLabels' : ''});\n    `);
  insert('return { card: card, parts: parts, lines: lines,', 'vnrRuleDisplay: vnrRuleDisplay, ', 'return { '.length);
  return edits;
}

function lineEnding(source) {
  return source.includes('\r\n') ? '\r\n' : '\n';
}
