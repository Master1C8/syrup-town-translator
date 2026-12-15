import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { gatheringLineBindings, gatheringLineEdits } from '../tools/gathering-lines.mjs';
import { rendererEdits } from '../tools/localization-adapter.mjs';

function splice(source, edits) {
  return edits.toSorted((a, b) => b.start - a.start)
    .reduce((text, { start, end, value }) => text.slice(0, start) + value + text.slice(end), source);
}

test('gathering narration moves the resolved name while preserving its codename and scene commands', () => {
  const scene = [
    'function gatherEvent(index, characterTarget) {',
    '  switch (index) {',
    '    case "mayorHunting":',
    '      writeHTML(`',
    '        t You stumbled onto `+characterTarget.index+`F while hunting!',
    '        eval gatherItem("Hunting");',
    '      `);',
    '  }',
    '  writeHTML(`',
    '    t With `+characterTarget.index+`F\'s help, you found more!',
    '  `);',
    '}',
  ].join('\r\n');
  const [visit, bonus] = gatheringLineBindings(scene);
  assert.equal(visit.row.id, 'gathering-line:mayorHunting');
  assert.equal(visit.protectedName.raw, '`+characterTarget.index+`F');
  assert.equal(bonus.row.id, 'gathering-line:bonus');
  const markers = new Map();
  const translation = 'Найдены <вещи> с помощью {character} & друзей.';
  assert.throws(() => gatheringLineEdits(visit.row, visit.binding, '{character} и {character}', markers), /Invalid character placeholder/);
  assert.throws(() => gatheringLineEdits(visit.row, visit.binding, '{name}', markers), /Invalid character placeholder/);
  const edits = gatheringLineEdits(visit.row, visit.binding, translation, markers);
  assert.deepEqual(gatheringLineEdits(bonus.row, bonus.binding, bonus.binding.pieces[0].text, markers), []);
  const interpreter = `function replaceCodenames(text) {
    text = text.replace('mayorF', () => 'Анжелика $& {character}');
    text = text.replace(/[lrLR]/g, 'w');
    return text;
  }`;
  const originals = new Map([['__VNRL10N_1__', 'Отдельный маркер']]);
  const renderer = splice(interpreter, rendererEdits(interpreter, originals, markers));
  const output = [];
  const context = { writeHTML: text => output.push(text) };
  runInNewContext(renderer + '\n' + splice(scene, edits) + '\ngatherEvent("mayorHunting", { index: "mayor" });', context);
  assert.match(output[0], /t __VNG_1A__mayorF__VNG_1Z__/);
  assert.match(output[0], /eval gatherItem\("Hunting"\);/);
  assert.match(output[1], /t With mayorF's help, you found more!/);
  const rendered = context.replaceCodenames(output[0].trim().split('\n')[0].slice(2));
  assert.equal(rendered, 'Найдены &lt;вещи&gt; с помощью Анжелика $& {chawactew} &amp; друзей.');
  assert.equal(context.replaceCodenames('__VNG_1A__unknownF__VNG_1Z__'), 'Найдены &lt;вещи&gt; с помощью unknownF &amp; друзей.');
  const normal = splice('function replaceCodenames(text) { return text; }',
    rendererEdits('function replaceCodenames(text) { return text; }', originals, markers));
  assert.equal(runInNewContext(normal + '\nreplaceCodenames("__VNRL10N_1__ __VNG_1A__Анжелика__VNG_1Z__");'),
    'Отдельный маркер Найдены &lt;вещи&gt; с помощью Анжелика &amp; друзей.');
});
