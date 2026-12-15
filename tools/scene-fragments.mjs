const controlFamilies = [
  [/^scripts\/characters\/[^/]+\.js$/u, undefined,
    /^eval (?:writeTest|unencounter)\('`\+character\.index\+`'\)$/u, 'scene-character-dispatch'],
  [/^scripts\/characters\/wolf\.js$/u, undefined,
    /^eval (?:addFlag\('`\+character\.index\+`', data\.player\.currentScene\)|removeFlag\('`\+character\.index\+`', 'date1(?:Fluff|[A-D])'\))$/u,
    'scene-character-flag'],
  [/^scripts\/characters\/mayor\.js$/u, undefined, /^addFlag player; sponsor$/u, 'scene-character-flag'],
  [/^scripts\/gameplay\/data\.story\.js$/u, 'basicDefinitions',
    /^writeHTML\(`define `\+data\.story\[defIndex\]\.index\+` = sp `\+data\.story\[defIndex\]\.index\+`;`\);$/u,
    'scene-shortcut-definition'],
  [/^scripts\/gameplay\/encounters\.js$/u, 'openMailbox',
    /^writeHTML\(`trans `\+globalMailboxArray\[mailArray\]\.index\+`; `\+globalMailboxArray\[mailArray\]\.name\);$/u,
    'scene-mail-dispatch'],
  [/^scripts\/gameplay\/encounters\.js$/u, 'defineRooby',
    /^define rooby(?:red|white|black|yellow) = sp `\+roobyTitles\[[0-3]\]\+`; altImage artifacts\/telly\/rooby\/rooby-(?:red|white|black|yellow)1; altColor #[0-9A-F]{6};$/u,
    'scene-speaker-portrait-and-color'],
  [/^scripts\/items\/pickups\.js$/u, 'gatherEvent',
    /^eval writeTaste\("misc\/`\+index\+`"\);$/u, 'scene-item-art-dispatch'],
  [/^scripts\/misc\/dungeon\.js$/u, 'printDungeonFightOptions',
    /^button Fight \(Uses 1 (?:blue|green|red) energy\); dungeonFight\('`\+currentEnemy\.type\+`'\);$/u,
    'scene-dungeon-dispatch'],
];

const labelLines = new Map([
  ['scripts/items/inventory.js', [
    ['shop-purchase-continue', 'buyItem', "writeHTML(`func writeScene('shopkeep', '`+globalShopArray[index].index+`'); ",
      'Continue', '`);'],
  ]],
  ['scripts/misc/modding.js', [
    ['mod-author-name', 'moddingShortcut', 't ', 'Author Name:',
      " <input type='text' id='authorName' value='`+data.player.name+`'>"],
    ['mod-character-codename', 'moddingShortcut', 't ', "New Character's Codename:",
      " <input type='text' id='codename' value='`+storageArray.modName+`'>"],
  ]],
]);

export function reviewSceneFragments(rows, readSource) {
  const entries = new Map();
  const aliases = new Map();
  const preserved = [];
  const keep = (row, reason) => preserved.push({ ...row, reason, role: 'preserve-exactly' });
  for (const row of rows) {
    if (!['scene-unresolved-command', 'scene-narration'].includes(row.reason)) continue;
    const { path, context: { functionName } } = row;
    const source = readSource(path);
    const lineStart = source.lastIndexOf('\n', row.start - 1) + 1;
    const newline = source.indexOf('\n', row.end);
    const raw = source.slice(lineStart, newline < 0 ? undefined : newline);
    const line = raw.trim();
    const start = lineStart + raw.indexOf(line);
    for (const [key, scope, prefix, label, suffix] of labelLines.get(path) ?? []) {
      if (functionName !== scope || line !== prefix + label + suffix) continue;
      const id = 'scene-fragment-label:' + key;
      const labelStart = start + prefix.length;
      const labelEnd = labelStart + label.length;
      if (!entries.has(id)) {
        entries.set(id, { row: { ...row, id, start: labelStart, end: labelEnd, raw: label, reason: 'scene-fragment-label' },
          binding: { mode: 'scene', pieces: [{ text: label }] } });
        for (const [part, a, b] of [['prefix', start, labelStart], ['suffix', labelEnd, start + line.length]]) {
          keep({ id: id + ':' + part, path, start: a, end: b, raw: source.slice(a, b) }, 'scene-fragment-control');
        }
      }
      if (row.start < labelEnd && labelStart < row.end) aliases.set(row.id, id);
      else keep(row, 'scene-fragment-control');
    }
    if (row.reason === 'scene-unresolved-command') {
      const family = controlFamilies.find(([file, scope, pattern]) =>
        file.test(path) && (!scope || scope === functionName) && pattern.test(line));
      if (family) keep(row, family[3]);
      if (path === 'scripts/gameplay/scenewriting.js' && functionName === 'writeTest' &&
          /^(?:happy Test Test(?: test|<br>test)+|(?:Basic|Persona|Vaporwave|Lobotomy) style test|Test line, spoken with|alongside\.|Test|Test line with no host line above it\.)$/u.test(row.raw)) {
        keep(row, 'scene-diagnostic-sample');
      }
    }
    if (path === 'scripts/gameplay/encounters.js' && row.reason === 'scene-narration' &&
        line === "t <input type='text' id='modName' value=''>" &&
        row.raw === "<input type='text' id='modName' value=''>") keep(row, 'scene-input-markup');
  }
  if (entries.size !== 3) throw new Error('Missing reviewed scene fragment label');
  return { entries, aliases, preserved };
}
