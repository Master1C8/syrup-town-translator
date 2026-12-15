import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { duelistLogEdits, logOwnerBinding, logOwnerReplacement } from '../tools/duelist-log.mjs';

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
  return { add, chose, nameOf, whose };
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
  const code = edits.toSorted((a, b) => b.start - a.start)
    .reduce((text, { start, end, value }) => text.slice(0, start) + value + text.slice(end), source);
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
  assert.equal(DL.CARDS.egg.name, 'Egg');
  assert.deepEqual(parts[0].options, ['Left', 'Right']);
});
