import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { fitLocalizedCardText, honeycombHost, honeycombUi, localizedCardFitEdits, observeLocalizedCardText } from '../tools/honeycomb-card-fit.mjs';

const tuning = { minimumScale: 0.56, maximumScale: 1, safetyFill: 0.96, printedScaleSteps: 1000 };

function ruleBox(height, textHeight) {
  const box = {
    nodeType: 1, clientHeight: height, scale: 0.56, textHeight,
    style: { setProperty(name, value) { assert.equal(name, '--hcLineScale'); box.scale = Number(value); } },
    toggleAttribute(name, value) { assert.equal(name, 'data-vnr-card-overflow'); box.overflow = value; },
    getAttribute: name => name === 'data-vnr-card-name' ? box.nameLimits ?? null : null,
    classList: { contains: () => false },
    matches: () => true, querySelectorAll: () => [],
  };
  box.firstElementChild = {
    style: {}, clientWidth: 100, scrollWidth: 100,
    get scrollHeight() { return Math.ceil(box.textHeight * box.scale); },
  };
  return box;
}

test('card fit selects the largest safe measured scale and flags real overflow at the minimum', () => {
  const small = ruleBox(20, 15);
  const medium = ruleBox(30, 40);
  const tooLong = ruleBox(20, 80);
  const hidden = ruleBox(0, 20);
  const noSafetyMargin = ruleBox(20, 35);
  const tooWide = ruleBox(20, 15);
  tooWide.firstElementChild.scrollWidth = 120;
  fitLocalizedCardText([small, medium, tooLong, hidden, noSafetyMargin, tooWide], tuning);
  assert.equal(small.scale, 1);
  assert.equal(medium.scale, 0.7);
  assert.equal(tooLong.scale, tuning.minimumScale);
  assert.equal(tooLong.overflow, true);
  assert.equal(tooWide.overflow, true);
  assert.equal(noSafetyMargin.scale, tuning.minimumScale);
  assert.equal(noSafetyMargin.overflow, false);
  assert.equal(hidden.overflow, undefined);
  assert.equal(medium.firstElementChild.style.overflowWrap, 'anywhere');
});

test('card headings keep the single-line fit until the stock wrapped scale is needed', () => {
  const box = ruleBox(25, 20);
  box.nameLimits = '1,0.58,0.5';
  const classes = new Set(['hcCardNameWrap']);
  box.classList = { contains: name => name === 'hcCardName' || classes.has(name),
    add: name => classes.add(name), remove: name => classes.delete(name) };
  box.closest = () => box;
  let unscaledWidth = 140;
  Object.defineProperty(box.firstElementChild, 'scrollWidth', {
    get() { return classes.has('hcCardNameWrap') ? 100 : Math.max(100, Math.ceil(unscaledWidth * box.scale)); },
  });
  fitLocalizedCardText([box], tuning);
  assert.equal(box.scale, 0.714);
  assert.equal(classes.has('hcCardNameWrap'), false);
  unscaledWidth = 200;
  fitLocalizedCardText([box], tuning);
  assert.equal(box.scale, 0.5);
  assert.equal(classes.has('hcCardNameWrap'), true);
  assert.equal(box.overflow, false);
});

test('card fitter remeasures font and card size changes and disconnects with the Honeycomb roots', async () => {
  const box = ruleBox(20, 40);
  let attached = true;
  let mutation;
  let resize;
  let flush;
  let mutationDisconnected = false;
  let resizeDisconnected = false;
  const unobserved = [];
  let completeFont;
  const card = {
    nodeType: 1,
    querySelector: () => box,
    querySelectorAll: () => [box],
    closest: () => card,
  };
  box.closest = () => card;
  const doc = {
    fonts: { status: 'loading', ready: new Promise(resolve => { completeFont = resolve; }) },
    defaultView: {
      requestAnimationFrame(callback) { flush = callback; return 1; },
      cancelAnimationFrame() { flush = undefined; },
      MutationObserver: class {
        constructor(callback) { mutation = callback; }
        observe() {}
        disconnect() { mutationDisconnected = true; }
      },
      ResizeObserver: class {
        constructor(callback) { resize = callback; }
        observe() {}
        unobserve(value) { unobserved.push(value); }
        disconnect() { resizeDisconnected = true; }
      },
    },
  };
  const root = { nodeType: 1, ownerDocument: doc, contains: () => attached,
    matches: () => false, querySelectorAll: () => [], closest: () => null };
  const stop = observeLocalizedCardText([root], tuning);
  assert.equal(flush, undefined);
  mutation([{ addedNodes: [box], target: card }]);
  flush();
  assert.equal(box.overflow, true);
  box.textHeight = 20;
  doc.fonts.status = 'loaded';
  completeFont();
  await doc.fonts.ready;
  flush();
  assert.equal(box.scale, 0.95);
  assert.equal(box.overflow, false);
  box.clientHeight = 30;
  resize([{ target: card }]);
  flush();
  assert.equal(box.scale, 1);
  attached = false;
  mutation([{ addedNodes: [], target: root }]);
  assert.deepEqual(unobserved, [card]);
  attached = true;
  mutation([{ addedNodes: [box], target: card }]);
  stop();
  assert.equal(flush, undefined);
  assert.equal(mutationDisconnected, true);
  assert.equal(resizeDisconnected, true);
});

test('the card UI marks only rules bodies with an applied translation', () => {
  const sources = new Map([
    [honeycombHost, `honeycomb.mount = function () {
      parent.appendChild(overlayHost);
    };
    honeycomb.unmount = function () {};`],
    [honeycombUi, `
    honeycomb.ui.card = function (resolved, settings) {
      var markup = "";
      var textFit = honeycomb.cardTextFit(resolved, settings.live);
      markup += '<div class="hcCardText" style="' + honeycomb.ui.cardTextBoxStyle(resolved) + "--hcLineScale:" + textFit.scale + '">' +
        '<span class="hcCardTextBody">' +
        honeycomb.cardTextMarkup(resolved, settings.live) + "</span></div>";
      return markup;
    };`],
  ]);
  const changes = localizedCardFitEdits(path => sources.get(path));
  const patch = path => changes.get(path).toSorted((a, b) => b.start - a.start)
    .reduce((code, edit) => code.slice(0, edit.start) + edit.value + code.slice(edit.end), sources.get(path));
  const calls = [];
  const honeycomb = {
    ui: { cardTextBoxStyle: () => 'left:9%;' },
    cardTextFit: () => (calls.push('estimate'), { scale: 0.8 }),
    cardTextMarkup: (card, _, onChanged) => {
      calls.push('markup');
      if (card.localized) onChanged();
      return card.localized ?? 'English rules';
    },
  };
  runInNewContext(patch(honeycombHost) + patch(honeycombUi), { honeycomb });
  assert.equal(honeycomb.ui.card({}, {}), '<div class="hcCardText" style="left:9%;--hcLineScale:0.8"><span class="hcCardTextBody">English rules</span></div>');
  assert.equal(honeycomb.ui.card({ localized: 'क़' }, {}),
    '<div class="hcCardText" data-vnr-card-rules style="left:9%;--hcLineScale:0.8"><span class="hcCardTextBody">क़</span></div>');
  assert.deepEqual(calls, ['estimate', 'markup', 'estimate', 'markup']);
});
