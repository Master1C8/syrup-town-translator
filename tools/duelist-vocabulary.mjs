import { parseScript } from './source-syntax.mjs';
import { duelistCardView } from './duelist-card-names.mjs';
import { duelistCreatorView } from './duelist-reminders.mjs';
import { duelistDom } from './duelist-display.mjs';
import { duelistText } from './duelist-generated-rules.mjs';

const engine = 'scripts/misc/duelist/engine/js';
export const duelistWorld = `${engine}/data/world.js`;
const tables = ['TYPES', 'ATTRIBUTES', 'SUPERTYPES', 'TERRAIN', 'CONVERSIONS', 'FRAME_STYLES'];
const keyOf = property => property.type === 'Property' && !property.computed ? property.key.name ?? property.key.value : undefined;
const field = (node, key) => node?.properties?.find(property => keyOf(property) === key)?.value;

export function duelistVocabularyBindings(source) {
  const definitions = new Map(parseScript(source).body.flatMap(statement => {
    const assignment = statement.expression;
    return assignment?.type === 'AssignmentExpression' && assignment.left.object?.name === 'DL' &&
      tables.includes(assignment.left.property?.name) && assignment.right.type === 'ObjectExpression'
      ? [[assignment.left.property.name, assignment.right.properties]] : [];
  }));
  const entries = [];
  const preserved = [];
  const aliases = new Map();
  function add(table, key, name, value, rule) {
    if (value?.type !== 'Literal' || typeof value.value !== 'string' || !value.value.trim()) {
      throw new Error(`Unexpected Duelist vocabulary value: ${table}.${key}.${name}`);
    }
    const id = `duelist-vocabulary:${table}:${key}:${name}${rule === undefined ? '' : ':' + rule}`;
    const start = value.start + 1;
    const end = value.end - 1;
    const row = { id, path: duelistWorld, start, end, line: value.loc.start.line, reason: 'duelist-vocabulary-display',
      context: { table, key, field: name, ...(rule !== undefined && { rule }) } };
    entries.push({ row, binding: { mode: 'duelist-vocabulary', pieces: [{ text: value.value }] } });
    preserved.push({ ...row, id: id + ':source', raw: source.slice(start, end), role: 'preserve-exactly',
      reason: 'canonical-duelist-vocabulary' });
    aliases.set(`${start}:${end}`, id);
  }
  for (const table of tables) {
    const items = definitions.get(table);
    if (!items?.length) throw new Error(`Missing v14 Duelist vocabulary: ${table}`);
    for (const item of items) {
      const key = keyOf(item);
      if (typeof key !== 'string' || item.value.type !== 'ObjectExpression') throw new Error(`Unexpected Duelist vocabulary key: ${table}`);
      add(table, key, 'name', field(item.value, 'name'));
      if (table !== 'TERRAIN') continue;
      const who = field(item.value, 'who');
      if (who) add(table, key, 'who', who);
      const rules = field(item.value, 'rules');
      for (const [index, rule] of (rules?.elements ?? []).entries()) add(table, key, 'text', field(rule, 'text'), index);
    }
  }
  return { entries, preserved, aliases };
}

export function duelistVocabularyReplacement(row, binding, text) {
  if (/[<>&]/u.test(text)) throw new Error(`Unexpected Duelist vocabulary markup: ${row.id}`);
  const original = binding.pieces[0].text;
  return text === original ? undefined : { ...row.context, original, target: text.trim() };
}

export function duelistVocabularyEdits(readSource, labels, locale) {
  const output = new Map();
  const literal = value => JSON.stringify(value).replaceAll('<', '\\u003c');
  const lines = labels.map(({ table, key, field, rule, original, target }) => {
    const record = `DL.${table}[${literal(key)}]${rule === undefined ? '' : `.rules[${rule}]`}`;
    return `    [${record}, ${literal(field)}, ${literal(original)}, ${literal(target)}]`;
  });
  const worldEnd = readSource(duelistWorld).length;
  output.set(duelistWorld, [{ start: worldEnd, end: worldEnd, value: `
DL.vnrVocabulary = (() => {
  const labels = new WeakMap();
  for (const [record, field, original, target] of [
${lines.join(',\n')}
  ]) {
    if (!labels.has(record)) labels.set(record, new Map());
    labels.get(record).set(field, { original, target });
  }
  return (record, field = 'name', fallback = record?.[field]) => {
    const alias = labels.get(record)?.get(field);
    return alias && alias.original === record[field] ? alias.target : fallback;
  };
})();
DL.vnrSuperName = rules => {
  const names = rules.keys.map(key => DL.vnrVocabulary(DL.SUPERTYPES[key], 'name', null));
  if (names.every(name => name === null)) return rules.name;
  return names.map((name, index) => name ?? DL.SUPERTYPES[rules.keys[index]].name).join(' / ');
};
DL.vnrVocabularyOr = (values, fallback) => typeof Intl.ListFormat === 'function'
  ? new Intl.ListFormat(${literal(locale)}, { type: 'disjunction' }).format(values) : fallback(values);
` }]);

  function edit(path, anchor, marker, value, length = marker.length) {
    const source = readSource(path);
    const at = source.indexOf(anchor);
    const offset = anchor.indexOf(marker);
    if (at < 0 || offset < 0 || at !== source.lastIndexOf(anchor)) throw new Error(`Unexpected Duelist vocabulary consumer: ${anchor}`);
    const edits = output.get(path) ?? [];
    edits.push({ start: at + offset, end: at + offset + length, value });
    output.set(path, edits);
  }
  function name(path, anchor, record, field = 'name') {
    edit(path, anchor, `${record}.${field}`, `DL.vnrVocabulary(${record}${field === 'name' ? '' : `, ${literal(field)}`})`);
  }
  function superName(path, anchor, expression) {
    edit(path, anchor, `${expression}.name`, `DL.vnrSuperName(${expression})`);
  }
  function insert(path, anchor, marker, value) {
    edit(path, anchor, marker, value, 0);
  }

  name(duelistCardView, "ic.setAttribute('title', DL.TYPES[t].name);", 'DL.TYPES[t]');
  name(duelistCardView, "many.title = L.attrs.map(function (a) { return DL.ATTRIBUTES[a].name; }).join(' / ');", 'DL.ATTRIBUTES[a]');
  name(duelistCardView, 'disc.title = DL.ATTRIBUTES[a].name;', 'DL.ATTRIBUTES[a]');
  const placeholder = 'type: types.length ? DL.TYPES[types[0]].name : DL.superRules(d).name,';
  name(duelistCardView, placeholder, 'DL.TYPES[types[0]]');
  superName(duelistCardView, placeholder, 'DL.superRules(d)');
  name(duelistCardView, 'fill(K.isSuper, DL.SUPERTYPES[k.super].name)', 'DL.SUPERTYPES[k.super]');
  const otherSupers = "fill(K.notSupers, k.notSupers.map(function (x) { return DL.SUPERTYPES[x].name; }).join(' or '))";
  name(duelistCardView, otherSupers, 'DL.SUPERTYPES[x]');
  insert(duelistCardView, otherSupers, 'k.notSupers.map', 'DL.vnrVocabularyOr(');
  insert(duelistCardView, otherSupers, '.join', ', values => values');
  insert(duelistCardView, otherSupers, '))', ')');
  name(duelistCardView, "var names = function (list, table) { return list.map(function (x) { return table[x].name; }).join(' / '); };", 'table[x]');
  name(duelistCardView, 'var n = list.map(function (x) { return table[x].name; });', 'table[x]');
  const either = "return n.length < 3 ? n.join(' or ') : n.slice(0, -1).join(', ') + ', or ' + n[n.length - 1];";
  insert(duelistCardView, either, 'n.length', 'DL.vnrVocabularyOr(n, () => ');
  insert(duelistCardView, either, ';', ')');
  for (const anchor of ['fill(K.cantConvert, cv.handVerb || cv.verb)', "ui.button(cv ? cv.handVerb || cv.verb : 'Original', bar,"]) {
    edit(duelistCardView, anchor, 'cv.handVerb || cv.verb', 'DL.vnrVocabulary(cv, "name", cv.handVerb || cv.verb)');
  }
  superName(duelistCardView, 'lines: [DL.superRules(d).name], parts: parts,', 'DL.superRules(d)');
  superName(duelistCardView, "out.otherName = '/ ' + DL.superRules(DL.CARDS[other]).name + ' ' + DL.S.cardWord;", 'DL.superRules(DL.CARDS[other])');
  superName(duelistCardView, "tags.push(sup.name + (d.token ? ' token' : ''));", 'sup');
  name(duelistCardView, "tags.push(types.map(function (t) { return DL.TYPES[t].name; }).join(' / '));", 'DL.TYPES[t]');
  name(duelistCardView, "tags.push(attrs.map(function (e) { return DL.ATTRIBUTES[e].name; }).join(' / '));", 'DL.ATTRIBUTES[e]');

  for (const screen of ['deckbuilder', 'decks']) {
    name(`${engine}/ui/${screen}.js`, 'Object.keys(table).map(function (k) { return [k, table[k].name]; })', 'table[k]');
  }
  name(duelistCreatorView, 'var b = ui.button(DL.SUPERTYPES[k].name, supers, function () {', 'DL.SUPERTYPES[k]');
  name(duelistCreatorView, 'b.appendChild(document.createTextNode(table[k].name));', 'table[k]');
  for (const anchor of ['name: DL.superRules(card).name }));', "this.typeLine.textContent = DL.superRules(card).name + (tags ? ' - ' + tags : '');",
    ": DL.superRules(card).name));"]) superName(duelistCreatorView, anchor, 'DL.superRules(card)');
  edit(duelistCreatorView, 'var tags = C.tagWords(card);', 'C.tagWords(card)',
    'card.types.map(k => DL.vnrVocabulary(DL.TYPES[k])).concat(card.attributes.map(k => DL.vnrVocabulary(DL.ATTRIBUTES[k]))).join("/")');
  name(duelistDom, 'DL.S.frames + DL.FRAME_STYLES[DL.settings.frames].name;', 'DL.FRAME_STYLES[DL.settings.frames]');
  name(`${engine}/ui/faces.js`, 'var b = ui.button(DL.FRAME_STYLES[k].name, bar, function () { style = k; fill(); }', 'DL.FRAME_STYLES[k]');
  name(duelistText, 'var who = t.who || (t.attribute ? S.elementMonsters.replace(\'{element}\', DL.ATTRIBUTES[t.attribute].name)', 't', 'who');
  name(duelistText, 'var who = t.who || (t.attribute ? S.elementMonsters.replace(\'{element}\', DL.ATTRIBUTES[t.attribute].name)', 'DL.ATTRIBUTES[t.attribute]');
  name(duelistText, "lines.push(who + ' ' + r.text + '.');", 'r', 'text');
  name(duelistText, 'return { name: t.name, lines: lines };', 't');
  return output;
}
