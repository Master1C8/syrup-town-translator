(function (root) {
  "use strict";

  const controls = "button,[role='button'],a,.button,.pictureButton,.hcButton,select";
  const tooltip = ".hcTooltip,[role='tooltip']";
  const story = ".text,.dialogue,.specialText,.centeredText,.rawText,.vn-text,.hcEventNarration,.hcEventLineText,.hcEventText";

  root.VNRevivalGameAdapter = Object.freeze({
    contractVersion: 2,
    privateSelectors: Object.freeze([
      "[contenteditable]", "option:not([value])", ".saveName", ".saveDate", ".saveSlot b", "#playerName",
      ".fd-credit span", ".fd-mine > :last-child", ".playerRoom > .pictureButton",
      ".hcTransferBox", ".hcLabRow", ".bootLoading", "#versionTracker", ".titleLetter"
    ]),
    categorySelectors: Object.freeze({ story, control: controls, tooltip }),
    contextSelectors: Object.freeze([
      controls, tooltip, story, "p,li,dt,dd,blockquote,h1,h2,h3,h4,h5,h6",
      ".hcCardNameText", ".hcCardTextBody"
    ]),
    getGameVersion(gameWindow) {
      return String(gameWindow.version || "");
    },
    hasSourceText(value, core) {
      return core.hasEnglishText(value);
    },
    isPrivateElement(element) {
      const name = root.data?.player?.name;
      return typeof name === "string" && name.trim() !== "" && element.childElementCount === 0
        && element.textContent.trim() === name.trim();
    }
  });
})(globalThis);
