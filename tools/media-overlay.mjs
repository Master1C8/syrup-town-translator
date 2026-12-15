import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const registryFile = new URL('../docs/media-bindings.json', import.meta.url);
const inspect = fileURLToPath(new URL('./inspect-texture.py', import.meta.url));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const fingerprint = /^[0-9a-f]{64}$/;

export function loadMediaBindings(edition, inventory) {
  const bytes = readFileSync(registryFile);
  const registry = JSON.parse(bytes);
  if (edition !== registry.edition) return { bindings: new Map() };
  if (inventory.archiveSha256 !== registry.archiveSha256) throw new Error('Media bindings do not match the source archive');
  const assets = new Map(inventory.entries.map(entry => [entry.path, entry]));
  const bindings = new Map();
  for (const binding of registry.bindings) {
    if (assets.get(binding.path)?.family !== 'image' || bindings.has(binding.path) ||
        !fingerprint.test(binding.sourceSha256) || binding.format !== 'WEBP' ||
        binding.frames !== 1 || !fingerprint.test(binding.alphaSha256)) {
      throw new Error(`Invalid or duplicate media binding: ${binding.path}`);
    }
    bindings.set(binding.path, binding);
  }
  return { bindings, sha256: hash(bytes) };
}

export function buildMedia(packPath, images, bindings) {
  const packFolder = dirname(realpathSync(packPath));
  const seen = new Set();
  const output = new Map();
  for (const entry of images) {
    const binding = bindings.get(entry?.path);
    if (!binding || seen.has(entry.path) || typeof entry.file !== 'string' ||
        !entry.file || isAbsolute(entry.file) || !fingerprint.test(entry.sha256)) {
      throw new Error(`Invalid, unsupported or duplicate media target: ${entry?.path}`);
    }
    seen.add(entry.path);
    const file = realpathSync(resolve(packFolder, entry.file));
    const rel = relative(packFolder, file);
    if (!rel || isAbsolute(rel) || rel === '..' || rel.startsWith(`..${sep}`) || !statSync(file).isFile()) {
      throw new Error(`Replacement image must be a regular file inside the pack directory: ${entry.file}`);
    }
    const bytes = readFileSync(file);
    if (hash(bytes) !== entry.sha256) throw new Error(`Replacement image fingerprint differs: ${entry.path}`);
    const result = spawnSync('python3', ['-B', inspect, JSON.stringify(binding)], { input: bytes, encoding: 'utf8' });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`Invalid replacement for ${entry.path}: ${result.stderr?.trim()}`);
    if (entry.sha256 !== binding.sourceSha256) output.set(entry.path, { bytes, binding });
  }
  return output;
}
