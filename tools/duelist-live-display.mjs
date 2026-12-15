import { full } from 'acorn-walk';
import { parseScript } from './source-syntax.mjs';

export const duelistAnimations = 'scripts/misc/duelist/engine/js/ui/anim.js';
export const duelistDuel = 'scripts/misc/duelist/engine/js/ui/duel.js';

function at(source, anchor) {
  const offset = source.indexOf(anchor);
  if (offset < 0 || source.lastIndexOf(anchor) !== offset) throw new Error(`Unexpected Duelist live renderer: ${anchor}`);
  return offset;
}

export function duelistAnimationEdits(source, { names, rules, choices, choiceToast }) {
  const edits = [];
  function wrap(start, end, prefix, suffix = ')') {
    edits.push({ start, end: start, value: prefix }, { start: end, end, value: suffix });
  }
  if (names) {
    // Past the playback code are diagnostic test names used as object keys.
    const playbackEnd = at(source, 'var trace = [];');
    full(parseScript(source), node => {
      if (node.type !== 'MemberExpression' || node.computed || node.property.name !== 'name' ||
          node.start >= playbackEnd) return;
      const card = node.object;
      if (card.type !== 'MemberExpression' || card.object.object?.name !== 'DL' || card.object.property?.name !== 'CARDS') return;
      const key = card.computed ? source.slice(card.property.start, card.property.end) : JSON.stringify(card.property.name);
      wrap(node.start, node.end, `DL.log.displayCard(${key}, `);
    });
    for (const anchor of ["toastAt(D, d.name + ': Activated'", 'showBig(D, e.code, d.name)']) {
      const start = at(source, anchor) + anchor.indexOf('d.name');
      wrap(start, start + 'd.name'.length, 'DL.log.displayCard(e.code, ');
    }
  }
  if (rules) {
    const anchor = " + ': ' + part.label);";
    const start = at(source, anchor) + anchor.indexOf('part.label');
    wrap(start, start + 'part'.length, 'DL.log.displayPart(e.code, ');
  }
  if (names || choices || choiceToast) {
    const anchor = "if (e.p !== D.viewer && lines && lines[e.option]) toastAt(D, d.name + ': ' + lines[e.option]);";
    const start = at(source, anchor);
    const guard = start + 'if (e.p !== D.viewer && '.length;
    edits.push({ start: guard, end: guard, value: 'e.faceUp !== false && ' });
    if (names) {
      const card = start + anchor.indexOf('d.name');
      wrap(card, card + 'd.name'.length, 'DL.log.displayCard(e.code, ');
    }
    if (choices) {
      const last = start + anchor.lastIndexOf('lines[e.option]');
      wrap(last, last + 'lines[e.option]'.length, 'DL.log.displayChoice(e.code, e.idx, e.option, ');
    }
  }
  return edits;
}

export function duelistChoiceEdits(source) {
  const anchor = 'return { value: st.option, text: lines[st.option], card: gives(list[st.option]),';
  const start = at(source, anchor) + anchor.indexOf('lines[st.option]');
  const end = start + 'lines[st.option]'.length;
  return [{ start, end: start, value: 'DL.log.displayChoice(pd.code, pd.idx, st.option, ' }, { start: end, end, value: ')' }];
}
