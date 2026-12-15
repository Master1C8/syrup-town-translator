import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fullAncestor } from 'acorn-walk';
import { parseFragment } from 'parse5';
import { inlineScripts, parseScript } from './source-syntax.mjs';
import { sceneCodenames } from './scene-codenames.mjs';

const [input, output, flag] = process.argv.slice(2);
if (!input || !output || (flag && flag !== '--verify')) {
  throw new Error('Usage: npm run extract -- <game-root> <output-directory> [--verify]');
}
const root = resolve(input);
const destination = resolve(output);
if (root === destination || destination.startsWith(root + '/')) {
  throw new Error('The export must be outside the immutable input tree');
}
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const read = path => readFileSync(join(root, path), 'utf8');
const version = read('scripts/index.js').match(/\bvar version\s*=\s*(\d+)\b/)?.[1];
if (version !== '14') throw new Error('Expected Syrup Town v14');

function* files(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name, 'en'))) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) yield* files(path);
    else if (entry.isFile()) yield relative(root, path);
    else throw new Error(`Unexpected link or special file: ${path}`);
  }
}

const indexSource = read('scripts/index.js');
const coreSource = read('scripts/gameplay/data.story.js');
const hostSource = read('scripts/misc/duelist/duelist-host.js');
const sceneSource = read('scripts/gameplay/scenewriting.js');
function variableArray(source, name) {
  const values = parseScript(source).body.flatMap(node => node.declarations ?? [])
    .find(node => node.id.name === name)?.init?.elements;
  if (!values) throw new Error(`Unable to resolve static vocabulary ${name}`);
  return values;
}
function objectValue(object, name) {
  return object?.properties?.find(prop => prop.key?.name === name || prop.key?.value === name)?.value;
}
function constant(node) {
  if (node?.type === 'Literal') return node.value;
  if (node?.type === 'TemplateLiteral' && !node.expressions.length) return node.quasis[0].value.cooked;
}
const speakers = new Set(['player', 'mecha',
  ...variableArray(coreSource, 'coreCharactersArray').map(node => constant(objectValue(node, 'index'))),
  ...variableArray(indexSource, 'characterShortcuts').map(node => constant(objectValue(node, 'index'))),
  ...variableArray(indexSource, 'spiritArray').map(node => constant(objectValue(node, 'index'))),
]);
const host = parseScript(hostSource).body.flatMap(node => node.declarations ?? [])
  .find(node => node.id.name === 'duelistHost').init;
for (const name of ['aliases', 'groups']) {
  for (const {key} of objectValue(host, name).properties) speakers.add(key.name ?? key.value);
}
const expressions = new Set(variableArray(indexSource, 'expressionArray')
  .flatMap(node => [constant(objectValue(node, 'index')),
    ...String(constant(objectValue(node, 'alts')) ?? '').split(',').map(word => word.trim())]).filter(Boolean));
const sceneAliases = new Map();
for (const path of [...files(root)].filter(path => /^scripts\/(?:characters\/|gameplay\/|misc\/test)/.test(path) && path.endsWith('.js'))) {
  for (const [, name, verb] of read(path).matchAll(/^\s*define\s+([-\w]+)\s*=\s*(sp|dual)\s+/gm)) {
    const choices = sceneAliases.get(name) ?? new Set();
    choices.add(verb);
    sceneAliases.set(name, choices);
  }
}
const codenames = new Set(['SCENE', '<3', ...[...speakers].flatMap(speaker => ['F', 'L'].map(suffix => speaker + suffix)),
  ...sceneCodenames(sceneSource)]);
const codenamePattern = [...codenames].sort((a, b) => b.length - a.length)
  .map(value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
const inlineSyntax = new RegExp(`<[^<>]+>|\\$\\{[^{}]*\\}|\\{[\\w.:-]+\\}|(?<![\\w])(?:${codenamePattern})(?![\\w])`, 'g');

const guardedKeys = new Set(('index id key code tag tags type image img src href url path gender color colour outfit emotion flags flag requirements require condition conditions rarity characterIndex effect effects target targetMode mode style charset lang event shortcut result host full alias aliases sfx music bg icon selector cls class className method to from script route super alsoSuper on do if types attributes filter fits who grant back baseCode').split(' '));
const candidateKeys = new Set(('name title label description desc text tooltip fName lName author credit credits help shortName longName displayName flavor flavour caption subtitle heading body prompt message intro note notes summary ariaLabel').split(' '));
const visibleArguments = new Map(Object.entries({
  alert: [0], confirm: [0], prompt: [0], writeText: [0], writeSpecial: [0],
  writeCenteredText: [0], writeSpeech: [2, 3], writeDual: [4], writeFunction: [1],
  writeBig: [1], writeMed: [1], writeBar: [1, 3], setCustomValidity: [0],
  createTextNode: [0], insertAdjacentHTML: [1], insertAdjacentText: [1],
}));
const protectedCalls = new Set(('writeScene writeEvent changeLocation checkRequirements addFlag removeFlag toggleFlag checkFlag cleanupImage loadSound playSound setItem getItem removeItem querySelector querySelectorAll getElementById addEventListener includes startsWith endsWith indexOf lastIndexOf match split require importScripts createElement getAttribute').split(' '));
// The three reward arrays reach writeHTML through scene eval directives. The shop talk array is passed directly.
const reviewedSceneArrays = new Map([
  ['scripts/characters/shopkeep.js', new Set(['shopEventCheat', 'shopSmallArray'])],
  ['scripts/characters/mayor.js', new Set(['mayorEventCheat'])],
  ['scripts/characters/carpenter.js', new Set(['carpEventCheat'])],
]);
const plainCommands = new Set(('define outfit bg im trans mtrans cancel event finish raisetrust addtrust settrust addflag removeflag toggleflag eval passtime deck duel play dogpile credits card screen fade show left leave sit stand - ...').split(' '));
const technicalCss = /^(?:#[a-f0-9]{3,8}|[\w-]+\/(?:[\w. -]+\/)*[\w. -]+|[a-z][a-z\d+.-]*:\/\/\S+|[.]{0,2}\/\S+)$/i;
const markup = /<\/?(?:[a-z][\w-]*)(?:\s[^<>]*|\/?)>/i;
const words = /[\p{L}\p{N}]/u;
const requirement = /[!?][A-Za-z][\w-]*(?:[ \t]+[^;<>]*?)?;/g;

const inventory = [];
const fileInventory = [];
const extracted = [];
const uncertain = [];
const protectedRows = [];
const unsupported = [];
let file = '';
let source = '';
let newlineStarts = [];

function prepare(text) {
  source = text;
  newlineStarts = [0];
  for (const match of source.matchAll(/\n/g)) newlineStarts.push(match.index + 1);
}
function lineAt(offset) {
  let lo = 0;
  let hi = newlineStarts.length;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (newlineStarts[mid] <= offset) lo = mid;
    else hi = mid;
  }
  return [lo + 1, offset - newlineStarts[lo] + 1];
}
function row(start, end, role, reason, context, value) {
  if (start >= end) return;
  const raw = source.slice(start, end);
  if (!raw || !raw.trim()) return;
  const id = `${file}@${start}:${end}:${reason}`;
  const [line, column] = lineAt(start);
  const item = { id, path: file, start, end, line, column, role, reason, context, raw };
  if (value !== undefined && value !== raw) item.value = value;
  if (role === 'player-text') {
    item.protectedTokens = [...raw.matchAll(inlineSyntax)].map(match => ({offset: match.index, value: match[0]}));
    extracted.push(item);
  }
  else if (role === 'preserve-exactly') protectedRows.push(item);
  else uncertain.push(item);
}

function trimSpan(text, start, end) {
  while (start < end && /\s/.test(text[start])) start++;
  while (end > start && /\s/.test(text[end - 1])) end--;
  return [start, end];
}
function sceneRows(start, end, isCalendar, context, comparisonText = source.slice(start, end)) {
  const credits = new Set([...comparisonText.matchAll(/^\s*credits\s+([-\w]+)\s*$/gm)].map(match => match[1]));
  const defined = new Map([...comparisonText.matchAll(/^\s*define\s+([-\w]+)\s*=\s*(\w+)/gm)]
    .map(match => [match[1], match[2]]));
  let block = '';
  for (const line of comparisonText.matchAll(/[^\r\n]+/g)) {
    const text = line[0];
    const offset = start + line.index;
    const [left, right] = trimSpan(text, 0, text.length);
    if (left === right) continue;
    const spans = [];
    function emit(from, to, reason, role = 'player-text') {
      [from, to] = trimSpan(text, from, to);
      if (from >= to) return;
      let cursor = from;
      for (const match of text.slice(from, to).matchAll(requirement)) {
        const index = from + match.index;
        if (cursor < index) spans.push([cursor, index, role, reason]);
        spans.push([index, index + match[0].length, 'preserve-exactly', 'scene-requirement']);
        cursor = index + match[0].length;
      }
      if (cursor < to) spans.push([cursor, to, role, reason]);
    }
    const initial = text.slice(left, right);
    const control = /^(?:[!?][A-Za-z][\w-]*(?:[ \t]+[^;<>]*?)?;\s*)+/.exec(initial);
    const startOfCommand = left + (control?.[0].length ?? 0);
    const body = text.slice(startOfCommand, right);
    const head = /^([^ \t]+)(?:[ \t]+|$)/.exec(body);
    const command = head?.[1] ?? '';
    const rest = startOfCommand + (head?.[0].length ?? 0);
    const semicolon = text.indexOf(';', rest);
    if (command === '-' && isCalendar) block = text.slice(rest, right);
    else if (credits.has(block)) emit(startOfCommand, right, 'scene-credits');
    else if (command === 't' || command === 'special') {
      // Diggy splits these original headings to obtain the item name before rendering them.
      if (file !== 'scripts/gameplay/diggy.js' || context.variable !== 'diggingJunkArray' ||
          !/^(?:Small|Medium|Huge) treasure: /u.test(text.slice(rest, right))) emit(rest, right, 'scene-narration');
    }
    else if (command === 'button') emit(rest, semicolon < 0 ? right : semicolon, 'scene-choice');
    else if (command === 'func' && semicolon >= 0) {
      const endOfLabel = text.indexOf(';', semicolon + 1);
      emit(semicolon + 1, endOfLabel < 0 ? right : endOfLabel, 'scene-choice');
    } else if (command === 'choice' && isCalendar) {
      for (const piece of text.slice(rest, right).matchAll(/[^|]+/g)) {
        const arrow = piece[0].indexOf('>');
        const begin = rest + piece.index;
        if (arrow >= 0) emit(begin, begin + arrow, 'calendar-choice');
        else emit(begin, begin + piece[0].length, 'calendar-dual-use-choice-key', 'needs-review');
      }
    } else if (command === 'bar' && semicolon >= 0) {
      emit(rest, semicolon, 'scene-bar-label');
    } else if (command === 'define') {
      const label = /\baltName\s+([^;]+);/i.exec(body);
      if (label) {
        const offset = startOfCommand + label.index + label[0].indexOf(label[1]);
        emit(offset, offset + label[1].length, 'scene-speaker-label');
      }
    } else if (command === 'dual' || command === 'sp' || speakers.has(command)
      || ['sp', 'dual'].includes(defined.get(command)) || sceneAliases.get(command)?.size === 1) {
      let dialog = command === 'sp' && semicolon >= 0 ? semicolon + 1 : rest;
      let pending = text.slice(dialog, right);
      while (true) {
        const directive = /^\s*(altName|altColor[12]?|altImage|special|im[12]?|sp[12])\s+([^;]*);\s*/i.exec(pending);
        if (!directive) break;
        if (directive[1].toLowerCase() === 'altname') {
          const label = dialog + directive[0].indexOf(directive[2]);
          emit(label, label + directive[2].length, 'scene-speaker-label');
        }
        dialog += directive[0].length;
        pending = text.slice(dialog, right);
      }
      const emotion = /^\s*(\S+)\s+/.exec(pending);
      if (emotion && expressions.has(emotion[1])) dialog += emotion[0].length;
      if (!/^\s*expression\s+\S+\s*$/.test(text.slice(dialog, right))) {
        emit(dialog, right, 'scene-dialogue');
      }
    } else if (command && !plainCommands.has(command) && !body.startsWith('//')) {
      emit(startOfCommand, right, defined.has(command) ? 'scene-local-alias' : 'scene-unresolved-command', 'needs-review');
    }
    let cursor = left;
    for (const [a, b, role, reason] of spans.sort((x, y) => x[0] - y[0])) {
      if (a < cursor) throw new Error(`Overlapping scene spans in ${file}:${offset + a}`);
      row(offset + cursor, offset + a, 'preserve-exactly', 'scene-control', context);
      row(offset + a, offset + b, role, reason, context);
      cursor = b;
    }
    row(offset + cursor, offset + right, 'preserve-exactly', 'scene-control', context);
  }
}

const ignoredTags = new Set(['script', 'style']);
const displayAttributes = new Set(['alt', 'title', 'aria-label', 'aria-description', 'placeholder']);
function htmlRows(template, offset, context) {
  const fragment = parseFragment(template, { sourceCodeLocationInfo: true });
  function visit(node) {
    const location = node.sourceCodeLocation;
    if (ignoredTags.has(node.tagName)) return;
    if (node.nodeName === '#text' && location && words.test(node.value)) {
      const value = node.value.includes('~~~') ? undefined : node.value;
      row(offset + location.startOffset, offset + location.endOffset, 'player-text', 'html-text', context, value);
    }
    for (const {name, value} of node.attrs ?? []) {
      const span = location?.attrs?.[name];
      const buttonValue = name === 'value' && node.tagName === 'input' &&
        node.attrs.some(attribute => attribute.name === 'type' && /^(?:button|submit|reset)$/i.test(attribute.value));
      if (span && (displayAttributes.has(name) || buttonValue) && words.test(value)) {
        row(offset + span.startOffset, offset + span.endOffset, 'player-text', 'html-display-attribute', context,
          value.includes('~~~') ? undefined : value);
      }
    }
    for (const child of node.childNodes ?? []) visit(child);
    for (const child of node.content?.childNodes ?? []) visit(child);
  }
  visit(fragment);
}

function memberName(node) {
  if (node?.type === 'Identifier') return node.name;
  if (node?.type === 'MemberExpression') return node.property.name ?? node.property.value;
}
function targetContext(ancestors, node) {
  const values = ancestors.slice(0, -1);
  const assignment = values.findLast(part => part.type === 'AssignmentExpression');
  const property = values.findLast(part => part.type === 'Property');
  const call = values.findLast(part => part.type === 'CallExpression' || part.type === 'NewExpression');
  const owner = values.findLast(part => part.type === 'ObjectExpression');
  const dataId = constant(objectValue(owner, 'index')) ?? constant(objectValue(owner, 'id')) ?? constant(objectValue(owner, 'key'));
  const variable = values.findLast(part => part.type === 'VariableDeclarator')?.id?.name;
  const functionName = values.findLast(part => part.type === 'FunctionDeclaration')?.id?.name;
  const key = property?.key?.name ?? property?.key?.value;
  const called = memberName(call?.callee);
  const argument = call?.arguments.findIndex(arg => arg.start <= node.start && node.end <= arg.end);
  const field = memberName(assignment?.left);
  const calendarDay = called === 'nnn2026Day' ? constant(call.arguments[0]) : undefined;
  const layer = file.includes('/duelist/') ? 'duelist' : file.includes('/honeycomb/') ? 'honeycomb' : 'syrup-town';
  return {layer, key, dataId, variable, functionName, called, argument: argument >= 0 ? argument : undefined, field, calendarDay};
}

function roleFor(ancestors, node, value, context) {
  const parent = ancestors.at(-2);
  if ((parent?.type === 'Property' && parent.key === node)
    || parent?.type === 'SwitchCase' && parent.test === node
    || parent?.type === 'MemberExpression' && parent.property === node
    || parent?.type === 'ImportDeclaration'
    || parent?.type === 'BinaryExpression' && /^[!=<>]{1,3}$/.test(parent.operator)) {
    return ['preserve-exactly', 'javascript-key-or-comparison'];
  }
  const { key, called, argument, field } = context;
  if (called === 'writeFunction' && argument === 0) return ['preserve-exactly', 'scene-writer-handler'];
  const inDuelist = context.layer === 'duelist';
  const inDuelistCard = inDuelist && file.includes('/js/data/cards/');
  if (inDuelist && (ancestors.some(part =>
    part.type === 'Property' && (part.key.name ?? part.key.value) === 'rulesWords')
    || file.endsWith('/js/engine/reader.js') || inDuelistCard && key === 'words')) {
    return ['preserve-exactly', 'duelist-english-rule-grammar'];
  }
  if (guardedKeys.has(key) || protectedCalls.has(called) || technicalCss.test(value.trim())) {
    return ['preserve-exactly', 'javascript-control-or-resource'];
  }
  if (['textContent', 'innerText', 'innerHTML', 'placeholder'].includes(field)
      || parent?.type === 'AssignmentExpression' && ['title', 'alt', 'ariaLabel'].includes(field)
      || visibleArguments.get(called)?.includes(argument)) return ['player-text', 'javascript-display'];
  if (inDuelistCard && key === 'name' && called === 'addCards'
    || file.endsWith('/duelist/nnn2026-days.js') && called === 'nnn2026Day' && argument === 1 && key === 'name'
    || context.layer === 'honeycomb' && /\/honeycomb-content-(?:cards|characters|enemies|abilities|statuses)\.js$/.test(file)
      && ['name', 'description', 'flavor', 'flavour'].includes(key)
    || key === 'name' && /\/scripts\/(?:gameplay\/locations|items\/(?:collectables|inventory|pickups))\.js$/.test('/' + file)
    || ['fName', 'lName'].includes(key) && /^scripts\/(?:characters\/|gameplay\/data.story)/.test(file)) {
    return ['player-text', 'javascript-display-data'];
  }
  if (key === 'describe' && file.endsWith('/honeycomb-effects.js') &&
    ancestors.some(part => part.type === 'ReturnStatement')) {
    return ['player-text', 'honeycomb-generated-description'];
  }
  if (candidateKeys.has(key)) return ['needs-review', 'javascript-data-label-candidate'];
  if (words.test(value)) return ['needs-review', 'javascript-other-string'];
  return ['preserve-exactly', 'javascript-punctuation-or-empty'];
}

function reviewedSceneData(ancestors, node, context) {
  const parent = ancestors.at(-2);
  const owner = ancestors.at(-3);
  if (parent?.type === 'ArrayExpression' && owner?.type === 'VariableDeclarator' && owner.init === parent &&
      reviewedSceneArrays.get(file)?.has(owner.id.name)) return true;
  if (file !== 'scripts/gameplay/diggy.js') return false;
  // diggyTalk and the treasure and rescue prompts pass these authored values to writeHTML.
  if (context.functionName === 'diggySnackLine' && parent?.type === 'LogicalExpression' &&
      parent.operator === '||' && parent.right === node) return true;
  if (parent?.type !== 'Property' || parent.value !== node || owner?.type !== 'ObjectExpression') return false;
  if (context.variable === 'diggySnackLines') return ancestors.at(-4)?.init === owner;
  const array = ancestors.at(-4);
  return context.key === 'content' && ['digTreasureArray', 'diggyRescueArray', 'diggingJunkArray'].includes(context.variable) &&
    array?.type === 'ArrayExpression' && ancestors.at(-5)?.init === array;
}

function scriptRows(code, base = 0) {
  const tree = parseScript(code);
  fullAncestor(tree, (node, _state, ancestors) => {
    const isTemplate = node.type === 'TemplateLiteral';
    if (!isTemplate && !(node.type === 'Literal' && typeof node.value === 'string')) return;
    const context = targetContext(ancestors, node);
    const nodeStart = base + node.start;
    const nodeEnd = base + node.end;
    const isScene = (isTemplate || node.value.includes('\n')) && (
      context.called === 'writeHTML' && context.argument === 0
      || context.called === 'nnn2026Day' && context.argument === 2
      || context.key === 'content' && /\/(?:characters\/|gameplay\/encounters|gameplay\/locations)/.test(file)
      || reviewedSceneData(ancestors, node, context)
    );
    const isCalendar = context.called === 'nnn2026Day';
    const value = isTemplate
      ? node.quasis.map(quasi => quasi.value.cooked ?? quasi.value.raw).join('${…}')
      : node.value;
    const [role, reason] = roleFor(ancestors, node, value, context);
    inventory.push({
      id: `${file}@${nodeStart}:${nodeEnd}`, path: file, start: nodeStart, end: nodeEnd,
      role: isScene || markup.test(value) && role !== 'preserve-exactly' ? 'mixed' : role,
      reason: isScene ? 'scene-template' : reason, context, raw: source.slice(nodeStart, nodeEnd),
      value, expressions: isTemplate ? node.expressions.map(expr => source.slice(base + expr.start, base + expr.end)) : undefined,
    });
    const start = nodeStart + 1;
    const end = nodeEnd - 1;
    const rawHtml = !isTemplate && markup.test(value) && value === source.slice(start, end) && role !== 'preserve-exactly';
    if (isTemplate && (isScene || markup.test(value) && role !== 'preserve-exactly')) {
      // Keep interpolations at their original offsets without interpreting their JavaScript.
      let readable = source.slice(start, end);
      for (let i = node.expressions.length - 1; i >= 0; i--) {
        const from = base + node.quasis[i].end - start;
        const to = base + node.quasis[i + 1].start - start;
        row(start + from, start + to, 'preserve-exactly', 'javascript-interpolation', context);
        readable = readable.slice(0, from) + readable.slice(from, to).replace(/[^\r\n]/g, '~') + readable.slice(to);
      }
      if (isScene) sceneRows(start, end, isCalendar, context, readable);
      else {
        row(start, end, 'needs-review', 'javascript-html-template', context, value);
        htmlRows(readable, start, context);
      }
    } else if (rawHtml) {
      htmlRows(value, start, context);
      row(start, end, 'needs-review', 'javascript-html-fragment', context, value);
    } else {
      row(start, end, role, isScene ? 'javascript-escaped-scene' : reason, context, value);
    }
  });
}

const browserInputs = [...files(root)];
for (const path of browserInputs) {
  file = path;
  const bytes = readFileSync(join(root, file));
  const fileRow = { path: file, bytes: bytes.length, sha256: hash(bytes) };
  fileInventory.push(fileRow);
  if (!/\.(?:html?|js|css|json|txt|md|svg|vtt|srt)$/i.test(file)) {
    fileRow.scope = 'binary-asset';
    continue;
  }
  if (file === 'web-source.json') {
    fileRow.scope = 'download-provenance';
    continue;
  }
  if (/^scripts\/(?:webui\/(?:tools\/|libraries\/(?:_archive\/|namesArray\.[^/]+\.txt$))|misc\/check-scene-(?:images|lines)\.js$)/.test(file)) {
    fileRow.scope = 'development-tool-or-archived-data';
    continue;
  }
  if (/(?:^|\/)(?:image-list\.js|animated-images\.js|jszip\.min\.js)$|^images[^/]*\/|\/(?:img|images)\/.*\.js$/i.test(file)) {
    fileRow.scope = 'generated-media-metadata-or-vendor';
    continue;
  }
  prepare(bytes.toString('utf8'));
  if (!Buffer.from(source, 'utf8').equals(bytes)) {
    fileRow.scope = 'unsupported-encoding';
    unsupported.push({path: file, reason: fileRow.scope});
    continue;
  }
  try {
    if (/\.js$/i.test(file)) {
      scriptRows(source);
      fileRow.scope = 'javascript';
    } else if (/\.html?$/i.test(file)) {
      htmlRows(source, 0, {});
      for (const { code, start } of inlineScripts(source)) scriptRows(code, start);
      fileRow.scope = 'html-and-inline-javascript';
    } else if (/\.css$/i.test(file)) {
      for (const match of source.matchAll(/\bcontent\s*:\s*(["'])(.*?)\1/g)) {
        const start = match.index + match[0].indexOf(match[1]) + 1;
        const value = match[2].replace(/\\[0-9a-f]{1,6}\s?/gi, '');
        row(start, start + match[2].length,
          words.test(value) ? 'needs-review' : 'preserve-exactly', 'css-generated-content', {});
      }
      fileRow.scope = 'stylesheet-display-content';
    } else {
      fileRow.scope = 'other-text-needs-review';
      unsupported.push({path: file, reason: fileRow.scope});
    }
  } catch (error) {
    fileRow.scope = 'parse-failed';
    unsupported.push({path: file, reason: error.message});
  }
}

function ordered(rows) {
  return rows.sort((a, b) => a.path.localeCompare(b.path, 'en') || a.start - b.start || a.end - b.end || a.id.localeCompare(b.id, 'en'));
}
function verifySpans(rows) {
  const ids = new Set();
  let path;
  let original;
  for (const item of ordered(rows)) {
    if (ids.has(item.id)) throw new Error(`Duplicate ID ${item.id}`);
    ids.add(item.id);
    if (item.path !== path) {
      path = item.path;
      original = read(path);
    }
    if (original.slice(item.start, item.end) !== item.raw) throw new Error(`Span mismatch ${item.id}`);
  }
}
function emit(name, contents) {
  const path = join(destination, name);
  if (flag === '--verify') {
    if (readFileSync(path, 'utf8') !== contents) throw new Error(`Export drift: ${name}`);
  } else {
    writeFileSync(path, contents, {flag: 'wx'});
  }
}
for (const collection of [inventory, extracted, uncertain, protectedRows]) verifySpans(collection);
if (!flag) mkdirSync(destination, {recursive: true});
for (const [name, rows] of Object.entries({
  'player-text': extracted, 'needs-review': uncertain, 'preserve-exactly': protectedRows, 'javascript-literals': inventory,
})) emit(`${name}.jsonl`, rows.map(item => JSON.stringify(item)).join('\n') + '\n');
let lastFile;
const readableText = extracted.map(item => {
  const header = item.path !== lastFile ? `\n## ${item.path}\n\n` : '';
  lastFile = item.path;
  const where = item.context.calendarDay ? ` day ${item.context.calendarDay}`
    : item.context.dataId ? ` ${item.context.dataId}` : '';
  return `${header}[${item.line}:${item.column}${where}] ${item.value ?? item.raw}\n`;
}).join('');
emit('player-text.txt', 'Syrup Town v14 • English source text\n' + readableText);
const count = rows => Object.fromEntries([...new Set(rows.map(item => item.reason))].sort()
  .map(reason => [reason, rows.filter(row => row.reason === reason).length]));
const wordCount = extracted.reduce((total, item) => total
  + ((item.value ?? item.raw).replace(/<[^<>]+>/g, ' ').match(/\p{L}+(?:[’'-]\p{L}+)*/gu)?.length ?? 0), 0);
const summary = { game: 'Syrup Town', version: Number(version), offsetEncoding: 'UTF-16 code units',
  files: fileInventory, counts: { files: fileInventory.length, playerText: extracted.length, approximatePlayerTextWords: wordCount,
    needsReview: uncertain.length, preserveExactly: protectedRows.length, javascriptLiterals: inventory.length },
  playerTextByReason: count(extracted), needsReviewByReason: count(uncertain), unsupported };
const manifestText = JSON.stringify(summary, null, 2) + '\n';
emit('manifest.json', manifestText);
const specialDefinitions = JSON.parse(readFileSync(new URL('../docs/special-surfaces.json', import.meta.url)));
const filesByPath = new Map(fileInventory.map(item => [item.path, item]));
const rowsByReason = new Map();
for (const item of [...extracted, ...protectedRows, ...uncertain]) {
  if (!rowsByReason.has(item.reason)) rowsByReason.set(item.reason, []);
  rowsByReason.get(item.reason).push(item);
}
const cases = specialDefinitions.map(({anchors, reasons, ...definition}) => {
  const evidence = [];
  for (const [path, locators] of Object.entries(anchors)) {
    const asset = filesByPath.get(path);
    const contents = asset && read(path);
    for (const locator of locators) {
      const start = contents ? contents.indexOf(locator) : -1;
      if (start < 0) evidence.push({path, locator, status: 'unresolved'});
      else evidence.push({path, locator, sha256: asset.sha256, start, end: start + locator.length, status: 'found'});
    }
  }
  return {
    ...definition, evidence,
    occurrenceIds: reasons.flatMap(reason => (rowsByReason.get(reason) ?? []).map(item => item.id)).sort(),
    status: {source: 'needs-review', adaptation: 'not-run', reinsertion: 'not-run', runtime: 'not-run', visual: 'not-run'},
  };
});
emit('special-scenes.json', JSON.stringify({
  schemaVersion: 1, game: 'Syrup Town', version: Number(version),
  inventory: {path: 'manifest.json', sha256: hash(manifestText)},
  discovery: {
    reviewed: ['scene DSL interpreter', 'calendar interpreter', 'Duelist rules reader', 'Honeycomb descriptions', 'diagnostic switch', 'title renderer'],
    pending: ['full semantic inventory of all script branches and dual-use names', 'artwork and card faces', 'audio or video text', 'runtime and visual feasibility'],
  },
  cases,
}, null, 2) + '\n');
console.log(JSON.stringify({ ...summary.counts, unsupported: unsupported.length }, null, 2));
