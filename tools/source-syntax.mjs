import { parse } from 'acorn';

export function parseScript(source) {
  let firstError;
  for (const sourceType of ['script', 'module']) {
    try {
      return parse(source, { ecmaVersion: 'latest', sourceType, locations: true, allowHashBang: true });
    } catch (error) {
      firstError ??= error;
    }
  }
  throw firstError;
}

export function* inlineScripts(source) {
  for (const match of source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi)) {
    const headerEnd = match[0].indexOf('>');
    if (match[1].trim() && !/\bsrc\s*=/.test(match[0].slice(0, headerEnd))) {
      yield { code: match[1], start: match.index + headerEnd + 1 };
    }
  }
}
