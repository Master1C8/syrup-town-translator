import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mechanicReminderProjection, reminderBindings, reminderProjection, reminderReplacement } from '../tools/duelist-reminders.mjs';

const source = `
DL.S = { reminders: {
  triggers: { shield: 'When it loses Shield.' },
  triggerNames: { shield: 'Shield' },
  words: { Shield: { match: ['shield'], text: 'A **ward**.|See "Shield Guard".', simple: true } },
  supertypes: { trap: 'Remains face-down.' }
} };
`;

test('Duelist reminder bindings include editable headings and preserve match patterns and display markup', () => {
  const entries = reminderBindings(source);
  assert.deepEqual(entries.map(({ row }) => row.id), [
    'duelist-reminder:trigger:shield', 'duelist-reminder:trigger-name:shield',
    'duelist-reminder:supertype:trap', 'duelist-reminder:word-name:Shield', 'duelist-reminder:word:Shield',
  ]);
  const { row, binding } = entries.at(-1);
  assert.deepEqual(binding.pieces.filter(piece => piece.text).map(piece => piece.text), ['A ', 'ward', '.', 'See ', '.']);
  const translated = ['A ', 'barrier', '!', 'Read ', '.'];
  assert.equal(reminderReplacement(row, binding, translated)[1], 'A **barrier**!|Read "Shield Guard".');
  assert.throws(() => reminderReplacement(row, binding, ['A |', ...translated.slice(1)]), /markup/);
  assert.equal(reminderReplacement(row, binding, ['A ', 'ward', '.', 'See ', '.']), undefined);
});

test('reminder projection keeps canonical words and Mechanics inserts while displaying separate aliases', () => {
  const entries = reminderBindings(source);
  const mapping = new Map(entries.map(({ row, binding }) =>
    reminderReplacement(row, binding, binding.pieces.filter(piece => piece.text).map(piece => 'Local ' + piece.text))));
  const lookup = (kind, key, original) => mapping.get(JSON.stringify([kind, key, original])) ?? original;
  const reminder = Object.freeze({
    name: 'Shield', word: 'A **ward**.|See "Shield Guard".', trigger: 'When it loses Shield.',
    vnrSources: { word: { kind: 'word', key: 'Shield' }, trigger: { kind: 'trigger', key: 'shield' } },
  });
  assert.deepEqual(reminderProjection(reminder, lookup), {
    vnrName: 'Local Shield',
    vnrText: 'Local A **Local ward**Local .|Local See "Shield Guard"Local . Local When it loses Shield.',
  });
  assert.equal(reminder.name, 'Shield');
  assert.deepEqual(reminderProjection({ name: 'When moved', trigger: 'Moves.', vnrSources: {
    trigger: { key: 'moved', kind: 'trigger' },
  } }, lookup, key => key === 'moved' ? 'On moving' : undefined), { vnrName: 'On moving', vnrText: 'Moves.' });
  const qualified = { label: 'Once per turn: When moved', key: 'moved' };
  assert.deepEqual(reminderProjection({ name: qualified.label, trigger: 'Moves.', vnrSources: {
    trigger: { key: 'moved', kind: 'trigger', part: qualified },
  } }, lookup, (_, name) => name, part => part === qualified ? 'On moving once per turn' : part.label),
  { vnrName: 'On moving once per turn', vnrText: 'Moves.' });
  const mechanic = Object.freeze({ name: 'Shield', insert: 'Shield: ', text: 'When it loses Shield.' });
  const exact = new Map([[mechanic.text, ['trigger', 'shield']]]);
  assert.deepEqual(mechanicReminderProjection(mechanic, lookup, exact, {}),
    { name: 'Local Shield', text: 'Local When it loses Shield.' });
  assert.equal(mechanic.insert, 'Shield: ');
  assert.equal(mechanicReminderProjection(mechanic, lookup, new Map(), {}).text, mechanic.text);
});
