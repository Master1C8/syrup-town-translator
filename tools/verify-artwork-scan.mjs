import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const [manifestPath, output, ...shards] = process.argv.slice(2);
if (!manifestPath || !output || !shards.length) {
  throw new Error('Usage: node tools/verify-artwork-scan.mjs <raster-manifest.json> <summary.json> <shard.jsonl>...');
}
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const manifestBytes = readFileSync(manifestPath);
const manifestSha256 = hash(manifestBytes);
const manifest = JSON.parse(manifestBytes);
const entries = new Map();
for (const entry of manifest.entries) {
  if (entries.has(entry.path)) throw new Error(`Duplicate raster path: ${entry.path}`);
  entries.set(entry.path, entry);
}
const representatives = new Map();
for (const entry of entries.values()) {
  const source = entries.get(entry.reviewRepresentative);
  if (source?.sha256 !== entry.sha256 || source.reviewRepresentative !== source.path) {
    throw new Error(`Invalid raster representative: ${entry.path}`);
  }
  const paths = representatives.get(source.path) ?? [];
  paths.push(entry.path);
  representatives.set(source.path, paths);
}
const expected = [...representatives.keys()];
const seen = new Set();
const receipts = [];
const results = new Map();
let scanner;
for (const path of shards) {
  const bytes = readFileSync(path);
  const [start, ...rows] = bytes.toString('utf8').trimEnd().split('\n').map(line => JSON.parse(line));
  const end = rows.pop();
  const { kind, prefix, rasterManifestSha256, archiveSha256, selectedPaths,
    uniqueBytes, shardIndex, shardCount, ...settings } = start;
  if (kind !== 'scan' || prefix !== '' || rasterManifestSha256 !== manifestSha256 || archiveSha256 !== manifest.archiveSha256 ||
      selectedPaths !== entries.size || shardCount !== shards.length || !Number.isInteger(shardIndex) ||
      shardIndex < 0 || shardIndex >= shardCount || seen.has(shardIndex) ||
      end?.kind !== 'end' || rows.length !== uniqueBytes || end.uniqueBytes !== uniqueBytes ||
      scanner && JSON.stringify(scanner) !== JSON.stringify(settings)) {
    throw new Error(`Stale, partial or inconsistent scan shard: ${path}`);
  }
  scanner = settings;
  seen.add(shardIndex);
  receipts.push({ shardIndex, sha256: hash(bytes) });
  const partition = expected.filter((_, index) => index % shardCount === shardIndex);
  if (partition.length !== rows.length) throw new Error(`Incomplete shard: ${path}`);
  for (const [index, row] of rows.entries()) {
    const source = entries.get(partition[index]);
    if (row.kind !== 'raster' || row.path !== source.path || row.reviewRepresentative !== source.path ||
        row.sha256 !== source.sha256 || results.has(row.path)) throw new Error(`Unexpected raster scan row: ${row.path}`);
    if (row.state === 'candidates' || row.state === 'no-candidates') {
      if (!Array.isArray(row.candidates) || (row.state === 'candidates') !== (row.candidates.length > 0) ||
          row.candidates.some(candidate => typeof candidate.text !== 'string' || candidate.bounds?.length !== 4 ||
            candidate.bounds.some(coordinate => !Number.isFinite(coordinate)) ||
            !Number.isFinite(candidate.confidence) || candidate.confidence < 0 || candidate.confidence > 1)) {
        throw new Error(`Invalid OCR candidates: ${row.path}`);
      }
    } else if (!['manifest-decode-error', 'imageio-decode-error', 'multi-frame-review', 'recognition-error'].includes(row.state)) {
      throw new Error(`Unexpected scan state: ${row.path}`);
    }
    results.set(row.path, row);
  }
}
if (results.size !== expected.length) throw new Error('The scan does not cover the full raster inventory');
const counts = { paths: entries.size, uniqueBytes: results.size, states: {} };
const candidates = [];
for (const [path, paths] of representatives) {
  const result = results.get(path);
  counts.states[result.state] ??= { uniqueBytes: 0, paths: 0 };
  counts.states[result.state].uniqueBytes++;
  counts.states[result.state].paths += paths.length;
  if (result.state !== 'no-candidates') {
    const { kind, reviewRepresentative, ...data } = result;
    candidates.push({ ...data, correspondingPaths: paths });
  }
}
writeFileSync(output, JSON.stringify({
  archiveSha256: manifest.archiveSha256, rasterManifestSha256: manifestSha256,
  scanner, receipts: receipts.sort((a, b) => a.shardIndex - b.shardIndex), counts, candidates,
}, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify(counts));
