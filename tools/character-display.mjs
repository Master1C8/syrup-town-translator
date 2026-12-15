import { createHash } from 'node:crypto';
import { parseScript } from './source-syntax.mjs';
import { staticText } from './honeycomb-authored.mjs';
import { displayTextPieces, inventoryDisplay, inventoryReplacement } from './inventory-display.mjs';

const trophyPath = 'scripts/menus/trophies.js';
const logbookPath = 'scripts/menus/logbook.js';
const controls = /(<br\s*\/?\s*>|\b[a-z][\w]*[FL]\b|\bSCENE\b|\*\w+|\{\w+\}|\r?\n)/g;

const keyOf = p => p.type === 'Property' && !p.computed && p.kind === 'init' ? p.key.name ?? p.key.value : undefined;
const get = (object, key) => object?.type === 'ObjectExpression'
  ? object.properties.findLast(p => keyOf(p) === key)?.value : undefined;

function characterSegments(node, owner, source) {
  if (node.type === 'BinaryExpression' && node.operator === '+') {
    return [...characterSegments(node.left, owner, source), ...characterSegments(node.right, owner, source)];
  }
  if (node.type === 'MemberExpression' && !node.computed && node.object.name === 'character' &&
      node.property.name === 'index') return [{ value: owner, raw: owner }];
  const original = staticText(node);
  if (original?.spans.length !== 1) throw new Error('Unsupported stock character text expression');
  const [{ start, end }] = original.spans;
  return [{ value: original.value, raw: source.slice(start, end), start, end }];
}

export function characterDisplayBindings(path, source) {
  const declarations = parseScript(source).body.flatMap(statement => statement.declarations ?? []);
  const owner = staticText(get(declarations.find(d => d.id.name === 'character')?.init, 'index'))?.value;
  const trophies = declarations.find(d => d.id.name === 'achievementArray')?.init;
  const logbook = declarations.find(d => d.id.name === 'logbookArray')?.init;
  if (!owner || trophies?.type !== 'ArrayExpression' || logbook?.type !== 'ArrayExpression') {
    throw new Error(`Unexpected Syrup Town character definitions: ${path}`);
  }
  const entries = new Map();
  const preserved = new Set();
  const logbookSegments = [];
  function add(node, scope, id, field, original, spans) {
    if (!original?.trim() || original.replace(controls, '').includes('<')) return false;
    const key = JSON.stringify([scope, id, field, original]);
    const known = entries.get(key);
    if (known) {
      known.binding.staticSpans.push(...spans);
      return true;
    }
    const pieces = displayTextPieces(original, controls);
    if (!pieces.some(piece => piece.text)) return false;
    entries.set(key, {
      row: { id: `character-display:${createHash('sha256').update(key).digest('hex').slice(0, 24)}`,
        path, start: spans[0].start, end: spans.at(-1).end, line: node.loc.start.line,
        reason: 'character-display-message', context: { scope, character: owner, id, field } },
      binding: { mode: 'character-display', key, original, pieces, staticSpans: spans },
    });
    return true;
  }
  for (const trophy of trophies.elements) {
    const index = get(trophy, 'index');
    if (!index) continue;
    const id = characterSegments(index, owner, source).map(segment => segment.value).join('');
    for (const field of ['name', 'description']) {
      const node = get(trophy, field);
      const message = staticText(node);
      if (message) add(node, 'achievement', JSON.stringify([owner, id]), field, message.value, message.spans);
    }
  }
  for (const node of logbook.elements) {
    if (!node) continue;
    const segments = characterSegments(node, owner, source);
    const canonical = segments.map(segment => segment.value).join('').split(';');
    const raw = segments.map(segment => segment.raw).join('').split(';');
    if (canonical.length !== raw.length) throw new Error(`Logbook command splits differ: ${path}:${node.loc.start.line}`);
    const title = canonical.findLastIndex(clause => clause.trim().startsWith('title '));
    const body = canonical.findLastIndex(clause => !/^(im |title )/.test(clause.trim()));
    function displayClause(index, field, prefix = '') {
      if (index < 0) return false;
      const original = canonical[index].trim().slice(prefix.length);
      const sourceClause = raw[index].trim().slice(prefix.length);
      const from = raw.slice(0, index).reduce((length, clause) => length + clause.length + 1, 0) +
        (raw[index].length - raw[index].trimStart().length) + prefix.length;
      const to = from + sourceClause.length;
      let offset = 0;
      for (const segment of segments) {
        if (segment.start !== undefined && from >= offset && to <= offset + segment.raw.length) {
          return add(node, 'logbook', owner, field, original,
            [{ start: segment.start + from - offset, end: segment.start + to - offset }]);
        }
        offset += segment.raw.length;
      }
      return false;
    }
    const titleBound = displayClause(title, 'title', 'title ');
    const bodyBound = displayClause(body, 'body');
    if (titleBound && bodyBound) {
      for (const { start, end } of segments) {
        if (start === undefined) continue;
        preserved.add(`${start}:${end}`);
        logbookSegments.push({ start, end });
      }
    }
  }
  return { entries: [...entries.values()], preserved, logbookSegments };
}

export function characterDisplayReplacement(row, binding, translated) {
  if (translated.some(text => /\bSCENE\b|\*\w+/.test(text))) throw new Error(`Changed character substitutions: ${row.id}`);
  return inventoryReplacement(row, binding, translated);
}

export function characterRendererEdits(readSource, translations) {
  const output = new Map();
  function insert(path, anchor, before, after = '', count = 1) {
    const source = readSource(path);
    const changes = output.get(path) ?? [];
    let at = source.indexOf(anchor);
    let found = 0;
    while (at >= 0) {
      if (before) changes.push({ start: at, end: at, value: before });
      if (after) changes.push({ start: at + anchor.length, end: at + anchor.length, value: after });
      found++;
      at = source.indexOf(anchor, at + anchor.length);
    }
    if (found !== count) throw new Error(`Unexpected character display renderer in ${path}: ${anchor}`);
    output.set(path, changes);
  }
  const dictionary = JSON.stringify(translations).replaceAll('<', '\\u003c');
  insert(trophyPath, 'function checkForAchievements() {', `const vnrCharacterText = (() => {
  const labels = new Map(${dictionary});
  ${inventoryDisplay.toString()}
  return (scope, id, field, original) => inventoryDisplay(labels, scope, id, field, original, true);
})();
function vnrAchievementText(achievement, field) {
  return vnrCharacterText('achievement', JSON.stringify([achievement.character, achievement.index]), field, achievement[field]);
}

`);
  for (const field of ['name', 'description']) {
    // The original member expression is still present for the source fallback.
    const expression = `globalAchievementArray[achievementIndex].${field}`;
    insert(trophyPath, expression, `vnrAchievementText(globalAchievementArray[achievementIndex], "${field}") ?? `, '', 4);
  }
  for (const [element, field] of [['dialogueName', 'title'], ['dialogueText', 'body']]) {
    const anchor = `${element}.innerHTML = replaceCodenames(contentToPrint);`;
    insert(logbookPath, anchor, `contentToPrint = vnrCharacterText("logbook", globalLogbookArray[i].index, "${field}", contentToPrint);\n\t\t\t\t\t\t\t\t\t\t`);
  }
  return output;
}
