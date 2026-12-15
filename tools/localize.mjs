import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildEdits, buildPlayerFormEdits, classify, duelistSceneRendererEdits, playerFormDisplay, scriptBindings, overlaps, rendererEdits,
  sceneAllowsPlayerForms, sceneHeartSymbol, sceneRenderer, validateSyntax, validateTextParts } from './localization-adapter.mjs';
import { sceneGrammarMarkerPrefix, sceneMarkerPattern } from './scene-markers.mjs';
import { sceneCodenames } from './scene-codenames.mjs';

import { assetInventory, dataControlReason, javascriptControlSpans, textInventory } from './localization-inventory.mjs';
import { buildMedia, loadMediaBindings } from './media-overlay.mjs';
import { cardNameBindings, cardNameRendererEdits, duelistCards, duelistCardView } from './duelist-card-names.mjs';
import { duelistSceneSource, duelistTutorialBindings, duelistTutorialCast, duelistTutorialSource } from './duelist-tutorial-display.mjs';
import { duelistSubmittedDecks, submittedCardBindings } from './duelist-submitted-cards.mjs';
import { duelistLog, duelistLogEdits, logOwnerBinding, logOwnerReplacement } from './duelist-log.mjs';
import { duelistAnimations, duelistAnimationEdits, duelistChoiceEdits, duelistDuel } from './duelist-live-display.mjs';
import { animationMessageBindings, animationMessageEdits } from './duelist-animation-messages.mjs';
import { duelistEventBindings, duelistEventEdits, duelistEventReplacement, duelistRecord } from './duelist-events.mjs';
import { gatheringLineBindings, gatheringLineEdits, gatheringSource } from './gathering-lines.mjs';
import { dynamicSceneBindings, dynamicSceneEdits, dynamicSceneSources } from './dynamic-scene-lines.mjs';
import { diggyRewardBindings, diggyRewardEdits, diggyRewardReplacement, diggySource } from './diggy-rewards.mjs';
import { cardRuleBindings, cardRuleRendererEdits, cardRuleReplacement } from './duelist-card-rules.mjs';
import { duelistAmountBindings, duelistAmountReplacement, duelistText, generatedRuleBindings, generatedRuleEdits,
  generatedRuleRuntimeEdits, generatedRuleTemplate, triggerRuleBindings } from './duelist-generated-rules.mjs';
import { canvasRendererEdits, duelistCanvas } from './duelist-canvas.mjs';
import { groupedBindings, groupedRendererEdits, groupedReplacement, honeycombStatuses } from './honeycomb-grouped.mjs';
import { statusDisplayBindings, statusDisplayEdits, statusDisplayReplacement } from './honeycomb-statuses.mjs';
import { forecastBindings, forecastDisplayEdits, forecastReplacement } from './honeycomb-forecast.mjs';
import { honeycombEnemyRules, intentRuleBindings, intentRuleEdits, intentRuleReplacement } from './honeycomb-intent-rules.mjs';
import { aimDisplayBindings, aimDisplayEdits, aimDisplayReplacement, honeycombAim, targetDisplayBindings, targetDisplayEdits, targetDisplayReplacement } from './honeycomb-targets.mjs';
import { honeycombSpeedTooltip, honeycombTuning, honeycombTuningBindings } from './honeycomb-tuning-display.mjs';
import { authoredCardBindings, authoredKeywordNames, authoredReplacement, authoredTables } from './honeycomb-authored.mjs';
import { honeycombEffects, honeycombCards, honeycombDescriptionBindings, honeycombValueBindings, honeycombConditionBindings,
  honeycombReviewedDescriptors, descriptionEdits, descriptionRendererEdits } from './honeycomb-display.mjs';
import { honeycombVariantBindings, honeycombVariantReplacement } from './honeycomb-variants.mjs';
import { honeycombDescriptorControls } from './honeycomb-descriptor-controls.mjs';
import { honeycombFragmentBindings } from './honeycomb-fragments.mjs';
import { honeycombListBindings, honeycombListEdits, honeycombListReplacement } from './honeycomb-lists.mjs';
import { honeycombKeywordEdits, honeycombKeywordLines, honeycombKeywordReplacement, keywordTooltip } from './honeycomb-keyword-lines.mjs';
import { progressionContent, progressionDisplayBindings, progressionDisplayEdits, progressionDisplayReplacement } from './honeycomb-progression-display.mjs';
import { progressionMessagesScreen, progressionRules, progressionReview, progressionReviewData, progressionMessageBindings, progressionMessageEdits,
  progressionMessageReplacement } from './honeycomb-progression-messages.mjs';
import { honeycombUnitReplacement, honeycombVocabularyBindings, honeycombVocabularyEdits } from './honeycomb-vocabulary.mjs';
import { conditionDisplayEdits, conditionPhrases, conditionWordReplacement, conditionWords, honeycombTags } from './honeycomb-conditions.mjs';
import { compoundConditionBindings, compoundConditionEdits, compoundConditionReplacement } from './honeycomb-compound.mjs';
import { outfitTermDefinitions, previewBindings, previewRendererEdits, previewReplacement, previewSources } from './honeycomb-previews.mjs';
import { duelistDeckSaveSpans, duelistDom, duelistMenuLiterals, duelistMenuSource, duelistPhoneHelp, duelistPhoneHelpEdits,
  duelistReasonFallbacks, duelistRules, duelistStrings, duelistTextSizeSpans, duelistUiBindings, messageSlots } from './duelist-display.mjs';
import { duelistCreatorView, reminderBindings, reminderRendererEdits, reminderReplacement } from './duelist-reminders.mjs';
import { duelistVocabularyBindings, duelistVocabularyEdits, duelistVocabularyReplacement, duelistWorld } from './duelist-vocabulary.mjs';
import { inventoryBindings, inventoryRendererEdits, inventoryReplacement, inventorySources } from './inventory-display.mjs';
import { characterDisplayBindings, characterDisplayReplacement, characterRendererEdits } from './character-display.mjs';
import { scrapbookMenuBindings, scrapbookProtectedRows, scrapbookRecords, scrapbookSource } from './scrapbook-source.mjs';
import { cheatGuide, cheatGuideControls, generatedHtmlSpans, legacyReleaseHtml } from './generated-html-display.mjs';
import { localeRenderingEdits } from './locale-rendering.mjs';
import { localizedCardFitEdits } from './honeycomb-card-fit.mjs';
import { townNavigationBindings, townNavigationEdits, townNavigationReplacement } from './town-navigation.mjs';
import { sceneTransitionBindings, sceneTransitionEdits } from './scene-transitions.mjs';
import { reviewSceneFragments } from './scene-fragments.mjs';
import { grottoBindings, grottoEdits, grottoEventSource, grottoReplacement, grottoSource } from './grotto-display.mjs';
import { scriptedChoiceSources, scriptedSceneChoices } from './scripted-scene-choices.mjs';
import { changelogBindings, changelogEdits, mailboxBindings, mailboxSource } from './mail-and-changelog.mjs';
import { speakerLabelBindings, speakerLabelEdits } from './speaker-labels.mjs';
import { calendarCreditBindings, calendarCreditHint, calendarHost } from './calendar-credits.mjs';
import { calendarDays, calendarDeleteEdits, calendarEpisodeNameSpans, calendarFormatEdits, calendarFormatReplacement,
  calendarMenuFormats, calendarMenuSpans } from './calendar-menu.mjs';
import { deckBrowser, deckBrowserBindings, deckBrowserEdits, freeDuelDeckBindings, freeDuelDeckEdits } from './free-duel-decks.mjs';
import { cardNameFilters, honeycombNameBindings, honeycombNameEdits, honeycombNameFilters, honeycombNameReplacement } from './honeycomb-card-names.mjs';
import { browserDialogBindings, browserDialogEdits, dialogSources, modDialogSource } from './browser-dialogs.mjs';
import { modNoticeBindings, modNoticeEdits, modNoticeReplacement } from './mod-notices.mjs';
import { modEditorLabels, modEditorSource, modEditorTooltips } from './mod-editor-display.mjs';
import { diagnosticBindings, diagnosticMessageEdits, diagnosticRendererEdits, diagnosticSource, diagnosticTabBindings,
  diagnosticTabSource } from './diagnostic-display.mjs';
import { roobyBindings, roobyEdits, roobySource } from './rooby-display.mjs';
import { eggDialogueBindings, eggDialogueSource } from './egg-dialogue.mjs';
import { titleHeadingBinding, titleHeadingEdits, titleSource } from './title-heading.mjs';
import { storyNameBindings, storyNameEdits } from './story-names.mjs';

const [action, gameRoot, exportRoot, packPath, outputPath, ...extra] = process.argv.slice(2);
const commands = ['catalog', 'inventory', 'check', 'build', 'verify'];
const hasOverlayOutput = action === 'build' || action === 'verify';
if (!commands.includes(action) || !gameRoot || !exportRoot || !packPath || extra.length ||
    hasOverlayOutput !== Boolean(outputPath)) {
  throw new Error('Usage: npm run localize -- catalog|inventory <source-root> <export> <report.json>\n' +
    '       npm run localize -- check <source-root> <export> <pack.json>\n' +
    '       npm run localize -- build|verify <source-root> <export> <pack.json> <overlay>');
}
const root = realpathSync(gameRoot);
const inventoryRoot = realpathSync(exportRoot);
function safeDestination(path) {
  const absolute = resolve(path);
  const destination = join(realpathSync(dirname(absolute)), relative(dirname(absolute), absolute));
  for (const input of [root, inventoryRoot]) {
    const child = relative(input, destination);
    if (!child || !isAbsolute(child) && child !== '..' && !child.startsWith(`..${sep}`)) {
      throw new Error(`Output must be outside the source and extraction trees: ${destination}`);
    }
  }
  return destination;
}
const destination = action === 'check' ? undefined : safeDestination(outputPath ?? packPath);
const extractor = fileURLToPath(new URL('./extract.mjs', import.meta.url));
const sha256 = input => createHash('sha256').update(input).digest('hex');
const file = name => readFileSync(join(inventoryRoot, name), 'utf8');
const manifest = JSON.parse(file('manifest.json'));
const sourceFiles = new Map(manifest.files.map(item => [item.path, item]));
const pinned = new Map([
  ['a370c5bf0c86cff1950a481731ed17fffff40b916b8421dd77ca832ba9b3e004', 'desktop-v14'],
  ['3e4b19b31f5d34a08545c9a611cf4f9c73577b10421b65ba04a9fe1f3b995cda', 'web-v14'],
]);
const manifestHash = sha256(file('manifest.json'));
const edition = pinned.get(manifestHash);
if (!edition || manifest.unsupported.length) throw new Error('Unsupported Syrup Town v14 source snapshot');

const extraction = spawnSync(process.execPath, [extractor, root, inventoryRoot, '--verify'], { stdio: 'inherit' });
if (extraction.error) throw extraction.error;
if (extraction.status !== 0) throw new Error('Extraction verification failed');

function loadRows(name) {
  return file(name).split('\n').filter(Boolean).map(line => JSON.parse(line));
}
const sourceText = new Map();
function readSource(path) {
  if (!sourceText.has(path)) {
    const bytes = readFileSync(join(root, path));
    if (sha256(bytes) !== sourceFiles.get(path)?.sha256) throw new Error(`Source changed: ${path}`);
    sourceText.set(path, bytes.toString('utf8'));
  }
  return sourceText.get(path);
}

const inventoryById = new Map();
const inventorySpans = new Map();
const inventoryMarkupSpans = new Map();
const inventoryCategories = new Map();
for (const [path, fields] of inventorySources) {
  const categories = new Set();
  const spans = new Map();
  const markupSpans = [];
  for (const { row, binding } of inventoryBindings(path, readSource(path), fields, categories)) {
    const prior = inventoryById.get(row.id);
    if (prior && prior.binding.key !== binding.key) throw new Error(`Duplicate inventory binding: ${row.id}`);
    if (!prior) inventoryById.set(row.id, { row, binding });
    for (const { start, end } of binding.staticSpans) {
      spans.set(`${start}:${end}`, row.id);
      if (binding.pieces.some(piece => piece.fixed?.startsWith('<'))) markupSpans.push({ start, end, id: row.id });
    }
  }
  inventorySpans.set(path, spans);
  inventoryMarkupSpans.set(path, markupSpans);
  inventoryCategories.set(path, categories);
}
const characterDisplay = new Map();
for (const path of sourceFiles.keys()) {
  if (/^scripts\/characters\/[^/]+\.js$/.test(path)) {
    characterDisplay.set(path, characterDisplayBindings(path, readSource(path)));
  }
}
const uncertainRows = [];
const duelistUi = [...duelistUiBindings(readSource(duelistStrings))];
const effectSource = readSource(duelistText);
const amountDisplay = duelistAmountBindings(effectSource);
const knownFormats = new Set(duelistUi.filter(({ row }) => ['known.types', 'known.attributes'].includes(row.context.key))
  .map(({ row }) => `${row.start}:${row.end}`));
const animationMessagesSource = animationMessageBindings(readSource(duelistAnimations));
const animationSpans = new Map();
for (const { row, binding } of animationMessagesSource) {
  for (const { start, end } of binding.staticSpans) {
    const span = `${start}:${end}`;
    if (animationSpans.has(span)) throw new Error(`Duplicate animation message source: ${span}`);
    animationSpans.set(span, row.id);
  }
}
const protectedRows = loadRows('preserve-exactly.jsonl').filter(row => {
  if (row.path === duelistStrings && row.reason === 'javascript-control-or-resource' &&
      knownFormats.has(`${row.start}:${row.end}`)) {
    uncertainRows.push({ ...row, role: 'needs-review', reason: 'duelist-visibility-note' });
    return false;
  }
  if (row.path !== duelistAnimations || row.reason !== 'javascript-punctuation-or-empty' ||
      row.raw !== ': ' || !animationSpans.has(`${row.start}:${row.end}`)) return true;
  // These separators belong to reviewed toast templates, where locale grammar controls punctuation.
  uncertainRows.push({ ...row, role: 'needs-review', reason: 'duelist-animation-display-separator' });
  return false;
});
const browserDialogs = new Map(dialogSources.map(path => [path, browserDialogBindings(path, readSource(path))]));
for (const { preserved } of browserDialogs.values()) protectedRows.push(...preserved);
for (const { row, binding } of amountDisplay) {
  for (const { start, end } of binding.staticSpans) protectedRows.push({
    id: `${row.id}:canonical:${start}`, path: duelistText, start, end, raw: effectSource.slice(start, end),
    role: 'preserve-exactly', reason: 'canonical-duelist-amount-operand',
  });
}
const modNotices = modNoticeBindings(readSource(modDialogSource));
protectedRows.push(...modNotices.preserved);
browserDialogs.get(modDialogSource).entries.push(...modNotices.entries);
const editorTooltips = modEditorTooltips(readSource(modEditorSource));
protectedRows.push(...editorTooltips.preserved);
const honeycombVocabulary = honeycombVocabularyBindings(readSource(honeycombEffects));
protectedRows.push(...honeycombVocabulary.preserved);
const honeycombStatusDisplay = statusDisplayBindings(readSource(honeycombStatuses));
protectedRows.push(honeycombStatusDisplay.preserved);
const honeycombForecast = forecastBindings(readSource);
protectedRows.push(...honeycombForecast.preserved);
const honeycombIntent = intentRuleBindings(readSource(honeycombEnemyRules));
protectedRows.push(...honeycombIntent.preserved);
const honeycombTargetDisplay = targetDisplayBindings(readSource(honeycombEffects));
protectedRows.push(...honeycombTargetDisplay.preserved);
const honeycombAimDisplay = aimDisplayBindings(readSource(honeycombAim));
const speedTooltip = honeycombSpeedTooltip(honeycombAim, readSource(honeycombAim));
protectedRows.push(...honeycombAimDisplay.preserved);
const targetControls = honeycombTargetDisplay.preserved.filter(row =>
  ['canonical-honeycomb-target-team', 'honeycomb-event-target-name-token'].includes(row.reason));
function targetControlReason(row) {
  return row.path === honeycombEffects ? targetControls.find(control => control.start <= row.start && row.end <= control.end)?.reason : undefined;
}
const honeycombConditionWords = conditionWords(readSource(honeycombEffects));
protectedRows.push(...honeycombConditionWords.protectedTables);
const compoundHoneycomb = compoundConditionBindings(readSource(honeycombEffects));
protectedRows.push(...compoundHoneycomb.protectedJoins);
const logOwner = logOwnerBinding(readSource(duelistLog));
const diggyRewards = diggyRewardBindings(readSource(diggySource));
protectedRows.push(...diggyRewards.preserved);
const gatheringLines = gatheringLineBindings(readSource(gatheringSource));
const dynamicScenes = new Map();
for (const path of dynamicSceneSources.keys()) {
  const { entries, preserved } = dynamicSceneBindings(path, readSource(path));
  dynamicScenes.set(path, entries);
  protectedRows.push(...preserved);
}
function dynamicSceneId(row) {
  if (!['scene-dialogue', 'scene-narration', 'scene-unresolved-command'].includes(row.reason)) return;
  return dynamicScenes.get(row.path)?.find(({ row: scene }) => scene.start <= row.start && row.end <= scene.end)?.row.id;
}
if (gatheringLines.length !== 32) throw new Error('Unexpected number of v14 gathering narration lines');
const gatheringSpans = new Map();
for (const { row, binding, protectedName } of gatheringLines) {
  protectedRows.push(protectedName);
  for (const { start, end } of binding.staticSpans) gatheringSpans.set(`${start}:${end}`, row.id);
}
protectedRows.push({ ...logOwner.row, id: `${logOwner.row.id}:canonical`,
  role: 'preserve-exactly', reason: 'canonical-duelist-log-format' });
const freeDuelDecks = freeDuelDeckBindings(readSource);
const browserDecks = deckBrowserBindings(readSource, freeDuelDecks);
const deckSaveSpans = duelistDeckSaveSpans(readSource(duelistStrings));
const duelistEvents = duelistEventBindings(readSource(duelistStrings));
const duelistRecordSource = readSource(duelistRecord);
protectedRows.push(duelistEvents.protectedTable, { id: 'duelist-event:canonical-record', path: duelistRecord,
  start: 0, end: duelistRecordSource.length, raw: duelistRecordSource,
  role: 'preserve-exactly', reason: 'canonical-duelist-record-export' });
const textSizeSpans = duelistTextSizeSpans(readSource(duelistStrings));
const phoneHelp = duelistPhoneHelp(readSource(duelistStrings));
const freeDuelDeckSpans = new Map();
for (const { row } of freeDuelDecks.entries) {
  const key = `${row.path}:${row.start}:${row.end}`;
  if (freeDuelDeckSpans.has(key)) throw new Error(`Duplicate Free Duel deck source: ${key}`);
  freeDuelDeckSpans.set(key, row.id);
  protectedRows.push({ ...row, id: `${row.id}:canonical`, raw: readSource(row.path).slice(row.start, row.end),
    role: 'preserve-exactly', reason: 'canonical-free-duel-deck-copy' });
}
for (const { path, start, end, bindingId } of browserDecks.duplicateSpans) {
  freeDuelDeckSpans.set(`${path}:${start}:${end}`, bindingId);
  protectedRows.push({ path, start, end, id: `prebuilt-deck-copy:${path}:${start}`,
    raw: readSource(path).slice(start, end), role: 'preserve-exactly', reason: 'canonical-browser-deck-copy' });
}
const freeDuelFormats = calendarMenuFormats(calendarHost, readSource(calendarHost));
for (const span of freeDuelFormats.spans) {
  protectedRows.push({ ...span, id: `free-duel-format-source:${span.start}`, path: calendarHost,
    role: 'preserve-exactly', reason: 'canonical-free-duel-format' });
}
const scriptedChoices = new Map(scriptedChoiceSources.map(path => [path, scriptedSceneChoices(path, readSource(path))]));
for (const { preserved } of scriptedChoices.values()) protectedRows.push(...preserved);
const sceneTransitions = sceneTransitionBindings(protectedRows, [...scriptedChoices.values()].flatMap(value => value.records));
const mailbox = mailboxBindings(readSource(mailboxSource));
const changelog = changelogBindings(readSource(sceneRenderer));
const mailboxSpans = new Map();
const mailboxControlSpans = new Set();
for (const { row, controls } of mailbox) {
  mailboxSpans.set(`${row.start}:${row.end}`, row.id);
  protectedRows.push({ id: `mailbox-source:${row.start}:${row.end}`, path: mailboxSource, start: row.start, end: row.end,
    raw: readSource(mailboxSource).slice(row.start, row.end), role: 'preserve-exactly', reason: 'canonical-mailbox-table' });
  for (const { start, end } of controls) mailboxControlSpans.add(`${start}:${end}`);
}
const grotto = grottoBindings(readSource(grottoSource), readSource(grottoEventSource));
const grottoPlaces = new Set(grotto.rooms.map(room => room.key));
const grottoTitleSpans = new Map();
for (const { row } of grotto.entries) {
  grottoTitleSpans.set(`${row.start}:${row.end}`, row.id);
  protectedRows.push({ ...row, id: row.id + ':canonical', raw: readSource(row.path).slice(row.start, row.end),
    role: 'preserve-exactly', reason: 'canonical-grotto-event-title' });
}
const navigation = townNavigationBindings(readSource, characterDisplay.keys(), grotto.rooms);
const navigationSpans = new Map();
for (const { row, binding } of navigation.entries) {
  for (const { path, start, end } of binding.staticSpans) {
    const span = `${path}:${start}:${end}`;
    if (navigationSpans.has(span)) throw new Error(`Duplicate town navigation span: ${span}`);
    navigationSpans.set(span, row.id);
    protectedRows.push({ id: `town-navigation-source:${span}`, path, start, end,
      raw: readSource(path).slice(start, end), role: 'preserve-exactly', reason: 'canonical-navigation-source' });
  }
}
const scrapbook = readSource(scrapbookSource);
const scrapbookIndex = scrapbookRecords(scrapbook);
const cheatControls = cheatGuideControls(readSource(cheatGuide));
const diagnostic = diagnosticBindings(readSource(diagnosticSource));
const diagnosticTabs = diagnosticTabBindings(readSource(diagnosticTabSource), diagnostic.codes);
const tutorial = duelistTutorialBindings(readSource(duelistTutorialSource), readSource(duelistTutorialCast));
const rooby = roobyBindings(readSource(roobySource));
const eggDialogue = eggDialogueBindings(readSource(eggDialogueSource));
const titleHeading = titleHeadingBinding(readSource(titleSource));
const storyNames = storyNameBindings(readSource, characterDisplay.keys());
const duelistVocabulary = duelistVocabularyBindings(readSource(duelistWorld));
protectedRows.push(...diagnostic.preserved, ...diagnosticTabs.preserved, ...tutorial.preserved, ...rooby.preserved, ...eggDialogue.preserved,
  ...titleHeading.preserved, ...storyNames.preserved, ...duelistVocabulary.preserved);
const cheatGuideSyntax = [];
const cheatGuideSpans = generatedHtmlSpans(cheatGuide, readSource(cheatGuide), cheatGuideSyntax);
const legacyRelease = legacyReleaseHtml(readSource(cheatGuide), cheatGuideSpans, cheatControls);
const honeycombFilters = cardNameFilters(honeycombNameFilters, readSource(honeycombNameFilters));
const nameCodes = new Set();
const honeycombNamesByPath = new Map();
for (const path of authoredTables.keys()) {
  const original = readSource(path);
  const entries = honeycombNameBindings(path, original, honeycombFilters.tokens, nameCodes);
  honeycombNamesByPath.set(path, entries);
  for (const { binding } of entries) {
    for (const { start, end } of binding.staticSpans) {
      protectedRows.push({ id: `honeycomb-canonical-card-name:${path}:${start}`, path, start, end,
        raw: original.slice(start, end), role: 'preserve-exactly', reason: 'honeycomb-canonical-card-name' });
    }
  }
}
for (const row of honeycombFilters.rows) protectedRows.push(row);
for (const row of scrapbookProtectedRows(scrapbook, scrapbookIndex)) protectedRows.push(row);
for (const row of cheatControls) protectedRows.push(row);
protectedRows.push(...legacyRelease.controls);
const extractedPlayerRows = loadRows('player-text.jsonl');
const extractedUncertainRows = loadRows('needs-review.jsonl');
const submittedSource = readSource(duelistSubmittedDecks);
const submittedCards = submittedCardBindings(submittedSource);
protectedRows.push({
  id: 'duelist-submitted-cards:canonical', path: duelistSubmittedDecks, start: 0, end: submittedSource.length,
  raw: submittedSource, role: 'preserve-exactly', reason: 'canonical-duelist-submission-table',
});
const sceneFragments = reviewSceneFragments([...extractedPlayerRows, ...extractedUncertainRows], readSource);
protectedRows.push(...sceneFragments.preserved);
const protectedFragments = new Set(sceneFragments.preserved.map(row => row.id));
const descriptorControls = honeycombDescriptorControls(readSource(honeycombEffects));
const tuningDisplay = honeycombTuningBindings(readSource(honeycombTuning));
const tuningSpans = new Map(tuningDisplay.entries.map(({ row }) => [`${row.start}:${row.end}`, row.id]));
const duelistDisplaySites = new Map();
for (const { path } of sourceFiles.values()) {
  if (!duelistMenuSource(path)) continue;
  const controls = new Set();
  duelistDisplaySites.set(path, { controls, labels: duelistMenuLiterals(path, readSource(path), controls) });
}
const javascriptControls = new Map();
function dataOrDomControl(row) {
  if (row.path === honeycombTuning) {
    const control = tuningDisplay.controls.get(`${row.start}:${row.end}`);
    if (control) return control;
  }
  if (duelistDisplaySites.get(row.path)?.controls.has(`${row.start}:${row.end}`)) return 'duelist-dom-tag-or-class';
  if (row.path === diagnosticTabSource) {
    const tabControl = diagnosticTabs.preserved.find(({ start, end }) => start <= row.start && row.end <= end);
    if (tabControl) return tabControl.reason;
  }
  const control = dataControlReason(row);
  if (control || !/\.(?:js|html?)$/i.test(row.path)) return control;
  if (!javascriptControls.has(row.path)) {
    javascriptControls.set(row.path, javascriptControlSpans(row.path, readSource(row.path)));
  }
  return javascriptControls.get(row.path).get(`${row.start}:${row.end}`);
}
const progressionDisplay = progressionDisplayBindings(readSource(progressionContent));
const progressionMessages = new Map([progressionMessagesScreen, progressionRules, progressionReview, progressionReviewData].map(path =>
  [path, progressionMessageBindings(path, readSource(path))]));
for (const { row } of progressionMessages.get(progressionRules).filter(({ binding }) => binding.refusalIndex !== undefined)) {
  protectedRows.push({ ...row, id: row.id + ':canonical', raw: readSource(row.path).slice(row.start, row.end),
    role: 'preserve-exactly', reason: 'canonical-honeycomb-refusal-wording' });
}
protectedRows.push(...progressionDisplay.preserved);
function progressionControlReason(row) {
  if (row.path === progressionContent) return progressionDisplay.controls.get(`${row.start}:${row.end}`);
}
const honeycombHeadings = honeycombKeywordLines(readSource(honeycombCards), readSource(honeycombEffects), readSource(progressionContent));
for (const { row, binding } of honeycombHeadings) {
  for (const { path, start, end } of binding.staticSpans) protectedRows.push({
    id: `${row.id}:canonical:${path}:${start}`, path, start, end, raw: readSource(path).slice(start, end),
    role: 'preserve-exactly', reason: 'canonical-honeycomb-keyword-heading',
  });
}
const speakerLabels = speakerLabelBindings(extractedPlayerRows, readSource, protectedRows);
const calendarCredits = calendarCreditBindings(extractedPlayerRows);
protectedRows.push(...speakerLabels.preserved);
protectedRows.push(...calendarCredits.preserved);
const playerRows = extractedPlayerRows.filter(row => {
  if (row.path === grottoSource && row.reason === 'scene-narration' &&
      grotto.orb.start < row.start && row.end < grotto.orb.end) {
    protectedRows.push({ ...row, role: 'preserve-exactly', reason: 'grotto-late-bound-event-title' });
    return false;
  }
  if (protectedFragments.has(row.id)) return false;
  if (sceneHeartSymbol(row)) {
    protectedRows.push({ ...row, role: 'preserve-exactly', reason: 'scene-heart-symbol' });
    return false;
  }
  const reason = targetControlReason(row) ?? progressionControlReason(row) ?? dataOrDomControl(row) ??
    (row.path === honeycombEffects && row.reason === 'honeycomb-generated-description'
      ? descriptorControls.get(`${row.start}:${row.end}`) : undefined);
  if (reason) {
    protectedRows.push({ ...row, role: 'preserve-exactly', reason });
    return false;
  }
  if (speakerLabels.preservedRows.has(row.id) || calendarCredits.fixedRows.has(row.id)) return false;
  if (row.reason === 'calendar-choice' && row.context.called === 'nnn2026Day' &&
      row.protectedTokens.length === 1 && row.protectedTokens[0].offset === 0 &&
      row.protectedTokens[0].value === row.raw && /^[a-z]+F$/.test(row.raw)) {
    protectedRows.push({ ...row, role: 'preserve-exactly', reason: 'calendar-character-choice-substitution' });
    return false;
  }
  if (row.path !== cheatGuide || !legacyRelease.versionCalls.has(`${row.start}:${row.end}`)) return true;
  protectedRows.push({ ...row, role: 'preserve-exactly', reason: 'release-history-version-key' });
  return false;
});
for (const row of extractedUncertainRows) {
  if (protectedFragments.has(row.id)) continue;
  const span = `${row.start}:${row.end}`;
  if (row.path === titleSource && titleHeading.controls.has(span)) {
    protectedRows.push({ ...row, role: 'preserve-exactly', reason: 'title-version-slot' });
    continue;
  }
  if (row.path === diagnosticSource && row.context.functionName === 'diagnostic' && row.raw === 'renamingRoom') {
    protectedRows.push({ ...row, role: 'preserve-exactly', reason: 'canonical-diagnostic-dispatch' });
    continue;
  }
  if (row.reason === 'scene-unresolved-command' && scriptedChoices.get(row.path)?.generated.some(
    ({ start, end }) => start <= row.start && row.end <= end)) {
    protectedRows.push({ ...row, role: 'preserve-exactly', reason: 'canonical-scripted-choice-generator' });
    continue;
  }
  const reason = targetControlReason(row) ?? progressionControlReason(row) ?? dataOrDomControl(row) ??
    (row.path === duelistSubmittedDecks ? submittedCards.preserved.get(span) : undefined);
  if (reason) {
    protectedRows.push({ ...row, role: 'preserve-exactly', reason });
  } else if (row.context.key === 'category' && inventoryCategories.get(row.path)?.has(span)) {
    protectedRows.push({ ...row, role: 'preserve-exactly', reason: 'inventory-category-key' });
  } else if (row.context.variable === 'logbookArray' && characterDisplay.get(row.path)?.preserved.has(span)) {
    protectedRows.push({ ...row, role: 'preserve-exactly', reason: 'logbook-entry-command-source' });
  } else if (row.path === sceneRenderer && row.context.functionName === 'writeChangelog') {
    protectedRows.push({ ...row, role: 'preserve-exactly', reason: 'canonical-changelog-source' });
  } else if (row.path === mailboxSource && mailboxControlSpans.has(span)) {
    protectedRows.push({ ...row, role: 'preserve-exactly', reason: 'canonical-mailbox-table' });
  } else if (row.path === calendarHost && freeDuelFormats.spans.some(format => format.start <= row.start && row.end <= format.end)) {
    protectedRows.push({ ...row, role: 'preserve-exactly', reason: 'canonical-free-duel-format' });
  } else if (row.path === duelistStrings && deckSaveSpans.has(span)) {
    protectedRows.push({ ...row, role: 'preserve-exactly', reason: 'canonical-duelist-save-template' });
  } else if (row.path === duelistStrings && textSizeSpans.has(span)) {
    protectedRows.push({ ...row, role: 'preserve-exactly', reason: 'canonical-duelist-text-size' });
  } else if (row.path === duelistStrings && phoneHelp.wordSpans.has(span)) {
    protectedRows.push({ ...row, role: 'preserve-exactly', reason: 'canonical-duelist-phone-wording' });
  } else if (row.path === duelistRecord) {
    protectedRows.push({ ...row, role: 'preserve-exactly', reason: 'canonical-duelist-record-export' });
  } else {
    uncertainRows.push(row);
  }
}
function mergedRanges(spans) {
  const ranges = [];
  for (const { start, end } of spans.toSorted((a, b) => a.start - b.start || a.end - b.end)) {
    const last = ranges.at(-1);
    if (last && last.end >= start) last.end = Math.max(last.end, end);
    else ranges.push({ start, end });
  }
  return ranges;
}
const protectedByPath = new Map([...Map.groupBy(protectedRows, row => row.path)]
  .map(([path, rows]) => [path, mergedRanges(rows)]));
const supported = new Map();
for (const entry of submittedCards.entries) supported.set(entry.row.id, entry);
for (const entry of grotto.entries) supported.set(entry.row.id, entry);
for (const [id, entry] of sceneFragments.entries) supported.set(id, entry);
for (const { entries } of browserDialogs.values()) {
  for (const entry of entries) supported.set(entry.row.id, entry);
}
for (const entry of diagnostic.entries) supported.set(entry.row.id, entry);
for (const entry of diagnosticTabs.entries) supported.set(entry.row.id, entry);
for (const entry of tutorial.entries) supported.set(entry.row.id, entry);
for (const entry of rooby.entries) supported.set(entry.row.id, entry);
for (const entry of eggDialogue.entries) supported.set(entry.row.id, entry);
for (const entry of editorTooltips.entries) supported.set(entry.row.id, entry);
for (const entry of storyNames.entries) supported.set(entry.row.id, entry);
for (const entry of duelistVocabulary.entries) supported.set(entry.row.id, entry);
for (const entry of tuningDisplay.entries) supported.set(entry.row.id, entry);
supported.set(titleHeading.row.id, titleHeading);
const editorLabels = modEditorLabels(readSource(modDialogSource));
for (const row of uncertainRows) {
  if (row.path !== modDialogSource || row.context.variable !== 'tabConfig') continue;
  const text = editorLabels.get(`${row.start}:${row.end}`);
  if (text === undefined || overlaps(protectedByPath.get(row.path) ?? [], row.start - 1, row.end + 1)) continue;
  supported.set(row.id, { row, binding: { mode: 'js-message', plain: true, placeholders: [], pieces: [{ text }] } });
}
const sceneTemplatesByPath = new Map();
for (const row of loadRows('javascript-literals.jsonl')) {
  if (row.reason !== 'scene-template') continue;
  const starts = sceneTemplatesByPath.get(row.path) ?? new Set();
  starts.add(row.start);
  sceneTemplatesByPath.set(row.path, starts);
}
const scriptBindingsByPath = new Map();
const namesByPath = new Map();
const cardCodes = new Set();
for (const row of playerRows) {
  if (sceneFragments.aliases.has(row.id)) continue;
  if (row.path === gatheringSource && gatheringSpans.has(`${row.start}:${row.end}`)) continue;
  if (dynamicSceneId(row)) continue;
  const original = readSource(row.path);
  if (row.path.startsWith(duelistCards) && row.reason === 'javascript-display-data' && row.context.key === 'name') {
    if (!namesByPath.has(row.path)) namesByPath.set(row.path, cardNameBindings(original));
    const name = namesByPath.get(row.path).get(`${row.start}:${row.end}`);
    if (name) {
      if (cardCodes.has(name.code)) throw new Error(`Duplicate Duelist card name binding: ${name.code}`);
      cardCodes.add(name.code);
      supported.set(row.id, {
        row: { ...row, reason: 'duelist-card-display-name', context: { ...row.context, code: name.code } },
        binding: { mode: 'duelist-card-name', code: name.code, pieces: [{ text: name.text }] },
      });
      continue;
    }
  }
  if ((row.reason === 'javascript-display' || row.context.field === 'innerHTML' || sceneTemplatesByPath.has(row.path)) && !scriptBindingsByPath.has(row.path)) {
    scriptBindingsByPath.set(row.path, scriptBindings(row.path, original, sceneTemplatesByPath.get(row.path) ?? new Set()));
  }
  const binding = classify(row, original, scriptBindingsByPath.get(row.path), protectedByPath.get(row.path) ?? []);
  if (binding && binding.pieces.some(piece => piece.text?.trim())) supported.set(row.id, { row, binding });
}
for (const { row } of speakerLabels.dialogueRows) {
  const binding = classify(row, readSource(row.path), scriptBindingsByPath.get(row.path), protectedByPath.get(row.path) ?? []);
  if (binding) supported.set(row.id, { row, binding });
}
for (const { row, binding } of speakerLabels.entries) supported.set(row.id, { row, binding });
for (const { row, binding } of gatheringLines) supported.set(row.id, { row, binding });
for (const entries of dynamicScenes.values()) {
  for (const entry of entries) supported.set(entry.row.id, entry);
}
for (const { row, binding } of diggyRewards.entries) supported.set(row.id, { row, binding });
for (const { row, binding } of calendarCredits.entries) supported.set(row.id, { row, binding });
for (const { row, binding } of freeDuelFormats.entries) supported.set(row.id, { row, binding });
for (const { row, binding } of freeDuelDecks.entries) supported.set(row.id, { row, binding });
supported.set(logOwner.row.id, logOwner);
const duelistMenuRows = Map.groupBy([...playerRows, ...uncertainRows].filter(row => duelistMenuSource(row.path)), row => row.path);
for (const [path, rows] of duelistMenuRows) {
  const menuRows = new Map(rows.map(row => [`${row.start}:${row.end}`, row]));
  for (const { start, end, text } of duelistDisplaySites.get(path).labels) {
    if (path === calendarHost && freeDuelFormats.spans.some(format => format.start <= start && end <= format.end)) continue;
    const row = menuRows.get(`${start}:${end}`);
    if (!row || overlaps(protectedByPath.get(path) ?? [], start - 1, end + 1)) {
      throw new Error(`Unexpected Duelist menu text: ${path}:${start}`);
    }
    supported.set(row.id, { row, binding: { mode: 'js-literal', pieces: [{ text }] } });
  }
}
const episodeNames = calendarEpisodeNameSpans(readSource(calendarDays));
for (const row of playerRows) {
  if (row.path !== calendarDays || !episodeNames.has(`${row.start}:${row.end}`)) continue;
  if (overlaps(protectedByPath.get(calendarDays) ?? [], row.start - 1, row.end + 1)) {
    throw new Error(`Calendar title overlaps protected content: ${row.id}`);
  }
  supported.set(row.id, { row, binding: { mode: 'js-literal', pieces: [{ text: row.value ?? row.raw }] } });
}
const creditHint = calendarCreditHint(readSource(calendarHost));
const creditHintRow = uncertainRows.find(row => row.path === calendarHost &&
  row.start === creditHint.start && row.end === creditHint.end);
if (!creditHintRow) throw new Error('Missing calendar credits hint in the extraction');
supported.set(creditHintRow.id, { row: creditHintRow,
  binding: { mode: 'js-literal', pieces: [{ text: creditHintRow.raw }] } });
const calendarDeleteIds = new Set();
const hostText = new Map([...playerRows, ...uncertainRows].filter(row => row.path === calendarHost)
  .map(row => [`${row.start}:${row.end}`, row]));
for (const { start, end, original, deleteLabel } of calendarMenuSpans(readSource(calendarHost))) {
  const row = hostText.get(`${start}:${end}`);
  if (!row) throw new Error(`Missing Free Duel display occurrence: ${calendarHost}:${start}`);
  if (overlaps(protectedByPath.get(calendarHost) ?? [], start - 1, end + 1)) {
    throw new Error(`Free Duel display occurrence overlaps protected content: ${row.id}`);
  }
  supported.set(row.id, { row, binding: { mode: 'js-literal', pieces: [{ text: original }] } });
  if (deleteLabel) calendarDeleteIds.add(row.id);
}
const scrapbookMenuSpans = new Map();
for (const { row, binding } of scrapbookMenuBindings(readSource)) {
  supported.set(row.id, { row, binding });
  scrapbookMenuSpans.set(`${row.path}:${row.start}:${row.end}`, row.id);
}
for (const [id, record] of inventoryById) {
  if (supported.has(id)) throw new Error(`Duplicate inventory localization ID: ${id}`);
  supported.set(id, record);
}
for (const { entries } of characterDisplay.values()) {
  for (const { row, binding } of entries) {
    if (supported.has(row.id)) throw new Error(`Duplicate character display ID: ${row.id}`);
    supported.set(row.id, { row, binding });
  }
}
for (const { row, binding } of navigation.entries) supported.set(row.id, { row, binding });
for (const { row, binding } of sceneTransitions.entries) supported.set(row.id, { row, binding });
const transitionKeys = new Set(sceneTransitions.entries.map(({ binding }) => binding.key));
for (const { row, binding } of mailbox) {
  if (transitionKeys.has(binding.key)) throw new Error(`Duplicate scene and mailbox label: ${row.id}`);
  supported.set(row.id, { row, binding });
}
for (const { row, binding } of changelog) supported.set(row.id, { row, binding });
const duelistRuleSpans = new Map();
for (const path of sourceFiles.keys()) {
  if (!path.startsWith(duelistCards) || !path.endsWith('.js')) continue;
  const spans = new Map();
  for (const { row, binding } of cardRuleBindings(path, readSource(path))) {
    if (supported.has(row.id)) throw new Error(`Duplicate Duelist card rule binding: ${row.id}`);
    supported.set(row.id, { row, binding });
    for (const { start, end } of binding.staticSpans) spans.set(`${start}:${end}`, row.id);
  }
  duelistRuleSpans.set(path, spans);
}
const duelistEffectSpans = new Map();
for (const { row, binding } of [...generatedRuleBindings(effectSource), ...triggerRuleBindings(effectSource), ...amountDisplay]) {
  if (supported.has(row.id)) throw new Error(`Duplicate Duelist effect binding: ${row.id}`);
  supported.set(row.id, { row, binding });
  for (const { start, end } of binding.staticSpans) duelistEffectSpans.set(`${start}:${end}`, row.id);
}
duelistRuleSpans.set(duelistText, duelistEffectSpans);
const honeycombSpans = new Map();
for (const { row, binding } of [...honeycombDescriptionBindings(readSource(honeycombEffects)),
  ...honeycombValueBindings(readSource(honeycombEffects)), ...honeycombVocabulary.entries]) {
  supported.set(row.id, { row, binding });
  for (const { start, end } of binding.staticSpans) honeycombSpans.set(`${start}:${end}`, row.id);
}
const honeycombTextSpans = new Map();
for (const entry of honeycombHeadings) {
  supported.set(entry.row.id, entry);
  for (const { path, start, end } of entry.binding.staticSpans) {
    const spans = path === honeycombEffects ? honeycombSpans : honeycombTextSpans.get(path) ?? new Map();
    spans.set(`${start}:${end}`, entry.row.id);
    if (path !== honeycombEffects) honeycombTextSpans.set(path, spans);
  }
}
const compoundGrammarSpans = new Set(compoundHoneycomb.entries.filter(({ binding }) => binding.mode === 'honeycomb-condition-grammar')
  .map(({ row }) => `${row.start}:${row.end}`));
for (const { row, binding } of [
  ...[honeycombEffects, honeycombTags].flatMap(path => honeycombConditionBindings(path, readSource(path))
    .filter(({ row }) => path !== honeycombEffects || !compoundGrammarSpans.has(`${row.start}:${row.end}`))),
  ...conditionPhrases(readSource), ...honeycombConditionWords.entries, ...compoundHoneycomb.entries,
]) {
  if (supported.has(row.id)) throw new Error(`Duplicate Honeycomb condition binding: ${row.id}`);
  supported.set(row.id, { row, binding });
  const spans = row.path === honeycombEffects ? honeycombSpans : honeycombTextSpans.get(row.path) ?? new Map();
  for (const { start, end } of binding.staticSpans) spans.set(`${start}:${end}`, row.id);
  if (row.path !== honeycombEffects) honeycombTextSpans.set(row.path, spans);
}
const keywords = authoredKeywordNames(readSource(honeycombCards));
const supplementalHoneycombDescriptors = new Map([
  ['honeycomb-value:math:describe:4', 'reviewed'],
  ['honeycomb-value:random:describe:1', 'reviewed'],
  ['honeycomb-effect:temporaryHealth:2', 'reviewed'],
  ['honeycomb-effect:removeTemporaryHealth:3', 'reviewed'],
  ['honeycomb-effect:shiftParty:2', 'reviewed'],
  ['honeycomb-effect:drawCardsWhere:1', 'reviewed'],
  ['honeycomb-effect:curse:2', 'reviewed'],
  ['honeycomb-effect:stealTemporaryHealth:1', 'normalized'],
  ['honeycomb-effect:stealTemporaryHealth:2', 'normalized'],
]);
const supplementalHoneycomb = honeycombReviewedDescriptors(readSource(honeycombEffects), supplementalHoneycombDescriptors);
if (supplementalHoneycomb.length !== supplementalHoneycombDescriptors.size ||
    supplementalHoneycomb.some(({ row }) => supported.has(row.id))) throw new Error('Unexpected supplemental Honeycomb descriptors');
const honeycombVariants = honeycombVariantBindings(supported, readSource(honeycombEffects));
for (const entry of [...supplementalHoneycomb, ...honeycombVariants.entries, ...honeycombFragmentBindings(readSource(honeycombEffects)),
  ...honeycombListBindings(readSource(honeycombEffects))]) {
  supported.set(entry.row.id, entry);
  for (const { start, end } of entry.binding.staticSpans) honeycombSpans.set(`${start}:${end}`, entry.row.id);
}
const authoredCodes = new Set();
for (const path of authoredTables.keys()) {
  const spans = honeycombTextSpans.get(path) ?? new Map();
  for (const { row, binding } of authoredCardBindings(path, readSource(path), keywords, authoredCodes)) {
    if (supported.has(row.id)) throw new Error(`Duplicate Honeycomb card binding: ${row.id}`);
    supported.set(row.id, { row, binding });
    for (const { start, end } of binding.staticSpans) spans.set(`${start}:${end}`, row.id);
  }
  for (const { row, binding } of honeycombNamesByPath.get(path)) {
    if (supported.has(row.id)) throw new Error(`Duplicate Honeycomb card name: ${row.id}`);
    supported.set(row.id, { row, binding });
    for (const { start, end } of binding.staticSpans) spans.set(`${start}:${end}`, row.id);
  }
  honeycombTextSpans.set(path, spans);
}
for (const { row, binding } of groupedBindings(readSource(honeycombEffects), readSource(honeycombStatuses))) {
  if (supported.has(row.id)) throw new Error(`Duplicate Honeycomb grouped binding: ${row.id}`);
  supported.set(row.id, { row, binding });
  if (binding.kind === 'recipe') continue;
  const spans = row.path === honeycombEffects ? honeycombSpans : honeycombTextSpans.get(row.path) ?? new Map();
  const key = `${row.start}:${row.end}`;
  if (!spans.has(key)) spans.set(key, row.id);
  if (row.path !== honeycombEffects) honeycombTextSpans.set(row.path, spans);
}
const statusSpans = honeycombTextSpans.get(honeycombStatuses) ?? new Map();
for (const { row, binding } of honeycombStatusDisplay.entries) {
  supported.set(row.id, { row, binding });
  for (const { start, end } of binding.staticSpans) statusSpans.set(`${start}:${end}`, row.id);
}
honeycombTextSpans.set(honeycombStatuses, statusSpans);
for (const { row, binding } of honeycombIntent.entries) supported.set(row.id, { row, binding });
for (const { row, binding } of honeycombForecast.entries) {
  supported.set(row.id, { row, binding });
  const spans = honeycombTextSpans.get(row.path) ?? new Map();
  for (const { start, end } of binding.staticSpans) spans.set(`${start}:${end}`, row.id);
  honeycombTextSpans.set(row.path, spans);
}
for (const { row, binding } of honeycombTargetDisplay.entries) {
  supported.set(row.id, { row, binding });
  if (binding.mode === 'honeycomb-target-label' && row.context.side === 'ally') {
    honeycombSpans.set(`${row.start}:${row.end}`, row.id);
  }
}
const aimSpans = honeycombTextSpans.get(honeycombAim) ?? new Map();
supported.set(speedTooltip.row.id, { row: speedTooltip.row, binding: speedTooltip.binding });
for (const [span, id] of speedTooltip.aliases) aimSpans.set(span, id);
for (const { row, binding } of honeycombAimDisplay.entries) {
  supported.set(row.id, { row, binding });
  for (const { start, end } of binding.staticSpans) aimSpans.set(`${start}:${end}`, row.id);
}
honeycombTextSpans.set(honeycombAim, aimSpans);
const outfitTerms = outfitTermDefinitions(readSource);
const previewMarkupSpans = new Map();
for (const [path, tables] of previewSources) {
  const spans = honeycombTextSpans.get(path) ?? new Map();
  const markup = [];
  for (const { row, binding } of previewBindings(path, readSource(path), tables, outfitTerms)) {
    const existing = supported.get(row.id);
    if (existing && existing.binding.key !== binding.key) throw new Error(`Duplicate Honeycomb preview binding: ${row.id}`);
    if (!existing) supported.set(row.id, { row, binding });
    for (const { start, end } of binding.staticSpans) {
      spans.set(`${start}:${end}`, row.id);
      if (binding.rich && binding.pieces.some(piece => piece.fixed?.startsWith('<'))) markup.push({ start, end, id: row.id });
    }
  }
  honeycombTextSpans.set(path, spans);
  if (markup.length) previewMarkupSpans.set(path, markup);
}
const progressionDisplaySpans = honeycombTextSpans.get(progressionContent) ?? new Map();
for (const entry of progressionDisplay.entries) {
  supported.set(entry.row.id, entry);
  for (const { start, end } of entry.binding.staticSpans) {
    const span = `${start}:${end}`;
    if (progressionDisplaySpans.has(span)) throw new Error(`Duplicate progression display span: ${span}`);
    progressionDisplaySpans.set(span, entry.row.id);
  }
}
honeycombTextSpans.set(progressionContent, progressionDisplaySpans);
for (const entries of progressionMessages.values()) {
  for (const entry of entries) supported.set(entry.row.id, entry);
}
const reconciledUncertain = new Map();
const uiSpans = new Map();
for (const { row, binding } of duelistEvents.entries) {
  supported.set(row.id, { row, binding });
  uiSpans.set(`${row.start}:${row.end}`, row.id);
}
for (const { row, binding } of animationMessagesSource) supported.set(row.id, { row, binding });
for (const { row, binding } of phoneHelp.entries) supported.set(row.id, { row, binding });
for (const { row, binding } of duelistUi) {
  if (overlaps(protectedByPath.get(row.path) ?? [], row.start - 1, row.end + 1)) continue;
  supported.set(row.id, { row, binding });
  uiSpans.set(`${row.start}:${row.end}`, row.id);
}
for (const { row, binding } of duelistReasonFallbacks(readSource(duelistStrings), readSource(duelistRules))) {
  supported.set(row.id, { row, binding });
}
const duelistReminderBindings = reminderBindings(readSource(duelistStrings));
for (const { row, binding } of duelistReminderBindings) {
  if (supported.has(row.id)) throw new Error(`Duplicate Duelist reminder binding: ${row.id}`);
  supported.set(row.id, { row, binding });
  uiSpans.set(`${row.start}:${row.end}`, row.id);
}
for (const row of uncertainRows) {
  if (row.path !== duelistStrings) continue;
  const bindingId = uiSpans.get(`${row.start}:${row.end}`);
  if (bindingId) reconciledUncertain.set(row.id, bindingId);
}
const textBindings = new Map(reconciledUncertain);
for (const [occurrence, id] of sceneFragments.aliases) textBindings.set(occurrence, id);
for (const [occurrence, id] of speakerLabels.bindings) textBindings.set(occurrence, id);
for (const { parent, row } of speakerLabels.dialogueRows) {
  if (supported.has(row.id)) textBindings.set(parent, row.id);
}
for (const row of [...playerRows, ...uncertainRows]) {
  const spans = row.path === honeycombEffects ? honeycombSpans : honeycombTextSpans.get(row.path) ?? duelistRuleSpans.get(row.path);
  const span = `${row.start}:${row.end}`;
  const characterSource = characterDisplay.get(row.path);
  const character = characterSource?.entries.find(({ binding }) =>
    binding.staticSpans.some(({ start, end }) => start <= row.start && row.end <= end));
  // A raw HTML fallback row can cross the title, body and commands of the same reviewed logbook record.
  const logbook = row.reason === 'html-text' && row.context.variable === 'logbookArray' &&
    characterSource?.logbookSegments.some(({ start, end }) => start <= row.start && row.end <= end)
    ? characterSource.entries.filter(({ row: owner, binding }) => owner.context.scope === 'logbook' &&
      binding.staticSpans.some(({ start, end }) => start < row.end && row.start < end)).map(({ row }) => row.id) : [];
  const scrapbookUi = scrapbookMenuSpans.get(`${row.path}:${span}`);
  const browserDialog = browserDialogs.get(row.path)?.entries.find(({ binding }) =>
    binding.staticSpans.some(({ start, end }) => start <= row.start && row.end <= end));
  const modNotice = row.path === modDialogSource ?
    modNotices.preserved.find(({ start, end }) => start <= row.start && row.end <= end)?.bindingId : undefined;
  const displayDialog = row.reason === 'javascript-display' ? modNotice ??
    browserDialogs.get(row.path)?.entries.find(({ row: owner, binding }) =>
      binding.mode === 'browser-dialog' && owner.start <= row.start && row.end <= owner.end)?.row.id : undefined;
  const diggyScene = row.path === diggySource && ['html-text', 'javascript-display'].includes(row.reason) ?
    diggyRewards.scenes.find(({ start, end }) => start <= row.start && row.end <= end)?.bindingId : undefined;
  const progressionMessage = progressionMessages.get(row.path)?.find(({ binding }) =>
    binding.staticSpans.some(({ start, end }) => start <= row.start && row.end <= end));
  // HTML extraction can report separate visible fragments inside a bound inventory field.
  const inventoryMarkup = row.reason === 'html-text' && inventoryMarkupSpans.get(row.path)?.find(({ start, end }) =>
    start <= row.start && row.end <= end);
  const previewMarkup = row.reason === 'html-text' && previewMarkupSpans.get(row.path)?.find(({ start, end }) =>
    start <= row.start && row.end <= end);
  const eggLine = row.path === eggDialogueSource && row.context.variable === 'eggyLines' ?
    eggDialogue.entries.find(({ row: line }) => line.start <= row.start && row.end <= line.end) : undefined;
  const editorTooltip = row.path === modEditorSource ? editorTooltips.entries.find(({ row: tooltip }) =>
    tooltip.start <= row.start && row.end <= tooltip.end) : undefined;
  const id = spans?.get(span) ?? inventorySpans.get(row.path)?.get(span) ??
    inventoryMarkup?.id ?? previewMarkup?.id ??
    (row.path === honeycombTuning ? tuningSpans.get(span) : undefined) ??
    (row.path === grottoEventSource ? grottoTitleSpans.get(span) : undefined) ??
    (row.path === diggySource ? diggyRewards.aliases.get(span) ?? diggyScene ??
      diggyRewards.preserved.find(format => format.start <= row.start && row.end <= format.end)?.bindingId : undefined) ??
    (row.path === diagnosticSource ? diagnostic.aliases.get(span) : undefined) ??
    (row.path === diagnosticTabSource ? diagnosticTabs.aliases.get(span) : undefined) ??
    (row.path === duelistTutorialSource ? tutorial.aliases.get(span) : undefined) ??
    (row.path === duelistWorld ? duelistVocabulary.aliases.get(span) : undefined) ??
    (row.path === roobySource ? rooby.aliases.get(span) : undefined) ??
    (row.path === titleSource && titleHeading.aliases.has(span) ? titleHeading.row.id : undefined) ??
    storyNames.aliases.get(`${row.path}:${span}`) ??
    eggLine?.row.id ?? editorTooltip?.row.id ??
    (row.path === gatheringSource ? gatheringSpans.get(span) : undefined) ?? dynamicSceneId(row) ??
    (row.path === duelistAnimations ? animationSpans.get(span) : undefined) ??
    (row.path === duelistStrings ? uiSpans.get(span) : undefined) ?? character?.row.id ?? displayDialog ?? browserDialog?.row.id ?? scrapbookUi ??
    navigationSpans.get(`${row.path}:${span}`) ?? sceneTransitions.displaySpans.get(`${row.path}:${span}`) ??
    (row.path === mailboxSource ? mailboxSpans.get(span) : undefined) ??
    freeDuelDeckSpans.get(`${row.path}:${span}`) ?? progressionMessage?.row.id ??
    (row.path === duelistSubmittedDecks ? submittedCards.displaySpans.get(span) : undefined);
  if (id) textBindings.set(row.id, id);
  else if (logbook.length) textBindings.set(row.id, logbook);
}
const reservedHtmlSpans = new Map();
for (const { row, binding } of supported.values()) {
  const spans = reservedHtmlSpans.get(row.path) ?? [];
  spans.push({ start: row.start, end: row.end }, ...binding.staticSpans ?? []);
  reservedHtmlSpans.set(row.path, spans);
}
const extractedHtml = new Map(playerRows.filter(row => ['html-text', 'html-display-attribute'].includes(row.reason))
  .map(row => [`${row.path}:${row.start}:${row.end}:${row.reason}`, row]));
const generatedSyntax = new Map();
const generatedLabelSpans = new Map();
for (const { path, scope } of sourceFiles.values()) {
  if (!['javascript', 'html-and-inline-javascript'].includes(scope)) continue;
  const original = readSource(path);
  if (!/\b(?:innerHTML|insertAdjacentHTML|writeText|writeCenteredText|writeSpecial|writeFunction)\b/.test(original) &&
      !path.startsWith('scripts/misc/honeycomb/')) continue;
  const candidates = new Map();
  const syntax = path === cheatGuide ? cheatGuideSyntax : [];
  const display = path === cheatGuide ? cheatGuideSpans : generatedHtmlSpans(path, original, syntax);
  if (syntax.length) generatedSyntax.set(path, mergedRanges(syntax));
  for (let span of display) {
    if (path === cheatGuide) {
      const guide = cheatControls.find(control => span.start <= control.start && control.end < span.end);
      if (guide && !original.slice(span.start, guide.start).trim() && span.text.trimStart().startsWith(`- ${guide.code} - `)) {
        span = { ...span, start: guide.end, text: span.text.trimStart().slice(guide.code.length + 5) };
      } else if (!legacyRelease.partsBySpan.has(`${span.start}:${span.end}`) &&
          cheatControls.some(({ code }) => span.text.toLowerCase().includes(`"${code.toLowerCase()}"`))) {
        continue;
      }
    }
    const key = `${span.start}:${span.end}`;
    if (candidates.has(key) && JSON.stringify(candidates.get(key)) !== JSON.stringify(span)) candidates.set(key, null);
    else if (!candidates.has(key)) candidates.set(key, span);
  }
  const spans = [...candidates.values()].filter(Boolean).sort((a, b) => a.start - b.start || a.end - b.end);
  let lastEnd = 0;
  for (const [index, span] of spans.entries()) {
    const { start, end, name, text, quote, writer } = span;
    const pieces = path === cheatGuide ? legacyRelease.partsBySpan.get(`${start}:${end}`) : undefined;
    const lower = lastEnd;
    lastEnd = Math.max(lastEnd, end);
    if (start < lower || (spans[index + 1]?.start ?? Infinity) < end ||
        (!pieces && overlaps(protectedByPath.get(path) ?? [], start, end)) ||
        reservedHtmlSpans.get(path)?.some(range => start < range.end && range.start < end)) continue;
    const reason = name ? 'html-display-attribute' : 'html-text';
    const existing = extractedHtml.get(`${path}:${start}:${end}:${reason}`);
    if (writer && existing?.protectedTokens.length) continue;
    const row = existing ? { ...existing, context: { ...existing.context, generatedHtml: true } } : {
      id: `${path}@${start}:${end}:generated-${reason}`, path, start, end, reason, raw: original.slice(start, end),
      line: original.slice(0, start).split('\n').length, context: { generatedHtml: true },
    };
    const mode = pieces ? 'html-text-fixed' : writer ? 'scene-writer-fragment' : name ? 'html-attribute' : 'html-text';
    supported.set(row.id, { row, binding: { mode, name, quote, pieces: pieces ?? [{ text }] } });
    const labels = generatedLabelSpans.get(path) ?? [];
    labels.push({ start, end, id: row.id });
    generatedLabelSpans.set(path, labels);
    const reserved = reservedHtmlSpans.get(path) ?? [];
    reserved.push({ start, end });
    reservedHtmlSpans.set(path, reserved);
  }
}
const provenSyntax = new Set();
const protectedMarkup = new Map();
const htmlCoverage = new Map([...generatedSyntax].map(([path, syntax]) =>
  [path, mergedRanges([...syntax, ...(generatedLabelSpans.get(path) ?? [])])]));
const htmlFallbackReasons = new Set(['html-text', 'html-display-attribute', 'javascript-display', 'javascript-html-template', 'javascript-html-fragment']);
for (const row of [...playerRows, ...uncertainRows]) {
  if (supported.has(row.id) || textBindings.has(row.id) || !htmlFallbackReasons.has(row.reason) ||
      !htmlCoverage.get(row.path)?.some(span => span.start <= row.start && row.end <= span.end)) continue;
  // A fallback fragment can be the tail of an attribute plus visible labels and closing tags.
  const labels = generatedLabelSpans.get(row.path)?.filter(span => span.start < row.end && row.start < span.end) ?? [];
  if (labels.length) {
    textBindings.set(row.id, labels.length === 1 ? labels[0].id : labels.map(label => label.id));
    continue;
  }
  if (reservedHtmlSpans.get(row.path)?.some(span => span.start < row.end && row.start < span.end)) continue;
  const protectedRow = { ...row, role: 'preserve-exactly', reason: 'generated-html-syntax' };
  protectedRows.push(protectedRow);
  provenSyntax.add(row.id);
  const ranges = protectedMarkup.get(row.path) ?? [];
  ranges.push(protectedRow);
  protectedMarkup.set(row.path, ranges);
}
const playerGrammar = new Set([...sceneCodenames(readSource(sceneRenderer))].filter(token => token.startsWith('*')));
// The original renderer replaces these prefixes without requiring a word boundary.
const compoundGrammar = new Map([
  ['*boyfriend', '*boy'], ['*boys', '*boy'], ['*himself', '*him'], ['*heis*heis*heis', '*he'], ['*DADDYYYY', '*DADDY'],
].filter(([, prefix]) => playerGrammar.has(prefix)));
const compoundPattern = /(\*(?:boyfriend|boys|himself|heis\*heis\*heis|DADDYYYY)\b)/u;
const compoundControls = new Set();
for (const { row, binding } of supported.values()) {
  if (!sceneAllowsPlayerForms(row, binding)) continue;
  const displayOnly = binding.mode === 'scene-transition' || binding.mode === 'character-display';
  const original = displayOnly ? binding.original : readSource(row.path);
  if (!displayOnly && row.path !== duelistTutorialSource) {
    binding.pieces = binding.pieces.flatMap(piece => {
      if (piece.fixed !== undefined || !compoundPattern.test(piece.text)) return [piece];
      return piece.text.split(compoundPattern).map(part => compoundGrammar.has(part) ? { fixed: part } : { text: part });
    });
  }
  const tokens = [];
  const begin = displayOnly ? 0 : row.start;
  const limit = displayOnly ? original.length : row.end;
  let start = begin;
  for (const [piece, { fixed, text }] of binding.pieces.entries()) {
    const end = start + (fixed ?? text).length;
    const compound = compoundGrammar.get(fixed);
    const spacedPronoun = row.path !== duelistTutorialSource && fixed === ' I ';
    if (playerGrammar.has(fixed) || compound || spacedPronoun) {
      const before = start > begin ? original[start - 1] : '';
      const after = end < limit ? original[end] : '';
      const pronoun = spacedPronoun || row.path !== duelistTutorialSource && /^\*[hH](?:e|im|is|imself)$/u.test(fixed) &&
        /[ .']/u.test(after) && (fixed.startsWith('*H') || before === ' ');
      tokens.push({ piece, token: fixed, nickname: fixed === '*Master' || fixed === '*master', pronoun });
      const id = `player-compound:${row.path}:${start}`;
      if (compound && !displayOnly && !compoundControls.has(id)) {
        compoundControls.add(id);
        const protectedRow = { id, path: row.path, start, end, raw: original.slice(start, end),
          role: 'preserve-exactly', reason: 'stock-player-grammar-compound' };
        protectedRows.push(protectedRow);
        const ranges = protectedMarkup.get(row.path) ?? [];
        ranges.push(protectedRow);
        protectedMarkup.set(row.path, ranges);
      }
    }
    start = end;
  }
  if (tokens.length) binding.playerFormTokens = tokens;
}
for (const [path, rows] of protectedMarkup) {
  protectedByPath.set(path, mergedRanges([...(protectedByPath.get(path) ?? []), ...rows]));
}
const unresolved = uncertainRows.filter(row => !provenSyntax.has(row.id) && !supported.has(row.id) && !textBindings.has(row.id)).length;
const excluded = {};
const excludedRows = playerRows.filter(row => !provenSyntax.has(row.id) && !supported.has(row.id) && !textBindings.has(row.id));
for (const { reason } of excludedRows) excluded[reason] = (excluded[reason] ?? 0) + 1;
const excludedCount = excludedRows.length;
const source = { edition, manifestSha256: manifestHash, catalogSha256: sha256(JSON.stringify([...supported])) };
const header = { schemaVersion: 1, source };
const jsonText = value => JSON.stringify(value, null, 2) + '\n';
if (action === 'catalog') {
  const entries = [...supported.values()].map(({ row, binding }) => ({
    id: row.id, path: row.path, line: row.line, reason: row.reason, context: row.context,
    pieces: binding.pieces, placeholders: binding.placeholders,
    ...(binding.operands && { operandSources: binding.operands.map(({ expression }) => expression) }),
    ...(binding.playerFormTokens && { playerFormTokens: binding.playerFormTokens }),
  }));
  writeFileSync(destination, jsonText({ ...header, excluded, unresolved, entries }), { flag: 'wx' });
  console.log(`${edition}: ${entries.length} patchable occurrences; ${excludedCount} excluded; ${unresolved} unresolved.`);
  process.exit(0);
}

if (action === 'inventory') {
  for (const { row, bindingId } of sceneTransitions.occurrences) textBindings.set(row.id, bindingId);
  const transitionRows = sceneTransitions.occurrences.map(({ row }) => row);
  const text = textInventory([...playerRows.filter(row => !provenSyntax.has(row.id)), ...transitionRows, ...speakerLabels.fallbackRows],
    uncertainRows.filter(row => !provenSyntax.has(row.id)), protectedRows, supported, textBindings);
  const assets = assetInventory(root, edition, sourceFiles, scrapbookIndex);
  const media = loadMediaBindings(edition, assets);
  assets.mediaBindingsSha256 = media.sha256;
  assets.counts = {};
  for (const entry of assets.entries) {
    const binding = media.bindings.get(entry.path);
    const preserved = media.preserved.get(entry.path);
    if (binding) {
      entry.status = 'patchable';
      entry.binding = 'static-replacement';
      entry.sourceSha256 = binding.sourceSha256;
      if (binding.sourceText) entry.sourceText = binding.sourceText;
      if (binding.protectedRegions) entry.protectedRegions = binding.protectedRegions;
      if (binding.editableRegions) {
        entry.editableRegions = binding.editableRegions;
        entry.outsideEditableSha256 = binding.outsideEditableSha256;
      }
    } else if (preserved) {
      entry.status = 'protected';
      entry.reason = preserved.reason;
      entry.sourceSha256 = preserved.sourceSha256;
    }
    assets.counts[entry.status] = (assets.counts[entry.status] ?? 0) + 1;
  }
  writeFileSync(destination, jsonText({ ...header, text, assets }), { flag: 'wx' });
  console.log(JSON.stringify({ text: text.counts, assets: assets.status, assetPaths: assets.entries.length }, null, 2));
  process.exit(0);
}

const packText = readFileSync(packPath, 'utf8');
const pack = JSON.parse(packText);
const images = pack.images === undefined ? [] : pack.images;
let locale;
try {
  [locale] = Intl.getCanonicalLocales(pack.locale);
} catch {
  throw new Error('Invalid pack locale');
}
if (pack.schemaVersion !== header.schemaVersion || typeof pack.locale !== 'string' || locale !== pack.locale ||
    locale === 'en' || !Array.isArray(pack.entries) || !Array.isArray(images) || (!pack.entries.length && !images.length) ||
    Object.entries(source).some(([key, value]) => pack.source?.[key] !== value)) {
  throw new Error('Invalid, empty or stale localization pack');
}
if (action === 'check' && images.length) throw new Error('Static check requires a text-only localization pack');
const targets = new Map();
const playerForms = new Map();
for (const entry of pack.entries) {
  if (!supported.has(entry.id) || targets.has(entry.id) || playerForms.has(entry.id)) {
    throw new Error(`Unknown, duplicate or malformed localization target: ${entry.id}`);
  }
  if (entry.forms !== undefined && entry.text === undefined) {
    const { row, binding } = supported.get(entry.id);
    if (!sceneAllowsPlayerForms(row, binding)) throw new Error(`Player forms require a supported scene display: ${entry.id}`);
    playerForms.set(entry.id, entry.forms);
  } else if (entry.forms === undefined && Array.isArray(entry.text)) {
    targets.set(entry.id, entry.text);
  } else {
    throw new Error(`Expected text or player forms for ${entry.id}`);
  }
}

let media;
let mediaFiles;
if (images.length) {
  if (edition !== 'desktop-v14') throw new Error('The web source snapshot does not contain verified image originals');
  media = loadMediaBindings(edition, assetInventory(root, edition, sourceFiles, scrapbookIndex));
  if (pack.mediaBindingsSha256 !== media.sha256) throw new Error('Missing or stale media binding fingerprint');
  mediaFiles = buildMedia(packPath, images, media.bindings);
}

const markers = new Map();
const grammarMarkers = new Map();
const tutorialMarkers = new Map();
const tutorialGrammar = new Map();
const gatheringMarkers = new Map();
const gatheringEdits = [];
const dynamicMarkers = new Map();
const dynamicEdits = new Map();
const diggyMessages = [];
let localizedDiagnostic = false;
let localizedJunkNames = false;
const phoneHelpByDesktopId = new Map(phoneHelp.entries.map(entry => [`duelist-ui:${entry.row.context.key}`, entry]));
const phoneHelpOverrides = new Map();
let localizedDeckDeletion = false;
const localizedDeckFormats = [];
const localizedDeckCopy = [];
const localizedBrowserDeckCopy = [];
const deckCards = new Map();
for (const [key, code] of freeDuelDecks.inheritedCards) {
  const related = deckCards.get(code) ?? [];
  related.push(key);
  deckCards.set(code, related);
}
const cardNames = new Map();
const logCardNames = [];
const animationMessages = [];
const eventMessages = [];
let localizedChoiceToast = false;
let localizedLogOwner;
const cardRules = [];
const triggerRules = [];
const duelistAmounts = [];
let duelistOwnTurn;
const duelistReminders = [];
const duelistVocabularyLabels = [];
const inventoryLabels = [];
const characterLabels = [];
const storyNameLabels = [];
const navigationLabels = [];
const grottoLabels = [];
let localizeGrottoRooms = false;
const transitionLabels = [];
const mailboxLabels = [];
const changelogLabels = [];
const alternateSpeakerLabels = [];
const roobyLabels = [];
let generatedCardRules = 0;
let generatedPassives = 0;
const generatedTriggerForms = new Set();
const editsByPath = new Map();
let honeycombDescriptions = 0;
let honeycombValues = 0;
let honeycombSubjects = 0;
let honeycombFragments = 0;
const honeycombLists = [];
const honeycombHeadingLabels = [];
const honeycombProgressionLabels = [];
const localizedProgressionMessages = new Map();
const honeycombUnits = [];
let honeycombConditions = 0;
const conditionWordOverrides = [];
const conditionListOverrides = [];
const conditionGrammarOverrides = [];
const honeycombAuthored = [];
const honeycombNames = [];
const honeycombPreviews = [];
const previewKinds = new Set();
const honeycombGrouped = { recipe: [], status: [], target: [], recipient: [] };
const honeycombTargetLabels = [];
const honeycombTargetPhrases = [];
const honeycombAimMessages = [];
const honeycombStatusMessages = [];
const honeycombForecastLabels = [];
const honeycombIntentLabels = [];
const localizedModNotices = [];
const localizedHoneycombVariants = new Map();
for (const { row, binding } of honeycombVariants.entries) {
  const translated = targets.get(row.id);
  if (!translated) continue;
  validateTextParts(row, binding, translated);
  const replacement = honeycombVariantReplacement(row, binding, translated[0]);
  if (replacement) {
    const variants = localizedHoneycombVariants.get(binding.parent) ?? [];
    variants.push(replacement);
    localizedHoneycombVariants.set(binding.parent, variants);
  }
}
for (const [id, { row, binding }] of [...supported, ...honeycombVariants.parents]) {
  const variants = localizedHoneycombVariants.get(id);
  if (binding.mode === 'honeycomb-description-variant' || !targets.has(id) && !playerForms.has(id) && !variants) continue;
  const translated = targets.get(id) ?? [binding.pieces[0].text];
  if (binding.mode === 'duelist-amount-display') {
    validateTextParts(row, binding, translated);
    const amount = duelistAmountReplacement(row, binding, translated[0]);
    if (amount) duelistAmounts.push(amount);
    continue;
  }
  if (binding.mode === 'honeycomb-progression-display') {
    validateTextParts(row, binding, translated);
    const replacement = progressionDisplayReplacement(row, binding, translated);
    if (replacement) honeycombProgressionLabels.push(replacement);
    continue;
  }
  if (binding.mode === 'honeycomb-progression-message') {
    validateTextParts(row, binding, translated);
    const replacement = progressionMessageReplacement(row, binding, translated[0]);
    if (replacement) {
      const messages = localizedProgressionMessages.get(row.path) ?? [];
      messages.push(replacement);
      localizedProgressionMessages.set(row.path, messages);
    }
    continue;
  }
  if (binding.mode === 'honeycomb-keyword-heading') {
    validateTextParts(row, binding, translated);
    const replacement = honeycombKeywordReplacement(row, binding, translated[0]);
    if (replacement) honeycombHeadingLabels.push(replacement);
    continue;
  }
  if (binding.mode === 'honeycomb-description-list') {
    validateTextParts(row, binding, translated);
    const replacement = honeycombListReplacement(row, binding, translated[0]);
    if (replacement) honeycombLists.push(replacement);
    continue;
  }
  if (binding.mode === 'mod-notice') {
    validateTextParts(row, binding, translated);
    const replacement = modNoticeReplacement(row, binding, translated);
    if (replacement) localizedModNotices.push(replacement);
    continue;
  }
  if (binding.mode === 'honeycomb-intent-rule') {
    validateTextParts(row, binding, translated);
    const replacement = intentRuleReplacement(row, binding, translated[0]);
    if (replacement) honeycombIntentLabels.push(replacement);
    continue;
  }
  if (binding.mode === 'honeycomb-forecast') {
    validateTextParts(row, binding, translated);
    const replacement = forecastReplacement(row, binding, translated[0]);
    if (replacement) honeycombForecastLabels.push(replacement);
    continue;
  }
  if (binding.mode === 'honeycomb-status-display') {
    validateTextParts(row, binding, translated);
    const replacement = statusDisplayReplacement(row, binding, translated[0]);
    if (replacement) honeycombStatusMessages.push(replacement);
    continue;
  }
  if (binding.mode === 'honeycomb-aim-message') {
    validateTextParts(row, binding, translated);
    const replacement = aimDisplayReplacement(row, binding, translated[0]);
    if (replacement) honeycombAimMessages.push(replacement);
    continue;
  }
  if (binding.mode === 'honeycomb-target-label' || binding.mode === 'honeycomb-target-phrase') {
    validateTextParts(row, binding, translated);
    const replacement = targetDisplayReplacement(row, binding, translated[0]);
    if (replacement) {
      const collection = binding.mode === 'honeycomb-target-label' ? honeycombTargetLabels : honeycombTargetPhrases;
      collection.push(replacement);
    }
    continue;
  }
  if (binding.mode === 'honeycomb-collection-unit') {
    validateTextParts(row, binding, translated);
    const replacement = honeycombUnitReplacement(row, binding, translated[0]);
    if (replacement) honeycombUnits.push(replacement);
    continue;
  }
  if (binding.mode === 'honeycomb-condition-word') {
    validateTextParts(row, binding, translated);
    const replacement = conditionWordReplacement(row, binding, translated[0]);
    if (replacement) conditionWordOverrides.push(replacement);
    continue;
  }
  if (binding.mode === 'honeycomb-condition-list' || binding.mode === 'honeycomb-condition-grammar') {
    validateTextParts(row, binding, translated);
    const replacement = compoundConditionReplacement(row, binding, translated[0]);
    const overrides = binding.mode === 'honeycomb-condition-list' ? conditionListOverrides : conditionGrammarOverrides;
    if (replacement) overrides.push(replacement);
    continue;
  }
  if (binding.mode === 'gathering-character-narration') {
    validateTextParts(row, binding, translated);
    gatheringEdits.push(...gatheringLineEdits(row, binding, translated[0], gatheringMarkers));
    continue;
  }
  if (binding.mode === 'dynamic-scene') {
    validateTextParts(row, binding, translated);
    const edits = dynamicSceneEdits(row, binding, translated, dynamicMarkers);
    if (edits.length) dynamicEdits.set(row.path, (dynamicEdits.get(row.path) ?? []).concat(edits));
    continue;
  }
  if (binding.mode === 'diggy-reward-message') {
    validateTextParts(row, binding, translated);
    const replacement = diggyRewardReplacement(row, binding, translated[0]);
    if (replacement) diggyMessages.push(replacement);
    continue;
  }
  if (binding.mode === 'duelist-log-owner') {
    validateTextParts(row, binding, translated);
    localizedLogOwner = logOwnerReplacement(row, binding, translated[0]);
    continue;
  }
  if (binding.mode === 'duelist-animation-message') {
    validateTextParts(row, binding, translated);
    const edits = animationMessageEdits(row, binding, translated[0]);
    animationMessages.push(...edits);
    if (edits.length && row.context.key === 'chose') localizedChoiceToast = true;
    continue;
  }
  if (binding.mode === 'duelist-event-display') {
    validateTextParts(row, binding, translated);
    const replacement = duelistEventReplacement(row, binding, translated[0]);
    if (replacement) eventMessages.push(replacement);
    continue;
  }
  if (binding.mode === 'duelist-phone-help') {
    const [original] = validateTextParts(row, binding, translated);
    if (translated[0] !== original.text) {
      if (/[<>]/u.test(translated[0])) throw new Error(`Unexpected markup in Duelist UI message: ${row.id}`);
      if (JSON.stringify(messageSlots(translated[0])) !== JSON.stringify(binding.placeholders)) {
        throw new Error(`Changed format placeholders for ${row.id}`);
      }
      phoneHelpOverrides.set(`${row.context.page}:${row.context.paragraph}`, translated[0].trim());
    }
    continue;
  }
  if (binding.mode === 'calendar-format') {
    validateTextParts(row, binding, translated);
    const replacement = calendarFormatReplacement(row, binding, translated[0]);
    if (replacement) localizedDeckFormats.push(replacement);
    continue;
  }
  if (binding.mode === 'free-duel-deck') {
    const [original] = validateTextParts(row, binding, translated);
    if (translated[0] !== original.text) {
      localizedDeckCopy.push([JSON.stringify([binding.key, binding.field, original.text]), translated[0].trim()]);
      const browserKey = browserDecks.links.get(row.id);
      if (browserKey) localizedBrowserDeckCopy.push([browserKey, translated[0].trim()]);
    }
    continue;
  }
  if (binding.mode === 'duelist-card-name') {
    const [original] = validateTextParts(row, binding, translated);
    if (translated[0] !== original.text) {
      const label = translated[0].trim();
      cardNames.set(binding.code, [original.text, label]);
      logCardNames.push([JSON.stringify([binding.code, original.text]), label]);
      for (const key of deckCards.get(binding.code) ?? []) localizedDeckCopy.push([JSON.stringify([key, 'name', original.text]), label]);
      for (const [ref, code] of browserDecks.inheritedCards) {
        if (code === binding.code) localizedBrowserDeckCopy.push([JSON.stringify([ref, 'name', original.text]), label]);
      }
    }
    continue;
  }
  if (binding.mode === 'duelist-card-rule') {
    validateTextParts(row, binding, translated);
    const replacement = cardRuleReplacement(row, binding, translated);
    if (replacement) cardRules.push(replacement);
    continue;
  }
  if (binding.mode === 'duelist-trigger-label') {
    const [{ text }] = validateTextParts(row, binding, translated);
    if (translated[0] !== text) triggerRules.push([JSON.stringify([row.context.key, text]), translated[0]]);
    continue;
  }
  if (binding.mode === 'duelist-turn-qualifier') {
    validateTextParts(row, binding, translated);
    duelistOwnTurn = generatedRuleTemplate(row, binding, translated);
    continue;
  }
  if (binding.mode === 'duelist-reminder') {
    validateTextParts(row, binding, translated);
    const replacement = reminderReplacement(row, binding, translated);
    if (replacement) duelistReminders.push(replacement);
    continue;
  }
  if (binding.mode === 'duelist-vocabulary') {
    validateTextParts(row, binding, translated);
    const replacement = duelistVocabularyReplacement(row, binding, translated[0]);
    if (replacement) duelistVocabularyLabels.push(replacement);
    continue;
  }
  if (binding.mode === 'inventory-display') {
    validateTextParts(row, binding, translated);
    const replacement = inventoryReplacement(row, binding, translated);
    if (replacement) {
      inventoryLabels.push(replacement);
      if (row.context.table === 'diggingJunkArray' && row.context.field === 'name') localizedJunkNames = true;
    }
    continue;
  }
  if (binding.mode === 'character-display') {
    const forms = playerForms.get(id);
    if (!forms) validateTextParts(row, binding, translated);
    const replacement = forms ? playerFormDisplay(row, binding, forms, markers, grammarMarkers) :
      characterDisplayReplacement(row, binding, translated);
    if (replacement) characterLabels.push(replacement);
    continue;
  }
  if (binding.mode === 'story-name') {
    validateTextParts(row, binding, translated);
    const replacement = characterDisplayReplacement(row, binding, translated);
    if (replacement) storyNameLabels.push(replacement);
    continue;
  }
  if (binding.mode === 'town-navigation') {
    validateTextParts(row, binding, translated);
    const replacement = townNavigationReplacement(row, binding, translated);
    if (replacement) {
      navigationLabels.push(replacement);
      if (row.context.scope === 'place' && grottoPlaces.has(row.context.key)) localizeGrottoRooms = true;
    }
    continue;
  }
  if (binding.mode === 'grotto-event-title') {
    validateTextParts(row, binding, translated);
    const replacement = grottoReplacement(row, binding, translated, markers);
    if (replacement) grottoLabels.push(replacement);
    continue;
  }
  if (['scene-transition', 'mailbox-subject', 'changelog-line', 'speaker-label', 'rooby-display'].includes(binding.mode)) {
    const forms = playerForms.get(id);
    if (!forms) validateTextParts(row, binding, translated);
    const replacement = forms ? playerFormDisplay(row, binding, forms, markers, grammarMarkers) :
      characterDisplayReplacement(row, binding, translated);
    const labels = binding.mode === 'scene-transition' ? transitionLabels :
      binding.mode === 'mailbox-subject' ? mailboxLabels :
      binding.mode === 'speaker-label' ? alternateSpeakerLabels : binding.mode === 'rooby-display' ? roobyLabels : changelogLabels;
    if (replacement) labels.push(replacement);
    continue;
  }
  if (binding.mode === 'honeycomb-grouped') {
    validateTextParts(row, binding, translated);
    const replacement = groupedReplacement(row, binding, translated[0]);
    if (replacement) honeycombGrouped[binding.kind].push(replacement);
    continue;
  }
  if (binding.mode === 'honeycomb-authored-display') {
    validateTextParts(row, binding, translated);
    const replacement = authoredReplacement(row, binding, translated);
    if (replacement) honeycombAuthored.push([replacement.key, replacement.text]);
    continue;
  }
  if (binding.mode === 'honeycomb-card-name') {
    validateTextParts(row, binding, translated);
    const replacement = honeycombNameReplacement(row, binding, translated, honeycombFilters.tokens);
    if (replacement) honeycombNames.push(replacement);
    continue;
  }
  if (binding.mode === 'honeycomb-preview') {
    validateTextParts(row, binding, translated);
    const replacement = previewReplacement(row, binding, translated);
    if (replacement) {
      honeycombPreviews.push(replacement);
      previewKinds.add(binding.kind);
    }
    continue;
  }
  let edits;
  if (binding.mode === 'browser-dialog') {
    validateTextParts(row, binding, translated);
    edits = browserDialogEdits(row, binding, translated);
  } else if (binding.mode === 'title-heading') {
    validateTextParts(row, binding, translated);
    edits = titleHeadingEdits(readSource(row.path), translated, locale);
  } else if (binding.mode === 'diagnostic-display') {
    validateTextParts(row, binding, translated);
    edits = diagnosticMessageEdits(row, binding, translated);
    localizedDiagnostic ||= edits.length > 0;
  } else if (binding.mode === 'duelist-effect-template') {
    validateTextParts(row, binding, translated);
    edits = generatedRuleEdits(row, binding, translated);
    if (edits.length) {
      generatedCardRules++;
      if (row.context.helper) generatedPassives++;
      if (row.context.labelHelper) generatedTriggerForms.add(row.id);
    }
  } else if (binding.mode === 'honeycomb-effect-display') {
    validateTextParts(row, binding, translated);
    edits = descriptionEdits(row, binding, translated[0], variants);
    if (edits.length) {
      if (binding.fragment) honeycombFragments++;
      else if (row.context.value) honeycombValues++;
      else if (row.context.subject) honeycombSubjects++;
      else if (row.context.condition || row.context.conditionFormat) honeycombConditions++;
      else honeycombDescriptions++;
    }
  } else if (row.path === duelistTutorialSource) {
    edits = playerForms.has(id) ? buildPlayerFormEdits(row, binding, playerForms.get(id), tutorialMarkers, tutorialGrammar) :
      buildEdits(row, binding, translated, tutorialMarkers);
  } else if (playerForms.has(id)) {
    edits = buildPlayerFormEdits(row, binding, playerForms.get(id), markers, grammarMarkers);
  } else edits = buildEdits(row, binding, translated, markers);
  if (!edits.length) continue;
  const phone = phoneHelpByDesktopId.get(id);
  if (phone) {
    const key = `${phone.row.context.page}:${phone.row.context.paragraph}`;
    if (!phoneHelpOverrides.has(key)) phoneHelpOverrides.set(key, phone.binding.pieces[0].text);
  }
  if (calendarDeleteIds.has(row.id)) localizedDeckDeletion = true;
  const changes = editsByPath.get(row.path) ?? [];
  for (const edit of edits) {
    if (overlaps(protectedByPath.get(row.path) ?? [], edit.start, edit.end)) {
      throw new Error(`Protected source overlap: ${row.id}`);
    }
    changes.push(edit);
  }
  editsByPath.set(row.path, changes);
}
function addRendererEdits(path, edits) {
  for (const edit of edits) {
    if (overlaps(protectedByPath.get(path) ?? [], edit.start, edit.end)) {
      throw new Error(`Renderer hook overlaps protected source: ${path}`);
    }
  }
  const changes = editsByPath.get(path) ?? [];
  editsByPath.set(path, changes.concat(edits));
}
if (localizedModNotices.length) addRendererEdits(modDialogSource,
  modNoticeEdits(readSource(modDialogSource), localizedModNotices, locale));
if (localizedDiagnostic) addRendererEdits(diagnosticSource, diagnosticRendererEdits(diagnostic));
if (gatheringEdits.length) addRendererEdits(gatheringSource, gatheringEdits);
for (const [path, edits] of dynamicEdits) addRendererEdits(path, edits);
const diggyReward = diggyMessages.length || localizedJunkNames ?
  diggyRewardEdits(readSource(diggySource), diggyMessages, locale, localizedJunkNames) : null;
if (diggyReward) addRendererEdits(diggySource, diggyReward.edits);
if (markers.size || gatheringMarkers.size || dynamicMarkers.size || grammarMarkers.size || diggyReward?.scene) {
  addRendererEdits(sceneRenderer, rendererEdits(readSource(sceneRenderer), markers, gatheringMarkers,
    diggyReward?.scene, dynamicMarkers, grammarMarkers, locale));
}
if (tutorialMarkers.size || tutorialGrammar.size) {
  addRendererEdits(duelistSceneSource, duelistSceneRendererEdits(readSource(duelistSceneSource), tutorialMarkers, tutorialGrammar));
}
const groupedCount = Object.values(honeycombGrouped).reduce((count, entries) => count + entries.length, 0);
const localizedConditions = honeycombConditions || conditionWordOverrides.length || conditionListOverrides.length || conditionGrammarOverrides.length;
const localizedTargets = honeycombTargetLabels.length || honeycombTargetPhrases.length || honeycombGrouped.target.length;
const localizedStatusNames = Boolean(honeycombGrouped.status.length || honeycombStatusMessages.length);
const localizedEntities = previewKinds.has('entity-name');
const optionLists = previewKinds.has('effect-option') || previewKinds.has('effect-option-format');
const localizedHolders = localizedEntities || previewKinds.has('holder-word');
const nestedHoneycomb = Boolean(honeycombValues || honeycombSubjects || honeycombFragments || honeycombLists.length || honeycombUnits.length ||
  localizedConditions || localizedTargets || localizedStatusNames || localizedEntities || optionLists ||
  ['encounter-name', 'card-type-name', 'resource-name'].some(kind => previewKinds.has(kind)));
const generatedPreviews = Boolean(honeycombDescriptions || groupedCount || nestedHoneycomb);
const patchCards = generatedPreviews || honeycombAuthored.length > 0 || localizedHolders;
if (patchCards || honeycombPreviews.length) {
  const hooks = descriptionRendererEdits(readSource(honeycombEffects), patchCards ? readSource(honeycombCards) : '',
    honeycombAuthored, { patchCards, previews: honeycombPreviews, nested: nestedHoneycomb,
      holderNames: localizedHolders, optionLists, locale });
  addRendererEdits(honeycombEffects, hooks.effects);
  if (hooks.cards.length) addRendererEdits(honeycombCards, hooks.cards);
}
if (honeycombUnits.length || honeycombSubjects) {
  addRendererEdits(honeycombEffects, honeycombVocabularyEdits(readSource(honeycombEffects), honeycombUnits, honeycombSubjects));
}
if (honeycombLists.length) addRendererEdits(honeycombEffects, honeycombListEdits(readSource(honeycombEffects), honeycombLists, locale));
if (honeycombHeadingLabels.length) {
  const { cards, tooltip } = honeycombKeywordEdits(readSource(honeycombCards), readSource(keywordTooltip), honeycombHeadingLabels);
  addRendererEdits(honeycombCards, cards);
  addRendererEdits(keywordTooltip, tooltip);
}
if (honeycombProgressionLabels.length) {
  for (const [path, edits] of progressionDisplayEdits(readSource, honeycombProgressionLabels, locale)) addRendererEdits(path, edits);
}
for (const [path, messages] of localizedProgressionMessages) addRendererEdits(path, progressionMessageEdits(readSource(path), messages, locale));
if (localizedConditions) {
  for (const [path, edits] of conditionDisplayEdits(readSource, conditionWordOverrides)) addRendererEdits(path, edits);
  addRendererEdits(honeycombEffects, compoundConditionEdits(readSource(honeycombEffects), conditionListOverrides, conditionGrammarOverrides, locale));
}
if (honeycombNames.length) {
  for (const [path, edits] of honeycombNameEdits(readSource, honeycombNames)) addRendererEdits(path, edits);
}
if (patchCards || honeycombNames.length) {
  for (const [path, edits] of localizedCardFitEdits(readSource, { rules: patchCards })) addRendererEdits(path, edits);
}
for (const [path, edits] of previewRendererEdits(readSource, previewKinds, generatedPreviews)) {
  addRendererEdits(path, edits);
}
if (groupedCount) {
  addRendererEdits(honeycombEffects, groupedRendererEdits(readSource(honeycombEffects), honeycombGrouped, locale));
}
if (localizedTargets) {
  for (const [path, edits] of targetDisplayEdits(readSource, honeycombTargetLabels, honeycombTargetPhrases, honeycombGrouped.target, Boolean(groupedCount))) {
    addRendererEdits(path, edits);
  }
}
if (honeycombAimMessages.length) {
  addRendererEdits(honeycombAim, aimDisplayEdits(readSource(honeycombAim), honeycombAimMessages));
}
if (localizedStatusNames) {
  for (const [path, edits] of statusDisplayEdits(readSource, honeycombStatusMessages, honeycombGrouped.status)) {
    addRendererEdits(path, edits);
  }
}
if (honeycombIntentLabels.length) {
  addRendererEdits(honeycombEnemyRules, intentRuleEdits(readSource(honeycombEnemyRules), honeycombIntentLabels, locale));
}
if (localizedStatusNames || honeycombNames.length || honeycombForecastLabels.length ||
    previewKinds.has('entity-name') || previewKinds.has('ability-name')) {
  for (const [path, edits] of forecastDisplayEdits(readSource, honeycombForecastLabels)) addRendererEdits(path, edits);
}
if (cardNames.size) {
  addRendererEdits(duelistCardView, cardNameRendererEdits(readSource(duelistCardView), cardNames));
}
const generatedLabels = Boolean(generatedTriggerForms.size || triggerRules.length || duelistOwnTurn !== undefined);
const generatedDuelistDisplay = Boolean(generatedCardRules || generatedLabels);
if (logCardNames.length || cardRules.length || generatedDuelistDisplay || localizedLogOwner !== undefined) {
  addRendererEdits(duelistLog, duelistLogEdits(readSource(duelistLog), {
    names: logCardNames, words: cardRules, generated: generatedDuelistDisplay, triggers: triggerRules,
    owner: localizedLogOwner,
  }));
}
if (animationMessages.length || logCardNames.length || cardRules.length || generatedDuelistDisplay) {
  const aliases = duelistAnimationEdits(readSource(duelistAnimations), {
    names: logCardNames.length > 0,
    rules: cardRules.length > 0 || generatedDuelistDisplay,
    choices: cardRules.length > 0,
    choiceToast: localizedChoiceToast,
  });
  const edits = [...animationMessages, ...aliases].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  addRendererEdits(duelistAnimations, edits);
}
if (cardRules.length) {
  addRendererEdits(duelistDuel, duelistChoiceEdits(readSource(duelistDuel)));
}
if (eventMessages.length) {
  for (const [path, edits] of duelistEventEdits(readSource, eventMessages)) addRendererEdits(path, edits);
}
if (cardNames.size || cardRules.length || generatedDuelistDisplay) {
  addRendererEdits(duelistCanvas, canvasRendererEdits(readSource(duelistCanvas), locale));
}
if (cardRules.length || generatedDuelistDisplay) {
  const ruleOptions = { generated: generatedDuelistDisplay, triggers: triggerRules };
  addRendererEdits(duelistCardView, cardRuleRendererEdits(readSource(duelistCardView), cardRules, ruleOptions));
}
if (generatedDuelistDisplay) {
  addRendererEdits(duelistText, generatedRuleRuntimeEdits(effectSource,
    { passives: Boolean(generatedPassives), labels: generatedLabels, triggers: triggerRules, locale,
      ownTurn: duelistOwnTurn, amounts: duelistAmounts }));
}
if (generatedLabels) {
  // A partial pack still carries translated inner labels through original outer templates.
  for (const { row, binding } of supported.values()) {
    if (!row.context.labelHelper || binding.mode !== 'duelist-effect-template' || generatedTriggerForms.has(row.id)) continue;
    addRendererEdits(duelistText, generatedRuleEdits(row, binding, [binding.pieces[0].text], true));
  }
}
if (duelistReminders.length || generatedLabels || duelistVocabularyLabels.length) {
  const hooks = reminderRendererEdits(readSource(duelistCardView), readSource(duelistCreatorView),
    duelistReminders, duelistReminderBindings, triggerRules);
  addRendererEdits(duelistCardView, hooks.card);
  addRendererEdits(duelistCreatorView, hooks.creator);
}
if (duelistVocabularyLabels.length) {
  for (const [path, edits] of duelistVocabularyEdits(readSource, duelistVocabularyLabels, locale)) {
    addRendererEdits(path, edits);
  }
}
if (inventoryLabels.length) {
  for (const [path, edits] of inventoryRendererEdits(readSource, inventoryLabels)) addRendererEdits(path, edits);
}
if (characterLabels.length) {
  for (const [path, edits] of characterRendererEdits(readSource, characterLabels)) addRendererEdits(path, edits);
}
if (storyNameLabels.length) {
  for (const [path, edits] of storyNameEdits(readSource, storyNameLabels)) addRendererEdits(path, edits);
}
if (navigationLabels.length) {
  for (const [path, edits] of townNavigationEdits(readSource, navigationLabels)) addRendererEdits(path, edits);
}
if (grottoLabels.length || localizeGrottoRooms) {
  addRendererEdits(grottoSource, grottoEdits(readSource(grottoSource), grottoLabels, localizeGrottoRooms));
}
if (transitionLabels.length || mailboxLabels.length) {
  addRendererEdits(sceneRenderer, sceneTransitionEdits(readSource(sceneRenderer), [...transitionLabels, ...mailboxLabels]));
}
if (changelogLabels.length) {
  addRendererEdits(sceneRenderer, changelogEdits(readSource(sceneRenderer), changelogLabels));
}
if (alternateSpeakerLabels.length) {
  addRendererEdits(sceneRenderer, speakerLabelEdits(readSource(sceneRenderer), alternateSpeakerLabels));
}
if (roobyLabels.length) {
  const { stock, scenes } = roobyEdits(readSource(sceneRenderer), rooby, roobyLabels);
  addRendererEdits(roobySource, stock);
  addRendererEdits(sceneRenderer, scenes);
}
if (localizedDeckDeletion) {
  addRendererEdits(calendarHost, calendarDeleteEdits(readSource(calendarHost)));
}
if (localizedDeckFormats.length) {
  addRendererEdits(calendarHost, calendarFormatEdits(readSource(calendarHost), localizedDeckFormats, locale));
}
if (localizedDeckCopy.length) {
  addRendererEdits(calendarHost, freeDuelDeckEdits(readSource(calendarHost), localizedDeckCopy));
}
if (localizedBrowserDeckCopy.length) {
  addRendererEdits(deckBrowser, deckBrowserEdits(readSource(deckBrowser), localizedBrowserDeckCopy));
}
if (phoneHelpOverrides.size) {
  addRendererEdits(duelistDom, duelistPhoneHelpEdits(readSource(duelistDom), [...phoneHelpOverrides]));
}
if (editsByPath.size) {
  for (const [path, edits] of localeRenderingEdits(readSource, locale)) addRendererEdits(path, edits);
}

function spliceSource(original, edits) {
  const result = [];
  const reverse = [];
  let cursor = 0;
  let delta = 0;
  for (const { start, end, value } of edits.sort((a, b) => a.start - b.start || a.end - b.end || (a.order ?? 0) - (b.order ?? 0))) {
    if (start < cursor || end < start || end > original.length) throw new Error('Overlapping or invalid edit');
    result.push(original.slice(cursor, start), value);
    reverse.push({ start: start + delta, end: start + delta + value.length, value: original.slice(start, end) });
    delta += value.length - (end - start);
    cursor = end;
  }
  result.push(original.slice(cursor));
  return { result: result.join(''), reverse };
}
const output = new Map();
const transforms = new Map();
for (const [path, edits] of editsByPath) {
  const original = readSource(path);
  if (sceneMarkerPattern.test(original) || (grammarMarkers.size || tutorialGrammar.size) && original.includes(sceneGrammarMarkerPrefix)) {
    throw new Error(`Marker collision: ${path}`);
  }
  const { result, reverse } = spliceSource(original, edits);
  if (spliceSource(result, reverse).result !== original) throw new Error(`Source round trip differs: ${path}`);
  validateSyntax(path, result);
  output.set(path, result);
  transforms.set(path, edits.map((edit, index) => ({
    end: edit.end, delta: reverse[index].end - edit.end,
  })));
}
let protectedSpansChecked = 0;
for (const row of protectedRows) {
  const transform = transforms.get(row.path);
  if (!transform) continue;
  const delta = transform.findLast(edit => edit.end <= row.start)?.delta ?? 0;
  if (output.get(row.path).slice(row.start + delta, row.end + delta) !== row.raw) {
    throw new Error(`Protected source changed after reinsertion: ${row.id}`);
  }
  protectedSpansChecked++;
}
for (const [path, { bytes }] of mediaFiles ?? []) {
  if (output.has(path)) throw new Error(`Overlapping text and media paths: ${path}`);
  output.set(path, bytes);
}
const receipt = {
  ...header, locale, packSha256: sha256(packText), selected: targets.size + playerForms.size, markers: markers.size + tutorialMarkers.size,
  ...(honeycombDescriptions && { honeycombDescriptions }),
  ...(honeycombValues && { honeycombValues }),
  ...(honeycombSubjects && { honeycombSubjects }),
  ...(honeycombUnits.length && { honeycombUnits: honeycombUnits.length }),
  ...(honeycombConditions && { honeycombConditions }),
  ...(conditionWordOverrides.length && { honeycombConditionWords: conditionWordOverrides.length }),
  ...(conditionListOverrides.length && { honeycombConditionLists: conditionListOverrides.length }),
  ...(conditionGrammarOverrides.length && { honeycombConditionGrammar: conditionGrammarOverrides.length }),
  ...(honeycombAuthored.length && { honeycombAuthored: honeycombAuthored.length }),
  ...(honeycombNames.length && { honeycombCardNames: honeycombNames.length }),
  ...(honeycombPreviews.length && { honeycombPreviews: honeycombPreviews.length }),
  ...(groupedCount && { honeycombGrouped: groupedCount }),
  ...(honeycombTargetLabels.length && { honeycombTargetLabels: honeycombTargetLabels.length }),
  ...(honeycombTargetPhrases.length && { honeycombTargetPhrases: honeycombTargetPhrases.length }),
  ...(honeycombAimMessages.length && { honeycombAimMessages: honeycombAimMessages.length }),
  ...(honeycombStatusMessages.length && { honeycombStatusMessages: honeycombStatusMessages.length }),
  ...(honeycombForecastLabels.length && { honeycombForecastLabels: honeycombForecastLabels.length }),
  ...(honeycombIntentLabels.length && { honeycombIntentLabels: honeycombIntentLabels.length }),
  ...(cardNames.size && { cardDisplayNames: cardNames.size }),
  ...(cardRules.length && { cardDisplayRules: cardRules.length }),
  ...(generatedCardRules && { cardDisplayTemplates: generatedCardRules }),
  ...(triggerRules.length && { cardDisplayTriggers: triggerRules.length }),
  ...((generatedTriggerForms.size || duelistOwnTurn !== undefined) &&
    { cardDisplayTriggerForms: generatedTriggerForms.size + Number(duelistOwnTurn !== undefined) }),
  ...(duelistReminders.length && { cardDisplayReminders: duelistReminders.length }),
  ...(duelistVocabularyLabels.length && { cardDisplayVocabulary: duelistVocabularyLabels.length }),
  ...(inventoryLabels.length && { inventoryLabels: inventoryLabels.length }),
  ...(characterLabels.length && { characterLabels: characterLabels.length }),
  ...(navigationLabels.length && { navigationLabels: navigationLabels.length }),
  ...(transitionLabels.length && { transitionLabels: transitionLabels.length }),
  ...(mailboxLabels.length && { mailboxLabels: mailboxLabels.length }),
  ...(changelogLabels.length && { changelogLabels: changelogLabels.length }),
  ...(alternateSpeakerLabels.length && { speakerLabels: alternateSpeakerLabels.length }),
  ...(localizedDeckFormats.length && { freeDuelFormats: localizedDeckFormats.length }),
  ...(localizedDeckCopy.length && { freeDuelDeckLabels: localizedDeckCopy.length }),
  ...(localizedBrowserDeckCopy.length && { browserDeckLabels: localizedBrowserDeckCopy.length }),
  ...(media && { mediaBindingsSha256: media.sha256, selectedImages: images.length }),
  files: [...output].map(([path, contents]) => ({
    path, originalSha256: mediaFiles?.get(path)?.binding.sourceSha256 ?? sourceFiles.get(path).sha256, sha256: sha256(contents),
  })),
};
if (action === 'check') {
  console.log(JSON.stringify({ source, locale, packSha256: receipt.packSha256, selected: receipt.selected,
    textFiles: receipt.files.length, protectedSpansChecked }, null, 2));
  process.exit(0);
}
output.set('localization-receipt.json', jsonText(receipt));

function* overlayFiles(folder, base = folder) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) yield* overlayFiles(path, base);
    else if (entry.isFile()) yield relative(base, path);
    else throw new Error(`Unexpected link or special overlay entry: ${path}`);
  }
}
if (action === 'verify') {
  if (!lstatSync(destination).isDirectory()) throw new Error('Expected an overlay directory');
  const files = [...overlayFiles(destination)];
  if (files.length !== output.size || files.some(path => !output.has(path) ||
      !readFileSync(join(destination, path)).equals(Buffer.from(output.get(path))))) {
    throw new Error('Overlay differs from the reviewed pack or contains unexpected files');
  }
} else {
  // Claim a fresh path before staging so a concurrent build cannot replace it.
  mkdirSync(destination);
  let stage;
  let success = false;
  try {
    stage = mkdtempSync(join(dirname(destination), '.syrup-l10n-'));
    for (const [path, contents] of output) {
      const target = join(stage, path);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, contents, { flag: 'wx' });
    }
    renameSync(stage, destination);
    success = true;
  } finally {
    if (stage) rmSync(stage, { recursive: true, force: true });
    if (!success) rmdirSync(destination);
  }
}
console.log(`${action}: ${locale}, ${receipt.selected} selected, ${receipt.files.length} changed files, ${receipt.markers} protected scene substitutions`);
