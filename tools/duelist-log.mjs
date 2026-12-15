import { displayRulePart } from './duelist-card-rules.mjs';
import { displayTriggerLabel } from './duelist-generated-rules.mjs';
import { messageSlots } from './duelist-display.mjs';

export const duelistLog = 'scripts/misc/duelist/engine/js/ui/log.js';
const nameReturn = 'return DL.CARDS[code] ? DL.CARDS[code].name : DL.S.log.aCard;';
const ownerReturn = "return p === D.viewer ? DL.S.log.your : D.s.players[p].name + '\\'s';";
const effectReturn = "return { p: e.ctrl, effect: true, text: nameOf(e.code) + ' - ' + (part.label ? part.label + ': ' : '') + part.body };";
const chosenReturn = 'return { p: e.p, text: fill(DL.S.log.chose, { who: who(D, e.p), line: lines[e.option] }) };';

function exactOffset(source, anchor) {
  const start = source.indexOf(anchor);
  if (start < 0 || source.lastIndexOf(anchor) !== start) throw new Error(`Unexpected Duelist log renderer: ${anchor}`);
  return start;
}

export function logOwnerBinding(source) {
  const position = exactOffset(source, ownerReturn);
  const start = position + ownerReturn.indexOf('D.s.players');
  const end = position + ownerReturn.length - 1;
  const raw = source.slice(start, end);
  const row = { id: 'duelist-log:owner', path: duelistLog, start, end, raw,
    line: source.slice(0, start).split('\n').length, reason: 'duelist-log-display-format', context: { field: 'owner' } };
  return { row, binding: { mode: 'duelist-log-owner', pieces: [{ text: "{name}'s" }], placeholders: ['{name}'] } };
}

export function logOwnerReplacement(row, binding, text) {
  if (JSON.stringify(messageSlots(text)) !== JSON.stringify(binding.placeholders) ||
      /[{}]/.test(text.replace(/\{name\}/g, ''))) throw new Error(`Changed Duelist log placeholders: ${row.id}`);
  return text === binding.pieces[0].text ? undefined : text.trim();
}

export function duelistLogEdits(source, { names = [], words = [], generated = false, triggers = [], owner }) {
  const edits = [];
  function insert(anchor, offset, value) {
    const start = exactOffset(source, anchor) + offset;
    edits.push({ start, end: start, value });
  }
  const literal = value => JSON.stringify(value).replaceAll('<', '\\u003c');
  const module = 'DL.log = (function () {';
  if (owner !== undefined) {
    const expression = 'D.s.players[p].name + ';
    insert(ownerReturn, ownerReturn.indexOf(expression), `fill(${literal(owner)}, { name: D.s.players[p].name }) ?? (`);
    insert(ownerReturn, ownerReturn.length - 1, ')');
  }
  if (!names.length && !words.length && !generated && !triggers.length) return edits;

  insert(module, module.length, `
  const vnrLogNames = new Map(${literal(names)});
  const vnrLogWords = new Map(${literal(words)});
  const vnrLogTriggers = new Map(${literal(triggers)});
  ${displayRulePart.toString()}
  ${displayTriggerLabel.toString()}
  function vnrLogName(code, original) {
    return vnrLogNames.get(JSON.stringify([code, original])) ?? original;
  }
  function vnrLogPart(code, original) {
    let part = displayRulePart(vnrLogWords, code, original);
    ${generated ? 'part = DL.text.vnrRuleDisplay(DL.CARDS[code], part, original);' : ''}
    part = displayTriggerLabel(vnrLogTriggers, original, part);
    ${names.length ? 'const displayNames = DL.cardview?.displayRuleNames;\n    if (displayNames) return { ...part, body: displayNames(part.body), options: part.options?.map(displayNames) };' : ''}
    return part;
  }
  function vnrLogChoice(code, index, option, original) {
    if (index < 0 || typeof original !== 'string' || !vnrLogWords.size) return original;
    const definition = DL.CARDS[code];
    if (!definition) return original;
    const part = DL.text.parts(definition).find(part =>
      (part.effects || []).indexOf(index) >= 0 && part.options?.[option] === original);
    return part ? vnrLogPart(code, part).options?.[option] ?? original : original;
  }
`);
  insert('return { add: add, ', 'return { add: add, '.length,
    'displayCard: vnrLogName, displayPart: vnrLogPart, displayChoice: vnrLogChoice, ');
  if (names.length) {
    insert(nameReturn, 'return '.length, 'vnrLogName(code, ');
    insert(nameReturn, nameReturn.length - 1, ')');
  }
  insert(effectReturn, 0, `const vnrOriginalPart = part;
      part = vnrLogPart(e.code, vnrOriginalPart);
      const vnrOriginalName = DL.CARDS[e.code] ? DL.CARDS[e.code].name : DL.S.log.aCard;
      const vnrCanonicalText = vnrOriginalName + ' - ' + (vnrOriginalPart.label ? vnrOriginalPart.label + ': ' : '') + vnrOriginalPart.body;
      `);
  insert(effectReturn, 'return { '.length, 'vnrCanonicalText: vnrCanonicalText, ');
  const dedupe = 'if (line.effect) {';
  insert(dedupe, dedupe.length, '\n        const vnrDisplayText = line.text;' +
    '\n        line.text = line.vnrCanonicalText ?? vnrDisplayText;');
  const recorded = "said[e.uid + '|' + line.text] = true;";
  insert(recorded, recorded.length, '\n        line.text = vnrDisplayText;');
  if (words.length) {
    const option = chosenReturn.indexOf('lines[e.option]');
    insert(chosenReturn, option, 'vnrLogChoice(e.code, e.idx, e.option, ');
    insert(chosenReturn, option + 'lines[e.option]'.length, ')');
  }
  return edits;
}
