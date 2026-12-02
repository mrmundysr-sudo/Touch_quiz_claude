import { layoutText, stubMeasure } from '../www/js/engine/textlayout.js';
import { suggestCats } from '../www/js/engine/segments.js';

/** Pages from plain text, the way the app lays out pasted text. */
export function pagesFrom(text, sourceId = 's1', idPrefix = '') {
  return layoutText(text, { measure: stubMeasure, sourceId, idPrefix: idPrefix || `${sourceId}-` }).pages;
}
/** Words of a page that belong to lines whose text matches `re`, as a Map(wordId -> cat). */
export function catLines(pages, re, cat, into = new Map()) {
  for (const p of pages) for (const l of p.lines) if (re.test(l.text)) for (const w of l.words) into.set(w.id, cat);
  return into;
}
export { suggestCats };
