import { createHash } from 'node:crypto';
import { displayTextPieces } from './inventory-display.mjs';
import { parseScript } from './source-syntax.mjs';

export function speakerLabelBindings(rows, readSource) {
  const entries = new Map();
  const bindings = new Map();
  const preserved = [];
  const preservedRows = new Set();
  const dialogueRows = [];
  function preserve(row, reason) {
    preserved.push({ ...row, role: 'preserve-exactly', reason });
  }
  function add(sourceRow, actor, raw, start) {
    const key = JSON.stringify([actor, raw]);
    const id = `speaker-label:${createHash('sha256').update(key).digest('hex').slice(0, 24)}`;
    const row = { id, path: sourceRow.path, start, end: start + raw.length, line: sourceRow.line,
      reason: 'alternate-speaker-label', context: { actor } };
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
  return { entries: [...entries.values()], bindings, preserved, preservedRows, dialogueRows };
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
        }
` },
  ];
}
