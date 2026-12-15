import { full } from 'acorn-walk';
import { parseScript } from './source-syntax.mjs';
import { definitions, honeycombStatuses } from './honeycomb-grouped.mjs';

const directory = 'scripts/misc/honeycomb';
const forecast = `${directory}/honeycomb-forecast.js`;
const tooltip = `${directory}/honeycomb-tooltip.js`;
const producerFiles = ['combat', 'content-statuses', 'effects', 'entities'];

function locate(source, anchor) {
  const at = source.indexOf(anchor);
  if (at < 0 || at !== source.lastIndexOf(anchor)) throw new Error(`Unexpected Honeycomb forecast anchor: ${anchor}`);
  return at;
}

export function forecastBindings(readSource) {
  const source = readSource(forecast);
  const statusIds = definitions(parseScript(readSource(honeycombStatuses)), 'statusArray');
  const codes = new Set();
  const preserved = [];
  for (const file of producerFiles) {
    const path = `${directory}/honeycomb-${file}.js`;
    const program = parseScript(readSource(path));
    full(program, node => {
      if (node.type !== 'Property' || node.computed || (node.key.name ?? node.key.value) !== 'damageType') return;
      const { value } = node;
      const candidates = value.type === 'ConditionalExpression' ? [value.consequent, value.alternate] : [value];
      for (const candidate of candidates) {
        if (candidate.type !== 'Literal' || typeof candidate.value !== 'string') continue;
        codes.add(candidate.value);
        const { start, end } = candidate;
        preserved.push({ id: `honeycomb-damage-key:${path}:${start}`, path, start, end,
          raw: readSource(path).slice(start, end), role: 'preserve-exactly', reason: 'canonical-honeycomb-damage-key' });
      }
    });
  }
  const fallback = 'cause.damageType.charAt(0).toUpperCase() + cause.damageType.slice(1)';
  const unknown = 'return "Something";';
  const line = offset => source.slice(0, offset).split('\n').length;
  const damageAt = locate(source, fallback);
  const unknownAt = locate(source, unknown) + 'return "'.length;
  const entries = [];
  function add(key, text, start, end, staticSpans = []) {
    entries.push({ row: { id: `honeycomb-forecast:${key}`, path: forecast, start, end, line: line(start),
      reason: 'honeycomb-forecast-cause-label', context: { cause: key } },
    binding: { mode: 'honeycomb-forecast', key, pieces: [{ text }], staticSpans } });
  }
  for (const code of [...codes].sort()) {
    if (!statusIds.has(code)) add(code, code.charAt(0).toUpperCase() + code.slice(1), damageAt, damageAt + fallback.length);
  }
  add('unknown', 'Something', unknownAt, unknownAt + 'Something'.length, [{ start: unknownAt, end: unknownAt + 'Something'.length }]);
  return { entries, preserved };
}

export function forecastReplacement(row, binding, text) {
  if (text === binding.pieces[0].text) return;
  if (/[{}⟨⟩<>\r\n]/u.test(text)) throw new Error(`Injected markup in Honeycomb forecast label: ${row.id}`);
  return [binding.key === 'unknown' ? null : binding.key, text.trim()];
}

export function forecastDisplayEdits(readSource, labels) {
  const source = readSource(forecast);
  const edits = [];
  function wrap(anchor, expression, prefix, suffix) {
    const start = locate(source, anchor) + anchor.indexOf(expression);
    edits.push({ start, end: start, value: prefix }, { start: start + expression.length, end: start + expression.length, value: suffix });
  }
  const definition = 'honeycomb.forecast.causeName = function (cause';
  const start = locate(source, definition);
  const dictionary = JSON.stringify(labels).replaceAll('<', '\\u003c');
  edits.push({ start, end: start, value: `const vnrHcForecastLabels = new Map(${dictionary});\n` });
  edits.push({ start: start + definition.length, end: start + definition.length, value: ', display' });
  for (const [name, lookup] of [
    ['card.name', 'honeycomb.vnrHcCardName?.(card)'],
    ['ability.name', 'honeycomb.vnrHcPreviewText?.(["ability-name", ability.index], ability.name)'],
    ['status.name', '(typeof vnrHcStatusLabel === "function" ? vnrHcStatusLabel(status) : undefined)'],
    ['found.definition.name', 'honeycomb.vnrHcPreviewText?.(["entity-name", found.kind, found.definition.index], found.definition.name)'],
    ['cause.damageType.charAt(0).toUpperCase() + cause.damageType.slice(1)', 'vnrHcForecastLabels.get(cause.damageType)'],
    ['"Something"', 'vnrHcForecastLabels.get(null)'],
  ]) wrap(`return ${name};`, name, `(display ? ${lookup} : undefined) ?? (`, ')');
  const row = 'folded.push({ text: text, amount: cause.amount, chance: cause.chance });';
  const rowAt = locate(source, row) + 'folded.push({ text: text,'.length;
  edits.push({ start: rowAt, end: rowAt, value: ' displayText: honeycomb.forecast.causeName(cause, true),' });

  const tooltipSource = readSource(tooltip);
  const tooltipEdits = ['{ cause: line.text }', 'honeycomb.escapeText(line.text)'].map(anchor => {
    const at = locate(tooltipSource, anchor) + anchor.indexOf('line.text');
    return { start: at, end: at, value: 'line.displayText ?? ' };
  });
  return new Map([[forecast, edits], [tooltip, tooltipEdits]]);
}
