import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { parseFragment } from 'parse5';
import { titleHeadingBinding, titleHeadingEdits } from '../tools/title-heading.mjs';

test('localized title uses both stock layouts and keeps the version action', () => {
  const sizes = { landscapeResult: [20, 5], mobileResult: [10, 10] };
  const layouts = Object.entries(sizes).map(([name, [left, step]]) => {
    const letters = [...'SyrupTown'].map((letter, i) => [letter, left + i % 5 * step, i < 5 ? 12 : 30, 0]);
    return `var ${name} = ${JSON.stringify([...letters, ['version', 65, 34, 8]])};`;
  });
  const tail = 'rotate:20deg;">`+titleResult[x][0]+`</span>';
  const version = `<span onclick="generateWindow('changelog')">v14</span>`;
  const source = `var title = 'Syrup Town';
${layouts.join('\n')}
var titleResult;
function generateTitle(redraw) {
  holder.innerHTML = '';
  titleResult = window.matchMedia('(orientation: portrait)').matches ? mobileResult : landscapeResult;
  for (var x = 0; x < titleResult.length; x++) {
    if (titleResult[x][0] === 'version') holder.innerHTML += ${JSON.stringify(version)};
    else holder.innerHTML += \`<span style="left:\`+titleResult[x][1]+\`%; ${tail}\`;
  }
}`;
  const title = titleHeadingBinding(source);
  assert.equal(title.row.context.glossaryId, 'syrup-syrup-town');
  assert.equal(title.aliases.size, 19);
  assert.equal(title.controls.size, 2);
  assert.deepEqual(titleHeadingEdits(source, ['Syrup', 'Town'], 'ru'), []);
  const input = ['Солнышко', 'а\u0301 <&'];
  const patched = titleHeadingEdits(source, input, 'ru').toSorted((a, b) => b.start - a.start)
    .reduce((code, edit) => code.slice(0, edit.start) + edit.value + code.slice(edit.end), source);
  let portrait = false;
  const holder = { innerHTML: '' };
  const sizesById = new Map();
  const context = { holder, window: { matchMedia: () => ({ matches: portrait }) },
    document: { getElementById: id => ({ style: { set fontSize(value) { sizesById.set(id, value); } } }) } };
  runInNewContext(patched, context);
  for (portrait of [false, true]) {
    sizesById.clear();
    context.generateTitle(portrait);
    const spans = parseFragment(holder.innerHTML).childNodes;
    assert.equal(spans.length, 13);
    assert.equal(spans.map(span => span.childNodes[0]?.value).join(''), input.join('') + 'v14');
    assert.ok(spans[0].attrs[0].value.includes(portrait ? 'left:10%' : 'left:20%'));
    assert.equal(sizesById.size, 12);
    assert.match(sizesById.get('titleLetter0'), /vw$/u);
    assert.equal(sizesById.has('titleLetter12'), false);
    assert.equal(spans.at(-1).attrs[0].value, "generateWindow('changelog')");
    assert.equal(context.titleResult.at(-1), (portrait ? context.mobileResult : context.landscapeResult).at(-1));
  }
});
