import { createHash } from 'node:crypto';
import { displayTextPieces } from './inventory-display.mjs';

const transition = /^(m?trans) ([\w-]+);[ \t]*(.*?)(?:\s+[!?][\w-]+(?:[ \t]+[^;<>]+)?;(?:\s*[!?][\w-]+(?:[ \t]+[^;<>]+)?;)*)?$/;
const controls = /(<br\s*\/?\s*>|<\/?[bi]>|\bSET\b|\b[a-z][\w]*[FL]\b|\bSCENE\b|\*\w+|\{\w+\})/g;

export function sceneTransitionBindings(protectedRows, scripted = []) {
  const entries = new Map();
  const occurrences = [];
  const unresolved = [];
  const displaySpans = new Map();
  for (const source of protectedRows) {
    if (source.reason !== 'scene-control' || !/^m?trans /.test(source.raw)) continue;
    const match = transition.exec(source.raw);
    const [, command, target, original] = match ?? [];
    if (!original || /[;\\]|\$\{|\b(?:m?trans|color|name) /u.test(original) ||
        original.replace(controls, '').includes('<')) {
      unresolved.push(source.id);
      continue;
    }
    const pieces = displayTextPieces(original, controls);
    if (!pieces.some(piece => piece.text)) continue;
    const key = JSON.stringify([command, target, original]);
    const id = `scene-transition:${createHash('sha256').update(key).digest('hex').slice(0, 24)}`;
    const start = source.start + source.raw.indexOf(original, source.raw.indexOf(';') + 1);
    const row = { id, path: source.path, start, end: start + original.length, line: source.line,
      reason: 'scene-transition-label', context: { command, target } };
    if (!entries.has(key)) {
      entries.set(key, { row, binding: { mode: 'scene-transition', key, original, pieces } });
    }
    occurrences.push({ row: { ...row, id: `${source.id}:transition-display` }, bindingId: id });
  }
  for (const { command, target, original, path, start, end, line, span, sourceLabel } of scripted) {
    const pieces = displayTextPieces(original, controls);
    if (!pieces.some(piece => piece.text)) continue;
    const key = JSON.stringify([command, target, original]);
    const id = 'scene-transition:' + createHash('sha256').update(key).digest('hex').slice(0, 24);
    if (!entries.has(key)) entries.set(key, {
      row: { id, path, start, end, line, reason: 'scene-transition-label', context: { command, target, source: sourceLabel } },
      binding: { mode: 'scene-transition', key, original, pieces },
    });
    if (span) {
      const spanKey = path + ':' + span.start + ':' + span.end;
      if (!displaySpans.has(spanKey)) displaySpans.set(spanKey, id);
    }
  }
  return { entries: [...entries.values()], occurrences, unresolved, displaySpans };
}

export function sceneTransitionEdits(source, replacements) {
  const hook = `writeFunction("writeScene('"+data.player.currentCharacter+"', '"+target+"')", name, color);`;
  const start = source.indexOf('function writeHTML(text, container) {');
  if (start < 0 || source.includes('vnrSceneTransition')) throw new Error('Unexpected scene transition renderer');
  const labels = JSON.stringify(replacements).replaceAll('<', '\\u003c');
  const edits = [{ start, end: start, value: `const vnrSceneTransitions = new Map(${labels});
function vnrSceneTransition(command, target, original) {
  if (typeof original !== 'string') return original;
  const label = vnrSceneTransitions.get(JSON.stringify([command, target, original.trim()]));
  return label?.html ?? original;
}

` }];
  const offset = hook.indexOf(', name,') + 2;
  for (const command of ['trans', 'mtrans']) {
    const caseStart = source.indexOf(`case "${command}":`, start);
    const nextCase = source.indexOf('case "', caseStart + 6);
    const call = source.indexOf(hook, caseStart);
    const duplicate = source.indexOf(hook, call + hook.length);
    if (caseStart < 0 || call < caseStart || call >= nextCase || (duplicate >= 0 && duplicate < nextCase)) {
      throw new Error(`Unexpected ${command} display hook`);
    }
    const label = call + offset;
    edits.push({ start: label, end: label,
      value: `vnrSceneTransition(${JSON.stringify(command)}, target, ` });
    edits.push({ start: label + 'name'.length, end: label + 'name'.length, value: ')' });
  }
  const commands = new Set(replacements.map(([key]) => JSON.parse(key)[0]));
  for (const [command, call, handler, label] of [
    ['func', 'writeFunction(func, name);', 'func', 'name'],
    ['button', 'writeFunction(func, name, color);', 'func', 'name'],
    ['cancel', `writeFunction("writeScene('"+data.player.currentCharacter+"', 'cancel')", "Go back");`, '"cancel"', '"Go back"'],
  ]) {
    if (!commands.has(command)) continue;
    const caseStart = source.indexOf('case "' + command + '":', start);
    const nextCase = source.indexOf('case "', caseStart + 6);
    const position = source.indexOf(call, caseStart);
    if (caseStart < 0 || position < caseStart || position >= nextCase) throw new Error('Unexpected ' + command + ' display hook');
    const begin = position + call.lastIndexOf(', ' + label) + 2;
    const end = begin + label.length;
    edits.push({ start: begin, end: begin, value: 'vnrSceneTransition(' + JSON.stringify(command) + ', ' + handler + ', ' },
      { start: end, end, value: ')' });
  }
  return edits;
}
