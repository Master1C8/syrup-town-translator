import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { honeycombKeywordEdits, vnrHcKeywordHeadline } from '../tools/honeycomb-keyword-lines.mjs';

const splice = (source, edits) => edits.toSorted((a, b) => b.start - a.start)
  .reduce((text, { start, end, value }) => text.slice(0, start) + value + text.slice(end), source);

test('Honeycomb heading translation keeps original keywords and highlight markup', () => {
  const source = `
honeycomb.cardTextKeywordLineArray = ["Exhaust", "Retain"];
honeycomb.cardText = function () { return "Exhaust. Retain.\\nDraw a card."; };
honeycomb.cardTextMarkup = function () {
  var markup = honeycomb.cardText().replace("Exhaust", '<span class="hcKeyword" style="--hcKeywordColor:#ccc">Exhaust</span>').replace("\\n", "<br>");
  return markup;
};`;
  const tooltip = 'honeycomb.tooltip.keywordPanel = function (keyword) { return honeycomb.escapeText(keyword.name); };';
  const { cards, tooltip: tooltipEdits } = honeycombKeywordEdits(source, tooltip, [['Exhaust', '消耗 &', 'exhaust']]);
  const escapeText = value => value.replaceAll('&', '&amp;');
  const honeycomb = { escapeText, tooltip: {} };
  runInNewContext(splice(source, cards) + splice(tooltip, tooltipEdits), { honeycomb });
  assert.equal(honeycomb.cardText(), 'Exhaust. Retain.\nDraw a card.');
  assert.equal(honeycomb.cardTextMarkup(),
    '<span class="hcKeyword" style="--hcKeywordColor:#ccc">消耗 &amp;</span>. Retain.<br>Draw a card.');
  assert.equal(honeycomb.tooltip.keywordPanel({ index: 'exhaust', name: 'Exhaust' }), '消耗 &amp;');
  assert.equal(honeycomb.tooltip.keywordPanel({ index: 'modded', name: 'Exhaust' }), 'Exhaust');
  const labels = new Map([['Exhaust', '消耗']]);
  assert.equal(vnrHcKeywordHeadline('Exhaust.', ['Exhaust'], labels, escapeText), '消耗.');
  assert.equal(vnrHcKeywordHeadline('Exhaust. Draw a card.', ['Exhaust'], labels, escapeText), 'Exhaust. Draw a card.');
  assert.equal(vnrHcKeywordHeadline('Open the chest.<br>Exhaust.', ['Exhaust'], labels, escapeText), 'Open the chest.<br>Exhaust.');
});

test('sidecar keyword names reach both tooltip headings while card heading grammar uses the original name', () => {
  const source = `honeycomb.cardTextKeywordLineArray = ['Resolve'];
honeycomb.cardTextMarkup = function () { var markup = 'Resolve.'; return markup; };`;
  const tooltip = `honeycomb.tooltip.keywordPanel = function (keyword) { return honeycomb.escapeText(keyword.name); };
honeycomb.tooltip.stat = function (keyword) { return honeycomb.tooltip.heading(keyword == null ? 'Fallback' : keyword.name); };`;
  const original = Object.freeze({ index: 'resolve', name: 'Resolve' });
  const honeycomb = { escapeText: String, tooltip: { heading: String } };
  const { cards, tooltip: tooltipEdits } = honeycombKeywordEdits(source, tooltip, [['Resolve', 'Стойкость', 'resolve', false]]);
  runInNewContext(splice(source, cards) + splice(tooltip, tooltipEdits), { honeycomb });
  assert.equal(honeycomb.tooltip.keywordPanel(original), 'Стойкость');
  assert.equal(honeycomb.tooltip.stat(original), 'Стойкость');
  assert.equal(honeycomb.tooltip.stat(null), 'Fallback');
  assert.equal(honeycomb.cardTextMarkup(), 'Resolve.');
  assert.equal(original.name, 'Resolve');
});
