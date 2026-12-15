import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { duelistTutorialBindings, duelistTutorialCast, duelistTutorialSource } from './duelist-tutorial-display.mjs';
import { diggyRewardBindings, diggySource } from './diggy-rewards.mjs';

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

const [root, extraction, glossaryPath, report, catalogPath, ...extra] = process.argv.slice(2);
if (!root || !extraction || !glossaryPath || !report || extra.length) {
  throw new Error('Usage: node tools/scene-speaker-audit.mjs <game-root> <source-export> <glossary.json> <report.json> [catalog.json]');
}
const glossaryBytes = readFileSync(glossaryPath);
const glossary = new Set(JSON.parse(glossaryBytes).map(row => row.id));
const manifestBytes = readFileSync(join(extraction, 'manifest.json'));
const fileHashes = new Map(JSON.parse(manifestBytes).files.map(row => [row.path, row.sha256]));
const playerBytes = readFileSync(join(extraction, 'player-text.jsonl'));
const files = new Map();
const inventory = [];
const counts = {};
function source(path) {
  if (!files.has(path)) {
    const bytes = readFileSync(join(root, path));
    if (hash(bytes) !== fileHashes.get(path)) throw new Error('Source fingerprint differs: ' + path);
    files.set(path, bytes.toString('utf8'));
  }
  return files.get(path);
}

function record(row, actors, kind, variants) {
  const ids = actors.flatMap(actor => glossaryByActor.get(actor) ?? [null]);
  const narration = actors.length === 1 && ['t', 'special'].includes(actors[0]);
  const status = narration ? 'narration' : ids.length && ids.every(id => glossary.has(id)) ? 'mapped' : 'needs-review';
  counts[status] = (counts[status] ?? 0) + 1;
  inventory.push({ id: row.id, path: row.path, line: row.line, actors, glossaryIds: narration ? [] : ids, status,
    ...(kind && { kind }), ...(variants && { variants }) });
}

for (const line of playerBytes.toString('utf8').trimEnd().split('\n')) {
  const row = JSON.parse(line);
  if (row.reason !== 'scene-dialogue') continue;
  const text = source(row.path);
  if (text.slice(row.start, row.end) !== row.raw) throw new Error('Scene span differs: ' + row.id);
  record(row, actorsBefore(text, row.start));
}

let catalogSha256;
if (catalogPath) {
  const bytes = readFileSync(catalogPath);
  const catalog = JSON.parse(bytes);
  if (catalog.source.manifestSha256 !== hash(manifestBytes)) throw new Error('Speaker catalog manifest fingerprint differs');
  catalogSha256 = hash(bytes);
  const originalIds = new Set(inventory.map(row => row.id));
  const tutorial = duelistTutorialBindings(source(duelistTutorialSource), source(duelistTutorialCast));
  const tutorialActors = new Map(tutorial.preserved.filter(row => row.reason === 'duelist-tutorial-speaker')
    .map(row => [row.id.slice(0, -':speaker'.length), row.raw.trim().split(/\s/u)[0]]));
  const castSource = source('scripts/misc/duelist/engine/js/ui/tutorial.js');
  if (!castSource.includes("var opp = foe && foe.draw && foe.draw.who === 'foxm' ? 'foxm' : 'foxf';") ||
      !castSource.includes("return { opp: opp, sec: opp === 'foxf' ? 'foxm' : 'foxf' };")) {
    throw new Error('Unexpected Duelist tutorial cast');
  }
  const diggy = diggyRewardBindings(source(diggySource));
  const diggyActors = new Map(diggy.preserved.filter(row => row.reason === 'diggy-retire-scene-command')
    .map(row => [row.id.slice(0, -':command'.length), row.raw.trim().split(/\s/u)[0]]));
  const eggSource = source('scripts/gameplay/scenewriting.js');
  if (!eggSource.includes('if (data.player.egg === true && (primarySpeaker.id === "player" || primarySpeaker.id === data.player.name))')) {
    throw new Error('Unexpected Egg voice override');
  }
  for (const row of catalog.entries) {
    if (row.reason === 'scene-dialogue' && !originalIds.has(row.id)) {
      const start = row.id.match(/@(\d+):\d+:scene-dialogue$/u)?.[1];
      if (!start) throw new Error('Cannot bind supplemental dialogue: ' + row.id);
      record(row, actorsBefore(source(row.path), Number(start)), 'catalog-dialogue');
    } else if (row.reason === 'duelist-tutorial-dialogue') {
      const actor = tutorialActors.get(row.id);
      if (actor === 'foxOpp' || actor === 'foxSec') {
        record(row, ['foxf', 'foxm'], 'tutorial-cast', actor === 'foxOpp' ? { foxf: 'foxf', foxm: 'foxm' } : { foxf: 'foxm', foxm: 'foxf' });
      } else record(row, actor ? [actor] : [], 'tutorial-cast');
    } else if (row.reason === 'egg-dialogue') {
      record(row, ['player'], 'egg-override');
    } else if (row.reason === 'diggy-retire-scene') {
      const actor = diggyActors.get(row.id);
      record(row, actor ? [actor] : [], 'diggy-retire');
    } else if (row.reason === 'dynamic-scene-message' || row.reason === 'gathering-character-narration') {
      const actor = row.context.command?.split(/\s/u)[0] ?? 't';
      record(row, [actor], 'dynamic-scene');
    } else if (row.reason === 'fallback-speaker-label' || row.reason === 'alternate-speaker-label') {
      record(row, [row.context.actor], 'speaker-label');
    }
  }
}
const data = { schemaVersion: 1, scope: catalogPath ? 'explicit dialogue prefixes and reviewed catalog speaker paths' : 'explicit extracted scene-dialogue prefixes',
  manifestSha256: hash(manifestBytes), playerTextSha256: hash(playerBytes), glossarySha256: hash(glossaryBytes),
  ...(catalogSha256 && { catalogSha256 }), counts, entries: inventory };
writeFileSync(report, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
console.log(JSON.stringify({ ...counts, glossaryIds: new Set(inventory.flatMap(row => row.glossaryIds).filter(Boolean)).size }));
