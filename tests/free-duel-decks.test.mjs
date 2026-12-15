import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { calendarSeries, deckBrowserEdits, freeDuelDeckBindings, freeDuelDeckEdits } from '../tools/free-duel-decks.mjs';
import { duelistDeckSaveSpans, duelistUiBindings } from '../tools/duelist-display.mjs';

test('stock deck bindings follow source precedence and leave custom names and deck keys intact', () => {
  const sources = new Map([
    [calendarSeries, `var nnn2026 = {freeDuel: {decks: [
      {key: 'demo', card: 'starter', blurb: 'Starter deck'},
      {key: 'wind', deck: 'pre:wind'},
      {key: 'ultra', deck: 'proto:ultra', blurb: 'Local blurb'},
    ]}};`],
    ['scripts/misc/duelist/engine/js/data/prebuilt.js', `
      DL.PREBUILT_DECKS = {wind: {name: DL.CARDS.windBoss.name}};
      DL.PREBUILT_EXTRA = {'proto:ultra': {name: 'Unite', blurb: 'Overridden blurb'}};
    `],
    ['scripts/misc/duelist/engine/js/data/duelists.js', `DL.PROTOTYPE_DECKS = {ultra: {name: 'ULTRA'}};`],
  ]);
  const { entries, inheritedCards } = freeDuelDeckBindings(path => sources.get(path));
  assert.deepEqual([...inheritedCards], [['demo', 'starter'], ['wind', 'windBoss']]);
  assert.deepEqual(entries.map(({ row, binding }) => [row.id, binding.pieces[0].text]), [
    ['free-duel-deck:demo:blurb', 'Starter deck'],
    ['free-duel-deck:ultra:name', 'Unite'],
    ['free-duel-deck:ultra:blurb', 'Local blurb'],
  ]);
  const source = `duelistHost.freeDuelTile = function (deck) {
    return {key: deck.key, blurb: deck.blurb || "", name: duelistHost.freeDuelName(deck)};
  };
  duelistHost.freeDuelName = function (deck) {
    return deck.name || (DL.CARDS[deck.card] || {}).name || (DL.DEMO.decks[deck.key] || {}).name || deck.key;
  };`;
  const aliases = [
    [JSON.stringify(['demo', 'name', 'Starter']), 'بداية &'],
    [JSON.stringify(['demo', 'blurb', 'Starter deck']), 'وصف'],
  ];
  const patched = freeDuelDeckEdits(source, aliases).toSorted((a, b) => b.start - a.start)
    .reduce((code, { start, end, value }) => code.slice(0, start) + value + code.slice(end), source);
  const deck = { key: 'demo', card: 'starter', blurb: 'Starter deck' };
  const nnn2026 = { freeDuel: { decks: [deck] } };
  const duelistHost = { series: nnn2026 };
  const output = runInNewContext(patched + '\nduelistHost.freeDuelTile', {
    duelistHost, nnn2026, DL: { CARDS: { starter: { name: 'Starter' } }, DEMO: { decks: {} } },
  });
  assert.deepEqual({ ...output(deck) }, { key: 'demo', blurb: 'وصف', name: 'بداية &' });
  assert.deepEqual({ ...output({ ...deck }) }, { key: 'demo', blurb: 'Starter deck', name: 'Starter' });
  deck.name = 'Overridden name';
  assert.equal(output(deck).name, 'Overridden name');
  assert.equal(deck.blurb, 'Starter deck');
});

test('standalone deck browser aliases affect only the prebuilt display record', () => {
  const source = `DL.ui.screens.decks = (function () {
    return { find: function (ref) {
      if (ref === 'mine:1') return {ref, name: 'My deck'};
      var p = DL.decks.prebuilt().find(entry => entry.ref === ref);
      return p ? { ref: ref, mine: false, name: p.name, cards: p.cards, blurb: p.blurb, pre: p } : null;
    }};
  })();`;
  const labels = [
    [JSON.stringify(['pre:wind', 'name', 'Wind']), 'ريح'],
    [JSON.stringify(['pre:wind', 'blurb', 'Uses wind']), 'الوصف'],
  ];
  const edits = deckBrowserEdits(source, labels).toSorted((a, b) => b.start - a.start);
  const patched = edits.reduce((code, { start, end, value }) => code.slice(0, start) + value + code.slice(end), source);
  const deck = { ref: 'pre:wind', name: 'Wind', blurb: 'Uses wind', cards: { wind: 2 } };
  const DL = { decks: { prebuilt: () => [deck] }, ui: { screens: {} } };
  const browser = runInNewContext(patched + '\nDL.ui.screens.decks', { DL });
  const view = browser.find('pre:wind');
  assert.equal(view.name, 'ريح');
  assert.equal(view.blurb, 'الوصف');
  assert.equal(view.ref, deck.ref);
  assert.equal(view.pre, deck);
  assert.equal(view.cards, deck.cards);
  assert.equal(deck.name, 'Wind');
  assert.equal(browser.find('mine:1').name, 'My deck');
  deck.mod = 'example';
  assert.equal(browser.find('pre:wind').name, 'Wind');
  delete deck.mod;
  deck.name = 'Alternate wind';
  assert.equal(browser.find('pre:wind').name, 'Alternate wind');
});

test('visible deck dictionary entries exclude saved default names', () => {
  const source = `DL.S = {decks: {title: 'Decks', starter: 'Starter', folderName: 'Folder {n}', count: '{n} decks'}};`;
  assert.deepEqual([...duelistUiBindings(source)].map(({ row }) => row.context.key), ['decks.title', 'decks.count']);
  assert.deepEqual([...duelistDeckSaveSpans(source)].map(span => source.slice(...span.split(':').map(Number))),
    ['Starter', 'Folder {n}']);
});
