import { displayTextPieces } from './inventory-display.mjs';

// These v14 lines were traced to their display calls. The patterns identify the
// owning scene as well as the prose that confused the generic control scan.
const reviews = new Map([
  ['scripts/characters/hyena.js', [
    ['scene-dialogue', 'dataId', 'repeatHand', /^Ngghh~! W-what are you doing\?!It's like\.\.\.$/u],
  ]],
  ['scripts/characters/wolf.js', [
    ['scene-dialogue', 'dataId', 'wolfMorning-shopkeep', /^Oh, and haggle they shall!No one could resist,/u],
  ]],
  ['scripts/gameplay/encounters.js', [
    ['scene-dialogue', 'dataId', 'mimicBlue2', /^N-no way!I've got zero combat ability,/u],
  ]],
  ['scripts/index.js', [
    ['scene-dialogue', 'functionName', 'modeToggle', /^This will be a very large undertaking\./u],
  ]],
  ['scripts/misc/duelist/nnn2026-days.js', [
    ['scene-narration', 'calendarDay', 8, /^Once again, her legs quiver and she sprays another line of /u],
  ]],
  ['scripts/misc/dungeon.js', [
    ['scene-narration', 'functionName', 'dungeonTileClick', /^Encountered \$\{currentEnemy\.name\}!$/u],
  ]],
  ['scripts/misc/modding.js', [
    ['scene-narration', 'functionName', 'moddingShortcut', /^Like this:<br>sp foxf; emotion sparkle; Wow!/u],
    ['scene-dialogue', 'functionName', 'moddingShortcut', /^If you want to make emotions, use img2img, or inpaint /u],
    ['scene-narration', 'functionName', 'displayStorageArray', /^Mod name: \$\{storageArray\.modName\}$/u],
    ['scene-narration', 'functionName', 'displayStorageArray', /^Author: \$\{storageArray\.authorName\}$/u],
  ]],
  ['scripts/misc/test.js', [
    ['scene-dialogue', 'functionName', 'grottoScene',
      /^And <i>you<\/i> shouldn't forget to return the clothes .* \?flah$/u],
  ]],
]);

const fixed = /(<br>|<\/?i>|\$\{[^{}]+\}|sp foxf; emotion sparkle;|\b(?:img2img|inpaint)\b| \?flah$)/u;

export function reviewedScenePieces(row) {
  if (!reviews.get(row.path)?.some(([reason, key, value, pattern]) =>
    reason === row.reason && row.context[key] === value && pattern.test(row.raw))) return;
  // Split on reviewed tokens. In particular, “what” in the Hyena line is
  // ordinary speech even though the extractor recognized a speaker codename.
  return displayTextPieces(row.raw, fixed);
}
