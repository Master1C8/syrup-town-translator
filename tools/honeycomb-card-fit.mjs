export const honeycombUi = 'scripts/misc/honeycomb/honeycomb-ui.js';
export const honeycombHost = 'scripts/misc/honeycomb.js';

export function fitLocalizedCardRules(boxes, tuning) {
  const denominator = tuning.printedScaleSteps;
  const minimum = Math.ceil(tuning.minimumScale * denominator);
  const maximum = Math.floor(tuning.maximumScale * denominator);
  function apply(entries, step) {
    for (const entry of entries) {
      entry.scale = step(entry);
      entry.box.style.setProperty('--hcLineScale', String(entry.scale / denominator));
    }
  }
  function fits({ box, body }, margin) {
    return body.scrollWidth <= body.clientWidth &&
      body.scrollHeight <= Math.floor(box.clientHeight * margin);
  }
  const visible = [];
  for (const box of boxes) {
    const body = box.firstElementChild;
    if (box.clientHeight > 0 && body?.clientWidth > 0) {
      visible.push({ box, body, low: minimum, high: maximum });
    }
  }
  // Write each round for the whole set before reading any of its dimensions.
  for (const { body } of visible) body.style.overflowWrap = 'anywhere';
  apply(visible, () => maximum);
  const oversized = visible.filter(entry => !fits(entry, tuning.safetyFill));
  apply(oversized, () => minimum);
  let searching = oversized.filter(entry => fits(entry, tuning.safetyFill));
  for (const entry of searching) entry.high--;
  while (searching.length) {
    apply(searching, entry => Math.ceil((entry.low + entry.high) / 2));
    for (const entry of searching) {
      if (fits(entry, tuning.safetyFill)) entry.low = entry.scale;
      else entry.high = entry.scale - 1;
    }
    searching = searching.filter(entry => entry.low < entry.high);
  }
  apply(oversized, entry => entry.low);
  for (const entry of visible) {
    entry.box.toggleAttribute('data-vnr-card-overflow', !fits(entry, 1));
  }
}

export function observeLocalizedCardRules(roots, tuning) {
  const document = roots[0].ownerDocument;
  const view = document.defaultView;
  if (!view || typeof view.MutationObserver !== 'function') return () => {};
  const selector = '.hcCardText[data-vnr-card-rules]';
  const cards = new Set();
  const pending = new Set();
  let frame;
  let fontsReady;
  let stopped = false;

  function queue(card) {
    if (stopped || !cards.has(card)) return;
    pending.add(card);
    if (frame !== undefined) return;
    frame = view.requestAnimationFrame(() => {
      frame = undefined;
      const boxes = [...pending].filter(card => cards.has(card)).flatMap(card =>
        [...card.querySelectorAll(selector)].filter(box => box.closest('.hcCard') === card));
      pending.clear();
      fitLocalizedCardRules(boxes, tuning);
      if (document.fonts?.status === 'loading' && fontsReady !== document.fonts.ready) {
        fontsReady = document.fonts.ready;
        fontsReady.then(() => { for (const card of cards) queue(card); });
      }
    });
  }
  function track(box) {
    const card = box.closest('.hcCard');
    if (!card) return;
    if (!cards.has(card)) {
      cards.add(card);
      sizes?.observe(card);
    }
    queue(card);
  }
  function find(node) {
    if (node.nodeType !== 1) return;
    if (node.matches(selector)) track(node);
    for (const box of node.querySelectorAll(selector)) track(box);
  }
  const sizes = typeof view.ResizeObserver === 'function' ? new view.ResizeObserver(entries => {
    for (const { target } of entries) queue(target);
  }) : null;
  const changes = new view.MutationObserver(records => {
    for (const record of records) {
      for (const node of record.addedNodes) find(node);
      const card = record.target.nodeType === 1 && record.target.closest('.hcCard');
      if (card) queue(card);
    }
    for (const card of cards) {
      if (!roots.some(root => root.contains(card)) || !card.querySelector(selector)) {
        sizes?.unobserve(card);
        cards.delete(card);
        pending.delete(card);
      }
    }
  });
  for (const root of roots) {
    changes.observe(root, { childList: true, subtree: true });
    find(root);
  }
  return () => {
    stopped = true;
    changes.disconnect();
    sizes?.disconnect();
    if (frame !== undefined) view.cancelAnimationFrame(frame);
    cards.clear();
    pending.clear();
  };
}

export function localizedCardFitEdits(readSource) {
  function insert(path, anchor, before, after = '') {
    const source = readSource(path);
    const start = source.indexOf(anchor);
    if (start < 0 || start !== source.lastIndexOf(anchor)) throw new Error(`Unexpected Honeycomb card fit anchor in ${path}`);
    const end = start + anchor.length;
    return [{ start, end: start, value: before }, ...(after ? [{ start: end, end, value: after }] : [])];
  }
  const host = [
    ...insert(honeycombHost, 'honeycomb.mount = function () {',
      fitLocalizedCardRules.toString() + '\n\n' + observeLocalizedCardRules.toString() + '\n\n'),
    ...insert(honeycombHost, 'parent.appendChild(overlayHost);', '',
      '\n\thoneycomb.vnrHcStopCardFit = observeLocalizedCardRules([root, overlayHost], honeycomb.tuning.art.cardFrame.textFit);'),
    ...insert(honeycombHost, 'honeycomb.unmount = function () {', '',
      '\n\thoneycomb.vnrHcStopCardFit?.();\n\thoneycomb.vnrHcStopCardFit = null;'),
  ];
  const ui = readSource(honeycombUi);
  const line = 'var textFit = honeycomb.cardTextFit(resolved, settings.live);';
  const field = 'honeycomb.cardTextMarkup(resolved, settings.live)';
  const at = ui.indexOf(field);
  const attribute = '<div class="hcCardText"';
  const attrAt = ui.indexOf(attribute, ui.indexOf(line) + line.length) + attribute.length;
  if (at < 0 || at !== ui.lastIndexOf(field) || attrAt < attribute.length || attrAt > at) {
    throw new Error('Unexpected Honeycomb card rules markup');
  }
  const uiEdits = [
    ...insert(honeycombUi, line, '', `
    var vnrHcLocalized = false;
    var vnrHcMarkup = ${field.slice(0, -1)}, () => { vnrHcLocalized = true; });`),
    { start: attrAt, end: attrAt, value: `' + (vnrHcLocalized ? ' data-vnr-card-rules' : '') + '` },
    { start: at, end: at + field.length, value: 'vnrHcMarkup' },
  ];
  return new Map([[honeycombHost, host], [honeycombUi, uiEdits]]);
}
