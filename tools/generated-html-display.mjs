import { full, fullAncestor } from 'acorn-walk';
import { parseFragment } from 'parse5';
import { inlineScripts, parseScript } from './source-syntax.mjs';
import { sceneWriterArgument } from './scene-writer-display.mjs';

const hole = '\uE000';
const privateContent = new Set(['script', 'style', 'textarea', 'noscript', 'template', 'code', 'pre', 'kbd', 'samp', 'select']);
const displayAttributes = new Set(['alt', 'title', 'aria-label', 'aria-description', 'placeholder']);
const syntaxAttributes = new Set(['id', 'class', 'style', 'src', 'srcset', 'href', 'rel', 'type', 'width', 'height',
  'target', 'tabindex', 'min', 'max', 'step', 'maxlength', 'hidden', 'disabled', 'checked', 'autoplay', 'loop', 'muted']);
const honeycombDirectory = 'scripts/misc/honeycomb/';
const diggySource = 'scripts/gameplay/diggy.js';
const modListBuilders = new Set(['generateModList', 'generateHoneycombModList', 'generateDuelistModList']);
export const cheatGuide = 'scripts/menus/windows.js';
// These functions return markup to the named screen, directly or through another markup builder.
// Only text and approved attributes inside a complete HTML element are editable.
const reviewedBuilders = new Map([
  ['honeycomb.title.buildButtons', ['markup']],
  ['honeycomb.title.buildOptions', ['markup', 'pairMarkup', 'toolMarkup']],
  ['honeycomb.title.buildCompletion', ['markup']],
  ['honeycomb.compendium.renderContents', ['markup']],
  ['honeycomb.compendium.renderOverview', ['markup']],
  ['honeycomb.compendium.renderNodes', ['markup']],
  ['honeycomb.compendium.renderGenericNodeCard', ['markup']],
  ['honeycomb.compendium.renderNodeCard', ['markup']],
  ['honeycomb.progressionScreen.renderTab', ['markup']],
  ['honeycomb.progressionScreen.renderOverviewColumn', ['markup']],
  ['honeycomb.combatScene.openSpeedPanel', ['markup']],
]);
const markupBuilders = {
  choiceOverlay: ['render', 'renderEntry', 'renderSlots', 'renderUpgradePreview'],
  gallery: ['render', 'renderPage', 'renderGroup', 'renderTile', 'renderVariantPicker', 'renderOutfits',
    'renderViewer', 'renderPicturesPage', 'renderPictureViewer', 'renderMapPage', 'renderVictoryPage'],
  victoryOverlay: ['renderParty', 'renderDiscoveries', 'renderList', 'renderGlobal', 'renderCards', 'renderRelics',
    'itemTile', 'rowMarkup', 'renderOfferOwner'],
  pileView: ['render'],
  enemyMoves: ['render', 'cardMarkup', 'detailMarkup', 'moveGridMarkup'],
  battleLogView: ['render'],
  deckScreen: ['render', 'renderFilterChips', 'filterChip', 'renderControls', 'renderCell'],
  eventOverlay: ['render', 'renderDialogue', 'renderChoice', 'windowOpen', 'foresightMarkup', 'outcomeMarkup',
    'currencyColumnMarkup', 'memberOutcomeMarkup', 'gainUnknownCard', 'gainUnknownRelic', 'gainRelic'],
  shop: ['render', 'renderBrokenSale', 'tabsMarkup', 'renderFooter', 'outfitSlotMarkup', 'renderCardSlot', 'renderRelicSlot', 'priceMarkup'],
  partyMenu: ['render', 'cardMarkup', 'artifactStripMarkup', 'giveRowMarkup'],
  combatScene: ['render', 'renderSide', 'renderFighter', 'renderNameplate', 'renderBrokenHearts', 'renderGolemMove',
    'renderAbilityMenu', 'renderIntentSlot', 'renderHandBar', 'renderHandCard', 'lustPeekMarkup', 'renderPileDeck'],
  teambuilding: ['buildRosterColumn', 'buildRosterEntry', 'buildPortraitColumn', 'buildLustEventBanner',
    'buildDetailColumn', 'buildWornSection', 'buildTabColumn', 'buildOutfitTab', 'buildEquipmentTab',
    'buildEquipmentControls', 'buildProgressionTab', 'buildPartyStrip', 'buildFooter'],
  teamUpright: ['render', 'buildGallery', 'buildTabList', 'buildPanel', 'buildRoster', 'buildOutfitPanel', 'obtainableButton', 'buildCardsPanel'],
  compendium: ['renderCards', 'renderRelics', 'renderBestiaryEntry', 'renderBestiary', 'nodeCardHead'],
  progressionScreen: ['renderGraph', 'renderNode', 'nodeKeywordSidecar'],
  relicWindow: ['render', 'artifactMarkup', 'equipmentMarkup', 'pieceMarkup'],
  partyWindow: ['render', 'vitalsMarkup'],
  cardGallery: ['markup', 'contents'],
  saveTransfer: ['render'],
  cardReport: ['render'],
  tooltip: ['forecastSection', 'lustEventSection', 'lustEventLaunchMarkup', 'heading', 'cardFooter', 'keywordSidecar',
    'shiftPanel', 'keywordPanel', 'moveCardPanel', 'topRankSection'],
  ui: ['soundButton', 'volumeSlider', 'playSpeedSlider', 'globalExperienceTile', 'personalShareRow', 'personalExperienceChip',
    'globalExperienceChip', 'resourceCounter', 'topBar', 'partyMenuFaces', 'topBarRelics', 'weaknessTotalsMarkup',
    'weaknessTotalsSection', 'vitals', 'currentHealthMarkup', 'weaknessRail', 'mechanicWidget', 'statusRow', 'picker',
    'portrait', 'cardChrome', 'card', 'cardTargetBadge', 'cardShiftBadge', 'cardAffinity', 'cardSupertypeRow', 'cardTagStrip'],
};
for (const [screen, methods] of Object.entries(markupBuilders)) {
  for (const method of methods) reviewedBuilders.set(`honeycomb.${screen}.${method}`, ['markup']);
}
reviewedBuilders.set('honeycomb.shop.renderTab', ['outfitMarkup', 'cardMarkup', 'markup']);
reviewedBuilders.set('honeycomb.teambuilding.buildContributedCards', ['detailed', 'markup']);
reviewedBuilders.set('honeycomb.ui.picker', ['paneMarkup', 'markup']);

export function cheatGuideControls(source) {
  const heading = "<p class='rawText'>New Cheats:<br>";
  const start = source.indexOf(heading);
  const end = source.indexOf('</p>', start + heading.length);
  if (start < 0 || end < 0 || start !== source.lastIndexOf(heading)) throw new Error('Missing or ambiguous cheat guide');
  const controls = [];
  for (const match of source.slice(start + heading.length, end).matchAll(/^[\t ]*- ([^<\r\n]+?) - /gm)) {
    const from = start + heading.length + match.index;
    const to = from + match[0].length;
    controls.push({ id: `cheat-guide-key:${match[1]}`, code: match[1], path: cheatGuide,
      start: from, end: to, raw: match[0], role: 'preserve-exactly', reason: 'displayed-cheat-input' });
  }
  if (!controls.length) throw new Error('Cheat guide has no input keys');
  return controls;
}

export function legacyReleaseHtml(source, spans, cheatControls) {
  const releaseCases = [];
  full(parseScript(source), node => {
    if (node.type === 'SwitchCase' && node.test?.value === 'changelog') releaseCases.push(node);
  });
  if (releaseCases.length !== 1) throw new Error('Missing or ambiguous title-screen release history');
  const [branch] = releaseCases;
  const versionCalls = new Set();
  full(branch, node => {
    if (node.type !== 'CallExpression' || node.callee.name !== 'writeChangelog') return;
    const [version] = node.arguments;
    if (version?.type !== 'Literal' || !/^v\d+(?:\.\d+)?$/.test(version.value)) {
      throw new Error('Invalid release-history version key');
    }
    versionCalls.add(`${version.start + 1}:${version.end - 1}`);
  });
  const names = new Set(cheatControls.map(row => row.code.toLowerCase()));
  const partsBySpan = new Map();
  const controls = [];
  for (const span of spans) {
    if (span.name || span.start < branch.start || span.end > branch.end) continue;
    const tokens = [...span.text.matchAll(/^v\d+(?:\.\d+)? - |"([^"\r\n]+)"/g)]
      .filter(match => !match[1] || names.has(match[1].toLowerCase()));
    if (!tokens.length) continue;
    if (source.slice(span.start, span.end) !== span.text) {
      throw new Error('Legacy release text with protected literals needs exact source offsets');
    }
    const pieces = [];
    let cursor = 0;
    for (const token of tokens) {
      const start = span.start + token.index;
      const end = start + token[0].length;
      pieces.push({ text: span.text.slice(cursor, token.index) }, { fixed: token[0] });
      controls.push({ id: `legacy-release-literal:${start}:${end}`, path: cheatGuide, start, end,
        raw: token[0], role: 'preserve-exactly', reason: token[1] ? 'displayed-cheat-input' : 'displayed-release-version' });
      cursor = end - span.start;
    }
    pieces.push({ text: span.text.slice(cursor) });
    partsBySpan.set(`${span.start}:${span.end}`, pieces.filter(piece => piece.fixed || piece.text));
  }
  return { controls, partsBySpan, versionCalls };
}

function member(node) {
  if (node?.type === 'Identifier') return node.name;
  if (node?.type !== 'MemberExpression') return;
  const property = node.computed ? node.property.value : node.property.name;
  const owner = member(node.object);
  if (owner && typeof property === 'string') return owner + '.' + property;
}

function chunk(spelling, cooked, start, quote) {
  if (spelling === cooked) return { text: cooked, start, quote };
  const offsets = [0];
  let text = '';
  for (let i = 0; i < spelling.length; i++) {
    let char = spelling[i];
    if (char === '\\') {
      char = spelling[++i];
      if (!"\\'\"`".includes(char ?? '\0')) return { text: cooked };
    } else if (char === '\r') {
      if (spelling[i + 1] === '\n') i++;
      char = '\n';
    }
    text += char;
    offsets.push(i + 1);
  }
  return text === cooked ? { text, start, offsets, quote } : { text: cooked };
}

function variants(node, source, markupFallback = false) {
  if (node.type === 'Literal' && typeof node.value === 'string') {
    return [[chunk(source.slice(node.start + 1, node.end - 1), node.value, node.start + 1, source[node.start])]];
  }
  if (node.type === 'TemplateLiteral') {
    return joinVariants(node.quasis.map((quasi, i) => {
      const head = i ? variants(node.expressions[i - 1], source) : [[]];
      const segment = chunk(source.slice(quasi.start, quasi.end), quasi.value.cooked, quasi.start, '`');
      return head.map(parts => [...parts, segment]);
    }));
  }
  if (node.type === 'BinaryExpression' && node.operator === '+') {
    return joinVariants([variants(node.left, source), variants(node.right, source)]);
  }
  const choices = node.type === 'ConditionalExpression' ? [node.consequent, node.alternate] :
    markupFallback && node.type === 'LogicalExpression' && ['||', '??'].includes(node.operator) ? [node.left, node.right] : undefined;
  if (choices) {
    const branches = choices.flatMap(choice => variants(choice, source));
    if (branches.length <= 16) return branches;
  }
  return [[{ text: hole }]];
}

function joinVariants(groups) {
  let result = [[]];
  for (const group of groups) {
    if (result.length * group.length > 16) return [[{ text: hole }]];
    result = result.flatMap(before => group.map(after => before.concat(after)));
  }
  return result;
}

function sourceOffset(range, offset) {
  return range.start + (range.offsets?.[offset - range.from] ?? offset - range.from);
}

function attributeSpan(markup, attribute, location) {
  const span = location?.attrs?.[attribute.name];
  if (!span || markup.slice(span.startOffset, span.endOffset).toLowerCase() !== attribute.name) return span;
  // parse5 can stop an attribute's location at its name when the next attribute has no separating space.
  const quoted = /^\s*=\s*(?:"[^"]*"|'[^']*')/u.exec(markup.slice(span.endOffset, location.startTag?.endOffset ?? span.endOffset));
  if (!quoted) return span;
  const endOffset = span.endOffset + quoted[0].length;
  const decoded = parseFragment('<div ' + markup.slice(span.startOffset, endOffset) + '></div>').childNodes[0]?.attrs;
  return decoded?.length === 1 && decoded[0].name === attribute.name && decoded[0].value === attribute.value
    ? { ...span, endOffset } : span;
}

function tagSyntax(markup, location, attributes = []) {
  const tokens = [];
  if (location?.endTag) {
    const { startOffset, endOffset } = location.endTag;
    if (/^<\/[a-z][\w:-]*\s*>$/iu.test(markup.slice(startOffset, endOffset))) tokens.push([startOffset, endOffset]);
  }
  if (!location?.startTag) return tokens;
  const { startOffset, endOffset } = location.startTag;
  const head = /^<[a-z][\w:-]*(?=[\s/>])/iu.exec(markup.slice(startOffset, endOffset));
  if (!head) return tokens;
  let cursor = startOffset + head[0].length;
  let from = startOffset;
  const tag = [];
  const ordered = attributes.map(attribute => [attribute.name, attributeSpan(markup, attribute, location)])
    .filter(([, attr]) => attr).sort((a, b) => a[1].startOffset - b[1].startOffset);
  for (const [name, attr] of ordered) {
    if (cursor > attr.startOffset || attr.endOffset > endOffset || /\S/u.test(markup.slice(cursor, attr.startOffset))) return tokens;
    if (!syntaxAttributes.has(name) && !/^on[a-z]+$/u.test(name)) {
      tag.push([from, attr.startOffset]);
      from = attr.endOffset;
    }
    cursor = attr.endOffset;
  }
  if (/^\s*\/?>$/u.test(markup.slice(cursor, endOffset))) tokens.push(...tag, [from, endOffset]);
  return tokens;
}

function displaySpans(parts, syntax) {
  let markup = '';
  const ranges = parts.map(part => {
    const from = markup.length;
    markup += part.text;
    return { ...part, from, to: markup.length };
  }).filter(part => part.to > part.from);
  if (!/<[a-z]/i.test(markup)) return [];
  const fragment = parseFragment(markup, { sourceCodeLocationInfo: true });
  const spans = [];
  const letters = /\p{L}/u;
  function add(from, to, text, name) {
    if (!letters.test(text) || text.includes(hole)) return;
    const range = ranges.find(part => part.from <= from && part.to >= to);
    if (range?.start === undefined) return;
    spans.push({ start: sourceOffset(range, from), end: sourceOffset(range, to), text, name, quote: range.quote });
  }
  function keepSyntax(from, to) {
    for (const range of ranges) {
      if (range.start === undefined) continue;
      const begin = Math.max(from, range.from);
      const end = Math.min(to, range.to);
      if (begin < end) syntax.push({ start: sourceOffset(range, begin), end: sourceOffset(range, end) });
    }
  }
  function visit(node, parent) {
    const location = node.sourceCodeLocation;
    if (node.tagName?.includes(hole)) return;
    if (syntax) {
      for (const [from, to] of tagSyntax(markup, location, node.attrs)) keepSyntax(from, to);
      if (node.nodeName === '#text' && location && !/\S/u.test(node.value)) keepSyntax(location.startOffset, location.endOffset);
    }
    if (privateContent.has(node.tagName)) return;
    if (node.nodeName === '#text' && location && parent?.sourceCodeLocation?.endTag) {
      const { startOffset, endOffset } = location;
      const raw = markup.slice(startOffset, endOffset);
      // A dynamic icon or value can share a DOM text node with one static label.
      // Leave sentences spread over several source chunks for explicit reconciliation.
      const chunks = raw.split(hole).filter(chunk => letters.test(chunk));
      if (chunks.length === 1) {
        const from = startOffset + raw.indexOf(chunks[0]);
        const text = raw.includes(hole) ? parseFragment(chunks[0]).childNodes[0]?.value : node.value;
        if (typeof text === 'string' && (!raw.includes(hole) || !/&(?:#x?[0-9a-f]*|[a-z]*)$/i.test(chunks[0]))) {
          add(from, from + chunks[0].length, text);
        }
      }
    }
    for (const attr of node.attrs ?? []) {
      const span = attributeSpan(markup, attr, location);
      if (span && displayAttributes.has(attr.name) && !node.tagName?.includes(hole)) {
        add(span.startOffset, span.endOffset, attr.value, attr.name);
      }
    }
    for (const child of node.childNodes ?? []) visit(child, node);
  }
  visit(fragment);
  return spans;
}

function expressionAtSink(node, ancestors, path) {
  if (node.type === 'AssignmentExpression' && ['=', '+='].includes(node.operator)) {
    if (node.left.type === 'MemberExpression' && (node.left.computed ? node.left.property.value : node.left.property.name) === 'innerHTML') {
      return node.right;
    }
  }
  if (node.type === 'CallExpression' && node.callee.type === 'MemberExpression' &&
      (node.callee.computed ? node.callee.property.value : node.callee.property.name) === 'insertAdjacentHTML' &&
      /^(?:beforebegin|afterbegin|beforeend|afterend)$/i.test(node.arguments[0]?.value ?? '')) {
    return node.arguments[1];
  }
  if (path === diggySource && node.type === 'ReturnStatement' &&
      containingFunction(ancestors)?.id?.name === 'diggyScreenHTML') return node.argument;
  if (!path.startsWith(honeycombDirectory)) return;
  const owner = ancestors.findLastIndex(part => part.type === 'FunctionExpression' ||
    part.type === 'FunctionDeclaration' || part.type === 'ArrowFunctionExpression');
  const assignment = ancestors[owner - 1];
  if (owner < 1 || assignment.type !== 'AssignmentExpression' || assignment.right !== ancestors[owner]) return;
  const accumulators = reviewedBuilders.get(member(assignment.left));
  if (!accumulators) return;
  if (node.type === 'ReturnStatement') return node.argument;
  if (node.type === 'VariableDeclarator' && accumulators.includes(node.id.name)) return node.init;
  if (node.type === 'AssignmentExpression' && ['=', '+='].includes(node.operator) &&
      node.left.type === 'Identifier' && accumulators.includes(node.left.name)) return node.right;
}

function containingFunction(ancestors) {
  return ancestors.findLast(part => ['FunctionExpression', 'FunctionDeclaration', 'ArrowFunctionExpression'].includes(part.type));
}

function modListBody(path, node, ancestors) {
  if (path !== 'scripts/misc/modding.js' || node.type !== 'AssignmentExpression' || node.operator !== '+=' ||
      node.left.type !== 'Identifier' || node.left.name !== 'body') return;
  const owner = containingFunction(ancestors);
  // These accumulators feed the body argument to writeSpeech in the same renderer.
  if (owner?.type === 'FunctionDeclaration' && modListBuilders.has(owner.id.name)) return node.right;
}

function requirementWarning(path, node, ancestors) {
  if (path !== 'scripts/gameplay/scenewriting.js' || node.type !== 'ReturnStatement' ||
      containingFunction(ancestors)?.id?.name !== 'checkRequirements') return;
  const { argument } = node;
  if (argument?.type === 'BinaryExpression' && argument.operator === '+' && argument.left.name === 'string' &&
      argument.right.value === '<br>Syntax error! Are you missing a semicolon on the above line?') return argument.right;
}

export function generatedHtmlSpans(path, source, syntaxSpans) {
  if (source.includes(hole)) throw new Error(`Generated HTML placeholder collision: ${path}`);
  const scripts = /\.html?$/i.test(path) ? inlineScripts(source) : [{ code: source, start: 0 }];
  const spans = [];
  for (const { code, start } of scripts) {
    fullAncestor(parseScript(code), (node, _, ancestors) => {
      const writer = sceneWriterArgument(path, node);
      const modBody = modListBody(path, node, ancestors);
      const warning = requirementWarning(path, node, ancestors);
      const expression = writer ?? modBody ?? warning ?? expressionAtSink(node, ancestors, path);
      if (!expression) return;
      const rendered = variants(expression, code, true).map(parts => {
        if (!writer) {
          const syntax = syntaxSpans && [];
          const displayed = displaySpans(modBody || warning ? [{ text: '<div>' }, ...parts, { text: '</div>' }] : parts, syntax);
          return { parts, displayed, syntax };
        }
        const containsMarkup = parts.some(part => /<[a-z]/iu.test(part.text));
        const displayed = containsMarkup ? displaySpans([{ text: '<div>' }, ...parts, { text: '</div>' }])
          .filter(span => !span.name && !/[<>`|{}\\]|[!?][a-zA-Z]|\b(?:SCENE|[a-z]\w*[FL])\b/u.test(span.text)) : [];
        return { parts, displayed };
      });
      for (const { displayed, syntax } of rendered) {
        for (const span of displayed) {
          const sameMeaning = rendered.every(variant => variant.displayed.some(candidate =>
            candidate.start === span.start && candidate.end === span.end &&
            candidate.name === span.name && candidate.text === span.text) ||
            variant.parts.every(part => part.start === undefined || span.start < part.start ||
              span.end > part.start + (part.offsets?.at(-1) ?? part.text.length)));
          if (sameMeaning) spans.push({ ...span, start: start + span.start, end: start + span.end, ...(writer && { writer: true }) });
        }
        for (const span of syntax ?? []) {
          const alwaysSyntax = rendered.every(variant => variant.syntax?.some(candidate =>
            candidate.start <= span.start && span.end <= candidate.end) ||
            variant.parts.every(part => part.start === undefined || part.start >= span.end ||
              part.start + (part.offsets?.at(-1) ?? part.text.length) <= span.start));
          if (alwaysSyntax) syntaxSpans.push({ start: start + span.start, end: start + span.end });
        }
      }
    });
  }
  return spans;
}
