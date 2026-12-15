import { duelistStrings } from './duelist-display.mjs';
import { parseScript } from './source-syntax.mjs';

export const duelistCreatorView = 'scripts/misc/duelist/engine/js/ui/creator.js';
const keyOf = property => property.type === 'Property' && !property.computed
  ? property.key.name ?? property.key.value : undefined;
const properties = node => node?.type === 'ObjectExpression' ? node.properties : [];
const get = (node, key) => properties(node).find(property => keyOf(property) === key)?.value;
const tokens = /(\*\*|\||"[^"]+"|\{\w+\})/g;

export function reminderBindings(source) {
  const dictionaries = parseScript(source).body.map(statement => statement.expression).filter(expression =>
    expression?.type === 'AssignmentExpression' && expression.left?.object?.name === 'DL' &&
    expression.left.property?.name === 'S',
  );
  const reminders = get(dictionaries[0]?.right, 'reminders');
  if (dictionaries.length !== 1 || reminders?.type !== 'ObjectExpression') {
    throw new Error('Unexpected Duelist reminder dictionary');
  }
  const entries = [];
  function add(kind, key, node, original) {
    if (typeof original !== 'string' || !original.trim()) return;
    const quoted = node.type === 'Literal' && typeof node.value === 'string';
    const start = node.start + Number(quoted);
    const end = node.end - Number(quoted);
    const pieces = original.split(tokens)
      .map((part, index) => index % 2 || !part.trim() ? { fixed: part } : { text: part });
    if (!pieces.some(piece => piece.text)) return;
    entries.push({
      row: { id: `duelist-reminder:${kind}:${key}`, path: duelistStrings, start, end,
        line: node.loc.start.line, reason: 'duelist-reminder-display', context: { kind, key } },
      binding: { mode: 'duelist-reminder', key: JSON.stringify([kind, key, original]), pieces, original },
    });
  }
  for (const [table, kind] of [['triggers', 'trigger'], ['triggerNames', 'trigger-name'],
    ['supertypes', 'supertype'], ['words', 'word']]) {
    for (const property of properties(get(reminders, table))) {
      const key = keyOf(property);
      if (typeof key !== 'string') continue;
      if (kind === 'word') add('word-name', key, property.key, key);
      const node = kind === 'word' ? get(property.value, 'text') : property.value;
      if (node?.type === 'Literal') add(kind, key, node, node.value);
    }
  }
  return entries;
}

export function reminderReplacement(row, binding, translated) {
  if (translated.some(part => /\*\*|[|"{}]/u.test(part))) {
    throw new Error(`Changed Duelist reminder markup or placeholders: ${row.id}`);
  }
  let index = 0;
  const output = binding.pieces.map(piece => piece.fixed ?? translated[index++]).join('');
  if (output !== binding.original) return [binding.key, output];
}

export function reminderProjection(reminder, lookup, triggerLabel = (_, name) => name, renderTrigger = (_, name) => name) {
  const { vnrSources = {}, name } = reminder;
  const word = lookup(vnrSources.word?.kind, vnrSources.word?.key, reminder.word);
  const trigger = lookup('trigger', vnrSources.trigger?.key, reminder.trigger);
  const { kind, key } = vnrSources.word ?? {};
  const heading = kind ? lookup(kind + '-name', key, name) : lookup('trigger-name', vnrSources.trigger?.key, name);
  return {
    vnrName: heading === name && !vnrSources.word
      ? renderTrigger(vnrSources.trigger?.part, triggerLabel(vnrSources.trigger?.key, name)) : heading,
    vnrText: [word, trigger].filter(Boolean).join(' '),
  };
}

export function mechanicReminderProjection(entry, lookup, exactTexts, originalWords, triggerLabel = (_, name) => name) {
  // Mechanics rows also carry an English insertion for the card editor. Only use a display alias.
  const source = exactTexts.get(entry.text);
  const text = source ? lookup(source[0], source[1], entry.text) : entry.text;
  let name = entry.name;
  if (!entry.insert && originalWords[name]?.text === entry.text) name = lookup('word-name', name, name);
  else if (entry.insert && source?.[0] === 'trigger') {
    const heading = lookup('trigger-name', source[1], name);
    name = heading === name ? triggerLabel(source[1], name) : heading;
  }
  return { name, text };
}

function uniqueReminderTexts(entries) {
  const originals = new Map();
  for (const { row, binding } of entries) {
    const { kind, key } = row.context;
    if (kind === 'word-name' || kind === 'trigger-name') continue;
    originals.set(binding.original, originals.has(binding.original) ? null : [kind, key]);
  }
  return [...originals].filter(([, source]) => source);
}

export function reminderRendererEdits(cardView, creatorView, translations, entries, triggers = []) {
  function patch(source, anchors) {
    return anchors.map(([anchor, value, offset = 0]) => {
      const at = source.indexOf(anchor);
      if (at < 0 || at !== source.lastIndexOf(anchor)) throw new Error(`Unexpected Duelist reminder renderer: ${anchor}`);
      const start = at + offset;
      return { start, end: start, value };
    });
  }
  const json = value => JSON.stringify(value).replaceAll('<', '\\u003c');
  const module = 'DL.cardview = (function () {';
  const arg = 'var add = function (name, kind, text) {';
  const assign = 'byName[name][kind] = text;';
  const trigger = "add(RM.triggerNames[p.key] || p.label, 'trigger', RM.triggers[p.key])";
  const word = "add(w, 'word', RM.words[w].text)";
  const supertype = "add(DL.SUPERTYPES[k].name, 'word', RM.supertypes[k])";
  const projection = 'keyword: !!r.word && !r.simple';
  const heading = "ui.el('b', '', line, r.name);";
  const body = "var bits = r.text.split('|');";
  const api = 'return { face: face, look: look, build: build, describe: describe,';
  return {
    card: patch(cardView, [
      [module, `
  const vnrReminders = new Map(${json(translations)});
  const vnrReminderSources = new Map(${json(uniqueReminderTexts(entries))});
  const vnrReminderTriggers = new Map(${json(triggers)});
  function vnrReminderLookup(kind, key, original) {
    if (kind === 'supertype-name') return DL.vnrVocabulary?.(DL.SUPERTYPES[key], 'name', original) ?? original;
    const target = vnrReminders.get(JSON.stringify([kind, key, original]));
    if (target === undefined) return original;
    const names = DL.cardview.displayRuleNames?.(target) ?? target;
    return names.replace(/"Destroyed(:?)"/g, (_, colon) => '"' + vnrReminderTrigger('destroyed', 'Destroyed') + colon + '"');
  }
  function vnrReminderTrigger(key, original) {
    return vnrReminderTriggers.get(JSON.stringify([key, original])) ?? original;
  }
  ${reminderProjection.toString()}
  ${mechanicReminderProjection.toString()}
  function vnrMechanicReminder(entry) {
    return mechanicReminderProjection(entry, vnrReminderLookup, vnrReminderSources, DL.S.reminders.words, vnrReminderTrigger);
  }
`, module.length],
      [arg, ', vnrSource', 'var add = function (name, kind, text'.length],
      [assign, '\n      (byName[name].vnrSources ??= {})[kind] = vnrSource;', assign.length],
      [trigger, ", { key: p.key, kind: 'trigger', part: RM.triggerNames[p.key] ? null : p }", trigger.length - 1],
      [word, ", { key: w, kind: 'word' }", word.length - 1],
      [supertype, ", { key: k, kind: 'supertype' }", supertype.length - 1],
      [projection, `, ...reminderProjection(r, vnrReminderLookup, vnrReminderTrigger, function (part, heading) {
        if (!part) return heading;
        const rendered = DL.text.vnrRuleDisplay?.(part.vnrRuleSource ?? d, part);
        return rendered && rendered.label !== part.label ? rendered.label : heading;
      })`, projection.length],
      [heading, "line.dir = 'auto';\n      "],
      [heading, 'r.vnrName ?? ', "ui.el('b', '', line, ".length],
      [body, '(r.vnrText ?? ', 'var bits = '.length],
      [body, ')', 'var bits = r.text'.length],
      [api, 'vnrMechanicReminder: vnrMechanicReminder, ', 'return { '.length],
    ]),
    creator: patch(creatorView, [
      ["ui.el('span', 'recipes-name', row, e.name);", 'DL.cardview.vnrMechanicReminder(e).name ?? ', "ui.el('span', 'recipes-name', row, ".length],
      ["ui.el('div', 'recipes-title', d, e.name);", 'const vnrReminder = DL.cardview.vnrMechanicReminder(e);\n    '],
      ["ui.el('div', 'recipes-title', d, e.name);", 'vnrReminder.name ?? ', "ui.el('div', 'recipes-title', d, ".length],
      ["if (e.text) e.text.split('|').forEach", '(vnrReminder.text ?? ', 'if (e.text) '.length],
      ["if (e.text) e.text.split('|').forEach", ')', 'if (e.text) e.text'.length],
    ]),
  };
}
