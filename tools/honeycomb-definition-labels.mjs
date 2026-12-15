export const definitionLabelTables = new Map([
  ['cardTypeArray', { kind: 'card-type-name', fields: ['name'] }],
  ['cardTagArray', { kind: 'card-tag-name', fields: ['name'] }],
  ['relicRarityArray', { kind: 'relic-rarity-name', fields: ['name'] }],
  ['resourceArray', { kind: 'resource-name', fields: ['name', 'singularName', 'pluralName'] }],
]);

export function definitionLabelEdits(wrap, kinds) {
  function label(kind, file, anchor, object, { expected = 1, operand = false } = {}) {
    const formatter = operand ? 'vnrHcPreviewOperand' : 'vnrHcPreviewText';
    wrap(`scripts/misc/honeycomb/honeycomb-${file}.js`, anchor, `${object}.name`,
      `honeycomb.${formatter}(["${kind}", ${object}.index, "name"], `, expected);
  }
  if (kinds.has('card-type-name')) {
    const kind = 'card-type-name';
    for (const [file, anchor, object = 'type', expected = 1] of [
      ['ui', 'String(typeArray[countIndex].name).length', 'typeArray[countIndex]'],
      ['ui', 'honeycomb.escapeText(type.name)'],
      ['ui', 'title: type.name', 'type', 2],
      ['overlays-deck', 'filterChip("type", type.index, type.name'],
      ['tooltip', 'symbolArray[symbolIndex] : type.name'],
    ]) label(kind, file, anchor, object, { expected });
    for (const [anchor, expected = 1] of [
      ['type == null ? entry.cardTypeArray[typeIndex] : type.name'],
      ['type == null ? condition.type : type.name', 2],
      ['type == null ? entry.cardType : type.name'],
      ['type == null ? entry.type : type.name'],
      ['type == null ? filter.cardType : type.name'],
    ]) label(kind, 'effects', anchor, 'type', { expected, operand: true });
  }
  if (kinds.has('card-tag-name')) {
    const kind = 'card-tag-name';
    for (const [file, anchor, object = 'tag'] of [
      ['ui', 'honeycomb.escapeText(schoolArray[schoolIndex].name)', 'schoolArray[schoolIndex]'],
      ['ui', '"weaknessTotals.lustTag", { tag: cardTag.name }', 'cardTag'],
      ['overlays-deck', 'filterChip("tag", cardTag.index, cardTag.name', 'cardTag'],
      ['tooltip', 'honeycomb.tagName(tagIndex) : tag.name'],
      ['overlays-broken', 'String(entry.tag) : tag.name'],
      ['overlays-broken', '"This" : tag.name'],
      ['overlays-map', 'weakness.tag : tag.name'],
      ['gallery', 'name: tag == null ? lustTag : tag.name'],
      ['gallery', 'queueEntry.tag : tag.name'],
      ['scene-combat', 'honeycomb.tagName(row.tag) : cardTag.name', 'cardTag'],
      ['scene-teambuilding', 'tagName = cardTag.name;', 'cardTag'],
    ]) label(kind, file, anchor, object);
  }
  if (kinds.has('relic-rarity-name')) {
    const kind = 'relic-rarity-name';
    label(kind, 'ui', 'honeycomb.escapeText(rarity.name + kind)', 'rarity');
    label(kind, 'tooltip', 'definition.rarity : rarity.name', 'rarity');
    label(kind, 'scene-title', 'honeycomb.escapeText(section.name + ": " + rarity.name)', 'rarity');
  }
  if (kinds.has('resource-name')) {
    const kind = 'resource-name';
    label(kind, 'ui', 'definition == null ? resourceIndex : definition.name', 'definition', { expected: 2 });
    label(kind, 'tooltip', 'honeycomb.tooltip.heading(definition.name, honeycomb.tuning.ui.tooltipColor.item, String(honeycomb.getResource(key)))', 'definition');
    label(kind, 'overlays-combat', 'line.resource : resource.name', 'resource');
    const path = 'scripts/misc/honeycomb/honeycomb-effects.js';
    wrap(path, '"Gain " + honeycomb.describeValue(entry.amount) + " " + name + "."', 'name',
      'honeycomb.vnrHcPreviewOperand(["resource-name", entry.resource, "name"], ');
    wrap(path, '(entry.amount < 0 ? "Lose " : "Gain ") + count + " " + name + "."', 'name',
      'honeycomb.vnrHcPreviewOperand(["resource-name", entry.resource, ' +
      '(count === 1 ? resource?.singularName && "singularName" : resource?.pluralName && "pluralName") || "name"], ');
  }
}
