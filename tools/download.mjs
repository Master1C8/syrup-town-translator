import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readdir, rename, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { File, verify } from 'megajs';

// The public desktop download in the developer's release post 2819594.
const source = 'https://mega.nz/file/zy5WiDTT#AUXKbzID5Kd9LNBWmnMH9LjyHLV1faTCOm_6NxfPjeM';
const expectedName = 'Syrup Town v14 WEBP.rar';
const expectedSize = 1171792475;
const [operation = 'download', ...args] = process.argv.slice(2);
const dir = resolve('inputs');
const destination = resolve(dir, expectedName);
const file = File.fromURL(source);
await file.loadAttributes();
if (file.name !== expectedName || file.size !== expectedSize) throw new Error('Official desktop download changed');
await mkdir(dir, {recursive: true});

async function transfer(part, offset, end, connections) {
  const options = {
    start: offset, ...(end === undefined ? {} : {end}),
    initialChunkSize: 1048576, maxChunkSize: 1048576, maxConnections: connections,
    forceHttps: true,
  };
  const data = file.download(options);
  let lastLog = Date.now();
  data.on('progress', ({bytesLoaded}) => {
    if (Date.now() - lastLog < 30000) return;
    console.log(`${offset + bytesLoaded} of ${end === undefined ? expectedSize : end + 1} bytes`);
    lastLog = Date.now();
  });
  await pipeline(data, createWriteStream(part, {flags: 'ax'}));
  if ((await stat(part)).size !== (end === undefined ? expectedSize : end + 1) - offset) {
    throw new Error('MEGA response size did not match the requested range');
  }
}

async function check(path) {
  if ((await stat(path)).size !== expectedSize) throw new Error('Desktop archive is incomplete');
  await pipeline(createReadStream(path), verify(file.key));
  const checksum = createHash('sha256');
  for await (const chunk of createReadStream(path)) checksum.update(chunk);
  return checksum.digest('hex');
}

async function fetchRange(start, end, connections) {
  const part = resolve(dir, `v14-range-${start}-${end}`);
  const began = Date.now();
  await transfer(part + '.part', start, end, connections);
  await rename(part + '.part', part);
  console.log(`Saved bytes ${start}–${end} in ${(Date.now() - began) / 1000} seconds`);
}

async function completedTail() {
  const names = await readdir(dir);
  const ranges = [];
  for (const name of names) {
    const match = /^v14-range-(\d+)-(\d+)$/.exec(name);
    if (!match) continue;
    const [start, end] = [Number(match[1]), Number(match[2])];
    const path = resolve(dir, name);
    if ((await stat(path)).size !== end - start + 1) throw new Error(`Corrupt range ${name}`);
    ranges.push({start, end, path});
  }
  ranges.sort((a, b) => a.start - b.start);
  const tail = [];
  let boundary = expectedSize;
  while (ranges.length && ranges.at(-1).end + 1 === boundary) {
    const range = ranges.pop();
    tail.unshift(range);
    boundary = range.start;
  }
  if (ranges.length) throw new Error('Completed ranges are not a single consecutive suffix');
  return tail;
}

if (operation === 'download') {
  await transfer(destination + '.part', 0, undefined, 4);
  const checksum = await check(destination + '.part');
  await rename(destination + '.part', destination);
  console.log(`Verified ${expectedName}: ${checksum}`);
} else if (operation === 'verify') {
  console.log(await check(resolve(args[0] ?? destination)));
} else if (operation === 'range') {
  const [start, end, connections] = args.map(Number);
  if (![start, end, connections].every(Number.isSafeInteger)
      || start < 0 || end <= start || end >= expectedSize || connections < 2 || connections > 16) {
    throw new Error('Invalid range or connection count');
  }
  await fetchRange(start, end, connections);
} else if (operation === 'fill') {
  // Work from the verified-length suffix toward the independent append-only
  // prefix transfer. The final MAC authenticates all of the downloaded ranges.
  const chunkSize = 16 * 1024 * 1024;
  let boundary = (await completedTail())[0]?.start ?? expectedSize;
  while (boundary > (await stat(destination + '.part')).size) {
    const prefixLength = (await stat(destination + '.part')).size;
    const ranges = [];
    for (let i = 0; i < 3 && boundary > prefixLength + chunkSize; i++) {
      const start = Math.max(prefixLength, Math.floor((boundary - chunkSize) / 16) * 16);
      ranges.push([start, boundary - 1]);
      boundary = start;
    }
    if (!ranges.length) break;
    const results = await Promise.allSettled(ranges.map(([start, end]) => fetchRange(start, end, 4)));
    const errors = results.filter(result => result.status === 'rejected').map(result => result.reason);
    if (errors.length) throw new AggregateError(errors, 'A suffix range failed. Keep completed ranges.');
  }
  console.log(`Next required prefix boundary: ${boundary} bytes`);
} else if (operation === 'assemble') {
  const assembled = destination + '.assembled';
  const tail = await completedTail();
  if (!tail.length || (await stat(destination + '.part')).size < tail[0].start) {
    throw new Error('Prefix and suffix do not yet meet');
  }
  async function* pieces() {
    yield* createReadStream(destination + '.part', {start: 0, end: tail[0].start - 1});
    for (const {path} of tail) yield* createReadStream(path);
  }
  await pipeline(pieces(), createWriteStream(assembled, {flags: 'wx'}));
  console.log(`Verified assembled archive: ${await check(assembled)}`);
} else {
  throw new Error('Choose download, verify, range, fill or assemble');
}
