import { parseScript } from './source-syntax.mjs';

export const scrapbookSource = 'scripts/misc/image-list.js';
const scrapbookMenu = 'scripts/menus/logbook.js';
const magazineView = 'scripts/items/collection/cr-drop.js';

export function scrapbookRecords(source) {
  const declaration = parseScript(source).body[0]?.declarations?.[0];
  const array = declaration?.init;
  if (declaration?.id.name !== 'imageList' || array?.type !== 'ArrayExpression') {
    throw new Error('Expected a static scrapbook image index');
  }
  const records = new Map();
  for (const element of array.elements) {
    if (element?.type !== 'ObjectExpression' || element.properties.length !== 2) {
      throw new Error('Unexpected scrapbook image record');
    }
    const fields = {};
    for (const property of element.properties) {
      const key = property.key?.value ?? property.key?.name;
      if (property.type !== 'Property' || property.computed || property.kind !== 'init' ||
          (key !== 'img' && key !== 'txt') || fields[key] ||
          property.value.type !== 'Literal' || typeof property.value.value !== 'string') {
        throw new Error('Unexpected scrapbook image field');
      }
      fields[key] = property.value;
    }
    const key = fields.img.value;
    if (!key || !fields.txt.value || records.has(key)) throw new Error(`Invalid or duplicate scrapbook image: ${key}`);
    records.set(key, fields);
  }
  return records;
}

export function scrapbookMenuBindings(readSource) {
  const messages = [
    ['unknown-image', 'Couldn\'t tell which image this is!', '", "bad");', 'scrapbookMessage(containerId, "'],
    ['already-saved', 'Already saved.', '", "bad");', 'scrapbookMessage(containerId, "'],
    ['missing-info', 'No txt info present!', '", "bad");', 'scrapbookMessage(containerId, "'],
    ['modded-saved', 'Modded image, saved but without txt info!', '", "good");', 'scrapbookMessage(containerId, "'],
    ['saved', 'Saved to the scrapbook!', '", "good");', 'scrapbookMessage(containerId, "'],
    ['missing-notes', 'No notes were recorded for this image. Modded art does not carry them.', '";', 'infoText = "'],
    ['back', '&lt; Back to the scrapbook', '</p>', 'onclick="printScrapbookGrid()">', '< Back to the scrapbook'],
    ['delete', 'Delete from scrapbook', '</p>', "scrapbookDelete('`+key+`')\">", 'Delete from scrapbook'],
    ['selection', 'Scrapbook', '</span>', 'class = "selectionMenuText">', 'Scrapbook'],
  ];
  function bind(path, key, raw, before, after, binding) {
    const source = readSource(path);
    const anchor = before + raw + after;
    const position = source.indexOf(anchor);
    if (position < 0 || position !== source.lastIndexOf(anchor)) throw new Error(`Missing or ambiguous scrapbook message: ${key}`);
    const start = position + before.length;
    const end = start + raw.length;
    return {
      row: { id: `scrapbook-ui:${key}`, path, start, end, raw,
        line: source.slice(0, start).split('\n').length, reason: 'scrapbook-ui-text', context: {} },
      binding,
    };
  }
  return [
    ...messages.map(([key, raw, after, before, html]) => bind(scrapbookMenu, key, raw, before, after, {
      mode: html ? 'html-text' : 'js-literal', ...(html && { quote: '`' }),
      pieces: [{ text: html ?? raw }],
    })),
    bind(magazineView, 'save-magazine-page', 'aria-label="Save to scrapbook"', ' + \'" ', '>&hearts;</button>', {
      mode: 'html-attribute', name: 'aria-label', quote: "'", pieces: [{ text: 'Save to scrapbook' }],
    }),
  ];
}

export function scrapbookProtectedRows(source, records) {
  const rows = [];
  for (const [key, { img, txt }] of records) {
    for (const [node, reason] of [[img, 'scrapbook-image-key'], [txt, 'scrapbook-generation-prompt']]) {
      rows.push({
        id: `${reason}:${key}`, path: scrapbookSource,
        start: node.start, end: node.end, raw: source.slice(node.start, node.end),
        role: 'preserve-exactly', reason,
      });
    }
  }
  return rows;
}
