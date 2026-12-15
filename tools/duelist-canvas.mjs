import { parseScript } from './source-syntax.mjs';

export const duelistCanvas = 'scripts/misc/duelist/engine/js/ui/faces.js';

// Ask the browser for first-strong direction instead of guessing from the pack's
// locale. An untranslated name or an imported card can use a different script.
export function canvasTextDirection(document, value) {
  if (/^[\x00-\x7f]*$/.test(value)) return 'ltr';
  const probe = document.createElement('bdi');
  probe.dir = 'auto';
  probe.hidden = true;
  probe.textContent = value;
  document.body.appendChild(probe);
  try {
    return document.defaultView.getComputedStyle(probe).direction;
  } finally {
    probe.remove();
  }
}

export function withShapedRun(context, style, value, callback, direction) {
  context.save();
  try {
    if ('direction' in context) {
      context.direction = direction ?? canvasTextDirection(context.canvas.ownerDocument, value);
    }
    if ('letterSpacing' in context) context.letterSpacing = `${style.ls || 0}px`;
    return callback();
  } finally {
    context.restore();
  }
}

export function measureShapedText(context, style, value, direction) {
  return withShapedRun(context, style, value, () => context.measureText(value).width, direction);
}

export function drawShapedText(context, style, value, x, y) {
  withShapedRun(context, style, value, () => context.fillText(value, x, y));
}

export function wrapShapedText(context, style, value, width, locale) {
  const words = new Intl.Segmenter(locale, { granularity: 'word' });
  const graphemes = new Intl.Segmenter(locale, { granularity: 'grapheme' });
  const direction = canvasTextDirection(context.canvas.ownerDocument, value);
  const lines = [];
  let line = '';
  const fits = candidate => measureShapedText(context, style, candidate, direction) <= width;
  const flush = () => {
    if (line.trim()) lines.push(line.trimEnd());
    line = '';
  };
  for (const { segment: word } of words.segment(value)) {
    if (!word.trim()) {
      if (line) line += word;
      continue;
    }
    if (fits(line + word)) {
      line += word;
      continue;
    }
    flush();
    if (fits(word)) {
      line = word;
      continue;
    }
    for (const { segment: cluster } of graphemes.segment(word)) {
      if (line && !fits(line + cluster)) flush();
      line += cluster;
    }
  }
  flush();
  return lines;
}

export function canvasRendererEdits(source, locale) {
  const install = parseScript(source).body.find(node => {
    const left = node.expression?.left;
    return left?.object?.name === 'DL' && left.property?.name === 'faces';
  });
  const statements = install?.expression.right?.callee?.body?.body;
  const find = name => statements?.find(node => node.type === 'FunctionDeclaration' && node.id.name === name);
  const measure = find('letters');
  const draw = find('drawLetters');
  const placeholder = find('paintPlaceholder');
  const capitalization = ['text', 'centred'].map(name => {
    const writer = find(name);
    const original = 'str.toUpperCase()';
    const start = writer && source.indexOf(original, writer.body.start);
    if (start === undefined || start < 0 || start + original.length > writer.body.end) {
      throw new Error(`Unexpected Duelist Canvas capitalization: ${name}`);
    }
    return { start, end: start + original.length, value: `str.toLocaleUpperCase(${JSON.stringify(locale)})` };
  });
  const legacyWrap = placeholder?.body.body.find(node =>
    node.type === 'ExpressionStatement' && source.slice(node.start, node.end).startsWith("ph.name.split(' ').forEach("));
  if (!measure || !draw || !legacyWrap ||
      !source.slice(measure.body.start, measure.body.end).includes('str.charAt(i)') ||
      !source.slice(draw.body.start, draw.body.end).includes('str.charAt(i)')) {
    throw new Error('Unexpected Duelist Canvas text renderer');
  }
  const helpers = [canvasTextDirection, withShapedRun, measureShapedText, drawShapedText, wrapShapedText]
    .map(fn => fn.toString()).join('\n\n');
  return [
    ...capitalization,
    { start: measure.start, end: measure.start, value: helpers + '\n\n  ' },
    { start: measure.body.start, end: measure.body.end, value: '{ return measureShapedText(x, s, str); }' },
    { start: draw.body.start, end: draw.body.end, value: '{ drawShapedText(x, s, str, x0, y); }' },
    { start: legacyWrap.start, end: legacyWrap.start,
      value: `if (typeof Intl.Segmenter === 'function') {\n      lines = wrapShapedText(x, G.name, ph.name, maxW, ${JSON.stringify(locale)});\n    } else {\n      ` },
    { start: legacyWrap.end, end: legacyWrap.end, value: '\n    }' },
  ];
}
