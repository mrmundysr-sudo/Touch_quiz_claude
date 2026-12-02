// Lays plain text (pasted, typed, or taken from a web page) out as pages of lines and words with boxes, in the same shape the
// photo reader produces, so one selection screen serves every source. Boxes are normalised to the page (0..1, y down).
import { newId } from './ids.js';

/** Page geometry in layout units. */
export const PAGE_W = 1000, PAD = 56, LINE_H = 52, FONT = 32, LINES_PER_PAGE = 30;

/**
 * @param text     the text; blank lines separate paragraphs
 * @param measure  (string) => width in layout units for FONT (a canvas in the app, a fixed-width stub in tests)
 * @returns { pages: [{ id, kind: 'text', sourceId, lines }] } (pages carry no picture)
 */
export function layoutText(text, { measure, sourceId = 'src', idPrefix = '' } = {}) {
  const inner = PAGE_W - PAD * 2; const space = measure(' ');
  const visual = []; // { words: [{text,x,w}] } | { gap: true }
  for (const para of String(text || '').replace(/\r\n?/g, '\n').split('\n')) {
    const t = para.replace(/\s+/g, ' ').trim();
    if (!t) { if (visual.length && !visual[visual.length - 1].gap) visual.push({ gap: true }); continue; }
    let cur = []; let x = 0;
    for (const w of t.split(' ')) {
      const ww = measure(w);
      if (cur.length && x + space + ww > inner) { visual.push({ words: cur }); cur = []; x = 0; }
      const px = cur.length ? x + space : 0; cur.push({ text: w, x: px, w: ww }); x = px + ww;
    }
    if (cur.length) visual.push({ words: cur });
  }
  const pages = []; let chunk = [];
  const flush = () => { if (chunk.length) { pages.push(chunk); chunk = []; } };
  for (const v of visual) { if (chunk.length >= LINES_PER_PAGE) flush(); if (v.gap && !chunk.length) continue; chunk.push(v); }
  flush();
  return {
    pages: pages.map((pg, pi) => {
      const H = PAD * 2 + pg.length * LINE_H; const id = `${idPrefix}p${pi}`;
      const lines = []; let li = 0;
      pg.forEach((v, row) => {
        if (v.gap) return;
        const y = (PAD + row * LINE_H + (LINE_H - FONT * 1.2) / 2) / H, h = (FONT * 1.2) / H;
        const lid = `${id}.${li++}`;
        const words = v.words.map((w, wi) => ({ id: `${lid}.${wi}`, text: w.text, box: { x: (PAD + w.x) / PAGE_W, y, w: w.w / PAGE_W, h } }));
        const x0 = words[0].box.x, x1 = words[words.length - 1].box.x + words[words.length - 1].box.w;
        lines.push({ id: lid, text: words.map((w) => w.text).join(' '), box: { x: x0, y, w: x1 - x0, h }, words });
      });
      return { id, kind: 'text', sourceId, width: PAGE_W, height: H, lines };
    }),
  };
}

/** A fixed-width measure for tests. */
export const stubMeasure = (s) => s.length * 18;

/** Words as {text, box} from a native reader's line: if the reader gave no word boxes, split the line's box in proportion to word length. */
export function normalizeRead(read, { sourceId = 'src', pageId = newId() } = {}) {
  const lines = [];
  (read.lines || []).forEach((l, li) => {
    const text = String(l.text || '').trim(); if (!text || !l.box) return;
    const lid = `${pageId}.${li}`;
    let ws = Array.isArray(l.words) && l.words.length ? l.words.filter((w) => w && w.text && w.box) : null;
    if (!ws || !ws.length) {
      const parts = text.split(/\s+/); const total = parts.reduce((a, p) => a + p.length + 1, 0); let x = l.box.x;
      ws = parts.map((p) => { const w = l.box.w * ((p.length + 1) / total); const o = { text: p, box: { x, y: l.box.y, w: w * 0.92, h: l.box.h } }; x += w; return o; });
    }
    const words = ws.map((w, wi) => ({ id: `${lid}.${wi}`, text: String(w.text), box: { x: w.box.x, y: w.box.y, w: w.box.w, h: w.box.h } }));
    lines.push({ id: lid, text: words.map((w) => w.text).join(' '), box: { x: l.box.x, y: l.box.y, w: l.box.w, h: l.box.h }, words });
  });
  // the reader may return lines in any order: top to bottom, left to right within a row
  const rowH = lines.length ? lines.map((l) => l.box.h).sort((a, b) => a - b)[Math.floor(lines.length / 2)] : 0.02;
  lines.sort((a, b) => (Math.abs(a.box.y - b.box.y) < rowH * 0.5 ? a.box.x - b.box.x : a.box.y - b.box.y));
  return { id: pageId, kind: 'image', sourceId, width: read.width, height: read.height, lines };
}
