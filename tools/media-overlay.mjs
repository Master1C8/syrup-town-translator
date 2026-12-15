import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, mkdtempSync, openSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const registryFile = new URL('../docs/media-bindings.json', import.meta.url);
const inspect = fileURLToPath(new URL('./inspect-texture.py', import.meta.url));
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const fingerprint = /^[0-9a-f]{64}$/;
const imageExtensions = new Map([['WEBP', /\.webp$/iu], ['JPEG', /\.jpe?g$/iu]]);

function validBounds(bounds, binding) {
  if (!Array.isArray(bounds) || bounds.length !== 4 || !bounds.every(Number.isSafeInteger)) return false;
  const [x, y, width, height] = bounds;
  return x >= 0 && y >= 0 && width > 0 && height > 0 && x <= binding.width - width && y <= binding.height - height;
}

function validRegions(binding) {
  const { editableRegions, outsideEditableSha256 } = binding;
  if (editableRegions !== undefined || outsideEditableSha256 !== undefined) {
    if (!Array.isArray(editableRegions) || !editableRegions.length ||
        !editableRegions.every(bounds => validBounds(bounds, binding)) ||
        !fingerprint.test(outsideEditableSha256)) return false;
  }
  const regions = binding.protectedRegions === undefined ? [] : binding.protectedRegions;
  return Array.isArray(regions) && regions.every(region => {
    const { bounds, label, pixelSha256 } = region ?? {};
    return validBounds(bounds, binding) && typeof label === 'string' && !!label.trim() && fingerprint.test(pixelSha256);
  });
}

export function loadMediaBindings(edition, inventory) {
  const bytes = readFileSync(registryFile);
  const registry = JSON.parse(bytes);
  if (edition !== registry.edition) return { bindings: new Map(), preserved: new Map() };
  if (inventory.archiveSha256 !== registry.archiveSha256) throw new Error('Media bindings do not match the source archive');
  const assets = new Map(inventory.entries.map(entry => [entry.path, entry]));
  const bindings = new Map();
  for (const binding of registry.bindings) {
    const alphaIsValid = binding.mode === 'RGBA' ? fingerprint.test(binding.alphaSha256) :
      binding.mode === 'RGB' && binding.alphaSha256 === null;
    const extensionMatches = imageExtensions.get(binding.format)?.test(binding.path);
    if (assets.get(binding.path)?.family !== 'image' || bindings.has(binding.path) || !alphaIsValid ||
        !fingerprint.test(binding.sourceSha256) || !extensionMatches ||
        binding.format === 'JPEG' && binding.mode !== 'RGB' ||
        binding.frames !== 1 || [binding.width, binding.height].some(size => !Number.isSafeInteger(size) || size < 1) || !validRegions(binding) ||
        [binding.exifSha256, binding.iccSha256].some(value => value !== null && !fingerprint.test(value))) {
      throw new Error(`Invalid or duplicate media binding: ${binding.path}`);
    }
    bindings.set(binding.path, binding);
  }
  const preserved = new Map();
  for (const entry of registry.preserved) {
    if (assets.get(entry.path)?.family !== 'image' || bindings.has(entry.path) || preserved.has(entry.path) ||
        !fingerprint.test(entry.sourceSha256) ||
        !['interface-symbol', 'legacy-brand-mark', 'interface-art', 'unlettered-illustration',
          'instruction-reference', 'unused-release-artwork', 'unused-artwork'].includes(entry.reason)) {
      throw new Error(`Invalid or duplicate preserved media path: ${entry.path}`);
    }
    preserved.set(entry.path, entry);
  }
  return { bindings, preserved, sha256: hash(bytes) };
}

function inspectTexture(bytes, binding) {
  // A regular file gives the validator EOF even for large inputs. Use the same
  // fingerprinted bytes that will enter the overlay if validation succeeds.
  const directory = mkdtempSync(join(tmpdir(), 'syrup-texture-'));
  let input;
  try {
    const path = join(directory, 'texture');
    writeFileSync(path, bytes);
    input = openSync(path, 'r');
    return spawnSync('python3', ['-B', inspect, JSON.stringify(binding)], {
      stdio: [input, 'ignore', 'pipe'], encoding: 'utf8',
    });
  } finally {
    try {
      if (input !== undefined) closeSync(input);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  }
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
    const result = inspectTexture(bytes, binding);
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`Invalid replacement for ${entry.path}: ${result.stderr?.trim()}`);
    if (entry.sha256 !== binding.sourceSha256) output.set(entry.path, { bytes, binding });
  }
  return output;
}
