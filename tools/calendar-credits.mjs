import { fullAncestor } from 'acorn-walk';
import { parseScript } from './source-syntax.mjs';

export const calendarHost = 'scripts/misc/duelist/duelist-host.js';
const fixed = /(^# | \| |<\/?i>|(?<!\w)[a-z][\w]*F\b|\b2026\b|Noodle Jacuzzi|\bIHOP\b|^(?:Salisard|Astra|Cryptogreek|SlackerSavior|Teakoxls|King_Qwerty|Tutel)(?= \())/g;

export function calendarCreditBindings(rows) {
  const entries = [];
  const preserved = [];
  const fixedRows = new Set();
  for (const row of rows.filter(item => item.reason === 'scene-credits')) {
    if (row.context.called !== 'nnn2026Day' || row.context.calendarDay !== 30) continue;
    const { raw, start } = row;
    const heading = raw.startsWith('# ');
    // Use source offsets to keep identical wording distinguishable from the fixed tokens.
    const pieces = [];
    let cursor = 0;
    for (const match of raw.matchAll(fixed)) {
      if (cursor < match.index) pieces.push({ text: raw.slice(cursor, match.index) });
      pieces.push({ fixed: match[0] });
      cursor = match.index + match[0].length;
    }
    if (cursor < raw.length) pieces.push({ text: raw.slice(cursor) });
    if (pieces.some(piece => piece.text && /[|<>\\]|\$\{/.test(piece.text))) {
      throw new Error(`Unsupported calendar credit syntax: ${row.id}`);
    }
    if (!pieces.some(piece => piece.text?.trim())) {
      preserved.push({ ...row, role: 'preserve-exactly', reason: 'calendar-credit-attribution' });
      fixedRows.add(row.id);
      continue;
    }
    entries.push({ row, binding: { mode: heading ? 'scene-plain' : 'scene', pieces } });
    let offset = start;
    for (const piece of pieces) {
      if (piece.fixed) {
        preserved.push({ ...row, id: `${row.id}:fixed:${offset}`, start: offset, end: offset + piece.fixed.length,
          raw: piece.fixed, role: 'preserve-exactly', reason: 'calendar-credit-literal' });
      }
      offset += (piece.fixed ?? piece.text).length;
    }
  }
  return { entries, preserved, fixedRows };
}

export function calendarCreditHint(source) {
  const spans = [];
  fullAncestor(parseScript(source), (node, _, parents) => {
    if (node.type !== 'CallExpression' || node.callee.object?.name !== 'ui' || node.callee.property?.name !== 'el') return;
    const [tag, classes, , label] = node.arguments;
    if (tag?.value !== 'div' || classes?.value !== 'fd-reveal-hint nnn-credits-hint' || label?.value !== 'Click to continue') return;
    if (!parents.some(parent => parent.type === 'AssignmentExpression' &&
        parent.left.object?.name === 'duelistHost' && parent.left.property?.name === 'rollCredits')) return;
    spans.push({ start: label.start + 1, end: label.end - 1 });
  });
  if (spans.length !== 1) throw new Error('Unexpected calendar credits hint');
  return spans[0];
}
