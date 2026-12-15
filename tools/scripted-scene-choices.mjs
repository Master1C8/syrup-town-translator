import { full } from 'acorn-walk';
import { parseScript } from './source-syntax.mjs';
import { staticText } from './honeycomb-authored.mjs';

export const scriptedChoiceSources = [
  'scripts/characters/foxf.js', 'scripts/characters/foxm.js', 'scripts/characters/tink.js',
  'scripts/gameplay/title.js', 'scripts/items/inventory.js', 'scripts/items/jiggy.js', 'scripts/misc/modding.js',
  'scripts/gameplay/scenewriting.js',
];

const property = (node, key) => node?.properties?.find(({ key: prop }) => (prop?.name ?? prop?.value) === key)?.value;
const writeHTML = node => node.type === 'CallExpression' && node.callee.type === 'Identifier' && node.callee.name === 'writeHTML';

export function scriptedSceneChoices(path, source) {
  const records = [];
  const preserved = [];
  const generated = [];
  const tree = parseScript(source);
  function keep(node, reason = 'canonical-scripted-choice') {
    const { start, end } = node;
    preserved.push({ id: 'scripted-choice-source:' + path + ':' + start, path, start, end,
      raw: source.slice(start, end), role: 'preserve-exactly', reason });
  }
  function add(command, target, original, node, span, sourceLabel) {
    records.push({ command, target, original, path, start: span?.start ?? node.start, end: span?.end ?? node.end,
      line: node.loc.start.line, span, sourceLabel });
  }
  if (path.endsWith('/scenewriting.js')) {
    const hook = 'writeFunction("writeScene(\'"+data.player.currentCharacter+"\', \'cancel\')", "Go back")';
    const start = source.indexOf(hook);
    if (start < 0 || start !== source.lastIndexOf(hook)) throw new Error('Unexpected stock cancel label');
    const label = start + hook.indexOf('Go back');
    add('cancel', 'cancel', 'Go back', { loc: { start: { line: source.slice(0, label).split('\n').length } } },
      { start: label, end: label + 'Go back'.length });
    return { records, preserved, generated };
  }
  const calls = [];
  const declarations = new Map();
  full(tree, node => {
    if (writeHTML(node)) calls.push(node);
    if (node.type === 'VariableDeclarator') declarations.set(node.id.name, node.init);
  });
  const findCall = match => {
    const found = calls.filter(call => match(source.slice(call.arguments[0]?.start, call.arguments[0]?.end)));
    if (found.length !== 1) throw new Error('Unexpected generated scene choice in ' + path);
    const [call] = found;
    keep(call.arguments[0], 'canonical-scripted-choice-generator');
    generated.push({ start: call.arguments[0].start, end: call.arguments[0].end });
    return call;
  };
  const fox = path.match(/\/fox([fm])\.js$/u)?.[1];
  if (fox) {
    const name = 'specialFox' + fox.toUpperCase() + 'List';
    findCall(raw => raw.includes(name + '[i].index') && raw.includes(name + '[i].text'));
    const data = declarations.get(name);
    if (data?.type !== 'ArrayExpression') throw new Error('Missing special fox choices: ' + path);
    keep(data);
    for (const entry of data.elements) {
      const label = property(entry, 'text');
      const target = staticText(property(entry, 'index'))?.value;
      const message = staticText(label);
      if (typeof target !== 'string' || !message || message.spans.length !== 1) throw new Error('Unexpected special fox choice: ' + path);
      add('trans', target, message.value, label, message.spans[0], 'fox-options');
    }
  }
  if (path.endsWith('/tink.js')) {
    for (const [table, variable, suffix, prefix] of [
      ['tinkArray', 'tinkIndex', 'Identify', 'Show tinkF the '],
      ['tinkArray', 'tinkIndex', '1', 'Help tinkF test the '],
      ['artifactArray', 'artifactIndex', 'Identify', 'Show tinkF the '],
    ]) {
      const item = table + '[' + variable + ']';
      const marker = 'trans `+' + item + '+`' + suffix + '; ' + prefix + '`+' + item + '+`';
      findCall(raw => raw.includes(marker));
      const data = declarations.get(table);
      if (data?.type !== 'ArrayExpression') throw new Error('Missing Tink choice keys: ' + table);
      if (!preserved.some(row => row.start === data.start)) keep(data);
      for (const value of data.elements) {
        const key = value?.value;
        if (typeof key !== 'string') throw new Error('Unexpected Tink choice key: ' + table);
        add('trans', key + suffix, prefix + key, value, undefined, 'tink-options');
      }
    }
  }
  if (path.endsWith('/modding.js')) {
    const call = findCall(raw => raw.includes('func uploadModThumbnail();') && raw.includes(' mod thumbnail'));
    const node = call.arguments[0];
    const branches = node.expressions?.[0];
    if (node.expressions?.length !== 1 || branches.type !== 'ConditionalExpression' ||
        branches.consequent.value !== 'Change' || branches.alternate.value !== 'Upload') {
      throw new Error('Unexpected mod thumbnail choices');
    }
    const start = node.expressions[0].start - 2;
    const end = node.quasis[1].start + ' mod thumbnail'.length;
    for (const value of ['Change', 'Upload']) add('func', 'uploadModThumbnail()', value + ' mod thumbnail', node,
      { start, end }, 'thumbnail');
  }
  if (/(?:title|inventory|jiggy|modding)\.js$/u.test(path)) {
    for (const call of calls) {
      const node = call.arguments[0];
      if (node?.type !== 'TemplateLiteral' || node.expressions.length) continue;
      const quasi = node.quasis[0];
      const raw = quasi.value.raw.trim();
      if (/[\r\n\\]/u.test(quasi.value.raw)) continue;
      const match = /^(button|func) ([^;]+);[ \t]*([^;]+);?$/u.exec(raw);
      if (!match) continue;
      const [, command, first, second] = match;
      const target = command === 'func' ? first : second.replace(/ color \w+$/u, '');
      const original = (command === 'func' ? second : first).trim();
      const start = quasi.start + quasi.value.raw.indexOf(original, command === 'func' ? quasi.value.raw.indexOf(';') + 1 : 0);
      add(command, target, original, node, { start, end: start + original.length }, 'direct-choice');
      keep(node);
    }
  }
  return { records, preserved, generated };
}
