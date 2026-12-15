import { full } from 'acorn-walk';
import { parseScript } from './source-syntax.mjs';

export function sceneCodenames(source) {
  const renderer = parseScript(source).body.find(node => node.type === 'FunctionDeclaration' && node.id.name === 'replaceCodenames');
  if (!renderer) throw new Error('Missing scene codename renderer');
  const style = renderer.body.body.find(node => node.type === 'IfStatement' &&
    source.slice(node.test.start, node.test.end) === "data.player.uwu == true && text.includes('onclick') == false");
  if (!style) throw new Error('Missing stock uWu text filter');
  const replacements = new Set();
  full(renderer, node => {
    if (node.start >= style.start && node.end <= style.end) return;
    if (node.type !== 'CallExpression' || node.callee.type !== 'MemberExpression' || node.callee.computed ||
        node.callee.object.name !== 'text' || node.callee.property.name !== 'replace') return;
    const [token] = node.arguments;
    if (token?.type === 'Literal' && typeof token.value === 'string') replacements.add(token.value);
  });
  return replacements;
}
