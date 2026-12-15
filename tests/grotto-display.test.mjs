import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { grottoBindings, grottoEdits, grottoReplacement } from '../tools/grotto-display.mjs';
import { rendererEdits } from '../tools/localization-adapter.mjs';

const splice = (source, edits) => edits.toSorted((a, b) => b.start - a.start)
  .reduce((text, { start, end, value }) => text.slice(0, start) + value + text.slice(end), source);

test('Grotto titles preserve the event rules, original title expression and room progress arguments', () => {
  const rooms = Array.from({ length: 25 }, (_, i) => ({ index: 'room' + i, name: 'Room ' + i }));
  const events = Array.from({ length: 9 }, (_, i) => ({
    index: 'trial' + i, name: 'Trial ' + i, image: 'misc/grotto/image' + i, tags: 'tag' + i,
  }));
  const move = 'writeBar("player", targetLocation.name, digHealth, maxDigHealth)';
  const reveal = 'writeHTML(`t ${eventContainer.events[eventIndex].name}...`);';
  const source = [
    'const grottoLocations = ' + JSON.stringify(rooms) + ';',
    'function grottoMove(targetLocation, digHealth, maxDigHealth) { ' + move + '; }',
    'function grottoScene(eventContainer, eventIndex, unlocked) { if (!unlocked) ' + reveal + ' }',
  ].join('\n');
  const eventSource = 'const initialEventArray = ' + JSON.stringify([{ index: 'player', events }]) + ';';
  const { entries: [{ row, binding }] } = grottoBindings(source, eventSource);
  const markers = new Map();
  assert.equal(grottoReplacement(row, binding, ['Trial 0'], markers), undefined);
  const translation = grottoReplacement(row, binding, ['Épreuve & ?flag'], markers);
  const patched = splice(source, grottoEdits(source, [translation], true));
  assert(patched.includes('`t ${eventContainer.events[eventIndex].name}...`'));
  assert(patched.includes('digHealth, maxDigHealth)'));
  const renderer = 'function replaceCodenames(text) { return text; }';
  const calls = [];
  const context = {
    vnrTownText: (scope, key, field, original) => {
      assert.equal(scope, 'place');
      assert.equal(field, 'name');
      return key === 'room0' && original === 'Room 0' ? 'Salle' : original;
    },
    writeBar: (...args) => calls.push(args),
    writeHTML: line => calls.push([line, context.replaceCodenames(line)]),
  };
  runInNewContext(splice(renderer, rendererEdits(renderer, markers)) + '\n' + patched, context);
  context.grottoMove(rooms[0], 2, 4);
  context.grottoScene({ events }, 0, true);
  context.grottoScene({ events }, 0, false);
  context.grottoScene({ events: [{ ...events[0], name: 'Player override' }] }, 0, false);
  context.grottoScene({ events: [{ ...events[0], index: 'other' }] }, 0, false);
  assert.deepEqual(calls, [
    ['player', 'Salle', 2, 4],
    ['t __VNRL10N_1__...', 't Épreuve &amp; &#63;flag...'],
    ['t Player override...', 't Player override...'],
    ['t Trial 0...', 't Trial 0...'],
  ]);
});
