import { parse } from 'parse5';

export function localeRenderingEdits(readSource, locale) {
  const html = readSource('index.html');
  const root = parse(html, { sourceCodeLocationInfo: true }).childNodes.find(node => node.tagName === 'html');
  const tag = root?.sourceCodeLocation?.startTag;
  if (root?.attrs.length || !tag || html.slice(tag.startOffset, tag.endOffset) !== '<html>' ||
      !/^[a-zA-Z0-9]+(?:-[a-zA-Z0-9]+)*$/.test(locale)) throw new Error('Unexpected v14 language declaration');
  const styles = 'scripts/css/style.css';
  const end = readSource(styles).length;
  return new Map([
    ['index.html', [{ start: tag.endOffset - 1, end: tag.endOffset - 1, value: ` lang="${locale}"` }]],
    [styles, [{ start: end, end, value: `
/* Localized text blocks determine direction from their own text. */
:where(.rawText, .specialText, .centeredText, .textName, .textContent > p,
       .choiceText, .choiceTextPersona, .choiceTextLobotomy, .pictureButton, .textContentSyrup.switch,
       .hcCardNameText, .hcCardTextBody) {
  unicode-bidi: plaintext;
}
:where(.rawText, .specialText, .centeredText, .textContent > p, .pictureButton, .textContentSyrup.switch) {
  overflow-wrap: anywhere;
}
.nnn-credits :is(.nnn-credits-heading, .nnn-credits-what, .nnn-credits-who, .nnn-credits-line) {
  unicode-bidi: plaintext;
  min-width: 0;
  overflow-wrap: anywhere;
}
:is(html[lang="ar"], html[lang="fa"], html[lang="hi"], html[lang="th"]) .nnn-credits .nnn-credits-heading {
  letter-spacing: normal;
}
` }]],
  ]);
}
