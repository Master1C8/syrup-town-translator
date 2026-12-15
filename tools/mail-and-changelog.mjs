import { createHash } from 'node:crypto';
import { full } from 'acorn-walk';
import { staticText } from './honeycomb-authored.mjs';
import { displayTextPieces } from './inventory-display.mjs';
import { sceneRenderer } from './localization-adapter.mjs';
import { parseScript } from './source-syntax.mjs';

export const mailboxSource = 'scripts/index.js';
const fixedNames = /(\b[a-z][\w]*[FL]\b|\bSET\b|\bSCENE\b|\*\w+|\{\w+\}|\bv[0-9]+(?:\.[0-9]+)*\b|EvilCrucifix|\binfinity\b|\bboobies\b|passion for fashion|Even the Funko Pops)/g;
const keyOf = property => property.type === 'Property' && !property.computed && property.kind === 'init'
  ? property.key.name ?? property.key.value : undefined;
const field = (entry, key) => entry?.type === 'ObjectExpression'
  ? entry.properties.findLast(property => keyOf(property) === key)?.value : undefined;

function displayEntry(mode, path, span, line, context, key, original, pieces) {
  return {
    row: { ...span, id: `${mode}:${createHash('sha256').update(key).digest('hex').slice(0, 24)}`,
      path, line, reason: mode, context },
    binding: { mode, key, original, pieces },
  };
}

export function mailboxBindings(source) {
  const declaration = parseScript(source).body.flatMap(statement => statement.declarations ?? [])
    .find(node => node.id.name === 'globalMailboxArray');
  if (declaration?.init?.type !== 'ArrayExpression') throw new Error('Unexpected stock mailbox table');
  const seen = new Set();
  return declaration.init.elements.map(record => {
    const index = staticText(field(record, 'index'))?.value;
    const name = field(record, 'name');
    const ignore = field(record, 'ignore');
    if (!index || !/^[\w-]+$/.test(index) || seen.has(index) || name?.type !== 'Literal' ||
        typeof name.value !== 'string' || !name.value.trim() || /[<;]|\b(?:trans|color|name) /u.test(name.value) ||
        ignore?.type !== 'ArrayExpression' || ignore.elements.some(item => typeof item?.value !== 'string')) {
      throw new Error(`Unexpected stock mailbox record: ${index}`);
    }
    seen.add(index);
    const original = name.value;
    const [span] = staticText(name).spans;
    const key = JSON.stringify(['trans', index, original]);
    const entry = displayEntry('mailbox-subject', mailboxSource, span, name.loc.start.line,
      { target: index }, key, original, displayTextPieces(original, fixedNames));
    return { ...entry, controls: ignore.elements.map(item => staticText(item).spans[0]) };
  });
}

function changelogFunction(source) {
  const found = parseScript(source).body.find(node => node.type === 'FunctionDeclaration' && node.id.name === 'writeChangelog');
  if (found?.params[0]?.name !== 'command') throw new Error('Unexpected stock changelog renderer');
  return found;
}

export function changelogBindings(source) {
  const renderer = changelogFunction(source);
  const versions = renderer.body.body.find(node => node.type === 'SwitchStatement' && node.discriminant.name === 'command');
  if (!versions) throw new Error('Missing stock changelog version switch');
  const seen = new Set();
  return versions.cases.flatMap(branch => {
    const version = branch.test?.value;
    const quasis = [];
    full(branch, node => {
      if (node.type === 'TemplateElement') quasis.push(node);
    });
    const last = quasis.at(-1);
    if (!/^v\d+(?:\.\d+)?$/.test(version) || !last || last.value.raw.includes('\\')) {
      throw new Error(`Unexpected stock changelog source: ${version}`);
    }
    const raw = source.slice(last.start, last.end);
    return [...raw.matchAll(/[^\r\n]+/g)].flatMap(match => {
      const original = match[0].trim();
      if (!original || original === '">') return [];
      const titlePrefix = `${version} - `;
      const prefix = original.startsWith(titlePrefix) ? titlePrefix : original.startsWith('- ') ? '- ' : '';
      const suffix = !prefix && original.endsWith(':') ? ':' : '';
      const body = original.slice(prefix.length, original.length - suffix.length);
      if ((!prefix && !suffix) || !body || /[<>]/u.test(body)) throw new Error(`Unexpected changelog display line: ${version}`);
      const kind = prefix === titlePrefix ? 'title' : prefix ? 'bullet' : 'heading';
      const key = JSON.stringify([version, original]);
      if (seen.has(key)) throw new Error(`Duplicate changelog line: ${version}`);
      seen.add(key);
      const pieces = [...(prefix ? [{ fixed: prefix }] : []), ...displayTextPieces(body, fixedNames),
        ...(suffix ? [{ fixed: suffix }] : [])].filter(piece => piece.fixed || piece.text);
      const start = last.start + match.index + match[0].indexOf(original);
      const line = last.loc.start.line + raw.slice(0, match.index).split('\n').length - 1;
      return [displayEntry('changelog-line', sceneRenderer, { start, end: start + original.length },
        line, { version, kind }, key, original, pieces)];
    });
  });
}

export function changelogEdits(source, replacements) {
  const renderer = changelogFunction(source);
  const loop = renderer.body.body.find(node => node.type === 'ForStatement' && node.body.type === 'BlockStatement');
  if (loop?.init?.declarations?.[0]?.id.name !== 'returnIndex' || loop.body.body.length !== 2 ||
      loop.body.body.some(node => node.type !== 'IfStatement') || source.includes('vnrChangelogLines')) {
    throw new Error('Unexpected stock changelog formatting loop');
  }
  const dictionary = JSON.stringify(replacements).replaceAll('<', '\\u003c');
  return [
    { start: renderer.start, end: renderer.start, value: `const vnrChangelogLines = new Map(${dictionary});\n\n` },
    { start: loop.body.start + 1, end: loop.body.start + 1,
      value: '\n\t\tconst vnrOriginalLine = returnString[returnIndex];' },
    { start: loop.body.end - 1, end: loop.body.end - 1, value: `
    const vnrCaption = vnrChangelogLines.get(JSON.stringify([command, vnrOriginalLine.trim()]))?.html;
    if (vnrCaption !== undefined) {
      const vnrIndent = vnrOriginalLine.match(/^\\s*/u)[0];
      const vnrTrailing = vnrOriginalLine.match(/\\s*$/u)[0];
      const vnrFormatted = returnString[returnIndex];
      const vnrPrefix = vnrFormatted.slice(0, vnrFormatted.length - vnrOriginalLine.length);
      returnString[returnIndex] = vnrPrefix + vnrIndent + vnrCaption + vnrTrailing;
    }
` },
  ];
}
