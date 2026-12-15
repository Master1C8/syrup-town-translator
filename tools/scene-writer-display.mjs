const writerArguments = new Map([
  ['writeFunction', 1],
  ['writeText', 0],
  ['writeSpecial', 0],
  ['writeCenteredText', 0],
]);

export function sceneWriterArgument(path, call) {
  if (call?.type !== 'CallExpression' || call.callee.type !== 'Identifier' ||
      !path.startsWith('scripts/') || /\/duelist\//u.test(path)) return;
  return call.arguments[writerArguments.get(call.callee.name)];
}
