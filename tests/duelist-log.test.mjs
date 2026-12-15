import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { duelistLogEdits, logOwnerBinding, logOwnerReplacement } from '../tools/duelist-log.mjs';
import { duelistAnimationEdits, duelistChoiceEdits } from '../tools/duelist-live-display.mjs';

function applyEdits(source, edits) {
  return edits.toSorted((a, b) => b.start - a.start)
    .reduce((text, { start, end, value }) => text.slice(0, start) + value + text.slice(end), source);
}

test('Duelist log aliases respect visibility, duplicate suppression and choice indices', () => {
  const source = `DL.log = (function () {
  function fill(text, values) { return text.replace(/\\{(\\w+)\\}/g, (_, key) => values[key]); }
  function nameOf(code) {
    return DL.CARDS[code] ? DL.CARDS[code].name : DL.S.log.aCard;
  }
  function whose(D, p) {
    return p === D.viewer ? DL.S.log.your : D.s.players[p].name + '\\'s';
  }
  function fired(D, e) {
    if (e.ctrl !== D.viewer && !e.faceUp && !e.away) return null;
    let part = DL.text.parts(DL.CARDS[e.code]).find(p => p.effects.includes(e.idx));
    if (!part) return null;
    return { p: e.ctrl, effect: true, text: nameOf(e.code) + ' - ' + (part.label ? part.label + ': ' : '') + part.body };
  }
  function chose(D, e) {
    const d = DL.CARDS[e.code];
    const lines = DL.text.choiceLines(d.effects[e.idx], d);
    if (!lines[e.option] || (e.p !== D.viewer && e.faceUp === false)) return null;
    const who = () => whose(D, e.p);
    return { p: e.p, text: fill(DL.S.log.chose, { who: who(D, e.p), line: lines[e.option] }) };
  }
  function add(D, events) {
    const said = {};
    events.forEach(function (e) {
      const line = fired(D, e);
      if (!line) return;
      if (line.effect) {
        if (said[e.uid + '|' + line.text]) return;
        said[e.uid + '|' + line.text] = true;
      }
      D.log.push(line.text);
    });
  }
  return { add: add, chose, nameOf, whose };
})();`;
  const { row, binding } = logOwnerBinding(source);
  assert.throws(() => logOwnerReplacement(row, binding, '{name} {name}'), /placeholders/);
  const edits = duelistLogEdits(source, {
    names: [[JSON.stringify(['egg', 'Egg']), 'بيض']],
    words: [
      [JSON.stringify(['egg', 'body', 'First prose']), ['نص']],
      [JSON.stringify(['egg', 'body', 'Second prose']), ['نص']],
      [JSON.stringify(['egg', 'option', 'Left']), ['يسار']],
    ],
    owner: logOwnerReplacement(row, binding, 'للاعب {name}'),
  });
  const code = applyEdits(source, edits);
  const effects = [{}, {}];
  const parts = [
    { label: '', body: 'First prose', options: ['Left', 'Right'], effects: [0] },
    { label: '', body: 'Second prose', effects: [1] },
  ];
  const DL = {
    CARDS: { egg: { name: 'Egg', effects } },
    S: { log: { your: 'your', aCard: 'a card', chose: '{who} chose {line}' } },
    text: { parts: () => parts, choiceLines: () => ['Left', 'Right'] },
  };
  const log = runInNewContext(code + '\nDL.log', { DL });
  const D = { viewer: 0, s: { players: [{ name: 'You' }, { name: 'Opponent' }] }, log: [] };
  const common = { code: 'egg', uid: 1, ctrl: 1 };
  log.add(D, [
    { ...common, idx: 0, faceUp: false },
    { ...common, idx: 0, faceUp: true },
    { ...common, idx: 1, faceUp: true },
    { ...common, idx: 1, faceUp: true },
  ]);
  assert.deepEqual(D.log, ['بيض - نص', 'بيض - نص']);
  assert.equal(log.chose(D, { ...common, idx: 0, option: 0, p: 1, faceUp: false }), null);
  assert.equal(log.chose(D, { ...common, idx: 0, option: 0, p: 1, faceUp: true }).text, 'للاعب Opponent chose يسار');
  assert.equal(log.chose(D, { ...common, idx: 0, option: 1, p: 1, faceUp: true }).text, 'للاعب Opponent chose Right');
  assert.equal(log.displayChoice('egg', -1, 0, 'Left'), 'Left');
  assert.equal(log.displayChoice('egg', 1, 0, 'Left'), 'Left');
  assert.equal(log.displayChoice('egg', 0, 1, 'Left'), 'Left');
  assert.equal(DL.CARDS.egg.name, 'Egg');
  assert.deepEqual(parts[0].options, ['Left', 'Right']);
});

test('Duelist animations localize visible names and effects, with hidden choices suppressed', () => {
  const source = `
function fired(D, e, part) {
  if (e.ctrl !== D.viewer && !e.faceUp && !e.away) return;
  toastAt(D, DL.CARDS[e.code].name + ': ' + part.label);
}
function activate(D, e) {
  var d = DL.CARDS[e.code];
  toastAt(D, d.name + ': Activated');
  showBig(D, e.code, d.name);
}
function chose(D, e, lines) {
  var d = DL.CARDS[e.code];
  if (e.p !== D.viewer && lines && lines[e.option]) toastAt(D, d.name + ': ' + lines[e.option]);
}
var trace = [];
({ fired, activate, chose, diagnostic: DL.CARDS.egg.name });`;
  const code = applyEdits(source, duelistAnimationEdits(source, { names: true, rules: true, choices: true }));
  const D = { viewer: 0, messages: [], card: null };
  const DL = {
    CARDS: { egg: { name: 'Egg' } },
    log: {
      displayCard: (key, original) => key === 'egg' && original === 'Egg' ? 'بيض' : original,
      displayPart: (key, part) => key === 'egg' ? { ...part, label: 'تفعيل' } : part,
      displayChoice: (key, index, option, original) =>
        key === 'egg' && index === 2 && option === 1 && original === 'Right' ? 'يمين' : original,
    },
  };
  const anim = runInNewContext(code, {
    DL,
    toastAt: (duel, text) => duel.messages.push(text),
    showBig: (duel, code, name) => { duel.card = [code, name]; },
  });
  const event = { code: 'egg', ctrl: 1, p: 1, idx: 2, option: 1 };
  const part = { label: 'Trigger' };
  const lines = ['Left', 'Right'];
  anim.fired(D, { ...event, faceUp: false }, part);
  anim.chose(D, { ...event, faceUp: false }, lines);
  assert.deepEqual(D.messages, []);
  anim.fired(D, { ...event, faceUp: true }, part);
  anim.chose(D, { ...event, faceUp: true }, lines);
  anim.chose(D, { ...event, faceUp: true, option: 0 }, lines);
  anim.activate(D, event);
  assert.deepEqual(D.messages, ['بيض: تفعيل', 'بيض: يمين', 'بيض: Left', 'بيض: Activated']);
  assert.deepEqual(D.card, ['egg', 'بيض']);
  assert.equal(anim.diagnostic, 'Egg');
  assert.equal(part.label, 'Trigger');
  assert.deepEqual(lines, ['Left', 'Right']);
});

test('Duelist choice display preserves the actionable index, hover card and disabled reason', () => {
  const source = `(pd, st, lines, list, gives) => {
    return { value: st.option, text: lines[st.option], card: gives(list[st.option]), off: st.why };
  };`;
  const optionFor = runInNewContext(applyEdits(source, duelistChoiceEdits(source)), {
    DL: { log: { displayChoice: (code, index, option, original) =>
      code === 'egg' && index === 2 && option === 1 && original === 'Right' ? 'يمين' : original } },
  });
  const lists = [['Left', 'Right'], ['hen', 'chick'], card => card];
  const status = { option: 1, why: 'room' };
  assert.deepEqual({ ...optionFor({ code: 'egg', idx: 2 }, status, ...lists) },
    { value: 1, text: 'يمين', card: 'chick', off: 'room' });
  assert.equal(optionFor({ code: 'egg', idx: -1 }, status, ...lists).text, 'Right');
});
