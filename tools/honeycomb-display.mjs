import { fullAncestor } from 'acorn-walk';
import { parseScript } from './source-syntax.mjs';

const directory = 'scripts/misc/honeycomb';
export const honeycombEffects = `${directory}/honeycomb-effects.js`;
export const honeycombCards = `${directory}/honeycomb-content-cards.js`;

const keyOf = property => property.type === 'Property' && !property.computed && property.kind === 'init'
  ? property.key.name ?? property.key.value : undefined;
const member = (node, object, property) => node?.type === 'MemberExpression' && !node.computed &&
  node.object.name === object && node.property.name === property;
const string = node => node.type === 'Literal' && typeof node.value === 'string';

export function* alternatives(node) {
  if (node.type === 'ConditionalExpression') {
    yield* alternatives(node.consequent);
    yield* alternatives(node.alternate);
  } else {
    yield node;
  }
}

function alwaysString(node) {
  if (string(node) || node.type === 'TemplateLiteral') return true;
  if (node.type === 'ConditionalExpression') return alwaysString(node.consequent) && alwaysString(node.alternate);
  return node.type === 'BinaryExpression' && node.operator === '+' && (alwaysString(node.left) || alwaysString(node.right));
}

function stringSpine(node, leadingConditional) {
  if (string(node)) return [node];
  if (leadingConditional && node.type === 'ConditionalExpression' && alwaysString(node)) {
    return [node];
  }
  if (node.type !== 'BinaryExpression' || node.operator !== '+') return;
  const left = stringSpine(node.left, leadingConditional);
  if (left) return [...left, node.right];
  // Preserve any arithmetic before the first string conversion as one operand.
  if (string(node.right)) return [node.left, node.right];
}

export function messageFor(node, source, punctuation = false) {
  if (node.type !== 'TemplateLiteral' && !string(node) &&
      !(node.type === 'BinaryExpression' && node.operator === '+')) return;
  const staticSpans = [];
  const operands = [];
  const skeleton = [];
  const staticText = [];
  function addText(text, start, end) {
    skeleton.push(text);
    staticText.push(text);
    staticSpans.push({ start, end });
  }
  function addOperand(expression) {
    operands.push({
      start: expression.start, end: expression.end, expression: source.slice(expression.start, expression.end),
    });
    skeleton.push(`{arg${operands.length}}`);
  }
  if (node.type === 'TemplateLiteral') {
    node.quasis.forEach((quasi, index) => {
      addText(quasi.value.cooked ?? quasi.value.raw, quasi.start, quasi.end);
      if (node.expressions[index]) addOperand(node.expressions[index]);
    });
  } else {
    const terms = stringSpine(node, punctuation === 'leading-conditional' || punctuation === 'reviewed');
    if (!terms) return;
    for (const term of terms) {
      if (string(term)) addText(term.value, term.start + 1, term.end - 1);
      else addOperand(term);
    }
  }
  const text = skeleton.join('');
  const plain = staticText.join('');
  // Keep standalone keyword lines and existing marker syntax on the source path.
  const separator = punctuation === 'reviewed' ? operands.length >= 1 :
    punctuation === 'leading-conditional' ? operands.length >= 2 :
    punctuation === 'spaces' ? /^ +$/u.test(plain) && operands.length >= 2 :
    punctuation && plain === ': ' && operands.length === 2;
  if ((!/\p{L}/u.test(plain) && !separator) || /[{}⟨⟩\r\n]/u.test(plain) ||
      /^\s*(?:Token|Instantly Triggers|Innate|Retain|Exhaust|Ephemeral|Overheat)\.\s*$/.test(plain)) return;
  return { text, staticSpans, operands };
}

function descriptorBindings(source, table, fields, namespace, path = honeycombEffects, reviews = new Map()) {
  if (/\bvnrHc/.test(source)) {
    throw new Error('Honeycomb display helper names already exist');
  }
  const definitions = [];
  fullAncestor(parseScript(source), node => {
    if (node.type === 'AssignmentExpression' && node.operator === '=' && member(node.left, 'honeycomb', table) &&
        node.right.type === 'ArrayExpression') definitions.push(...node.right.elements);
    if (node.type === 'CallExpression' && node.callee.type === 'MemberExpression' && !node.callee.computed &&
        node.callee.property.name === 'push' && member(node.callee.object, 'honeycomb', table)) {
      definitions.push(...node.arguments);
    }
  });
  const bindings = [];
  const codes = new Set();
  for (const definition of definitions) {
    if (definition?.type !== 'ObjectExpression') continue;
    const code = definition.properties.find(property => keyOf(property) === 'index')?.value;
    if (!code || !string(code) || codes.has(code.value)) continue;
    // findDefinition returns the first matching entry, even if it has no descriptor.
    codes.add(code.value);
    for (const field of fields) {
      const describe = definition.properties.find(property => keyOf(property) === field)?.value;
      if (describe?.type !== 'FunctionExpression' || describe.async || describe.generator) continue;
      const candidates = [];
      fullAncestor(describe.body, (node, _, ancestors) => {
        if (node.type === 'ReturnStatement' && node.argument &&
            !ancestors.slice(0, -1).some(ancestor => ['FunctionExpression', 'FunctionDeclaration', 'ArrowFunctionExpression'].includes(ancestor.type))) {
          candidates.push(...alternatives(node.argument));
        }
      });
      for (const [ordinal, node] of candidates.sort((a, b) => a.start - b.start).entries()) {
        const kind = table === 'valueArray' ? 'value' : table === 'conditionArray' ? 'condition' : 'effect';
        const id = `${namespace}:${code.value}:${kind !== 'effect' ? `${field}:` : ''}${ordinal + 1}`;
        const review = reviews.get(id);
        let expression = node;
        const normalize = review === 'normalized';
        if (normalize) {
          const call = node.type === 'CallExpression' && node.callee.type === 'MemberExpression' && !node.callee.computed &&
            node.callee.property.name === 'replace' && node.arguments.length === 2 &&
            node.arguments[0].regex?.pattern === '\\s+' && node.arguments[0].regex.flags === 'g' &&
            node.arguments[1].value === ' ';
          if (!call) throw new Error('Unexpected Honeycomb normalization: ' + id);
          expression = node.callee.object;
        }
        const message = messageFor(expression, source, normalize ? false : review);
        if (!message) continue;
        bindings.push({
          row: {
            id, path, start: node.start, end: node.end,
            line: node.loc.start.line, reason: `honeycomb-${kind}-display-message`,
            context: kind === 'effect' ? { effect: code.value } : { [kind]: code.value, field },
          },
          binding: {
            mode: 'honeycomb-effect-display', pieces: [{ text: message.text }], staticSpans: message.staticSpans,
            operands: message.operands, placeholders: message.operands.map((_, index) => `{arg${index + 1}}`),
            ...(normalize && { normalize }),
          },
        });
      }
    }
  }
  return bindings;
}

export function honeycombDescriptionBindings(source) {
  return descriptorBindings(source, 'effectArray', ['describe'], 'honeycomb-effect');
}

export function honeycombValueBindings(source) {
  return descriptorBindings(source, 'valueArray', ['describe', 'describePer'], 'honeycomb-value');
}

export function honeycombLeadingDescriptors(source, leading) {
  return honeycombReviewedDescriptors(source, new Map([...leading].map(id => [id, 'leading-conditional'])));
}

export function honeycombReviewedDescriptors(source, reviews) {
  return [
    ...descriptorBindings(source, 'effectArray', ['describe'], 'honeycomb-effect', honeycombEffects, reviews),
    ...descriptorBindings(source, 'valueArray', ['describe', 'describePer'], 'honeycomb-value', honeycombEffects, reviews),
  ].filter(({ row }) => reviews.has(row.id));
}

export function honeycombConditionBindings(path, source) {
  return descriptorBindings(source, 'conditionArray', ['describe', 'unmet'], 'honeycomb-condition', path);
}

// The original card text runs first. Replace only proven, nonoverlapping matches.
// If English assembly changes or two branches produce indistinguishable English,
// leave those ranges in their original form.
export function vnrHcMatchEdits(original, frames, phrase = false) {
  const groups = new Map();
  for (const frame of frames) {
    if (!frame.english.trim()) continue;
    const group = groups.get(frame.english);
    if (group) {
      group.count++;
      if (group.localized !== frame.localized) group.ambiguous = true;
    } else groups.set(frame.english, { localized: frame.localized, count: 1 });
  }
  const edits = [];
  const boundary = phrase ? /[\s.,:;!?()[\]'"×+-]/u : /\s/u;
  for (const [english, group] of groups) {
    if (group.ambiguous || english === group.localized) continue;
    const ranges = [];
    let offset = 0;
    let at;
    while ((at = original.indexOf(english, offset)) !== -1) {
      const end = at + english.length;
      offset = end;
      // The descriptor starts on a phrase boundary and ends before the next one.
      if ((at === 0 || boundary.test(original[at - 1]) || phrase && /^\s/u.test(english)) &&
          (end === original.length || boundary.test(original[end]) || phrase && /\s$/u.test(english))) {
        ranges.push({ start: at, end, value: group.localized });
      }
    }
    if (ranges.length === group.count) edits.push(...ranges);
  }
  edits.sort((a, b) => a.start - b.start || a.end - b.end);
  const disjoint = [];
  let overlapEnd = -1;
  for (let index = 0; index < edits.length; index++) {
    const edit = edits[index];
    const overlaps = edit.start < overlapEnd || (edits[index + 1]?.start ?? Infinity) < edit.end;
    overlapEnd = Math.max(overlapEnd, edit.end);
    if (!overlaps) disjoint.push(edit);
  }
  return disjoint;
}

export function vnrHcApplyEdits(original, edits, offset = 0) {
  let output = '';
  let cursor = 0;
  for (const edit of edits) {
    output += original.slice(cursor, edit.start - offset) + edit.value;
    cursor = edit.end - offset;
  }
  return output + original.slice(cursor);
}

export function vnrHcFinish(original, frames, phrase = false) {
  return vnrHcApplyEdits(original, vnrHcMatchEdits(original, frames, phrase));
}

export function vnrHcCapture(values, index, value) {
  if (values) values[index] = value;
  return value;
}

export function vnrHcDescribe(recipe, english, values, frames, stock, variants = [], fragment = false, normalize = false) {
  if (frames && values?.every(value => value === null || ['string', 'number', 'boolean', 'undefined'].includes(typeof value))) {
    const selected = variants.find(([index, original]) => values[index] === original);
    const format = selected?.[2] ?? recipe;
    if (format === null) return english;
    const operands = values.map(String);
    if (frames.phrase && frames.length && stock !== undefined) {
      const spans = [];
      let offset = 0;
      const assembled = stock.split(/(\{arg[0-9]+\})/g).map((part, i) => {
        const index = i % 2 ? Number(part.slice(4, -1)) - 1 : -1;
        const text = index >= 0 ? operands[index] : part;
        const start = offset;
        offset += text.length;
        if (index >= 0) spans.push({ index, start, end: offset });
        return text;
      }).join('');
      if ((normalize ? assembled.replace(/\s+/g, ' ') : assembled) === english) {
        const edits = vnrHcMatchEdits(assembled, frames, true);
        const consumed = new Set();
        for (const { index, start, end } of spans) {
          const operandEdits = edits.filter(edit => edit.start >= start && edit.end <= end);
          operands[index] = vnrHcApplyEdits(operands[index], operandEdits, start);
          if (fragment) for (const edit of operandEdits) consumed.add(assembled.slice(edit.start, edit.end));
        }
        if (fragment) {
          for (let index = frames.length - 1; index >= 0; index--) {
            if (consumed.has(frames[index].english)) frames.splice(index, 1);
          }
        }
      }
      if (!fragment) frames.length = 0;
    }
    const localized = format.replace(/\{arg([0-9]+)\}/g, (_, index) => {
      const operand = operands[Number(index) - 1];
      return normalize ? operand.replace(/\s+/g, ' ') : operand;
    });
    frames.push({ english, localized });
  }
  return english;
}

export function validateDescriptionPlaceholders(row, binding, translated, pattern = /\{arg[0-9]+\}/g) {
  const matches = translated.match(pattern) ?? [];
  if (JSON.stringify([...matches].sort()) !== JSON.stringify([...binding.placeholders].sort()) ||
      /[{}⟨⟩]/u.test(translated.replace(pattern, ''))) {
    throw new Error(`Changed Honeycomb format placeholders or injected markup: ${row.id}`);
  }
}

export function descriptionEdits(row, binding, translated, variants = []) {
  const changed = translated !== binding.pieces[0].text;
  if (!changed && !variants.length) return [];
  if (changed) validateDescriptionPlaceholders(row, binding, translated);
  const original = binding.pieces[0].text;
  const fragment = binding.fragment === true;
  const text = fragment && changed
    ? original.match(/^\s*/u)[0] + translated.trim() + original.match(/\s*$/u)[0] : translated;
  const expression = JSON.stringify(changed ? text : null).replaceAll('<', '\\u003c');
  const stock = JSON.stringify(binding.pieces[0].text).replaceAll('<', '\\u003c');
  const alternatives = variants.length || fragment || binding.normalize ? ', ' + JSON.stringify(variants).replaceAll('<', '\\u003c') : '';
  const options = alternatives + (binding.normalize ? ', false, true' : fragment ? ', true' : '');
  const edits = [{ start: row.start, end: row.start, order: fragment ? 1 : 0,
    value: '(() => { const vnrHcValues = vnrHcFrames ? [] : null; const vnrHcEnglish = (' }];
  for (const [index, { start, end }] of binding.operands.entries()) {
    edits.push({ start, end: start, order: fragment ? 2 : 0, value: `vnrHcCapture(vnrHcValues, ${index}, (` });
    edits.push({ start: end, end, order: fragment ? -2 : 0, value: '))' });
  }
  edits.push({ start: row.end, end: row.end, order: fragment ? -1 : 0,
    value: `); return vnrHcDescribe(${expression}, vnrHcEnglish, vnrHcValues, vnrHcFrames, ${stock}${options}); })()` });
  return edits;
}

export function vnrHcKeywordPrefix(original, keywords) {
  const breakAt = original.indexOf('\n');
  if (breakAt < 0) return 0;
  const first = original.slice(0, breakAt).trim();
  const terms = first.match(/[^.]+\./g) ?? [];
  return terms.length && terms.join('') === first &&
    terms.every(item => keywords.includes(item.trim().slice(0, -1))) ? breakAt + 1 : 0;
}

export function vnrHcGeneratedText(original, generated, frames, keywords) {
  if (!generated || !frames.length) return original;
  const start = original.startsWith(generated) ? 0 : vnrHcKeywordPrefix(original, keywords);
  const end = start + generated.length;
  if (!original.startsWith(generated, start) || (end < original.length && !/\s/u.test(original[end]))) return original;
  return original.slice(0, start) + vnrHcFinish(generated, frames) + original.slice(end);
}

export function vnrHcRenderAuthored(original, english, localized, keywords) {
  // Ignore the original layout's keyword prefix in the captured terminal text.
  const core = english.slice(vnrHcKeywordPrefix(english, keywords));
  if (!core || core === localized) return original;
  return vnrHcGeneratedText(original, core, [{ english: core, localized }], keywords);
}

export function vnrHcRenderNote(original, english, localized) {
  const ending = '\n' + english;
  return original.endsWith(ending) ? original.slice(0, -ending.length) + '\n' + localized : original;
}

export function holderTokenEdits(cards, locale) {
  const signature = 'honeycomb.cardTextTokens = function (text, live, markup, resolved';
  const sentence = 'return startsSentence ? name.charAt(0).toUpperCase() + name.slice(1) : name;';
  function locate(anchor) {
    const at = cards.indexOf(anchor);
    if (at < 0 || at !== cards.lastIndexOf(anchor)) throw new Error(`Unexpected Honeycomb holder token renderer: ${anchor}`);
    return at;
  }
  const signatureEnd = locate(signature) + signature.length;
  const at = locate(sentence);
  return [{ start: signatureEnd, end: signatureEnd, value: ', vnrHcDisplayHolder' },
    { start: at, end: at, value: `if (vnrHcDisplayHolder === true) {
      const localized = holderArray.length > 0
        ? honeycomb.vnrHcEntityName?.(holderArray[0]) ?? name
        : honeycomb.vnrHcPreviewText(["holder-word", statusIndex], name);
      if (localized !== name) {
        const head = localized[Symbol.iterator]().next().value;
        return startsSentence && head ? head.toLocaleUpperCase(${JSON.stringify(locale)}) + localized.slice(head.length) : localized;
      }
    }
    ` }];
}

export function descriptionRendererEdits(effects, cards, authored = [],
  { patchCards = true, previews = [], nested = false, holderNames = false, optionLists = false, locale = 'en' } = {}) {
  const anchor = 'honeycomb.effectArray = [';
  const start = effects.indexOf(anchor);
  const markup = 'var markup = honeycomb.escapeText(honeycomb.cardText(resolved, live, true));';
  const at = cards.indexOf(markup);
  const markupSignature = 'honeycomb.cardTextMarkup = function (resolved, live';
  const signature = cards.indexOf(markupSignature);
  const printer = patchCards && parseScript(cards).body.find(statement =>
    statement.expression?.type === 'AssignmentExpression' && member(statement.expression.left, 'honeycomb', 'cardText'),
  )?.expression.right;
  const generated = printer?.body?.body?.find(statement =>
    statement.type === 'VariableDeclaration' && statement.declarations.some(declaration =>
      declaration.id.name === 'generated' && declaration.init?.type === 'CallExpression' &&
      member(declaration.init.callee, 'honeycomb', 'describeEffectArray')),
  );
  const textAnchor = 'return honeycomb.cardTextLayout(honeycomb.cardTextTokens(resolved.text, live, markup, resolved));';
  const authoredAt = cards.indexOf(textAnchor);
  const captureAuthored = authored.length > 0 || holderNames;
  if (captureAuthored && (authoredAt < 0 || authoredAt !== cards.lastIndexOf(textAnchor))) {
    throw new Error('Unexpected Honeycomb hand-authored card text renderer');
  }
  if (start < 0 || start !== effects.lastIndexOf(anchor) ||
      (patchCards && (!generated || at < 0 || at !== cards.lastIndexOf(markup) ||
        signature < 0 || signature !== cards.lastIndexOf(markupSignature) ||
        cards[signature + markupSignature.length] !== ')'))) {
    throw new Error('Unexpected Honeycomb generated card text renderer');
  }
  const call = 'honeycomb.cardText(resolved, live, true)';
  const from = at + markup.indexOf(call);
  const authoredCall = authoredAt + 'return '.length;
  const authoredEnd = authoredAt + textAnchor.length - 1;
  const nestedEdits = [];
  if (nested) {
    for (const call of ['definition.describe(value)', 'definition.describePer(value)',
      'definition.describe(condition)', 'definition.describe(entry, entryContext)']) {
      const at = effects.indexOf(call);
      if (at < 0 || at !== effects.lastIndexOf(call)) throw new Error(`Unexpected Honeycomb phrase caller: ${call}`);
      nestedEdits.push({ start: at, end: at, value: 'vnrHcPhrase(() => ' },
        { start: at + call.length, end: at + call.length, value: ')' });
    }
  }
  return {
    effects: [...nestedEdits, { start, end: start, value: `
let vnrHcFrames = null;
${[vnrHcMatchEdits, vnrHcApplyEdits, vnrHcFinish, vnrHcCapture, vnrHcDescribe, vnrHcKeywordPrefix, vnrHcGeneratedText,
    vnrHcRenderAuthored, vnrHcRenderNote].map(fn => fn.toString()).join('\n\n')}
const vnrHcAuthored = new Map(${JSON.stringify(authored).replaceAll('<', '\\u003c')});
const vnrHcPreviews = new Map(${JSON.stringify(previews).replaceAll('<', '\\u003c')});
honeycomb.vnrHcPreviewText = function (scope, original) {
  if (typeof original !== 'string') return original;
  return vnrHcPreviews.get(JSON.stringify([...scope, original])) ?? original;
};
honeycomb.vnrHcPreviewOperand = function (scope, original) {
  if (vnrHcFrames) {
    const localized = honeycomb.vnrHcPreviewText(scope, original);
    if (localized !== original) vnrHcFrames.push({ english: original, localized });
  }
  return original;
};
honeycomb.vnrHcChoiceText = function (event, page, choice, offset, field, original) {
  if (!choice || choice[field] !== original) return original;
  const scope = typeof choice.restOption === 'string' ? ['rest', choice.restOption, field] :
    choice.endsRest === true ? ['rest-exit', field] :
      ['choice', event, page, typeof choice.index === 'string' ? choice.index : offset, field];
  return honeycomb.vnrHcPreviewText(scope, original);
};
honeycomb.vnrHcSetAuthored = function (resolved, live, markup, english) {
  if (vnrHcFrames) {
    const text = vnrHcAuthored.get(JSON.stringify([resolved.index, 'text', resolved.text]));
    if (text !== undefined) vnrHcFrames.authored = { resolved, live, markup, english, text };
    ${holderNames ? `else if (/\\{holderOf:\\w+\\}/u.test(resolved.text)) {
      const layout = honeycomb.cardTextLayout(resolved.text);
      const body = layout.slice(vnrHcKeywordPrefix(layout, honeycomb.cardTextKeywordLineArray || []));
      vnrHcFrames.authored = { resolved, live, markup, english, text: body };
    }` : ''}
  }
  return english;
};
honeycomb.vnrHcSetGenerated = function (text, resolved) {
  if (!vnrHcFrames) return;
  vnrHcFrames.generated = text;
  const english = resolved.noteText;
  const localized = vnrHcAuthored.get(JSON.stringify([resolved.index, 'noteText', english]));
  if (localized !== undefined) vnrHcFrames.note = { english, localized };
};
function vnrHcCollect(read, phrase = false) {
  const previous = vnrHcFrames;
  const frames = [];
  if (phrase) frames.phrase = true;
  vnrHcFrames = frames;
  try { return { original: read(), frames }; }
  finally { vnrHcFrames = previous; }
}
${optionLists ? `const vnrHcOptionLocale = ${JSON.stringify(locale)};
honeycomb.vnrHcOptionParts = () => vnrHcFrames ? [] : null;
honeycomb.vnrHcReadOption = function (parts, option, read) {
  if (!parts) return read();
  const { original, frames } = vnrHcCollect(read, true);
  const localized = option.description == null ? vnrHcFinish(original, frames, true) :
    honeycomb.vnrHcPreviewText(['effect-option', option.index, 'description'], original);
  parts.push(localized === original ? null : localized.replace(/[.。۔]\\s*$/u, ''));
  return original;
};
honeycomb.vnrHcFinishOptions = function (original, pieces, parts, count) {
  if (!parts) return original;
  const stock = 'Choose {count}: {options}.';
  const format = honeycomb.vnrHcPreviewText(['effect-option-format'], stock);
  const items = pieces.map((piece, index) => parts[index] ?? piece);
  if (format !== stock) {
    const options = typeof Intl.ListFormat === 'function' ?
      new Intl.ListFormat(vnrHcOptionLocale, { type: 'disjunction' }).format(items) : items.join(', or ');
    const localized = format.replace(/\\{(count|options)\\}/g, (_, key) => key === 'count' ? String(count) : options);
    vnrHcFrames.push({ english: original, localized });
  } else if (parts.some(part => part !== null)) {
    vnrHcFrames.push({ english: original, localized: original.slice(0, -pieces.join(', or ').length - 1) + items.join(', or ') + '.' });
  }
  return original;
};
` : ''}
${nested ? `function vnrHcPhrase(read) {
  if (!vnrHcFrames) return read();
  const { original, frames } = vnrHcCollect(read, true);
  if (typeof original === 'string' && frames.length) {
    const localized = vnrHcFinish(original, frames, true);
    if (localized !== original) vnrHcFrames.push({ english: original, localized });
  }
  return original;
}
` : ''}
honeycomb.vnrHcReadPreview = function (read) {
  const { original, frames } = vnrHcCollect(read);
  return vnrHcFinish(original, frames);
};
honeycomb.vnrHcRead = function (read, changed) {
  const { original, frames } = vnrHcCollect(read);
  const keywords = honeycomb.cardTextKeywordLineArray || [];
  let translated;
  if (frames.authored) {
    const { resolved, live, markup, english, text } = frames.authored;
    translated = vnrHcRenderAuthored(original, english, honeycomb.cardTextTokens(text, live, markup, resolved${holderNames ? ', true' : ''}), keywords);
  } else {
    translated = vnrHcGeneratedText(original, frames.generated, frames, keywords);
    if (frames.note) translated = vnrHcRenderNote(translated, frames.note.english, frames.note.localized);
  }
  if (changed && translated !== original) changed();
  return translated;
};
` }],
    cards: patchCards ? [
      { start: generated.end, end: generated.end, value: '\n  honeycomb.vnrHcSetGenerated(generated, resolved);' },
      { start: from, end: from, value: 'honeycomb.vnrHcRead(() => ' },
      { start: from + call.length, end: from + call.length, value: ', vnrHcChanged)' },
      { start: signature + markupSignature.length, end: signature + markupSignature.length, value: ', vnrHcChanged' },
      ...(captureAuthored ? [
        { start: authoredCall, end: authoredCall, value: 'honeycomb.vnrHcSetAuthored(resolved, live, markup, ' },
        { start: authoredEnd, end: authoredEnd, value: ')' },
      ] : []),
      ...(holderNames ? holderTokenEdits(cards, locale) : []),
    ] : [],
  };
}
