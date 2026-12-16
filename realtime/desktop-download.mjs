import { createReadStream, createWriteStream } from 'node:fs';
import { stat, unlink } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises';
import { File, verify } from 'megajs';

const operation = process.argv[2];
const payload = [];
for await (const chunk of process.stdin) payload.push(chunk);
const input = JSON.parse(Buffer.concat(payload).toString('utf8'));
const publicLink = /^https:\/\/mega\.nz\/file\/[\w-]{8}#[\w-]{43}$/;

async function fileAt(url) {
  if (!publicLink.test(url)) throw new Error('Invalid public archive link.');
  const file = File.fromURL(url);
  await file.loadAttributes();
  return file;
}

async function verifyArchive(file, path) {
  if ((await stat(path)).size !== file.size) throw new Error('The game download is incomplete.');
  const archive = createReadStream(path);
  archive.on('data', () => timeout.refresh());
  await pipeline(archive, verify(file.key));
}

const timeout = setTimeout(() => {
  console.error('The game download service stopped responding. Try again to resume.');
  process.exit(1);
}, operation === 'catalog' ? 12000 : 60000);
try {
  if (operation === 'catalog') {
    const details = await Promise.allSettled(input.map(async url => {
      const file = await fileAt(url);
      return { url, name: file.name, size: file.size };
    }));
    console.log(JSON.stringify(details.flatMap(item => item.status === 'fulfilled' ? [item.value] : [])));
  } else if (operation === 'download') {
    const {url, size, path} = input;
    const file = await fileAt(url);
    if (file.size !== size) throw new Error('The published desktop archive changed while checking for updates.');
    let start = await stat(path).then(info => info.size, error => {
      if (error.code === 'ENOENT') return 0;
      throw error;
    });
    if (start > size) {
      await unlink(path);
      start = 0;
    }
    if (start < size) {
      const bytes = file.download({
        start, forceHttps: true, maxConnections: 6,
        initialChunkSize: 1024 * 1024, maxChunkSize: 1024 * 1024,
      });
      bytes.on('progress', () => timeout.refresh());
      await pipeline(bytes, createWriteStream(path, {flags: start ? 'a' : 'w'}));
    }
    try {
      await verifyArchive(file, path);
    } catch (error) {
      // A shorter transfer can resume. A complete file with a bad MAC must be redownloaded.
      if ((await stat(path)).size >= size) await unlink(path);
      throw error;
    }
    console.log('null');
  } else {
    throw new Error('Unknown desktop download operation.');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  clearTimeout(timeout);
}
