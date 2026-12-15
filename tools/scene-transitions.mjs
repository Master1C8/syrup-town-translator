import { createHash } from 'node:crypto';
import { displayTextPieces } from './inventory-display.mjs';

const transition = /^(m?trans) ([\w-]+);[ \t]*(.*?)(?:\s+[!?][\w-]+(?:[ \t]+[^;<>]+)?;(?:\s*[!?][\w-]+(?:[ \t]+[^;<>]+)?;)*)?$/;
const controls = /(<br\s*\/?\s*>|<\/?[bi]>|\bSET\b|\b[a-z][\w]*[FL]\b|\bSCENE\b|\*\w+|\{\w+\})/g;

export function sceneTransitionBindings(protectedRows) {
  const entries = new Map();
  const occurrences = [];
  const unresolved = [];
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
  return { entries: [...entries.values()], occurrences, unresolved };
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
  return edits;
}
