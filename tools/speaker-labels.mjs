import { createHash } from 'node:crypto';
import { displayTextPieces } from './inventory-display.mjs';
import { parseScript } from './source-syntax.mjs';

const fallbackGlossary = new Map([
  ['Bel', 'bel'], ['Blue Mimic', 'blue-mimic'], ['Daisy', 'daisy'], ['Eggwoman', 'eggwoman'],
  ['Elf Lady', 'elf-lady'], ['Futa Fight Narrator', 'futa-fight-narrator'], ['Goblin Businesswoman', 'goblin-businesswoman'],
  ['Hel', 'hel'], ['Jen', 'jen'], ['Left Squid', 'left-squid'], ['Liz', 'liz'], ['Noodle Jacuzzi', 'noodle-jacuzzi'],
  ['Purple Mimic', 'purple-mimic'], ['Red Mimic', 'red-mimic'], ['Right Squid', 'right-squid'], ['Stranger', 'stranger'],
]);

export function speakerLabelBindings(rows, readSource, controls = []) {
  const entries = new Map();
  const bindings = new Map();
  const preserved = [];
  const preservedRows = new Set();
  const dialogueRows = [];
  const fallbackRows = [];
  function preserve(row, reason) {
    preserved.push({ ...row, role: 'preserve-exactly', reason });
  }
  function add(sourceRow, actor, raw, start, glossary) {
    const key = JSON.stringify([actor, glossary ? '' : raw]);
    const id = `speaker-label:${createHash('sha256').update(key).digest('hex').slice(0, 24)}`;
    const row = { id, path: sourceRow.path, start, end: start + raw.length, line: sourceRow.line,
      reason: glossary ? 'fallback-speaker-label' : 'alternate-speaker-label',
      context: { actor, ...(glossary && { glossaryId: 'syrup-' + glossary }) } };
    if (!entries.has(id)) entries.set(id, { row, binding: { mode: 'speaker-label', key, original: raw,
      pieces: displayTextPieces(raw) } });
    return id;
  }

  for (const row of rows) {
    const wrapped = row.reason === 'scene-dialogue' && /^emotion [\w-]+; altName ([^;<>]+); /.exec(row.raw);
    if (!wrapped && row.reason !== 'scene-speaker-label') continue;
    const source = readSource(row.path);
    const prefix = source.slice(source.lastIndexOf('\n', row.start - 1) + 1, row.start);
    if (wrapped) {
      const actor = /^\s*sp ([\w-]+);\s*$/.exec(prefix)?.[1];
      if (!actor) continue;
      const [commands, label] = wrapped;
      const start = row.start + commands.length;
      add(row, actor, label, start - label.length - 2);
      preserve({ ...row, id: `${row.id}:speech-directives`, end: start, raw: commands }, 'speaker-label-directives');
      const id = `${row.path}@${start}:${row.end}:scene-dialogue`;
      dialogueRows.push({ parent: row.id, row: { ...row, id, start, raw: row.raw.slice(commands.length),
        column: row.column + commands.length,
        protectedTokens: row.protectedTokens.filter(token => token.offset >= commands.length)
          .map(token => ({ ...token, offset: token.offset - commands.length })) } });
      continue;
    }
    if (row.raw === '???' && /\baltName $/.test(prefix)) {
      preserve(row, 'anonymous-speaker-marker');
      preservedRows.add(row.id);
      continue;
    }
    if (/^\s*sp mayor; altName $/.test(prefix) &&
        row.raw === "<input type='text' id='nameSubmission-mayor' value='Angelica'>") {
      preserve(row, 'speaker-name-input');
      preservedRows.add(row.id);
      continue;
    }
    const actor = /^\s*define [\w-]+ = sp ([\w-]+); altName $/.exec(prefix)?.[1];
    if (!actor || /[<>;\\]|\$\{/.test(row.raw)) continue;
    bindings.set(row.id, add(row, actor, row.raw, row.start));
    preserve({ ...row, id: `${row.id}:canonical` }, 'canonical-speaker-label');
  }
  for (const row of controls) {
    if (row.reason !== 'scene-control') continue;
    const match = /^(?:define [\w-]+ = )?sp ([^;\r\n]+);/du.exec(row.raw);
    const actor = match?.[1];
    const glossary = fallbackGlossary.get(actor);
    if (!glossary) continue;
    const start = row.start + match.indices[1][0];
    const id = add(row, actor, actor, start, glossary);
    fallbackRows.push({ id: row.id + ':name', path: row.path, start, end: start + actor.length,
      reason: 'fallback-speaker-label', raw: actor, line: row.line });
    bindings.set(fallbackRows.at(-1).id, id);
  }
  return { entries: [...entries.values()], bindings, preserved, preservedRows, dialogueRows, fallbackRows };
}

export function speakerLabelEdits(source, replacements) {
  const renderer = parseScript(source).body.find(node => node.type === 'FunctionDeclaration' && node.id.name === 'writeSpeech');
  const anchor = 'newSpeaker.avatarHTML = resolveAvatarHTML(newSpeaker, data.player.style, data.player.egg);';
  const at = source.indexOf(anchor, renderer?.start ?? 0);
  if (renderer?.params[3]?.name !== 'altName' || at < 0 || at >= renderer.end ||
      source.indexOf(anchor, at + anchor.length) !== -1 || source.includes('vnrSpeakerLabels')) {
    throw new Error('Unexpected stock speaker label renderer');
  }
  const end = at + anchor.length;
  const labels = JSON.stringify(replacements).replaceAll('<', '\\u003c');
  return [
    { start: renderer.start, end: renderer.start, value: `const vnrSpeakerLabels = new Map(${labels});\n\n` },
    { start: end, end, value: `
        if (altName && (secret || i === 0)) {
            const vnrLabel = vnrSpeakerLabels.get(JSON.stringify([rawName, altName]));
            if (vnrLabel) newSpeaker.printName = vnrLabel.html;
        } else if (!secret && !speakerHydrated && rawName !== 'player') {
            const vnrLabel = vnrSpeakerLabels.get(JSON.stringify([rawName, '']));
            if (vnrLabel) newSpeaker.printName = vnrLabel.html;
        }
` },
  ];
}
