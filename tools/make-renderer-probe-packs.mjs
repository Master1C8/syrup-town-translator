import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [catalogPath, output] = process.argv.slice(2);
if (process.argv.length !== 4) throw new Error('Usage: node tools/make-renderer-probe-packs.mjs <catalog.json> <new-directory>');
const catalog = JSON.parse(readFileSync(catalogPath, 'utf8'));
const samples = JSON.parse(readFileSync(new URL('../docs/renderer-probe-samples.json', import.meta.url), 'utf8'));
const simple = row => row.pieces.length === 1 && row.pieces[0].text?.trim();
const targets = [
  catalog.entries.find(row => row.context.generatedHtml && row.pieces[0].text.trim() === 'New Run'),
  catalog.entries.find(row => row.reason === 'scene-narration' && simple(row)),
  catalog.entries.find(row => row.reason === 'honeycomb-authored-card-message' && row.context.field === 'text' && simple(row)),
  catalog.entries.find(row => row.reason === 'honeycomb-card-display-name' && row.context.card === 'infernalPawnGnash' && simple(row)),
  catalog.entries.find(row => row.reason === 'duelist-card-display-name'),
  catalog.entries.find(row => row.reason === 'duelist-card-rule-display' && row.context.field === 'body' && simple(row)),
];
if (catalog.schemaVersion !== 1 || !['desktop-v14', 'web-v14'].includes(catalog.source?.edition) ||
    targets.some(row => !row || !simple(row)) || new Set(targets.map(row => row.id)).size !== targets.length) {
  throw new Error('Catalog does not contain the v14 renderer probe targets');
}
mkdirSync(output);
for (const [locale, sample] of Object.entries(samples)) {
  const entries = targets.map(row => ({ id: row.id, text: [sample + ' · Abc 123 / 45'] }));
  const pack = { schemaVersion: catalog.schemaVersion, source: catalog.source, locale, entries };
  writeFileSync(join(output, `${locale}.json`), JSON.stringify(pack), { flag: 'wx' });
}
