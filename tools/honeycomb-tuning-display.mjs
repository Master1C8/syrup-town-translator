import { fullAncestor } from 'acorn-walk';
import { parseScript } from './source-syntax.mjs';

export const honeycombTuning = 'scripts/misc/honeycomb/honeycomb-tuning.js';

// These sections configure identities, mechanics, save keys, and resource references.
const technicalSections = new Set([
  'dom', 'rng', 'save', 'telemetry', 'flow', 'mods', 'performance', 'qualityLab', 'lab', 'art',
  'layout', 'phone', 'vfx', 'brokenOverlay', 'victoryPicture', 'forecast', 'lust', 'lustEvents',
  'reward', 'progression', 'ui', 'tags', 'deck', 'intent', 'watcher', 'tutorial', 'equipment',
  'balance', 'chessmaster', 'map',
]);
const displayFields = new Set(['name', 'label', 'title', 'description', 'why', 'text', 'prompt', 'cardCollectionLabels']);
const keyOf = property => property?.type === 'Property' && !property.computed ? property.key.name ?? property.key.value : undefined;
const field = (node, name) => node?.properties?.find(property => keyOf(property) === name)?.value;
const span = node => `${node.start + 1}:${node.end - 1}`;

export function honeycombTuningBindings(source) {
  const program = parseScript(source);
  const definition = program.body.map(statement => statement.expression).find(expression =>
    expression?.type === 'AssignmentExpression' && expression.left.object?.name === 'honeycomb' &&
    expression.left.property?.name === 'tuning')?.right;
  if (definition?.type !== 'ObjectExpression') throw new Error('Missing Honeycomb tuning table');
  const controls = new Map();
  const entries = [];
  function display(section, property, node) {
    if (node?.type !== 'Literal' || typeof node.value !== 'string' || !node.value.trim()) {
      throw new Error(`Unexpected Honeycomb tuning caption: ${section}.${property}`);
    }
    entries.push({
      row: { id: `honeycomb-tuning:${section}:${property}`, path: honeycombTuning, start: node.start + 1, end: node.end - 1,
        line: node.loc.start.line, reason: 'honeycomb-tuning-display', context: { section, field: property } },
      binding: { mode: 'js-message', pieces: [{ text: node.value }], placeholders: [], plain: true },
    });
  }
  const loading = field(definition, 'loading');
  for (const name of ['text', 'soundText']) display('loading', name, field(loading, name));
  const speeds = field(field(definition, 'animation'), 'playSpeedArray');
  if (speeds?.type !== 'ArrayExpression') throw new Error('Missing Honeycomb play speed settings');
  const speedIndices = new Set();
  for (const speed of speeds.elements) {
    const index = field(speed, 'index')?.value;
    if (typeof index !== 'string' || speedIndices.has(index)) throw new Error('Unexpected Honeycomb play speed index');
    speedIndices.add(index);
    for (const property of ['name', 'label']) display('speed:' + index, property, field(speed, property));
  }
  for (const section of definition.properties) {
    const key = keyOf(section);
    const technical = technicalSections.has(key);
    if (!technical && key !== 'audio') continue;
    fullAncestor(section.value, (node, _, ancestry) => {
      if (node.type !== 'Literal' || typeof node.value !== 'string') return;
      // The collection labels and sound rationales have their own display consumers.
      if (ancestry.some(parent => displayFields.has(keyOf(parent)))) return;
      controls.set(span(node), key === 'audio' ? 'honeycomb-audio-configuration' : 'honeycomb-tuning-configuration');
    });
  }
  fullAncestor(program, node => {
    if (node.type !== 'CallExpression' || node.callee.property?.name !== 'setProperty' ||
        node.callee.object?.property?.name !== 'style') return;
    const key = node.arguments[0];
    if (key?.type === 'Literal' && /^--hc-[a-z0-9-]+$/.test(key.value)) controls.set(span(key), 'honeycomb-css-property');
  });
  return { controls, entries };
}

export function honeycombSpeedTooltip(path, source) {
  const id = 'honeycomb-tuning:speed:tooltip';
  const prefix = 'Play speed: ';
  const suffix = ' (tap for the slider)';
  const aliases = new Map();
  function part(value, text, quote, index, attribute = false) {
    const literal = quote + value + quote;
    const start = source.indexOf(literal) + 1;
    if (!start || start !== source.lastIndexOf(literal) + 1) throw new Error(`Unexpected Honeycomb speed tooltip segment: ${value}`);
    aliases.set(`${start}:${start + value.length}`, id);
    const offset = start + value.indexOf(text);
    return { start: offset, end: offset + text.length, quote, index, attribute };
  }
  const staticSpans = [
    part('" id="honeycombSpeedButton" title="' + prefix, prefix, "'", 0, true),
    part(suffix + '"', suffix, "'", 1, true),
    part(prefix, prefix, '"', 0),
    part(suffix, suffix, '"', 1),
  ];
  const { start, end } = staticSpans[0];
  return { row: { id, path, start, end, line: source.slice(0, start).split('\n').length,
    reason: 'honeycomb-tuning-display', context: { section: 'speed', field: 'tooltip' } },
  binding: { mode: 'js-label-parts', pieces: [{ text: prefix }, { fixed: '{speed}' }, { text: suffix }], staticSpans }, aliases };
}
