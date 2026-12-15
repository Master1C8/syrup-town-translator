import { fullAncestor } from 'acorn-walk';
import { alternatives, messageFor } from './honeycomb-display.mjs';
import { parseScript } from './source-syntax.mjs';

export const duelistText = 'scripts/misc/duelist/engine/js/engine/text.js';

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
    const message = messageFor(node, source);
    if (!message) return;
    rows.push({
      row: { id, path: duelistText, start: node.start, end: node.end, line: node.loc.start.line,
        reason: 'duelist-effect-display-template', context },
      binding: { mode: 'duelist-effect-template', pieces: [{ text: message.text }],
        operands: message.operands, staticSpans: message.staticSpans,
        placeholders: message.operands.map((_, i) => `{arg${i + 1}}`) },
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

export function generatedRuleEdits(row, binding, translated) {
  const template = translated[0];
  if (template === binding.pieces[0].text) return [];
  const tokens = template.match(/\{arg\d+\}/g) ?? [];
  if (tokens.sort().join(' ') !== [...binding.placeholders].sort().join(' ') ||
      /[{}]/u.test(template.replace(/\{arg\d+\}/g, ''))) {
    throw new Error(`Changed Duelist effect placeholders: ${row.id}`);
  }
  const text = JSON.stringify(template).replaceAll('<', '\\u003c');
  const insert = (start, value) => ({ start, end: start, value });
  return [
    insert(row.start, '(() => { const vnrValues = vnrRuleFrames ? [] : null; const vnrEnglish = ('),
    ...binding.operands.flatMap(({ start, end }, i) => [
      insert(start, `vnrRuleOperand(vnrValues, ${i}, (`), insert(end, '))'),
    ]),
    insert(row.end, `); return vnrRuleCandidate(vnrEnglish, ${text}, vnrValues); })()`),
  ];
}

export function generatedRuleRuntimeEdits(source, passives = false) {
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
  function vnrRuleOperand(values, index, value) {
    if (values) values[index] = value;
    return value;
  }
  function vnrRuleCandidate(english, recipe, values) {
    if (values && values.every(value => value === null || ['string', 'number', 'boolean', 'undefined'].includes(typeof value))) {
      const localized = recipe.replace(/\\{arg(\\d+)\\}/g, (_, index) => String(values[Number(index) - 1]));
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
  function vnrSaveRuleDisplay(definition, parts, candidates) {
    const display = new Map();
    for (const part of parts) {
      const candidate = candidates.get(part);
      const localized = candidate?.english === part.body ? candidate.localized : part.body;
      const key = vnrRuleKey(part);
      display.set(key, display.has(key) && display.get(key) !== localized ? part.body : localized);
    }
    vnrRuleDisplays.set(definition, display);
  }
  function vnrRuleDisplay(definition, part, original = part) {
    if (!definition || part.body !== original.body ||
        ((part.given || part.givenBy?.length) && part.vnrRuleSource !== definition)) return part;
    const body = vnrRuleDisplays.get(definition)?.get(vnrRuleKey(original));
    return body === undefined || body === part.body ? part : { ...part, body };
  }
`, start.length);
  const words = 'if (d.words) return d.words.map(wordsPart);';
  insert(words, '\n    const vnrPartBodies = new Map();', words.length);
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
  const first = "else out.push({ label: lb, body: body, key: Array.isArray(e.on) ? e.on.join('+') : e.on === 'converted' ? 'converted:' + (e.conversion || '') : e.on, effects: [i] });";
  insert(first, '{ ', 'else '.length);
  insert(first, '\n        vnrPartBodies.set(out[out.length - 1], vnrBody);\n      }', first.length);
  if (passives) {
    const passive = 'var always = d.passive ? [].concat(d.passive) : passiveWords(d).concat(auraWords(d));';
    insert(passive, 'let vnrPassive;\n    ');
    insert(passive, '(vnrPassive = vnrCollectRule(() => ', 'var always = d.passive ? [].concat(d.passive) : '.length);
    insert(passive, ')).english', passive.length - 1);
    const push = "always.forEach(function (w) { out.push({ label: 'Passive', body: w, key: 'passive' }); });";
    insert(push, ' if (vnrPassive) vnrPartBodies.set(out[out.length - 1], vnrMatchRule(w, vnrPassive.frames));',
      push.indexOf(' }); });') + ' });'.length);
  }
  insert('return out;'+lineEnding(source)+'  }'+lineEnding(source)+lineEnding(source)+'  // One written line', 'vnrSaveRuleDisplay(d, out, vnrPartBodies);\n    ');
  insert('return { card: card, parts: parts, lines: lines,', 'vnrRuleDisplay: vnrRuleDisplay, ', 'return { '.length);
  return edits;
}

function lineEnding(source) {
  return source.includes('\r\n') ? '\r\n' : '\n';
}
