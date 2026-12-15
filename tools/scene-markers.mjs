// The stock uWu filter rewrites L and R throughout the input before the display lookup.
export const sceneMarkerPrefix = '__VN10N_';
export const sceneMarkerPattern = new RegExp(`${sceneMarkerPrefix}[0-9]+__`);
export const sceneGrammarMarkerPrefix = '__VNPG_';

export function addSceneMarker(markers, html) {
  const marker = `${sceneMarkerPrefix}${markers.size + 1}__`;
  markers.set(marker, html);
  return marker;
}
