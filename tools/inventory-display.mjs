import { createHash } from 'node:crypto';
import { parseScript } from './source-syntax.mjs';
import { staticText } from './honeycomb-authored.mjs';

const inventory = 'scripts/items/inventory.js';
const collectables = 'scripts/items/collectables.js';
const digging = 'scripts/gameplay/diggy.js';
const museum = 'scripts/characters/foxf.js';
export const inventorySources = new Map([
  [inventory, ['initialItemsArray', 'initialClothesArray', 'initialVariantsArray', 'playerOutfitsArray', 'shopCategories']],
  [collectables, ['initialCollectablesArray']],
  [digging, ['diggingJunkArray']],
  [museum, ['terrariumArray']],
]);
const tables = new Map([
  ['initialItemsArray', 'item'], ['initialCollectablesArray', 'item'],
  ['initialClothesArray', 'clothing'], ['initialVariantsArray', 'clothing'],
  ['playerOutfitsArray', 'outfit'], ['shopCategories', 'shop'], ['terrariumArray', 'museum'],
  ['diggingJunkArray', 'item'],
]);
const fixedTokens = /(<br\s*\/?\s*>|<\/?[bi]>|\bSET\b|\b[a-z][\w]*[FL]\b|\{\w+\}|\r?\n)/g;
const safeTag = /^<(?:br\s*\/?\s*|\/?[bi])>$/i;
const escapeHtml = text => text.replace(/[&<>"'?!]/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '?': '&#63;', '!': '&#33;',
})[char]);

const keyOf = p => p.type === 'Property' && !p.computed && p.kind === 'init' ? p.key.name ?? p.key.value : undefined;
const get = (entry, key) => entry?.type === 'ObjectExpression' ? entry.properties.findLast(p => keyOf(p) === key)?.value : undefined;

export function inventoryBindings(path, source, fields, categorySpans = new Set()) {
  const declarations = parseScript(source).body.flatMap(statement => statement.declarations ?? []);
  const result = new Map();
  function add(message, scope, id, field, table, line) {
    if (!message?.value.trim() || message.value.replace(fixedTokens, '').includes('<')) return;
    const key = JSON.stringify([scope, id, field, message.value]);
    if (result.has(key)) {
      result.get(key).binding.staticSpans.push(...message.spans);
      return;
    }
    const pieces = message.value.split(fixedTokens).map((part, index) =>
      index % 2 || !part.trim() ? { fixed: part } : { text: part });
    if (!pieces.some(piece => piece.text)) return;
    result.set(key, {
      row: {
        id: `inventory-display:${createHash('sha256').update(key).digest('hex').slice(0, 24)}`,
        path, start: message.spans[0].start, end: message.spans.at(-1).end, line,
        reason: 'inventory-display-message', context: { scope, id, field, table },
      },
      binding: { mode: 'inventory-display', key, original: message.value, pieces, staticSpans: message.spans },
    });
  }
  for (const table of fields) {
    const declaration = declarations.filter(node => node.id.name === table);
    if (declaration.length !== 1 || declaration[0].init?.type !== 'ArrayExpression') {
      throw new Error(`Unexpected inventory table: ${path} ${table}`);
    }
    const scope = tables.get(table);
    for (const entry of declaration[0].init.elements) {
      const category = staticText(get(entry, 'category'));
      if (category && ['item', 'clothing', 'shop'].includes(scope) && table !== 'diggingJunkArray') {
        for (const { start, end } of category.spans) categorySpans.add(`${start}:${end}`);
      }
      const name = get(entry, 'name');
      const index = get(entry, 'index');
      const id = scope === 'outfit' ? staticText(name)?.value :
        staticText(scope === 'shop' ? get(entry, 'category') : index)?.value;
      if (typeof id !== 'string' || id === '' && scope !== 'shop') continue;
      if (table === 'diggingJunkArray') {
        const contentNode = get(entry, 'content');
        const content = staticText(contentNode);
        if (!get(entry, 'desc') || content?.spans.length !== 1) continue;
        const value = content.value.split('treasure: ')[1]?.split('player')[0].trim();
        const span = content.spans[0];
        const raw = source.slice(span.start, span.end);
        const offset = raw.indexOf('treasure: ') + 'treasure: '.length;
        if (value && offset >= 'treasure: '.length && raw.startsWith(value, offset)) {
          const start = span.start + offset;
          add({ value, spans: [{ start, end: start + value.length }] }, scope,
            id.replace('ruins-', '').replace('wilderness-', ''), 'name', table,
            contentNode.loc.start.line + raw.slice(0, offset).split('\n').length - 1);
        }
        continue;
      }
      // A base garment uses its save index as a display label when it has no explicit name.
      const label = name ?? (table === 'initialClothesArray' ? index : undefined);
      if (label) add(staticText(label), scope, id, 'name', table, label.loc.start.line);
      const desc = get(entry, 'desc');
      if (desc && table !== 'initialVariantsArray') add(staticText(desc), scope, id, 'desc', table, desc.loc.start.line);
    }
  }
  return [...result.values()];
}

export function inventoryReplacement(row, binding, translated) {
  if (translated.some(part => /<|\bSET\b|\b[a-z][\w]*[FL]\b|\{\w+\}/u.test(part))) {
    throw new Error(`Changed inventory markup or control tokens: ${row.id}`);
  }
  let index = 0;
  const pieces = binding.pieces.map(piece => piece.fixed ?? translated[index++]);
  const plain = pieces.join('');
  if (plain === binding.original) return;
  const html = pieces.map((part, i) => binding.pieces[i].fixed !== undefined && safeTag.test(part) ? part : escapeHtml(part)).join('');
  return [binding.key, { plain, html }];
}

export function inventoryDisplay(labels, scope, index, field, original, html = false) {
  const value = labels.get(JSON.stringify([scope, index, field, original]));
  return value === undefined ? original : html ? value.html : value.plain;
}

export function inventoryRendererEdits(readSource, translations) {
  const output = new Map();
  function wrap(path, anchor, expression, prefix, expected = 1, suffix = ')') {
    const input = readSource(path);
    const edits = output.get(path) ?? [];
    const offset = anchor.indexOf(expression);
    if (offset < 0 || offset !== anchor.lastIndexOf(expression)) throw new Error(`Ambiguous inventory expression: ${anchor}`);
    let previous = -1;
    for (let count = 0; count < expected; count++) {
      const at = input.indexOf(anchor, previous + 1);
      if (at < 0) throw new Error(`Missing inventory renderer in ${path}: ${anchor}`);
      const start = at + offset;
      const end = start + expression.length;
      edits.push({ start, end: start, value: prefix });
      if (suffix) edits.push({ start: end, end, value: suffix });
      previous = at;
    }
    if (input.indexOf(anchor, previous + 1) >= 0) throw new Error(`Repeated inventory renderer in ${path}: ${anchor}`);
    output.set(path, edits);
  }
  function display(path, anchor, original, scope, index, field = 'name', html = true, expected = 1) {
    wrap(path, anchor, original, `vnrInventoryText("${scope}", ${index}, "${field}", `, expected,
      html ? ', true)' : ')');
  }
  const original = 'const initialShopArray = [';
  const dictionary = JSON.stringify(translations).replaceAll('<', '\\u003c');
  wrap(inventory, original, original,
    `const vnrInventoryLabels = new Map(${dictionary});\n${inventoryDisplay.toString()}\n` +
    'function vnrInventoryText(scope, index, field, original, html) {\n' +
    '  return inventoryDisplay(vnrInventoryLabels, scope, index, field, original, html);\n}\n\n', 1, '');
  display(inventory, '<p class = "itemName">`+displayedItemsList[i].name+', 'displayedItemsList[i].name',
    'item', 'displayedItemsList[i].index');
  display(inventory, '<p class = "shopName">`+uniqueItemsListed[i].name+', 'uniqueItemsListed[i].name',
    'item', 'uniqueItemsListed[i].index');
  display(inventory, '<p class = "shopName">`+globalShopArray[i].name+', 'globalShopArray[i].name',
    'item', 'globalShopArray[i].index');
  display(inventory, '<p class = "shopDesc">`+globalShopArray[i].desc+', 'globalShopArray[i].desc',
    'item', 'globalShopArray[i].index', 'desc');
  display(inventory, '<p class = "shopCategoryName">`+categoriesToList[i].name+', 'categoriesToList[i].name',
    'shop', 'categoriesToList[i].category');
  display(inventory, 'return garment.name;', 'garment.name', 'clothing', 'garment.index');
  display(inventory, 'return garment.index;', 'garment.index', 'clothing', 'garment.index');
  const search = 'var searchable = String(garment.index);';
  wrap(inventory, search, search, '', 1,
    '\n\tvar originalLabel = garment.name || garment.index;' +
    '\n\tvar localizedLabel = vnrInventoryText("clothing", garment.index, "name", originalLabel);' +
    '\n\tif (localizedLabel !== originalLabel) searchable += " " + localizedLabel;');
  display(inventory, 'Editing "+data.player.clothes[clothesCounter].index+', 'data.player.clothes[clothesCounter].index',
    'clothing', 'data.player.clothes[clothesCounter].index');
  display(inventory, '>`+playerOutfitsArray[outfitIndex].name+`</span>', 'playerOutfitsArray[outfitIndex].name',
    'outfit', 'playerOutfitsArray[outfitIndex].name');
  display(inventory, '">`+itemToAdd.name+`</p>', 'itemToAdd.name', 'item', 'itemToAdd.index', 'name', true, 2);
  display(inventory, '" - "+itemToAdd.name+", you can assemble', 'itemToAdd.name', 'item', 'itemToAdd.index');
  display(inventory, 'writeSpecial(itemToAdd.name+" obtained!")', 'itemToAdd.name', 'item', 'itemToAdd.index');
  display(collectables, '">`+card.name+`</p>', 'card.name', 'item', 'card.index', 'name', true, 2);
  display(museum, ';">`+globalItemsArray[i].name+`</p>', 'globalItemsArray[i].name', 'item', 'globalItemsArray[i].index');
  display(museum, '<p style="color:#FFF;">`+itemDetails.desc+`</p>', 'itemDetails.desc', 'museum', 'itemDetails.index', 'desc');
  // These templates contain protected interpolations. Supply the aliases on temporary display records.
  const snackGrid = 'panel.innerHTML = `<div class="diggySnackGrid">';
  wrap(digging, snackGrid, snackGrid,
    'snacks = snacks.map(entry => {\n' +
    '\t\tvar original = diggyItemName(entry.item);\n' +
    '\t\tvar name = vnrInventoryText("item", entry.item.index, "name", original, true);\n' +
    '\t\treturn name === original ? entry : { ...entry, item: { ...entry.item, name } };\n' +
    '\t});\n\t', 1, '');
  const row = 'cards.forEach(card => {';
  const jiggy = 'function diggyJiggyCard(card) {';
  const showItem = '\n\t\t\tcard = { ...card, name: vnrInventoryText("item", card.index, "name", card.name, true) };';
  wrap(digging, row, row, '', 1, showItem);
  wrap(digging, jiggy, jiggy, '', 1,
    '\n\tcard = { ...card, name: vnrInventoryText("item", card.index, "name", card.name, true) };');
  const cards = 'scripts/items/collection/cr-cards.js';
  display(cards, 'C.esc(c.name)', 'c.name', 'item', 'c.index', 'name', false);
  const jiggies = 'scripts/items/collection/cr-jiggies.js';
  display(jiggies, 'C.esc(j.name)', 'j.name', 'item', 'j.index', 'name', false, 3);
  display(jiggies, 'b.title = j.name;', 'j.name', 'item', 'j.index', 'name', false);
  display(jiggies, 'String(j.desc || "").replace("SET", j.set)', 'j.desc || ""', 'item', 'j.index', 'desc', false);
  const gallery = 'scripts/menus/gallery.js';
  display(gallery, 'getItemName(artifactArray[artifactCounter])', 'getItemName(artifactArray[artifactCounter])',
    'item', 'artifactArray[artifactCounter]', 'name', true, 2);
  const scene = 'scripts/gameplay/scenewriting.js';
  display(scene, 'getItemName(artifactArray[artifactIndex])', 'getItemName(artifactArray[artifactIndex])',
    'item', 'artifactArray[artifactIndex]');
  return output;
}
