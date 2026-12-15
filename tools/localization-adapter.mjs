import { fullAncestor } from 'acorn-walk';
import { parseFragment } from 'parse5';
import { messageSlots } from './duelist-display.mjs';
import { gatheringMarkerPrefix } from './gathering-lines.mjs';
import { dynamicSceneMarkerPrefix } from './dynamic-scene-lines.mjs';
import { duelistSceneFunction } from './duelist-tutorial-display.mjs';
import { reviewedScenePieces } from './scene-prose-review.mjs';
import { inlineScripts, parseScript } from './source-syntax.mjs';
import { sceneWriterArgument } from './scene-writer-display.mjs';
import { addSceneMarker, sceneGrammarMarkerPrefix, sceneMarkerPattern, sceneMarkerPrefix } from './scene-markers.mjs';

export const sceneRenderer = 'scripts/gameplay/scenewriting.js';
const sceneText = new Set(['scene-dialogue', 'scene-narration', 'scene-choice', 'calendar-choice',
  'duelist-tutorial-dialogue', 'duelist-tutorial-choice']);
const plainFields = new Set(['textContent', 'innerText']);
const htmlAttributes = /^(alt|title|aria-label|aria-description|placeholder)\s*=/i;
const controlLike = /[;|<>\\&`]|\$\{|[!?][a-z]|\b(?:altImg|altImage|emotion\s|expression\s)/i;
const proseControlLike = /[|<>\\`]|\$\{|[!?][a-z]|\b(?:altImg|altImage|emotion\s|(?:sp[12]|im[12]|altColor[12])\s)|;\s*(?:altName|altColor|special|spirits|im)\b|\bim\s[^;]*\.(?:jpg|png|webp);/iu;
const inlineProseSymbols = /(<3|&(?:#\d+|#x[\da-f]+|[a-z]\w*);)/giu;
// The dual renderer consumes this prefix before calling the ordinary speech renderer.
const dualPrefix = /^dual sp1 [\w-]+; sp2 [\w-]+;(?: (?:im[12]|altColor[12]) [^;]+;)*(?: [\w-]+)?$/u;

const escapeHtml = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const escapeAttribute = text => escapeHtml(text).replaceAll('"', '&quot;');
const jsString = text => JSON.stringify(text).replaceAll('<', '\\u003c');
const sceneWordToken = /^(?:[a-z]\w*[FL]|SCENE|\*[A-Za-z]+)$/u;

function renderScenePiece(text, binding, index, leading, trailing) {
  const followsWord = sceneWordToken.test(binding.pieces[index - 1]?.fixed ?? '');
  const precedesWord = sceneWordToken.test(binding.pieces[index + 1]?.fixed ?? '');
  const before = followsWord && !leading ? text.match(/^\s*/u)[0] : '';
  const after = precedesWord && !trailing ? text.match(/\s*$/u)[0] : '';
  return before + (binding.mode === 'scene-plain' ? text.trim() : escapeHtml(text.trim())) + after;
}

export function scriptBindings(path, source, sceneTemplates) {
  const scripts = /\.html?$/i.test(path) ? inlineScripts(source) : [{ code: source, start: 0 }];
  const literals = new Map();
  const writerLabels = new Map();
  const sceneQuasis = [];
  const htmlLiterals = [];
  for (const { code, start } of scripts) {
    fullAncestor(parseScript(code), (node, _, ancestors) => {
      const isTemplate = node.type === 'TemplateLiteral';
      if (!isTemplate && (node.type !== 'Literal' || typeof node.value !== 'string')) return;
      const parent = ancestors.at(-2);
      const { left } = parent ?? {};
      const displayProperty = left?.computed ? left.property.value : left?.property?.name;
      const directAssignment = parent?.type === 'AssignmentExpression' && parent.right === node &&
        left?.type === 'MemberExpression';
      if (!isTemplate && directAssignment && parent.operator === '=' && plainFields.has(displayProperty)) {
        literals.set(start + node.start + 1, start + node.end - 1);
      }
      if (!isTemplate && sceneWriterArgument(path, parent) === node) {
        writerLabels.set(start + node.start + 1, start + node.end - 1);
      }
      if (isTemplate && sceneTemplates.has(start + node.start)) {
        for (const quasi of node.quasis) sceneQuasis.push({ start: start + quasi.start, end: start + quasi.end });
      }
      if (directAssignment && displayProperty === 'innerHTML' && ['=', '+='].includes(parent.operator)) {
        const chunks = isTemplate ? node.quasis : [{ start: node.start + 1, end: node.end - 1 }];
        for (const chunk of chunks) htmlLiterals.push({
          start: start + chunk.start, end: start + chunk.end, quote: code[node.start],
        });
      }
    });
  }
  return { literals, writerLabels, htmlLiterals, sceneQuasis };
}

export function sceneHeartSymbol(row) {
  if (row.reason !== 'scene-dialogue' || !/^(?=[\s\S]*<3)(?:<3|[\s!?.,~])+$/u.test(row.raw)) return false;
  // Retain established bindings where punctuation sits beside a recognized heart token.
  const remainder = row.protectedTokens.toReversed().reduce((text, { offset, value }) =>
    text.slice(0, offset) + text.slice(offset + value.length), row.raw);
  return !remainder.trim() || controlLike.test(remainder);
}

function sceneParts(row, prose = false) {
  const pieces = [];
  let offset = 0;
  for (const token of row.protectedTokens) {
    if (token.offset < offset || !row.raw.startsWith(token.value, token.offset)) return;
    pieces.push({ text: row.raw.slice(offset, token.offset) }, { fixed: token.value });
    offset = token.offset + token.value.length;
  }
  pieces.push({ text: row.raw.slice(offset) });
  const parts = prose ? pieces.flatMap(piece => piece.fixed !== undefined ? [piece] :
    piece.text.split(inlineProseSymbols).map((text, i) => i % 2 ? { fixed: text } : { text })) : pieces;
  if (!parts.some(piece => piece.text?.trim())) return;
  if (parts.some(piece => piece.text && (prose ? proseControlLike : controlLike).test(piece.text))) return;
  return parts;
}

export function classify(row, source, scripts, protectedRows) {
  const reviewed = reviewedScenePieces(row);
  if (reviewed && source.slice(row.start, row.end) === row.raw) {
    let offset = row.start;
    const valid = reviewed.every(piece => {
      const start = offset;
      offset += (piece.text ?? piece.fixed).length;
      return !piece.text || scripts?.sceneQuasis.some(quasi => quasi.start <= start && offset <= quasi.end) &&
        !overlaps(protectedRows, start, offset);
    });
    if (valid) return { mode: 'scene', pieces: reviewed };
  }
  if (overlaps(protectedRows, row.start, row.end)) return;
  if (['html-text', 'html-display-attribute'].includes(row.reason) && !row.raw.includes('~~~')) {
    const native = /\.html?$/i.test(row.path) && !Object.keys(row.context).length;
    const literal = scripts?.htmlLiterals.find(span => span.start <= row.start && row.end <= span.end);
    if (native || literal) {
      const quote = literal?.quote;
      if (row.reason === 'html-text') return { mode: 'html-text', quote, pieces: [{ text: row.value ?? row.raw }] };
      const name = htmlAttributes.exec(row.raw)?.[1];
      if (name) return { mode: 'html-attribute', quote, name, pieces: [{ text: row.value }] };
    }
  }
  if (row.reason === 'javascript-display' && scripts?.literals.get(row.start) === row.end && !row.protectedTokens.length) {
    return { mode: 'js-literal', pieces: [{ text: row.value ?? row.raw }] };
  }
  if (row.reason === 'javascript-display' && scripts?.writerLabels?.get(row.start) === row.end && !row.protectedTokens.length) {
    const text = row.value ?? row.raw;
    if (/\p{L}/u.test(text) && !proseControlLike.test(text) && !/\bError code:/iu.test(text)) {
      return { mode: 'scene-writer-label', pieces: [{ text }] };
    }
  }
  if (sceneText.has(row.reason) && /\.js$/i.test(row.path)) {
    const start = source.lastIndexOf('\n', row.start - 1) + 1;
    const end = source.indexOf('\n', row.end);
    const line = source.slice(start, end < 0 ? undefined : end);
    const prefix = source.slice(start, row.start);
    const lead = prefix.trim();
    const dual = /^dual\s/iu.test(lead);
    if (line.includes('${') || /^bar\s/iu.test(lead) || !lead ||
        dual && (row.reason !== 'scene-dialogue' || !dualPrefix.test(lead))) return;
    const calendarChoice = row.reason === 'calendar-choice';
    if (calendarChoice && (row.context.called !== 'nnn2026Day' || !/^\s*choice\s/.test(line) ||
        !/^\s*>\s*[^|>]+(?:\||$)/.test(line.slice(row.end - start)))) return;
    if (row.reason === 'scene-choice' && (!/^\s*(?:button|func)\s/.test(line) || !line.includes(';'))) return;
    if (!scripts?.sceneQuasis.some(quasi => quasi.start <= row.start && row.end <= quasi.end)) return;
    const prose = (row.reason === 'scene-dialogue' || row.reason === 'scene-narration') &&
      /^(?:scripts\/characters\/|scripts\/gameplay\/encounters\.js$)/u.test(row.path);
    const pieces = sceneParts(row, prose);
    if (pieces) return { mode: calendarChoice ? 'scene-plain' : 'scene', pieces };
  }
}

export function overlaps(ranges, start, end) {
  let low = 0;
  let high = ranges.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (ranges[mid].end <= start) low = mid + 1;
    else high = mid;
  }
  return ranges[low]?.start < end;
}

function encodeHtmlFragment(html, quote) {
  if (!quote) return html;
  const escaped = JSON.stringify(html).slice(1, -1);
  if (quote === "'") return escaped.replaceAll("'", "\\'");
  if (quote === '`') return escaped.replaceAll('`', '\\`').replaceAll('${', '\\${');
  return escaped;
}

export function validateTextParts(row, binding, translated) {
  const editable = binding.pieces.filter(piece => piece.text?.trim());
  // A literal copy of the verified source is a no-op, including its original whitespace.
  if (translated.length === editable.length && translated.every((text, index) => text === editable[index].text)) {
    return editable;
  }
  if (translated.length !== editable.length ||
      translated.some(text => typeof text !== 'string' || !text.trim() ||
        /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u.test(text) || text.includes(sceneMarkerPrefix) ||
        !text.isWellFormed())) throw new Error(`Invalid translated text parts for ${row.id}`);
  return editable;
}

export function sceneAllowsPlayerForms(row, binding) {
  return sceneText.has(row.reason) && ['scene', 'scene-plain'].includes(binding.mode) ||
    binding.mode === 'scene-transition' && ['trans', 'mtrans'].includes(row.context.command) ||
    binding.mode === 'character-display' && row.context.scope === 'achievement' && row.context.field === 'description';
}

export function playerFormDisplay(row, binding, forms, markers, grammarMarkers) {
  const original = binding.original;
  if (binding.pieces.map(piece => piece.text ?? piece.fixed).join('') !== original) {
    throw new Error(`Player form display pieces do not match the source: ${row.id}`);
  }
  const edits = buildPlayerFormEdits({ ...row, start: 0, end: original.length }, binding, forms, markers, grammarMarkers);
  let offset = 0;
  let html = '';
  for (const edit of edits) {
    html += original.slice(offset, edit.start) + edit.value;
    offset = edit.end;
  }
  return [binding.key, { html: html + original.slice(offset) }];
}

export function buildPlayerFormEdits(row, binding, forms, markers, grammarMarkers) {
  if (!sceneAllowsPlayerForms(row, binding) || !forms || Object.keys(forms).length !== 2) {
    throw new Error(`Invalid player forms: ${row.id}`);
  }
  const grammar = binding.playerFormTokens ?? [];
  const forbidden = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u;
  function validGrammar(text) {
    return typeof text === 'string' && text.isWellFormed() && !forbidden.test(text) &&
      !text.includes(sceneMarkerPrefix) && !text.includes(sceneGrammarMarkerPrefix);
  }
  for (const key of ['masc', 'fem']) {
    const form = forms[key];
    if (!form || !Array.isArray(form.text) || !Array.isArray(form.grammar) ||
        form.grammar.length !== grammar.length || !form.grammar.every(validGrammar) ||
        form.text.some(text => typeof text === 'string' && text.includes(sceneGrammarMarkerPrefix))) {
      throw new Error(`Invalid ${key} player form or grammar slots: ${row.id}`);
    }
    validateTextParts(row, binding, form.text);
  }
  const edits = [];
  const render = binding.mode === 'scene-plain' ? text => text.trim() : text => escapeHtml(text.trim());
  let offset = row.start;
  let textIndex = 0;
  let grammarIndex = 0;
  for (const [index, piece] of binding.pieces.entries()) {
    const original = piece.text ?? piece.fixed;
    const end = offset + original.length;
    if (piece.text?.trim()) {
      const { masc, fem } = forms;
      const male = masc.text[textIndex];
      const female = fem.text[textIndex++];
      if (male !== original || female !== original) {
        const leading = original.match(/^\s*/u)[0];
        const trailing = original.match(/\s*$/u)[0];
        const marker = addSceneMarker(markers, { masc: renderScenePiece(male, binding, index, leading, trailing),
          fem: renderScenePiece(female, binding, index, leading, trailing), original: render(original) });
        edits.push({ start: offset, end, value: leading + marker + trailing });
      }
    } else if (grammar[grammarIndex]?.piece === index) {
      const { nickname, pronoun } = grammar[grammarIndex];
      const id = grammarMarkers.size + 1;
      const base = sceneGrammarMarkerPrefix + id;
      const spaced = original === ' I ';
      const grammarText = text => spaced ? ' ' + (text.trim() ? `${render(text)} ` : '') : render(text);
      grammarMarkers.set(id, { masc: grammarText(forms.masc.grammar[grammarIndex]), fem: grammarText(forms.fem.grammar[grammarIndex]),
        nickname, pronoun, ...(spaced && { hidden: ' ' }) });
      grammarIndex++;
      // The original token remains between the delimiters for the stock form and nickname expansion.
      edits.push({ start: offset, end: offset, value: base + 'A__' }, { start: end, end, value: base + 'Z__' });
    }
    offset = end;
  }
  return edits;
}

export function buildEdits(row, binding, translated, markers) {
  const editable = validateTextParts(row, binding, translated);
  if (translated.every((text, index) => text === editable[index].text)) return [];
  if (row.reason === 'scene-credits' && translated.some(text => /[|]|^\s*#\s/u.test(text))) {
    throw new Error(`Changed calendar credit delimiters: ${row.id}`);
  }

  const [text] = translated;
  const { start, end } = row;
  if (binding.mode === 'html-text') {
    const before = row.raw.match(/^\s*/u)[0];
    const after = row.raw.match(/\s*$/u)[0];
    return [{ start, end, value: before + encodeHtmlFragment(escapeHtml(text.trim()), binding.quote) + after }];
  }
  if (['html-text-fixed', 'egg-dialogue', 'mod-editor-tooltip'].includes(binding.mode)) {
    const edits = [];
    let offset = start;
    let index = 0;
    for (const piece of binding.pieces) {
      const original = piece.text ?? piece.fixed;
      if (piece.text?.trim()) {
        const replacement = translated[index++];
        if (replacement !== original) {
          const leading = original.match(/^\s*/u)[0];
          const trailing = original.match(/\s*$/u)[0];
          const value = leading + encodeHtmlFragment(escapeHtml(replacement.trim()), binding.quote) + trailing;
          edits.push({ start: offset, end: offset + original.length, value });
        }
      }
      offset += original.length;
    }
    return edits;
  }
  if (binding.mode === 'html-attribute') {
    return [{ start, end, value: encodeHtmlFragment(`${binding.name}="${escapeAttribute(text)}"`, binding.quote) }];
  }
  if (binding.mode === 'js-message') {
    if (binding.plain && /[<>]/u.test(text)) throw new Error(`Unexpected markup in plain UI message: ${row.id}`);
    if (JSON.stringify(messageSlots(text)) !== JSON.stringify(binding.placeholders)) {
      throw new Error(`Changed format placeholders for ${row.id}`);
    }
    const original = editable[0].text;
    const value = original.match(/^\s*/u)[0] + text.trim() + original.match(/\s*$/u)[0];
    return [{ start: start - 1, end: end + 1, value: jsString(value) }];
  }
  if (binding.mode === 'js-label-parts') {
    return binding.staticSpans.map(({ start, end, quote, index, attribute }) => {
      const original = editable[index].text;
      const leading = original.match(/^\s*/u)[0], trailing = original.match(/\s*$/u)[0];
      const target = translated[index].trim();
      return { start, end, value: leading + encodeHtmlFragment(attribute ? escapeAttribute(target) : target, quote) + trailing };
    });
  }
  if (binding.mode === 'duelist-refusal-fallback') {
    if (/[<>]/u.test(text) || messageSlots(text).length) throw new Error(`Unexpected markup in Duelist reason: ${row.id}`);
    return [{ start, end, value: ',\n    ' + jsString(row.context.key) + ': ' + jsString(text.trim()) }];
  }
  if (binding.mode === 'js-literal') return [{ start: start - 1, end: end + 1, value: jsString(text) }];
  if (binding.mode === 'scene-writer-label') {
    const marker = addSceneMarker(markers, escapeHtml(text));
    return [{ start: start - 1, end: end + 1, value: jsString(marker) }];
  }
  if (binding.mode === 'scene-writer-fragment') {
    const leading = row.raw.match(/^\s*/u)[0];
    const trailing = row.raw.match(/\s*$/u)[0];
    const marker = addSceneMarker(markers, escapeHtml(text.trim()));
    return [{ start, end, value: leading + marker + trailing }];
  }

  const edits = [];
  let offset = start;
  let targetIndex = 0;
  for (const [index, piece] of binding.pieces.entries()) {
    const original = piece.text ?? piece.fixed;
    if (piece.text?.trim()) {
      const target = translated[targetIndex++];
      if (target !== original) {
        const leading = original.match(/^\s*/u)[0];
        const trailing = original.match(/\s*$/u)[0];
        const marker = addSceneMarker(markers, renderScenePiece(target, binding, index, leading, trailing));
        edits.push({ start: offset, end: offset + original.length, value: leading + marker + trailing });
      }
    }
    offset += original.length;
  }
  return edits;
}

export function rendererEdits(source, markers, gatheringMarkers = new Map(), diggyScene = false, dynamicMarkers = new Map(), grammarMarkers = new Map(), locale) {
  const tree = parseScript(source);
  const renderer = tree.body.find(node => node.type === 'FunctionDeclaration' && node.id.name === 'replaceCodenames');
  const last = renderer?.body.body.at(-1);
  if (renderer?.params[0]?.name !== 'text' || last?.type !== 'ReturnStatement' ||
      last.argument?.type !== 'Identifier' || last.argument.name !== 'text' || source.includes(sceneMarkerPrefix) ||
      source.includes(gatheringMarkerPrefix) || source.includes('__VND__') || source.includes(dynamicSceneMarkerPrefix) ||
      source.includes(sceneGrammarMarkerPrefix)) {
    throw new Error('Unexpected Syrup Town v14 scene renderer');
  }
  const { dictionaries, display } = sceneDisplayLookup(markers, {
    gatheringMarkers, diggyScene, dynamicMarkers, grammarMarkers, gender: 'data.player.gender', town: true, locale,
  });
  return [
    { start: renderer.start, end: renderer.start, value: dictionaries.join('\n') + '\n\n' },
    { start: last.argument.start, end: last.argument.end, value: display },
  ];
}

export function duelistSceneRendererEdits(source, markers, grammarMarkers) {
  const declaration = duelistSceneFunction(source);
  const renderer = declaration.expression.right.body.body.find(node => node.type === 'FunctionDeclaration' && node.id.name === 'names');
  const argument = renderer?.body.body.at(-1)?.argument;
  if (!argument || renderer.params[0]?.name !== 's' || source.includes(sceneMarkerPrefix) || source.includes(sceneGrammarMarkerPrefix)) {
    throw new Error('Unexpected v14 Duelist scene renderer');
  }
  const { dictionaries, display } = sceneDisplayLookup(markers, { grammarMarkers,
    gender: 'typeof data !== "undefined" && data.player ? data.player.gender : "masc"' });
  const helper = `const vnrDuelistSceneText = (() => {\n${dictionaries.join('\n')}\n` +
    `return text => ${display};\n})();\n\n`;
  return [
    { start: declaration.start, end: declaration.start, value: helper },
    { start: argument.start, end: argument.start, value: 'vnrDuelistSceneText(' },
    { start: argument.end, end: argument.end, value: ')' },
  ];
}

const russianScenePronouns = [
  'я меня мне мной мною ты тебя тебе тобой тобою мы нас нам нами вы вас вам вами',
  'он она оно они его ему им ею ей её ее их ими него нему нём нем неё нее ней нею них ним ними себя себе собой собою',
  'мой моя мою моё мое мои моего моей моему моим моих моими твой твоя твою твоё твое твои твоего твоей твоему твоим твоих твоими',
  'наш наша нашу наше наши нашего нашей нашему нашим наших нашими ваш ваша вашу ваше ваши вашего вашей вашему вашим ваших вашими',
  'свой своя свою своё свое свои своего своей своему своим своих своими',
  'этот эта эту это эти этого этой этому этом этим этих этими тот та ту то те того той тому том тем тех теми',
  'кто кого кому кем ком что чего чему чем какой какая какое какие какую чей чья чьё чье чьи',
  'который которая которое которые которую которого которой которому котором которым которых которыми',
  'кто-то что-то кто-нибудь что-нибудь кто-либо что-либо никто ничто никого ничего некто нечто',
  'все всё вся всея весь всего всех всеми каждый каждая каждое каждые кого-нибудь кому-нибудь',
].join(' ').split(' ');

function vnrRuSceneVoice(label, source) {
  if (typeof label !== 'string' || typeof data === 'undefined' || !data.player || source.includes('onclick')) return label;
  if (data.player.pronouns == true) {
    const withoutPronouns = label.replace(/[\p{L}\p{M}\p{N}_-]+[ \t]*/gu, word =>
      vnrRuScenePronouns.has(word.trimEnd().toLowerCase()) ? '' : word);
    if (withoutPronouns !== label) label = withoutPronouns.replace(/[ \t]+([.!?,…:;])/g, '$1');
  }
  if (data.player.uwu == true) {
    label = label.replace(/(?<!\p{L})что(?!\p{L})/giu, word => (word[0] === 'Ч' ? 'Ш' : 'ш') + word.slice(1))
      .replace(/[Рр]/g, letter => letter === 'Р' ? 'Л' : 'л');
  }
  return label;
}

function sceneDisplayLookup(markers, { gatheringMarkers, diggyScene, dynamicMarkers, grammarMarkers, gender, town, locale }) {
  const dictionary = jsString(Object.fromEntries(markers));
  const dictionaries = [`const vnRevivalLines = ${dictionary};`];
  const russianVoice = town && locale === 'ru';
  if (russianVoice) dictionaries.push(`const vnrRuScenePronouns = new Set(${jsString([...new Set(russianScenePronouns)])});`, vnrRuSceneVoice.toString());
  const voiced = expression => russianVoice ? `vnrRuSceneVoice(${expression}, text)` : expression;
  const patterns = [sceneMarkerPattern.source];
  const branches = [];
  if (gatheringMarkers?.size) {
    dictionaries.push(`const vnRevivalGathering = ${jsString(Object.fromEntries(gatheringMarkers))};`);
    patterns.push('__VNG_(?<gathering>\\d+)A__(?<name>[\\s\\S]*?)__VNG_\\k<gathering>Z__');
    const phrase = voiced('vnRevivalGathering[groups.gathering]');
    branches.push(`if (groups.gathering) return ${phrase}?.replace("{character}", () => groups.name) ?? marker;`);
  }
  if (dynamicMarkers?.size) {
    dictionaries.push(`const vnRevivalDynamicScenes = ${jsString(Object.fromEntries(dynamicMarkers))};`);
    patterns.push('__VNDS_(?<dynamic>\\d+)A__(?<values>[\\s\\S]*?)__VNDS_\\k<dynamic>Z__');
    branches.push('if (groups.dynamic) {\n' +
      '      const values = groups.values.split("__VNDS_" + groups.dynamic + "S__");\n' +
      `      const message = ${voiced('vnRevivalDynamicScenes[groups.dynamic]')};\n` +
      '      if (!message || (message.match(/\\{arg\\d+\\}/g) ?? []).length !== values.length) return marker;\n' +
      '      return message.replace(/\\{arg(\\d+)\\}/g, (_, index) => values[Number(index) - 1]);\n' +
      '    }');
  }
  if (diggyScene) {
    patterns.push('__VND__');
    branches.push('if (marker === "__VND__" && typeof vnrDiggySceneText === "string") return vnrDiggySceneText;');
  }
  if (grammarMarkers?.size) {
    dictionaries.push(`const vnRevivalPlayerGrammar = ${jsString(Object.fromEntries(grammarMarkers))};`);
    patterns.push(`${sceneGrammarMarkerPrefix}(?<grammar>\\d+)A__(?<stockForm>[\\s\\S]*?)${sceneGrammarMarkerPrefix}\\k<grammar>Z__`);
    branches.push('if (groups.grammar) {\n' +
      '      const form = vnRevivalPlayerGrammar[groups.grammar];\n' +
      (town ? '      if (!form || (form.nickname && data.player.nickname != null)) return groups.stockForm;\n' :
        '      if (!form) return groups.stockForm;\n') +
      `      const gender = ${gender};\n` +
      '      if (gender !== "masc" && gender !== "fem") return groups.stockForm;\n' +
      (town ? '      if (form.pronoun && data.player.pronouns == true && !text.includes("onclick")) return form.hidden ?? "";\n' : '') +
      `      return ${voiced('form[gender]')};\n` +
      '    }');
  }
  const hasForms = [...markers.values()].some(value => typeof value === 'object');
  const ordinary = hasForms ? 'const label = vnRevivalLines[marker];\n' +
    `    if (!label || typeof label === "string") return ${voiced('label ?? marker')};\n` +
    `    const gender = ${gender};\n` +
    `    return ${voiced('gender === "fem" ? label.fem : gender === "masc" ? label.masc : label.original')};`
    : `return ${voiced('vnRevivalLines[marker] ?? marker')};`;
  const display = `text.replace(/${patterns.join('|')}/g, (marker, ...captures) => {\n` +
    `    const groups = captures.at(-1);\n    ${branches.join('\n    ')}\n` +
    `    ${ordinary}\n  })`;
  return { dictionaries, display };
}

export function validateSyntax(path, source) {
  if (/\.js$/i.test(path)) parseScript(source);
  else {
    parseFragment(source);
    for (const { code } of inlineScripts(source)) parseScript(code);
  }
}
