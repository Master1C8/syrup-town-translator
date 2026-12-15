import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { duelistTutorialBindings } from '../tools/duelist-tutorial-display.mjs';
import { buildEdits, buildPlayerFormEdits, duelistSceneRendererEdits } from '../tools/localization-adapter.mjs';

function patch(source, edits) {
  return edits.toReversed().reduce((text, { start, end, value }) =>
    text.slice(0, start) + value + text.slice(end), source);
}

test('Duelist tutorial text preserves card cues, the cast, conditions and choice targets', () => {
  const source = String.raw`DL.TUTORIAL_SCRIPTS = {
    "starter": "card {played}\nfoxSec happy Let *his card go, playerF! ?foxm;\nchoices Try another > second | Leave",
    "second": "foxOpp All right."
  };`;
  const casts = `DL.EXPRESSIONS = [{index: 'happy', alts: 'smiling'}];`;
  const { entries, preserved } = duelistTutorialBindings(source, casts);
  assert.equal(entries.length, 4);
  const [speech, go, leave] = entries;
  const fixed = preserved.map(row => row.raw);
  for (const syntax of ['card {played}', 'foxSec happy ', ' ?foxm;', 'choices ', '> second |', 'playerF', '*his']) {
    assert.ok(fixed.includes(syntax), syntax);
  }
  speech.binding.playerFormTokens = [{ piece: 1 }];
  const markers = new Map(), grammar = new Map();
  const spoken = buildPlayerFormEdits(speech.row, speech.binding, {
    masc: { text: ['Пусть', 'карта уцелеет.', ' согласится?'], grammar: ['его'] },
    fem: { text: ['Пусть', 'карта уцелеет.', ' согласится?'], grammar: ['её'] },
  }, markers, grammar);
  const patched = patch(source, [...spoken, ...buildEdits(go.row, go.binding, ['Другая | карта'], markers),
    ...buildEdits(leave.row, leave.binding, ['Уйти'], markers)]);
  const renderer = String.raw`DL.sceneFromText = function (text) {
    function names(s) {
      s = s.replace(/\*his\b/g, 'his');
      return s.replaceAll('playerF', DL.chars.playerName());
    }
    return text.split('\n').flatMap(line => {
      if (!line.startsWith('choices ')) return [names(line)];
      return line.slice(8).split('|').map(part => {
        const [label, target] = part.split('>');
        return { label: names(label.trim()), target: (target || '').trim() };
      });
    });
  };`;
  const context = { DL: { chars: { playerName: () => 'Ю' } } };
  runInNewContext(patch(renderer, duelistSceneRendererEdits(renderer, markers, grammar)) + '\n' + patched, context);
  const display = () => JSON.parse(JSON.stringify(context.DL.sceneFromText(context.DL.TUTORIAL_SCRIPTS.starter)));
  assert.deepEqual(display(), ['card {played}', 'foxSec happy Пусть его карта уцелеет. Ю согласится? ?foxm;',
    { label: 'Другая | карта', target: 'second' }, { label: 'Уйти', target: '' }]);
  context.data = { player: { gender: 'fem' } };
  assert.equal(display()[1], 'foxSec happy Пусть её карта уцелеет. Ю согласится? ?foxm;');
});
