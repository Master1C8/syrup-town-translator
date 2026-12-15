import { displayTextPieces } from './inventory-display.mjs';
import { parseScript } from './source-syntax.mjs';

const engine = 'scripts/misc/duelist/engine/js';
export const duelistTutorialSource = `${engine}/data/tutorial-scripts.js`;
export const duelistTutorialCast = `${engine}/data/characters.js`;
export const duelistSceneSource = `${engine}/ui/characters.js`;
const scriptSpeakers = new Set(['player', 'foxf', 'foxm', 'foxOpp', 'foxSec', 'foxd']);
const directions = new Set(['glow', 'card', 'effect', 'focus', 'outfit', 'im', 'bg', 'fade', 'show', 'left', 'leave']);
const conditions = /(\s*[?!][A-Za-z][^;]*;)+\s*$/u;
const tokens = /(<br\s*\/?>|<\/?[bi]>|<3|\b(?:player|foxf|foxm)F\b|\*(?:he|him|his)\b|\{\w+\})/gu;

function dlAssignment(source, name) {
  const statement = parseScript(source).body.find(node => node.type === 'ExpressionStatement' &&
    node.expression.type === 'AssignmentExpression' && node.expression.left.object?.name === 'DL' &&
    node.expression.left.property?.name === name);
  if (!statement) throw new Error('Missing Duelist declaration: ' + name);
  return statement;
}

export function duelistSceneFunction(source) {
  return dlAssignment(source, 'sceneFromText');
}

export function duelistTutorialBindings(source, casts) {
  const expressions = dlAssignment(casts, 'EXPRESSIONS').expression.right;
  const scripts = dlAssignment(source, 'TUTORIAL_SCRIPTS').expression.right;
  if (expressions.type !== 'ArrayExpression' || scripts.type !== 'ObjectExpression') {
    throw new Error('Unexpected v14 Duelist tutorial declarations');
  }
  const emotions = new Set();
  for (const { properties } of expressions.elements) {
    for (const field of properties.filter(field => ['index', 'alts'].includes(field.key.name))) {
      for (const expression of field.value.value.split(', ')) if (expression) emotions.add(expression);
    }
  }
  const entries = [];
  const preserved = [];
  const aliases = new Map();
  const keys = new Set();
  function keep(id, start, end, reason) {
    if (start === end) return;
    preserved.push({ id, path: duelistTutorialSource, start, end, raw: source.slice(start, end),
      role: 'preserve-exactly', reason });
  }
  for (const { key, value } of scripts.properties) {
    const script = key.value ?? key.name;
    const start = value.start + 1;
    const end = value.end - 1;
    const raw = source.slice(start, end);
    if (value.type !== 'Literal' || typeof value.value !== 'string' || keys.has(script) ||
        raw.replaceAll('\\n', '\n') !== value.value || /\\(?!n)/u.test(raw)) {
      throw new Error('Unexpected v14 Duelist tutorial script: ' + script);
    }
    keys.add(script);
    const ids = [];
    function add(label, id, index, first, mode, reason) {
      if (!label.trim()) throw new Error('Missing v14 Duelist tutorial prose: ' + id);
      const pieces = displayTextPieces(label, tokens);
      let offset = first;
      for (const piece of pieces) {
        const after = offset + (piece.text ?? piece.fixed).length;
        if (piece.fixed) keep(`${id}:token:${offset}`, offset, after, 'duelist-tutorial-text-token');
        offset = after;
      }
      if (!pieces.some(piece => piece.text?.trim())) return;
      const row = { id, path: duelistTutorialSource, line: value.loc.start.line, start: first,
        end: first + label.length, reason, context: { script, line: index + 1 } };
      entries.push({ row, binding: { mode, pieces } });
      ids.push(id);
    }
    let offset = start;
    for (const [index, line] of raw.split('\\n').entries()) {
      const id = `duelist-tutorial:${script}:${index + 1}`;
      const lineEnd = offset + line.length;
      const tail = line.match(conditions)?.index ?? line.length;
      const [verb, word] = line.trim().split(' ');
      if (verb === 'choices') {
        const contentEnd = offset + tail;
        let choiceStart = offset + line.indexOf('choices ') + 'choices '.length;
        keep(`${id}:command`, offset, choiceStart, 'duelist-tutorial-command');
        keep(`${id}:condition`, contentEnd, lineEnd, 'duelist-tutorial-condition');
        for (const [choiceIndex, choice] of source.slice(choiceStart, contentEnd).split('|').entries()) {
          const choiceId = `${id}:${choiceIndex + 1}`;
          const split = choice.indexOf('>');
          const label = split < 0 ? choice : choice.slice(0, split);
          add(label, choiceId, index, choiceStart, 'scene-plain', 'duelist-tutorial-choice');
          const next = choiceStart + choice.length;
          const after = next < contentEnd ? next + 1 : next;
          keep(`${choiceId}:target`, choiceStart + label.length, after, 'duelist-tutorial-choice-target');
          choiceStart = after;
        }
      } else if (scriptSpeakers.has(verb) || verb === 't') {
        const head = new RegExp(`^\\s*${verb} +`).exec(line)?.[0].length;
        const body = head + (verb !== 't' && emotions.has(word) ? line.slice(head).match(/^\S+ */u)[0].length : 0);
        keep(`${id}:speaker`, offset, offset + body, 'duelist-tutorial-speaker');
        keep(`${id}:condition`, offset + tail, lineEnd, 'duelist-tutorial-condition');
        add(line.slice(body, tail), id, index, offset + body, 'scene', 'duelist-tutorial-dialogue');
      } else {
        if (verb && !directions.has(verb)) throw new Error(`Unexpected v14 Duelist tutorial command: ${id} ${verb}`);
        keep(`${id}:command`, offset, lineEnd, 'duelist-tutorial-command');
      }
      if (lineEnd < end) keep(`${id}:break`, lineEnd, lineEnd + 2, 'duelist-tutorial-line-break');
      offset = lineEnd + 2;
    }
    if (ids.length) aliases.set(`${start}:${end}`, ids);
  }
  return { entries, preserved, aliases };
}
