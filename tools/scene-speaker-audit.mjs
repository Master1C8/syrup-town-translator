import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// These aliases refer to the v14 town interpreter and the mounted Duelist calendar.
// Group entries identify the voices. Portrait order remains in the original scene.
const actorGroups = [
  ['yu', 'player'], ['angelica', 'mayor'], ['bluebell', 'shopkeep shop'], ['cayenne', 'carpenter carp'],
  ['garnet', 'foxf'], ['jasper', 'foxm'], ['sorbet', 'wolf'], ['sharly', 'sadogato sado'],
  ['mary-lou', 'milf'], ['khanna', 'nun'], ['marlow', 'mesu'], ['riley', 'fashionista fash'],
  ['helena', 'hyena'], ['cinnamon', 'mommy'], ['deity', 'deity'], ['thorne', 'trap'],
  ['tink', 'tink'], ['nutmeg', 'doe'], ['stranger', 'intro Stranger'], ['lamy', 'sphinx'],
  ['angy', 'angy'], ['lusty', 'lusty'], ['weepy', 'weepy'], ['bratty', 'bratty'],
  ['daisy', 'catgirl cat Daisy'], ['liz', 'liz Liz'], ['jen', 'junkie Jen'], ['bel', 'dered Bel'], ['hel', 'depale Hel'],
  ['goblin-businesswoman', ['gobbin', 'Goblin Businesswoman']], ['psa-speaker', 'psa ???'],
  ['elf-lady', ['elf', 'Elf Lady']], ['eggwoman', 'egg Eggwoman'],
  ['left-squid', ['marie', 'Left Squid']], ['right-squid', ['callie', 'Right Squid']],
  ['purple-mimic', ['mimicp', 'Purple Mimic']], ['blue-mimic', ['mimicb', 'Blue Mimic']],
  ['red-mimic', ['mimicr', 'Red Mimic']], ['fairy', 'fairy'], ['mama', 'bear'], ['natasha', 'batc batn bat'],
  ['noodle-jacuzzi', ['noodlejacuzzi', 'Noodle Jacuzzi']], ['little-blue', 'roobyred'], ['princess', 'roobywhite'],
  ['miss-catty', 'roobyblack'], ['big-yellow', 'roobyyellow'], ['futa-fight-narrator', ['atv', 'Futa Fight Narrator']],
  ['mecha-yu', 'mecha'],
  ['garnet curators-notes', 'notesf'], ['jasper curators-notes', 'notesm'],
  ['yu yu', 'playerduo'], ['garnet jasper', 'foxd'], ['nutmeg cinnamon', 'duo mommydoe'],
  ['khanna sharly', 'nunsado'], ['yu nutmeg', 'playerdoe'], ['yu khanna', 'playernun'], ['yu sorbet', 'playerwolf'],
];
const glossaryByActor = new Map(actorGroups.flatMap(([ids, aliases]) => {
  const glossary = ids.split(' ').map(id => 'syrup-' + id);
  return (Array.isArray(aliases) ? aliases : aliases.split(' ')).map(alias => [alias, glossary]);
}));

const hash = bytes => createHash('sha256').update(bytes).digest('hex');

function actorsBefore(source, start) {
  let prefix = source.slice(source.lastIndexOf('\n', start - 1) + 1, start);
  prefix = prefix.slice(prefix.lastIndexOf('`') + 1).trimStart()
    .replace(/^(?:[!?][A-Za-z][\w-]*(?:[ \t]+[^;<>]*?)?;\s*)+/u, '');
  const dual = /^dual\s+sp1\s+([^;]+);\s+sp2\s+([^;]+);/u.exec(prefix);
  if (dual) return dual.slice(1);
  const explicit = /^sp\s+([^;]+);/u.exec(prefix);
  if (explicit) return [explicit[1]];
  const shortcut = /^([\w-]+)\s/u.exec(prefix)?.[1];
  return shortcut && shortcut !== 'sp' && shortcut !== 'dual' ? [shortcut] : [];
}

const [root, extraction, glossaryPath, report, ...extra] = process.argv.slice(2);
if (!root || !extraction || !glossaryPath || !report || extra.length) {
  throw new Error('Usage: node tools/scene-speaker-audit.mjs <game-root> <source-export> <glossary.json> <report.json>');
}
const glossaryBytes = readFileSync(glossaryPath);
const glossary = new Set(JSON.parse(glossaryBytes).map(row => row.id));
const manifestBytes = readFileSync(join(extraction, 'manifest.json'));
const fileHashes = new Map(JSON.parse(manifestBytes).files.map(row => [row.path, row.sha256]));
const playerBytes = readFileSync(join(extraction, 'player-text.jsonl'));
const files = new Map();
const inventory = [];
const counts = {};
for (const line of playerBytes.toString('utf8').trimEnd().split('\n')) {
  const row = JSON.parse(line);
  if (row.reason !== 'scene-dialogue') continue;
  if (!files.has(row.path)) {
    const bytes = readFileSync(join(root, row.path));
    if (hash(bytes) !== fileHashes.get(row.path)) throw new Error('Source fingerprint differs: ' + row.path);
    files.set(row.path, bytes.toString('utf8'));
  }
  const source = files.get(row.path);
  if (source.slice(row.start, row.end) !== row.raw) throw new Error('Scene span differs: ' + row.id);
  const actors = actorsBefore(source, row.start);
  const ids = actors.flatMap(actor => glossaryByActor.get(actor) ?? [null]);
  const status = ids.length && ids.every(id => glossary.has(id)) ? 'mapped' : 'needs-review';
  counts[status] = (counts[status] ?? 0) + 1;
  inventory.push({ id: row.id, path: row.path, line: row.line, actors, glossaryIds: ids, status });
}
const data = { schemaVersion: 1, scope: 'explicit extracted scene-dialogue prefixes', manifestSha256: hash(manifestBytes),
  playerTextSha256: hash(playerBytes), glossarySha256: hash(glossaryBytes), counts, entries: inventory };
writeFileSync(report, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ ...counts, glossaryIds: new Set(inventory.flatMap(row => row.glossaryIds).filter(Boolean)).size }));
