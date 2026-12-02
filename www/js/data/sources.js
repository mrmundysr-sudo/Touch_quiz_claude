// Import sources -> pages. Every source (photos, screenshots, PDFs, web pages, pasted text) becomes pages of lines and words with boxes, held in memory only.
// Nothing is written to storage: when the import is accepted or cancelled the pages are dropped and the native temp copies are deleted (purge()).
import { newId } from '../engine/ids.js';
import { layoutText, normalizeRead, PAGE_W, FONT } from '../engine/textlayout.js';
import { documentText, pageTitle, safeUrl } from '../engine/webtext.js';
import { quizNative, blobToB64, b64ToBlob, plugin } from './native.js';

export class ImportError extends Error { constructor(m) { super(m); this.userMessage = m; } }
export const MAX_PAGES = 40;

let _ctx; const canvasMeasure = (s) => { _ctx = _ctx || document.createElement('canvas').getContext('2d'); _ctx.font = `${FONT}px -apple-system, Roboto, "Segoe UI", sans-serif`; return _ctx.measureText(s).width; };

/** Shrinks a photo to a sensible size (honouring its rotation) so reading is quick and the payload small. */
export async function prepareImage(blob, maxEdge = 2400) {
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  const k = Math.min(1, maxEdge / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.88));
}

/** Reads one picture with the on-device reader. Returns a page with an object URL for display. */
async function readImage(blob, sourceId, label) {
  const n = quizNative();
  if (!n || !n.recognize) throw new ImportError('Reading text from pictures is not available here. You can still paste or type the text.');
  let read;
  try { read = await n.recognize({ image: await blobToB64(blob) }); } catch { throw new ImportError('The text in that picture could not be read. Try a sharper or better-lit picture, or paste the text.'); }
  const page = normalizeRead(read, { sourceId, pageId: `${sourceId}-${newId().slice(0, 6)}` });
  page.url = URL.createObjectURL(blob); page.label = label; return page;
}

export async function fromPhotos(files, { onStatus = () => {}, isCancelled = () => false } = {}) {
  const sourceId = newId(); const pages = [];
  for (let i = 0; i < files.length; i++) {
    if (isCancelled()) break;
    onStatus(files.length > 1 ? `Reading picture ${i + 1} of ${files.length}…` : 'Reading the picture…');
    let b; try { b = await prepareImage(files[i]); } catch { throw new ImportError('That file could not be opened as a picture.'); }
    pages.push(await readImage(b, sourceId, files.length > 1 ? `Picture ${i + 1}` : 'Picture'));
  }
  return { id: sourceId, kind: 'photo', title: files.length > 1 ? `${files.length} pictures` : (files[0] && files[0].name) || 'Picture', pages };
}

export async function fromPdf(file, { onStatus = () => {}, isCancelled = () => false } = {}) {
  const n = quizNative();
  if (!n || !n.renderPdfPage) throw new ImportError('PDF reading is not available here. Try a screenshot of the page, or paste the text.');
  const sourceId = newId(); const pages = []; const b64 = await blobToB64(file); let total = 1;
  for (let i = 0; i < Math.min(total, MAX_PAGES); i++) {
    if (isCancelled()) break;
    onStatus(`Reading PDF page ${i + 1}${total > 1 ? ` of ${Math.min(total, MAX_PAGES)}` : ''}…`);
    let r; try { r = await n.renderPdfPage({ pdf: b64, page: i, maxEdge: 2200 }); } catch { throw new ImportError('That PDF could not be opened.'); }
    total = r.pages || 1; if (!r.image) break;
    pages.push(await readImage(b64ToBlob(r.image, 'image/jpeg'), sourceId, `Page ${i + 1}`));
  }
  if (!pages.length) throw new ImportError('That PDF has no pages to read.');
  return { id: sourceId, kind: 'pdf', title: file.name || 'PDF', pages };
}

export function fromText(text, title = 'Pasted text') {
  const t = String(text || '').trim(); if (!t) throw new ImportError('There is no text to use.');
  const sourceId = newId();
  const { pages } = layoutText(t, { measure: canvasMeasure, sourceId, idPrefix: `${sourceId.slice(0, 6)}-` });
  pages.forEach((p, i) => { p.label = pages.length > 1 ? `${title} · page ${i + 1}` : title; });
  return { id: sourceId, kind: 'text', title, pages, text: t };
}

/** A web page the person pointed at (the only network use besides sharing). A plain GET; no sign-in, no tricks. */
export async function fromWeb(input) {
  const url = safeUrl(input); if (!url) throw new ImportError('That does not look like a web address. Try something like example.com/quiz.');
  let html;
  try {
    const http = plugin('CapacitorHttp') || globalThis.Capacitor?.Plugins?.CapacitorHttp;
    if (http && globalThis.Capacitor?.isNativePlatform?.()) {
      const r = await http.get({ url, headers: { Accept: 'text/html,application/xhtml+xml' }, responseType: 'text', connectTimeout: 12000, readTimeout: 15000 });
      if (r.status >= 400) throw new ImportError(r.status === 403 || r.status === 401 ? 'That page does not allow the app to read it. Copy the text and paste it instead.' : `That page could not be loaded (error ${r.status}).`);
      html = typeof r.data === 'string' ? r.data : JSON.stringify(r.data);
    } else {
      const res = await fetch(url, { redirect: 'follow' });
      if (!res.ok) throw new ImportError(`That page could not be loaded (error ${res.status}).`);
      html = await res.text();
    }
  } catch (e) { if (e instanceof ImportError) throw e; throw new ImportError('That page could not be reached. Check the address and your connection, or copy the text and paste it instead.'); }
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const text = documentText(doc);
  if (text.replace(/\s+/g, '').length < 20) throw new ImportError('No readable text was found on that page. It may need you to sign in. Copy the text and paste it instead.');
  const title = pageTitle(doc).slice(0, 60) || new URL(url).hostname;
  const s = fromText(text, title); s.kind = 'web'; s.url = url; return s;
}

/** Drops pictures and asks the native side to delete any temporary copies. Called when an import is accepted, cancelled or abandoned. */
export async function purge(sources) {
  for (const s of sources || []) for (const p of s.pages || []) { if (p.url) { try { URL.revokeObjectURL(p.url); } catch { /* gone */ } p.url = null; } }
  try { const n = quizNative(); if (n && n.purgeTemp) await n.purgeTemp(); } catch { /* best effort */ }
}
