import { fullAncestor } from 'acorn-walk';
import { alternatives, messageFor } from './honeycomb-display.mjs';
import { parseScript } from './source-syntax.mjs';

export const duelistText = 'scripts/misc/duelist/engine/js/engine/text.js';

export function generatedRuleBindings(source) {
  const definitions = [];
  fullAncestor(parseScript(source), node => {
    if (node.type === 'VariableDeclarator' && node.id.name === 'VERBS' && node.init?.type === 'ObjectExpression') {
      definitions.push(node.init);
    }
  });
  if (definitions.length !== 1) throw new Error('Unexpected Duelist generated effect table');
  const rows = [];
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
      const message = messageFor(node, source);
      if (!message) continue;
      const id = `duelist-effect:${key}:${index + 1}`;
      rows.push({
        row: { id, path: duelistText, start: node.start, end: node.end, line: node.loc.start.line,
          reason: 'duelist-effect-display-template', context: { verb: key } },
        binding: { mode: 'duelist-effect-template', pieces: [{ text: message.text }],
          operands: message.operands, staticSpans: message.staticSpans,
          placeholders: message.operands.map((_, i) => `{arg${i + 1}}`) },
      });
    }
  }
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

export function generatedRuleRuntimeEdits(source) {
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
  function vnrRuleCapture(read) {
    const prior = vnrRuleFrames;
    const frames = vnrRuleFrames = [];
    try {
      const english = read();
      const matching = frames.filter(frame => frame.english === english);
      return { english, localized: matching.length && matching.every(frame => frame.localized === matching[0].localized)
        ? matching[0].localized : english };
    } finally { vnrRuleFrames = prior; }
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
  function vnrRuleDisplay(definition, part) {
    if (!definition || part.given || part.givenBy?.length) return part;
    const body = vnrRuleDisplays.get(definition)?.get(vnrRuleKey(part));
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
  insert('return out;'+lineEnding(source)+'  }'+lineEnding(source)+lineEnding(source)+'  // One written line', 'vnrSaveRuleDisplay(d, out, vnrPartBodies);\n    ');
  insert('return { card: card, parts: parts, lines: lines,', 'vnrRuleDisplay: vnrRuleDisplay, ', 'return { '.length);
  return edits;
}

function lineEnding(source) {
  return source.includes('\r\n') ? '\r\n' : '\n';
}
