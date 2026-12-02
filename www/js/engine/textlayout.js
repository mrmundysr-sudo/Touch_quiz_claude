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
    const toks = t.split(' '); if (toks.length > 1 && BULLET_WORD.test(toks[0]) && CHOICE_WORD.test(toks[1])) toks.shift();
    for (const w of toks) {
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

const CHOICE_WORD = /^\(?[A-Ha-h][.):\]]$|^\([A-Ha-h]\)$/;
const BULLET_WORD = /^(?:[o0OQ○◦●•·▪■□*°]|\(\))$/;
/** Drops the bullet glyph a list puts before each lettered choice (read as "o", "0", "○"…): it is not part of the choice. */
export function dropBullets(words) {
  return words.length > 1 && BULLET_WORD.test(words[0].text) && CHOICE_WORD.test(words[1].text) ? words.slice(1) : words;
}

/**
 * A native reader's result -> a page. The reader's own grouping into lines is NOT trusted: some readers join several rows of a list into one
 * "line" (or cut a row in two). All words are regrouped into rows by where they sit, rows are split at wide gaps (columns), and list bullets are dropped.
 * Boxes are normalised 0..1, y down.
 */
export function normalizeRead(read, { sourceId = 'src', pageId = newId() } = {}) {
  const W = read.width || 1000, H = read.height || 1000; const all = [];
  for (const l of read.lines || []) {
    const text = String(l.text || '').trim(); if (!text || !l.box) continue;
    let ws = Array.isArray(l.words) && l.words.length ? l.words.filter((w) => w && w.text && w.box) : null;
    if (!ws || !ws.length) {   // no word boxes: split the line's box in proportion to word length
      const parts = text.split(/\s+/); const total = parts.reduce((a, p) => a + p.length + 1, 0); let x = l.box.x;
      ws = parts.map((p) => { const w = l.box.w * ((p.length + 1) / total); const o = { text: p, box: { x, y: l.box.y, w: w * 0.92, h: l.box.h } }; x += w; return o; });
    }
    for (const w of ws) all.push({ text: String(w.text), x: w.box.x * W, y: w.box.y * H, w: w.box.w * W, h: w.box.h * H });
  }
  if (!all.length) return { id: pageId, kind: 'image', sourceId, width: W, height: H, lines: [] };
  const hs = all.map((w) => w.h).sort((a, b) => a - b); const med = hs[Math.floor(hs.length / 2)] || 10;
  // A tilted photo makes the words along one printed line drift up or down. The tilt is measured from the reader's own long lines (slope of word
  // centres) and removed from the vertical position used for grouping rows (the boxes shown on screen are not changed).
  const slopes = [];
  for (const l of read.lines || []) {
    const ws = (l.words || []).filter((w) => w && w.box); if (ws.length < 4) continue;
    const xs = ws.map((w) => (w.box.x + w.box.w / 2) * W), ys = ws.map((w) => (w.box.y + w.box.h / 2) * H);
    const mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length; let sxx = 0, sxy = 0;
    for (let i = 0; i < xs.length; i++) { sxx += (xs[i] - mx) ** 2; sxy += (xs[i] - mx) * (ys[i] - my); }
    if (sxx > (med * 8) ** 2) slopes.push(sxy / sxx);
  }
  slopes.sort((a, b) => a - b); let tilt = slopes.length >= 3 ? slopes[Math.floor(slopes.length / 2)] : 0; if (Math.abs(tilt) < 0.004 || Math.abs(tilt) > 0.25) tilt = 0;
  for (const w of all) w.cy = w.y + w.h / 2 - tilt * (w.x + w.w / 2 - W / 2);
  all.sort((a, b) => a.cy - b.cy);
  const rows = [];
  for (const w of all) {
    const r = rows[rows.length - 1];
    if (r && Math.abs(w.cy - r.cy) <= med * 0.6) { r.words.push(w); r.cy = (r.cy * (r.words.length - 1) + w.cy) / r.words.length; } else rows.push({ words: [w], cy: w.cy });
  }
  const lines = []; let li = 0;
  for (const r of rows) {
    r.words.sort((a, b) => a.x - b.x);
    const groups = []; let g = [];
    for (const w of r.words) { const prev = g[g.length - 1]; const gap = prev ? w.x - (prev.x + prev.w) : 0;
      // a wide gap is a column break; a smaller one still splits a table row when the next cell starts with a list marker, a number or a choice letter ("1. 3x4=   2. 6x2=", "a. cactus   c. sand")
      if (prev && (gap > med * 4.5 || (gap > med * 1.6 && (/^\(?(?:\d{1,3}|[A-Ha-h])[.):]/.test(w.text) || /^[A-Ha-h][,;]$/.test(w.text))))) { if (/^[A-Ha-h][,;]$/.test(w.text)) w.text = `${w.text[0]}.`; groups.push(g); g = []; }
      g.push(w); }   // ("d," is a misread "d.")
    if (g.length) groups.push(g);
    for (let grp of groups) {
      const lid = `${pageId}.${li++}`;
      grp = dropBullets(grp);
      const words = grp.map((w, wi) => ({ id: `${lid}.${wi}`, text: w.text, box: { x: w.x / W, y: w.y / H, w: w.w / W, h: w.h / H } }));
      const x0 = Math.min(...grp.map((w) => w.x)), x1 = Math.max(...grp.map((w) => w.x + w.w)), y0 = Math.min(...grp.map((w) => w.y)), y1 = Math.max(...grp.map((w) => w.y + w.h));
      lines.push({ id: lid, text: words.map((w) => w.text).join(' '), box: { x: x0 / W, y: y0 / H, w: (x1 - x0) / W, h: (y1 - y0) / H }, words });
    }
  }
  return { id: pageId, kind: 'image', sourceId, width: W, height: H, lines };
}
