import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { entityNameRendererEdits } from '../tools/honeycomb-previews.mjs';

test('Honeycomb entity aliases use definition identity and retain battle-log numbering and canonical names', () => {
  const directory = 'scripts/misc/honeycomb';
  const content = `${directory}/honeycomb-content-enemies.js`;
  const combat = `${directory}/honeycomb-overlays-combat.js`;
  const fixture = new Map([
    [content, `honeycomb.entityName = function (entity) {
      const found = honeycomb.entityDefinition(entity);
      return found == null ? "" : found.definition.name;
    };`],
    [combat, `honeycomb.logName = function (entity, sideArray) {
      var found = honeycomb.entityDefinition(entity);
      var name = found == null ? (entity.side == "enemy" ? "An enemy" : "An ally") : found.definition.name;
      var sameArray = sideArray.filter(candidate => honeycomb.entityKey(candidate) === honeycomb.entityKey(entity));
      if (sameArray.length > 1) name += " " + (sameArray.indexOf(entity) + 1);
      return honeycomb.escapeText(name);
    };`],
  ]);
  entityNameRendererEdits((path, anchor, expression, prefix, count, suffix = ')') => {
    const source = fixture.get(path);
    if (!source?.includes(anchor)) return;
    const at = source.indexOf(anchor) + anchor.indexOf(expression);
    fixture.set(path, source.slice(0, at) + prefix + expression + suffix + source.slice(at + expression.length));
  });
  const sharedName = 'Beetle';
  const beetle = { index: 'beetle', name: sharedName };
  const weevil = { index: 'weevil', name: sharedName };
  const a = { type: 'enemy', definition: beetle };
  const b = { ...a };
  const c = { type: 'enemy', definition: weevil };
  const ally = { ...a, type: 'character' };
  const names = new Map([[JSON.stringify(['entity-name', 'enemy', 'beetle', sharedName]), '甲&虫']]);
  const honeycomb = {
    entityKey: entity => entity.definition.index,
    entityDefinition: entity => entity && { kind: entity.type, definition: entity.definition },
    vnrHcPreviewText: (scope, name) => names.get(JSON.stringify([...scope, name])) ?? name,
    escapeText: name => name.replaceAll('&', '&amp;'),
  };
  runInNewContext([...fixture.values()].join('\n'), { honeycomb });
  assert.equal(honeycomb.vnrHcEntityName(a), '甲&虫');
  assert.equal(honeycomb.vnrHcEntityName(c), sharedName);
  assert.equal(honeycomb.vnrHcEntityName(ally), sharedName);
  assert.equal(honeycomb.vnrHcEntityName(null), '');
  assert.equal(honeycomb.entityName(a), sharedName);
  assert.equal(honeycomb.vnrHcEntityName({ ...a, definition: { ...beetle, name: 'Another form' } }), 'Another form');
  assert.equal(honeycomb.logName(a, [a, c, b]), '甲&amp;虫 1');
  assert.equal(honeycomb.logName(b, [a, c, b]), '甲&amp;虫 2');
  assert.equal(honeycomb.logName(c, [a, c, b]), sharedName);
});
