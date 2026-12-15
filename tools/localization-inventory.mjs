import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { full } from 'acorn-walk';
import { inlineScripts, parseScript } from './source-syntax.mjs';

const archiveManifestHash = '86838126b4885eb7442c42595702d3d0117ac71e9bbe27910db01ab0e541925c';
const honeycombDataKeys = new Map([
  ['status', 'honeycomb-status-key'], ['card', 'honeycomb-card-reference'],
  ['tagArray', 'honeycomb-effect-tag'], ['kindArray', 'honeycomb-kind-filter'],
  ['enemyIndex', 'honeycomb-encounter-enemy-key'], ['enemyIndexArray', 'honeycomb-encounter-enemy-key'],
  ['of', 'honeycomb-effect-subject'], ['targetOverride', 'honeycomb-effect-target-key'],
  ['operation', 'honeycomb-effect-operation'], ['replacement', 'honeycomb-saved-card-migration-key'],
]);
const honeycombDesignTables = new Set(['archetypeArray', 'cardUpgradeKindArray', 'cardKindArray']);
const replacedDiggyTables = new Set(['digTreasureArray', 'diggingJunkArray', 'quickerClothesAdderArray']);
const promptLibraries = new Set([
  'aliasDB.js', 'backgroundDB.js', 'bodyKeywordDB.js', 'brandsDB2.js', 'charactersDB.js', 'charactersDB2.js',
  'cleaningDB.js', 'clothingKeywordDB.js', 'cullDB.js', 'defaultDB.js', 'modifierKeywordDB.js', 'negativeDB.js',
  'sceneDB.js', 'singletonKeywordDB.js',
].map(file => `scripts/webui/libraries/${file}`));
const promptCategoryTables = new Set(['v2PartLadder', 'v2SuffixParts', 'v2SortOrder']);
const duelistTriggerArgs = new Map([['fireAll', 1], ['fireOn', 2], ['fireTraps', 2], ['on', 1], ['would', 2], ['after', 2]]);
const duelistEventKeys = new Set(['t', 'kind', 'cause', 'converted', 'why']);
const duelistEasing = /^(?:linear|ease(?:-in|-out|-in-out)?|cubic-bezier\([\d., -]+\))$/u;
const duelistCardOperands = new Set(['pick', 'terrain', 'supers', 'into', 'move', 'at', 'nameHas', 'zone', 'amount',
  'using', 'token', 'otherTypes', 'otherAttributes', 'guards', 'blastFx', 'forms', 'notTypes', 'notAttributes']);
const honeycombStatusOperands = new Set(['stackType', 'polarity', 'archetype', 'hook', 'subject', 'decayTiming', 'clearTiming',
  'damageType', 'eventSource', 'holderLook', 'onTeamTurnEnd', 'onTurnStart', 'onTurnEnd', 'onDeath', 'excludeDamageTypeArray',
  'absorbedStatusArray', 'iconFromCardType', 'lustTagArray', 'pace']);
const honeycombEnemyOperands = new Set(['moveStrategy', 'animation', 'cardArray', 'sealedBy', 'typeArray', 'shift', 'pile',
  'alignmentTwin', 'moveArray', 'indexArray', 'character', 'stat', 'set', 'enemy']);
const honeycombMoveOperands = new Set(['archetype', 'stat', 'pose', 'brokenCard', 'resource', 'primitive', 'over', 'mechanic',
  'shift', 'enemy', 'statusArray', 'risk', 'partyShift', 'team', 'pile', 'rechargeOn', 'pace', 'collection', 'vfx',
  'symbolMechanic', 'cardTypeFromMechanic', 'lustTagArray']);
const classMethods = new Set(['add', 'remove', 'toggle', 'contains', 'replace']);
const consoleMethods = new Set(['debug', 'error', 'group', 'groupCollapsed', 'info', 'log', 'trace', 'warn']);
const domControlAttributes = new Set(['class', 'style', 'id', 'href', 'src', 'srcset', 'width', 'height', 'role', 'viewBox',
  'fill', 'stroke', 'stroke-width', 'x', 'y', 'd', 'transform', 'type', 'tabindex', 'target', 'rel']);
const member = node => node?.type === 'MemberExpression' ? node.property.name ?? node.property.value : undefined;

export function javascriptControlSpans(path, source) {
  const scripts = /\.html?$/i.test(path) ? inlineScripts(source) : [{ code: source, start: 0 }];
  const controls = new Map();
  for (const { code, start } of scripts) {
    function keep(node, reason) {
      if (!node) return;
      if (node.type === 'Literal' && typeof node.value === 'string' || node.type === 'TemplateLiteral') {
        controls.set(`${start + node.start + 1}:${start + node.end - 1}`, reason);
      } else if (node.type === 'BinaryExpression' && node.operator === '+') {
        keep(node.left, reason);
        keep(node.right, reason);
      } else if (node.type === 'ConditionalExpression') {
        keep(node.consequent, reason);
        keep(node.alternate, reason);
      }
    }
    full(parseScript(code), node => {
      if (node.type === 'AssignmentExpression' && node.left.type === 'MemberExpression') {
        if (member(node.left) === 'className') keep(node.right, 'javascript-dom-class');
        if (member(node.left.object) === 'style') keep(node.right, 'javascript-css-value');
      }
      if (node.type !== 'CallExpression' || node.callee.type !== 'MemberExpression') return;
      const { callee, arguments: args } = node;
      const name = member(callee);
      const receiver = member(callee.object);
      const table = callee.object?.object;
      if (name === 'push' && member(table) === 'FUSIONS' && table.object.name === 'DL' &&
          (receiver === 'byTag' || receiver === 'specific')) {
        for (const recipe of args.filter(arg => arg.type === 'ObjectExpression')) {
          for (const property of recipe.properties) {
            if (!['a', 'b', 'result', 'results', 'material'].includes(property.key?.name ?? property.key?.value)) continue;
            const values = property.value.type === 'ArrayExpression' ? property.value.elements : [property.value];
            for (const value of values) keep(value, 'duelist-fusion-recipe-key');
          }
        }
      }
      if (callee.object.name === 'console' && consoleMethods.has(name)) {
        for (const argument of args) keep(argument, 'javascript-console-diagnostic');
      }
      if (receiver === 'classList' && classMethods.has(name)) {
        for (const argument of args) keep(argument, 'javascript-dom-class');
      }
      if (receiver === 'style' && (name === 'setProperty' || name === 'removeProperty' || name === 'getPropertyValue')) {
        for (const argument of args) keep(argument, 'javascript-css-value');
      }
      if (name === 'setAttribute' || name === 'removeAttribute') {
        keep(args[0], 'javascript-dom-attribute-key');
        if (domControlAttributes.has(args[0]?.value)) keep(args[1], 'javascript-dom-attribute-value');
      }
      if (name === 'createElementNS' && callee.object.name === 'document') {
        for (const argument of args.slice(0, 2)) keep(argument, 'javascript-dom-element-key');
      }
    });
  }
  return controls;
}

export function dataControlReason(row) {
  const { argument, called, field, functionName, key, layer, variable } = row.context;
  // The adjacent classic diggy.js script replaces these globals before any gameplay consumer reads them.
  if (row.path === 'scripts/misc/test.js' && replacedDiggyTables.has(variable)) return 'superseded-diggy-table';
  if (promptLibraries.has(row.path)) return 'canonical-image-prompt-library';
  if (row.path === 'scripts/webui/webui.js' && functionName === 'cullBulkKeywords' ||
      row.path === 'scripts/webui/webui2.js' && (promptCategoryTables.has(variable) || functionName === 'deriveCategoryAttributes')) {
    return 'image-prompt-category-key';
  }
  if (row.path === 'scripts/misc/duelist/engine/js/engine/fixer.js') return 'duelist-english-rule-fixer';
  if (row.path === 'scripts/misc/duelist/engine/js/data/wording.js') return 'duelist-english-wording-checker';
  if (row.path === 'scripts/misc/duelist/engine/js/data/fusions.js' && field === 'FUSIONS') return 'duelist-fusion-recipe-key';
  if (row.path.startsWith('scripts/misc/duelist/engine/js/data/cards/') && called === 'addCards' && argument === 0 &&
      duelistCardOperands.has(key)) return 'duelist-card-definition-operand';
  if (row.path === 'scripts/misc/duelist/engine/js/engine/rules.js' && /^[a-zA-Z][\w-]*$/u.test(row.raw)) {
    if (called === 'emit' && argument === 1 && duelistEventKeys.has(key)) return 'duelist-event-key';
    if (duelistTriggerArgs.get(called) === argument && duelistTriggerArgs.has(called)) return 'duelist-trigger-key';
    if (called === 'no' && argument === 0) return 'duelist-action-refusal-key';
    if ((called === 'hasFlag' || called === 'isSuper') && argument === 1 || called === 'hasAura' && argument === 2) {
      return 'duelist-card-rule-key';
    }
  }
  if (row.path === 'scripts/misc/duelist/engine/js/ui/anim.js') {
    if (/^[a-zA-Z][\w-]*$/u.test(row.raw)) {
      if (called === 'ms' && argument === 0) return 'duelist-animation-timing-key';
      if (called === 'play' && argument === 0) return 'duelist-animation-sound-key';
      if (called === 'vfx' && (argument === 1 || argument === 3 && key === 'kind') ||
          called === 'burst' && argument === 2 && key === 'kind') return 'duelist-animation-effect-key';
    }
    if ((called === 'animPose' || called === 'play') && argument === 3 && duelistEasing.test(row.raw) ||
        called === 'play' && argument === 1 && (key === 'transform' || key === 'easing')) return 'duelist-animation-keyframe';
  }
  if (called === 'RegExp' && argument === 0) return 'javascript-regular-expression-source';
  if (row.path === 'scripts/gameplay/scenewriting.js' && functionName === 'checkRequirements' &&
      row.context.field !== 'innerHTML' && !row.raw.includes('Syntax error!')) return 'scene-requirement-parser-syntax';
  if (row.path === 'scripts/gameplay/title.js' && functionName === 'introFunction' &&
      ((called === 'drawPlayer' && argument === 0 && row.raw === 'playerSelf;expression:happy;') ||
        (called === 'drawCharacter' && argument === 1 && ['class: thumbnailImage syrup;emotion:', ';'].includes(row.raw)))) {
    return 'character-preview-renderer-options';
  }
  if (layer === 'honeycomb' && /^scripts\/misc\/honeycomb\/honeycomb-content-[a-z-]+\.js$/u.test(row.path)) {
    if (row.path.endsWith('/honeycomb-content-cards.js') && honeycombDesignTables.has(field) &&
        (key === 'name' || key === 'description')) return 'honeycomb-design-table-metadata';
    if (key === 'layout' && /^(?:horizontal|vertical)$/u.test(row.raw)) return 'honeycomb-card-art-orientation';
    if (/^[a-zA-Z][\w-]*$/u.test(row.raw)) {
      if (row.path.endsWith('/honeycomb-content-statuses.js') && honeycombStatusOperands.has(key)) return 'honeycomb-status-operand';
      if (row.path.endsWith('/honeycomb-content-enemies.js') && honeycombEnemyOperands.has(key)) return 'honeycomb-enemy-definition-operand';
      if (/\/honeycomb-content-(?:cards|abilities)\.js$/u.test(row.path) && honeycombMoveOperands.has(key)) return 'honeycomb-move-definition-operand';
      return honeycombDataKeys.get(key);
    }
  }
  if (layer === 'duelist' && row.path.includes('/js/data/cards/') && key === 'ctrl' && /^(?:own|enemy)$/u.test(row.raw)) {
    return 'duelist-card-controller-filter';
  }
}

export function textInventory(playerRows, uncertainRows, protectedRows, supported, textBindings) {
  const counts = {};
  const entries = [];
  const recordedBindings = new Set();
  const ids = new Set();
  for (const row of [...playerRows, ...uncertainRows, ...protectedRows]) {
    if (ids.has(row.id)) throw new Error(`Duplicate source inventory ID: ${row.id}`);
    ids.add(row.id);
    const target = supported.has(row.id) ? row.id : textBindings.get(row.id);
    const bindingIds = Array.isArray(target) ? target : target ? [target] : [];
    const status = bindingIds.length ? 'patchable' : row.role === 'preserve-exactly' ? 'protected' : 'needs-review';
    for (const bindingId of bindingIds) {
      if (recordedBindings.has(bindingId) && !supported.get(bindingId)?.row.context?.generatedHtml &&
          !['honeycomb-effect-display', 'honeycomb-description-variant', 'honeycomb-description-list', 'honeycomb-keyword-heading',
            'honeycomb-authored-display', 'honeycomb-card-name', 'honeycomb-preview', 'honeycomb-progression-display',
            'honeycomb-progression-message', 'duelist-card-rule',
            'duelist-effect-template', 'duelist-trigger-label', 'duelist-turn-qualifier', 'duelist-amount-display',
            'inventory-display', 'character-display', 'town-navigation', 'scene-transition', 'speaker-label',
            'free-duel-deck', 'duelist-animation-message', 'gathering-character-narration', 'dynamic-scene',
            'diggy-reward-message', 'diggy-retire-scene', 'browser-dialog', 'mod-notice', 'diagnostic-display', 'egg-dialogue',
            'mod-editor-tooltip', 'title-heading', 'story-name', 'js-label-parts', 'honeycomb-condition-list', 'honeycomb-condition-grammar',
            'honeycomb-aim-message'].includes(supported.get(bindingId)?.binding.mode)) {
        throw new Error(`Multiple source rows bound to ${bindingId}`);
      }
      recordedBindings.add(bindingId);
    }
    counts[status] = (counts[status] ?? 0) + 1;
    entries.push({ id: row.id, path: row.path, start: row.start, end: row.end, reason: row.reason, status,
      ...(bindingIds.length > 1 ? { bindingIds } : { bindingId: bindingIds[0] }) });
  }
  for (const [id, { row }] of supported) {
    if (recordedBindings.has(id)) continue;
    counts.patchable = (counts.patchable ?? 0) + 1;
    entries.push({ id, path: row.path, start: row.start, end: row.end, reason: row.reason, status: 'patchable', bindingId: id });
  }
  entries.sort((a, b) => a.path.localeCompare(b.path, 'en') || a.start - b.start || a.end - b.end || a.id.localeCompare(b.id, 'en'));
  return { counts, entries };
}

export function assetInventory(root, edition, sourceFiles, scrapbookIndex) {
  if (edition === 'web-v14') return { status: 'web-source-only', entries: [] };
  const path = join(dirname(root), 'archive-inventory.json');
  const bytes = readFileSync(path);
  const actual = createHash('sha256').update(bytes).digest('hex');
  if (actual !== archiveManifestHash) throw new Error('Desktop archive inventory fingerprint differs');
  const inventory = JSON.parse(bytes);
  const seen = new Set();
  const entries = inventory.files.map(file => {
    if (seen.has(file.path)) throw new Error(`Duplicate archive asset: ${file.path}`);
    seen.add(file.path);
    const sourceFile = sourceFiles.get(file.path);
    if (file.sha256 && sourceFile?.sha256 !== file.sha256) {
      throw new Error(`Archive inventory differs from extracted source: ${file.path}`);
    }
    if (file.family === 'media-sidecar' && /^images-webp\/.*\.txt$/.test(file.path)) {
      const key = file.path.slice('images-webp/'.length, -'.txt'.length);
      return { ...file, status: 'protected', reason: 'original-image-generation-sidecar',
        ...(scrapbookIndex.has(key) && { relatedRecord: `scrapbook-generation-prompt:${key}` }) };
    }
    if (file.family === 'media-sidecar' && /^sound\/music\/(?:combat1|map|title\.mp3)\.txt$/.test(file.path)) {
      return { ...file, status: 'protected', reason: 'original-music-editing-notes' };
    }
    const status = file.family === 'text-source' ? 'text-inventory' :
      file.family === 'font' ? 'renderer-review' : 'asset-review';
    return { ...file, status };
  });
  for (const file of sourceFiles.values()) {
    if (!seen.has(file.path)) throw new Error(`Desktop source missing from archive inventory: ${file.path}`);
  }
  return {
    status: 'archive-paths-bound',
    manifestSha256: actual,
    archiveSha256: inventory.archiveSha256,
    entries,
  };
}
