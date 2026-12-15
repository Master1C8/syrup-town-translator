import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { scrapbookRecords, scrapbookSource } from './scrapbook-source.mjs';

const [manifestPath, sourceRoot, sidecarRoot, output] = process.argv.slice(2);
if (process.argv.length !== 6) {
  throw new Error('Usage: node tools/audit-media-sidecars.mjs <archive-inventory.json> <source-root> <sidecar-root> <output.json>');
}
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const manifestBytes = readFileSync(manifestPath);
const manifest = JSON.parse(manifestBytes);
const files = manifest.files.filter(file => file.family === 'media-sidecar');
const expected = new Set(files.map(file => file.path));
const found = readdirSync(sidecarRoot, { recursive: true, withFileTypes: true }).filter(item => !item.isDirectory());
if (expected.size !== files.length || found.length !== expected.size ||
    found.some(item => !item.isFile() || !expected.has(relative(sidecarRoot, join(item.parentPath, item.name))))) {
  throw new Error('Extracted sidecar paths differ from the archive inventory');
}

const source = readFileSync(join(sourceRoot, scrapbookSource));
if (hash(source) !== manifest.files.find(file => file.path === scrapbookSource)?.sha256) {
  throw new Error('Scrapbook index differs from the archive inventory');
}
const scrapbook = scrapbookRecords(source.toString('utf8'));
const counts = {};
const entries = files.map(({ path, bytes }) => {
  const content = readFileSync(join(sidecarRoot, path));
  if (content.length !== bytes) throw new Error(`Sidecar size differs: ${path}`);
  const sha256 = hash(content);
  let relation = 'other-sidecar';
  if (/^images-webp\/.*\.txt$/.test(path)) {
    const key = path.slice('images-webp/'.length, -'.txt'.length);
    const record = scrapbook.get(key);
    const text = content.toString('utf8');
    if (!Buffer.from(text).equals(content)) throw new Error(`Invalid UTF-8 sidecar: ${path}`);
    relation = !record ? 'unindexed' : text === record.txt.value ? 'exact' :
      text.trim() === record.txt.value ? 'trimmed' : 'differs';
  }
  counts[relation] = (counts[relation] ?? 0) + 1;
  return { path, sha256, relation };
});
const report = {
  archiveSha256: manifest.archiveSha256, manifestSha256: hash(manifestBytes),
  scrapbookSha256: hash(source), scrapbookRecords: scrapbook.size, counts, entries,
};
writeFileSync(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify(counts));
