import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { cardNameRendererEdits } from '../tools/duelist-card-names.mjs';
import { submittedCardBindings } from '../tools/duelist-submitted-cards.mjs';

test('submission title IDs follow the shipped deck and card IDs and keep the picture separate', () => {
  const source = `var duelistPlayerDecks = {
    'testDeck': {cards: {}, custom: [
      {id: 7, card: {name: 'Mention "Starter"', text: 'Rules.', art: 'Creator note.'}, pic: 'starter'}
    ]}
  };`;
  const { entries: [{ row, binding }], names, preserved } = submittedCardBindings(source);
  assert.equal(row.id, 'duelist-submitted-card:testDeck:7:name');
  assert.equal(row.raw, 'Mention "Starter"');
  assert.equal(binding.code, '_madeplayertestDeckN7');
  assert.deepEqual(binding.pieces, [{ text: row.raw }]);
  assert.equal(names.get(`${row.start}:${row.end}`), row.id);
  assert.deepEqual([...preserved].map(([span, reason]) => [source.slice(...span.split(':').map(Number)), reason]), [
    ['starter', 'duelist-submission-card-art-path'],
    ['Creator note.', 'duelist-submission-creator-art-note'],
  ]);
  assert.throws(() => submittedCardBindings(source.replace('id: 7', 'id: 0')), /Unexpected stock Duelist card/);
});

test('the name display map requires the exact original title and respects inline editor cards', () => {
  const source = `DL.cardview = (function () {
  const DL = { settings: { frames: {} }, CARDS: {} };
  const ui = { el: () => ({}) }, frames = {};
  function placeholderLook(d, frames) {
    return {
      name: d.name
    };
  }
  function placeholderArt(ph) { return ph; }
  function face(c, d) {
    const L = {};
    if (false) return;
    else L.ph = placeholderLook(d, frames);
    return L.ph.name;
  }
  function art(c, d) { return placeholderArt(placeholderLook(d, DL.settings.frames)); }
  function related() { return []; }
  function info(c, d) {
    var out = { name: d.name, lines: [], related: related(d) };
    var other;
    if (other) out.otherName = '/ ' + DL.CARDS[other].name;
    return out.name;
  }
  function paint(box, parent, ph, info) {
    ui.el('div', 'card-ph-name', box, ph.name);
    var n = ui.el('div', 'info-name', parent, info.name);
  }
  return { face, art, info };
})();`;
  const code = '_madeplayertestDeckN7';
  const edits = cardNameRendererEdits(source, new Map([[code, ['Stock', 'Localized']]]));
  let patched = source;
  for (const { start, end, value } of edits.sort((a, b) => b.start - a.start)) {
    patched = patched.slice(0, start) + value + patched.slice(end);
  }
  const DL = {};
  runInNewContext(patched, { DL });
  const registered = Object.freeze({ name: 'Stock' });
  assert.equal(DL.cardview.info({ code }, registered), 'Localized');
  assert.equal(DL.cardview.face({ code }, registered), 'Localized');
  assert.equal(DL.cardview.art({ code }, registered).name, 'Localized');
  assert.equal(DL.cardview.face({ code, entry: registered }, registered), 'Stock');
  assert.equal(DL.cardview.info({ code }, { name: 'Replacement' }), 'Replacement');
  assert.equal(DL.cardview.info({ code: '_mademine1N7' }, registered), 'Stock');
  assert.equal(registered.name, 'Stock');
});
