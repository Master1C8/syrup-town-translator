import { messageSlots } from './duelist-display.mjs';

export const diggySource = 'scripts/gameplay/diggy.js';
const retireLines = [
  ['timed', 'player tired ', "Phewww... Time's up, and my arms are jelly.<br>Let's see what I dug up!"],
  ['stamina', 'player tired ', "Phewww... I can't swing this thing one more time.<br>Let's see what I dug up!"],
  ['cleared', 'player sparkle ', "I've dug up everything, my nose for treasure is sure of it! Time to see what I found!"],
];
const plurals = ['zero', 'one', 'two', 'few', 'many', 'other'];
const junkSizes = ['Small', 'Medium', 'Huge'];
const formats = [
  { key: 'rescueStamina', stock: 'writeHTML(`special +${gain} stamina!`)', command: 'special',
    values: '{count: gain}', other: '+{count} stamina!' },
  { key: 'snackStamina', stock: '`<div class="diggyGain">+${gain} stamina</div>`', values: '{count: gain}',
    html: 'text => `<div class="diggyGain">${text}</div>`', other: '+{count} stamina' },
  { key: 'troveNote', stock: 'count > 1 ? count + " of them came out of treasure troves." : "Some of them came out of a treasure trove."',
    values: '{count}', plural: 'count', one: '{count} of them came out of a treasure trove.', other: '{count} of them came out of treasure troves.',
    separateLiteral: { text: 'Some of them came out of a treasure trove.', plural: 'one' } },
  { key: 'wardrobeHeading', stock: '"Opened from silver chests: New outfits and clothes"',
    other: 'Opened from silver chests: New outfits and clothes' },
  { key: 'wardrobeSingle', alternateKey: 'wardrobeMultiple', selector: 'wardrobe.length > 1',
    stock: 'writeHTML(`special ${wardrobe.length > 1 ? "New clothes obtained! You can put them on at the wardrobe back at home." : wardrobe[0].name + " obtained! You can put it on at the wardrobe back at home."}`)',
    command: 'special', values: '() => ({item: vnrDiggyWardrobeName(wardrobe[0])})',
    other: '{item} obtained! You can put it on at the wardrobe back at home.',
    alternate: 'New clothes obtained! You can put them on at the wardrobe back at home.',
    separateLiteral: { text: 'New clothes obtained! You can put them on at the wardrobe back at home.', key: 'wardrobeMultiple' } },
  { key: 'jiggyHeading', stock: '"Opened from green chests: New jiggies"', other: 'Opened from green chests: New jiggies' },
  { key: 'jiggyDialogue', stock: "writeHTML(`player happy \${jiggies.length} new jiggies! I bet these'll be fun to assemble!`)",
    command: 'player happy', values: '{count: jiggies.length}', plural: 'jiggies.length',
    one: "{count} new jiggy! I bet it'll be fun to assemble!", other: "{count} new jiggies! I bet these'll be fun to assemble!" },
  { key: 'jiggyReward', stock: 'writeHTML(`special ${jiggies.length > 1 ? jiggies.length + " New Jiggies obtained! You can assemble them back at home." : "New Jiggy obtained! You can assemble it back at home."}`)',
    command: 'special', values: '{count: jiggies.length}', plural: 'jiggies.length',
    one: '{count} new Jiggy obtained! You can assemble it back at home.', other: '{count} new Jiggies obtained! You can assemble them back at home.',
    separateLiteral: { text: 'New Jiggy obtained! You can assemble it back at home.', plural: 'one' } },
  { key: 'junkHeading', stock: '"Opened from bronze chests: Treasures"', other: 'Opened from bronze chests: Treasures' },
];

function spanOf(source, stock) {
  const start = source.indexOf(stock);
  if (start < 0 || source.lastIndexOf(stock) !== start) throw new Error(`Unexpected Diggy reward source: ${stock}`);
  return { start, end: start + stock.length };
}

export function diggyRewardBindings(source) {
  const entries = [];
  const preserved = [];
  const aliases = new Map();
  const scenes = [];
  for (const format of formats) {
    const span = spanOf(source, format.stock);
    const line = source.slice(0, span.start).split('\n').length;
    const primary = `diggy-reward:${format.key}:other`;
    preserved.push({ id: `${primary}:canonical`, path: diggySource, ...span, raw: format.stock,
      role: 'preserve-exactly', reason: 'canonical-diggy-reward-source', bindingId: primary });
    const add = (key, plural, text) => {
      const id = `diggy-reward:${key}:${plural}`;
      entries.push({ row: { id, path: diggySource, ...span, line, reason: 'diggy-reward-message', context: { key, plural } },
        binding: { mode: 'diggy-reward-message', pieces: [{ text }], placeholders: messageSlots(text) } });
    };
    for (const plural of format.plural ? plurals : ['other']) {
      add(format.key, plural, plural === 'one' ? format.one : format.other);
    }
    if (format.alternateKey) add(format.alternateKey, 'other', format.alternate);
    if (format.separateLiteral) {
      const { text, key = format.key, plural = 'other' } = format.separateLiteral;
      const offset = format.stock.indexOf(JSON.stringify(text));
      if (offset < 0) throw new Error(`Missing Diggy reward source literal: ${key}:${plural}`);
      const start = span.start + offset + 1;
      aliases.set(`${start}:${start + text.length}`, `diggy-reward:${key}:${plural}`);
    }
  }
  for (const [key, command, raw] of retireLines) {
    const stock = spanOf(source, '`' + command + raw + '`');
    const id = `diggy-retire:${key}`;
    const start = stock.start + 1 + command.length;
    const end = stock.end - 1;
    const line = source.slice(0, start).split('\n').length;
    const pieces = raw.split(/(<br>)/u).map(text => text === '<br>' ? { fixed: text } : { text });
    entries.push({ row: { id, path: diggySource, start, end, line, raw, reason: 'diggy-retire-scene', context: { key } },
      binding: { mode: 'diggy-retire-scene', pieces } });
    const commandStart = stock.start + 1;
    preserved.push({ id: `${id}:command`, path: diggySource, start: commandStart, end: start, raw: command,
      role: 'preserve-exactly', reason: 'diggy-retire-scene-command' });
    scenes.push({ start: commandStart, end, bindingId: id });
  }
  const junkStart = spanOf(source, 'var diggingJunkArray = [').end;
  const junkEnd = spanOf(source, 'var diggySnackLines = {').start;
  for (const size of junkSizes) {
    const prefix = size + ' treasure: ';
    const start = source.indexOf('t ' + prefix, junkStart) + 2;
    if (start < junkStart || start >= junkEnd) throw new Error('Missing Diggy treasure heading: ' + size);
    const end = start + prefix.length;
    const key = 'junk' + size;
    const text = prefix + '{item}';
    const line = source.slice(0, start).split('\n').length;
    entries.push({ row: { id: 'diggy-reward:' + key + ':other', path: diggySource, start, end, line,
      reason: 'diggy-reward-message', context: { key, plural: 'other' } },
    binding: { mode: 'diggy-reward-message', pieces: [{ text }], placeholders: messageSlots(text) } });
  }
  return { entries, preserved, aliases, scenes };
}

export function diggyRewardReplacement(row, binding, text) {
  const { key, plural } = row.context;
  if (text === binding.pieces[0].text) return;
  if (JSON.stringify(messageSlots(text)) !== JSON.stringify(binding.placeholders) ||
      /[{}]/u.test(text.replace(/\{\w+\}/g, ''))) throw new Error(`Changed Diggy reward placeholders: ${row.id}`);
  return [`${key}:${plural}`, text.trim()];
}

export function diggyRewardEdits(source, replacements, locale, showJunkNames = false) {
  const active = new Set(replacements.map(([id]) => id.split(':')[0]));
  const selected = formats.filter(({ key, alternateKey }) => active.has(key) || active.has(alternateKey));
  const junk = showJunkNames || junkSizes.some(size => active.has('junk' + size));
  const scene = junk || selected.some(({ command }) => command);
  const at = spanOf(source, 'var diggyState = null;').start;
  const dictionary = JSON.stringify(replacements).replaceAll('<', '\\u003c');
  const edits = [{ start: at, end: at, value: `const vnrDiggyRewards = new Map(${dictionary});
const vnrDiggyPlural = new Intl.PluralRules(${JSON.stringify(locale)});
const vnrDiggyNumber = new Intl.NumberFormat(${JSON.stringify(locale)}, {maximumFractionDigits: 20});
function vnrDiggyEscape(text) {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}
function vnrDiggyReward(key, count, values, fallback, render = text => text) {
  const category = count === null ? 'other' : vnrDiggyPlural.select(count);
  const pattern = vnrDiggyRewards.get(key + ':' + category) ?? vnrDiggyRewards.get(key + ':other');
  if (pattern === undefined) return fallback();
  const args = typeof values === 'function' ? values() : values;
  const text = pattern.replace(/\\{(\\w+)\\}/g, (_, slot) => {
    const value = args[slot];
    return typeof value === 'number' ? vnrDiggyNumber.format(value) : String(value);
  });
  return render(vnrDiggyEscape(text));
}
${scene ? `var vnrDiggySceneText;
function vnrDiggyMarkedScene(content, text) {
  const previous = vnrDiggySceneText;
  vnrDiggySceneText = text;
  try {
    return writeHTML(content);
  } finally {
    vnrDiggySceneText = previous;
  }
}
function vnrDiggyScene(command, text) {
  return vnrDiggyMarkedScene(command + ' __VND__', text);
}
` : ''}${active.has('wardrobeSingle') ? `function vnrDiggyWardrobeName(card) {
  if (typeof vnrInventoryText !== 'function') return card.name;
  if (card.outfit) return vnrInventoryText('outfit', card.name, 'name', card.name);
  const item = vnrInventoryText('item', card.index, 'name', card.name);
  return item !== card.name ? item : vnrInventoryText('clothing', card.index, 'name', card.name);
}
` : ''}
` }];
  for (const format of selected) {
    const { start, end } = spanOf(source, format.stock);
    const key = format.selector ? `(${format.selector} ? '${format.alternateKey}' : '${format.key}')` : JSON.stringify(format.key);
    const render = format.command ? `text => vnrDiggyScene(${JSON.stringify(format.command)}, text)` : format.html;
    edits.push({ start, end: start, value: `vnrDiggyReward(${key}, ${format.plural ?? 'null'}, ${format.values ?? '{}'}, () => (` },
      { start: end, end, value: `)${render ? `, ${render}` : ''})` });
  }
  if (junk) {
    const { start, end } = spanOf(source, 'writeHTML(junk.content)');
    edits.push({ start, end: start, value: 'vnrDiggyJunkScene(junk, () => ' }, { start: end, end, value: ')' });
    edits.push({ start: at, end: at, value: vnrDiggyJunkScene.toString() + '\n' });
  }
  return { edits, scene };
}

function vnrDiggyJunkScene(junk, fallback) {
  const heading = /^([ \t]*)t (Small|Medium|Huge) treasure:[ \t]+([^\r\n]+)$/m.exec(junk.content);
  if (!heading) return fallback();
  const [original, indent, size, title] = heading;
  const name = title.trim();
  const index = junk.index.replace('ruins-', '').replace('wilderness-', '');
  const item = typeof vnrInventoryText === 'function' ? vnrInventoryText('item', index, 'name', name) : name;
  const caption = vnrDiggyReward('junk' + size, null, { item },
    () => item === name ? undefined : vnrDiggyEscape(size + ' treasure: ' + item));
  if (caption === undefined) return fallback();
  const marked = junk.content.slice(0, heading.index) + indent + 't __VND__' + junk.content.slice(heading.index + original.length);
  return vnrDiggyMarkedScene(marked, caption);
}
