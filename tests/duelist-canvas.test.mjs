import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drawShapedText, measureShapedText, wrapShapedText } from '../tools/duelist-canvas.mjs';
import { cardNameBindings } from '../tools/duelist-card-names.mjs';

// This fake records the browser calls; it does not measure or shape actual glyphs.
function canvas(legacy = false) {
  const calls = [];
  const probes = [];
  const states = [];
  const document = {
    defaultView: { getComputedStyle: node => ({ direction: /^ع/.test(node.textContent) ? 'rtl' : 'ltr' }) },
    body: { appendChild: node => { probes.push(node); } },
    createElement: tag => ({ tag, remove() { probes.splice(probes.indexOf(this), 1); } }),
  };
  const context = {
    canvas: { ownerDocument: document },
    direction: 'inherit',
    save() { states.push({ direction: this.direction, ...(!legacy && { letterSpacing: this.letterSpacing }) }); },
    restore() { Object.assign(this, states.pop()); },
    measureText(value) {
      calls.push({ method: 'measureText', value, direction: this.direction, spacing: this.letterSpacing });
      return { width: [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(value)].length };
    },
    fillText(value, x, y) {
      calls.push({ method: 'fillText', value, direction: this.direction, spacing: this.letterSpacing, x, y });
    },
  };
  if (!legacy) context.letterSpacing = '4px';
  return { context, calls, probes };
}

test('whole-run Canvas shaping keeps mixed-direction text and restores temporary state', () => {
  const { context, calls, probes } = canvas();
  const value = 'عَرَبِيّ 123 ABC 🦄';
  measureShapedText(context, { ls: 2 }, value);
  drawShapedText(context, { ls: 2 }, value, 3, 7);
  assert.deepEqual(calls, [
    { method: 'measureText', value, direction: 'rtl', spacing: '2px' },
    { method: 'fillText', value, direction: 'rtl', spacing: '2px', x: 3, y: 7 },
  ]);
  assert.equal(context.direction, 'inherit');
  assert.equal(context.letterSpacing, '4px');
  assert.deepEqual(probes, []);
});

test('Canvas without tracking still draws one intact run', () => {
  const { context, calls } = canvas(true);
  drawShapedText(context, { ls: 2 }, 'क्षि é 🦄', 0, 0);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].value, 'क्षि é 🦄');
  assert.equal('letterSpacing' in context, false);
});

test('wrap handles text without spaces and splits an overlong word only on grapheme boundaries', () => {
  const { context } = canvas();
  assert.deepEqual(wrapShapedText(context, { ls: 1 }, '漢字かな', 2, 'ja'), ['漢字', 'かな']);
  assert.deepEqual(wrapShapedText(context, { ls: 1 }, 'ééé🦄', 1, 'vi'), ['é', 'é', 'é', '🦄']);
});

test('card labels bind literal registrations by code and leave dynamic definitions unbound', () => {
  const text = "DL.addCards({one: {name: 'Copper'}, two: {name: 'Copper'}, [key]: {name:'Dynamic'}, three: {...def, name:'Override'}});";
  const bindings = [...cardNameBindings(text).values()];
  assert.deepEqual(bindings, [{ code: 'one', text: 'Copper' }, { code: 'two', text: 'Copper' }]);
});
