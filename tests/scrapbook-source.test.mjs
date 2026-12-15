import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scrapbookProtectedRows, scrapbookRecords } from '../tools/scrapbook-source.mjs';

test('scrapbook protects each exact image key and generation prompt span', () => {
  const source = String.raw`const imageList = [{"img":"sample/art","txt":"<lyco:fox:1>\nseed: 2"}];`;
  const records = scrapbookRecords(source);
  assert.equal(records.get('sample/art').txt.value, '<lyco:fox:1>\nseed: 2');
  const rows = scrapbookProtectedRows(source, records);
  assert.deepEqual(rows.map(row => [row.id, row.raw]), [
    ['scrapbook-image-key:sample/art', '"sample/art"'],
    ['scrapbook-generation-prompt:sample/art', String.raw`"<lyco:fox:1>\nseed: 2"`],
  ]);
  for (const row of rows) assert.equal(source.slice(row.start, row.end), row.raw);
  assert.throws(() => scrapbookRecords('const imageList = [{img:"a", txt:"first"}, {img:"a", txt:"last"}]'),
    /duplicate scrapbook image: a/);
});
