import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { calendarDeleteEdits, calendarEpisodeNameSpans, calendarFormatEdits, calendarFormatReplacement, calendarMenuFormats,
  calendarMenuSpans } from '../tools/calendar-menu.mjs';
import { buildEdits } from '../tools/localization-adapter.mjs';

test('Free Duel deck deletion keeps its two-step state when labels are localized', () => {
  const source = `duelistHost.freeDuelScreen = {
  show: function (ui, mine, args, deck) {
    var del = ui.button("Delete", mine, function () {
      if (del.textContent != "Delete") return args.onDelete(deck.key);
      del.textContent = "Tap again to delete";
    }, "small");
    return del;
  },
};
duelistHost.unrelated = function (ui) { ui.button("Outside", null, null); };`;
  const labels = calendarMenuSpans(source);
  assert.deepEqual(labels.map(row => row.original), ['Tap again to delete', 'Delete']);
  assert(labels.every(row => row.deleteLabel));
  const replacements = labels.flatMap(({ original, ...row }) =>
    buildEdits({ ...row, id: original }, { mode: 'js-literal', pieces: [{ text: original }] }, ['حذف'], new Map()));
  const edits = [...replacements, ...calendarDeleteEdits(source)].sort((a, b) => b.start - a.start);
  const patched = edits.reduce((code, { start, end, value }) => code.slice(0, start) + value + code.slice(end), source);
  const render = runInNewContext(patched + '\nduelistHost.freeDuelScreen.show', { duelistHost: {} });
  const ids = [];
  const ui = { button: (textContent, _, click) => ({ textContent, click }) };
  const args = { onDelete: key => ids.push(key) };
  const first = render(ui, {}, args, { key: 'player:17' });
  const second = render(ui, {}, args, { key: 'player:28' });
  first.click();
  second.click();
  assert.deepEqual(ids, []);
  assert.equal(first.textContent, 'حذف');
  first.click();
  assert.deepEqual(ids, ['player:17']);
  second.click();
  assert.deepEqual(ids, ['player:17', 'player:28']);
});

test('Free Duel count formats select locale plural forms and leave gameplay data untouched', () => {
  const source = `duelistHost.showFreeDuel = function () {
  const deck = { wins: 1 };
  const opp = { wins: 1 };
  const open = 2, list = [1, 2, 3], beaten = [1], opponents = [1, 2];
  const opponent = 'fox', DL = { DUELISTS: { fox: { name: 'Fox & Co.' } } };
  const episode = {day: 15, label: null};
  return [
    deck.wins == 1 ? "1 win" : deck.wins + " wins",
    opp.wins == 1 ? "1 Free Duel win" : opp.wins + " Free Duel wins",
    open + (open < list.length ? " of " + list.length : "") + (list.length == 1 ? " deck" : " decks"),
    beaten.length + " of " + opponents.length + " defeated",
    "Your opponent ◆ " + DL.DUELISTS[opponent].name,
    episode.label || "Day " + episode.day,
    deck.wins, opp.wins, opponent,
  ];
};`;
  const { entries } = calendarMenuFormats('fixture.js', source);
  assert.equal(entries.length, 27);
  const byId = new Map(entries.map(entry => [entry.row.id, entry]));
  const override = (name, translation) => {
    const { row, binding } = byId.get(`calendar-format:${name}`);
    return calendarFormatReplacement(row, binding, translation);
  };
  assert.throws(() => override('availableDecks:few', '{open}/{open}'), /placeholders/);
  assert.throws(() => override('opponentsDefeated:other', '{count}/{total}{draft}'), /placeholders/);
  assert.equal(override('deckWins:one', '{count} win'), undefined);
  const labels = [
    override('deckWins:other', 'عدد {count}'),
    override('availableDecks:few', '{total} ← {open}'),
    override('storyOpponent:other', '{opponent} ◆ الخصم'),
    override('episodeDay:other', 'اليوم {day}'),
  ];
  const patched = calendarFormatEdits(source, labels, 'ar').toSorted((a, b) => b.start - a.start)
    .reduce((code, { start, end, value }) => code.slice(0, start) + value + code.slice(end), source);
  const render = runInNewContext(patched + '\nduelistHost.showFreeDuel', { duelistHost: {} });
  const nf = new Intl.NumberFormat('ar');
  assert.deepEqual(Array.from(render()), [
    `عدد ${nf.format(1)}`, '1 Free Duel win', `${nf.format(3)} ← ${nf.format(2)}`,
    '1 of 2 defeated', 'Fox & Co. ◆ الخصم', `اليوم ${nf.format(15)}`, 1, 1, 'fox',
  ]);
});

test('the calendar binder selects day titles and leaves episode routing and requirement strings intact', () => {
  const source = 'nnn2026Day(7, {name: "Starter", require: "?first;"}, "t Keep scene data");';
  const names = calendarEpisodeNameSpans(source);
  assert.deepEqual([...names].map(span => source.slice(...span.split(':').map(Number))), ['Starter']);
});
