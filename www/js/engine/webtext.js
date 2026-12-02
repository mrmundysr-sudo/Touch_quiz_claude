// The readable text of a web page, as plain text with list numbering kept ("1.", "a)") because numbered lists are how most
// question sets are written. Pure: takes a DOM Document (from DOMParser in the app, linkedom/none in tests via the string fallback).
const DROP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'NAV', 'HEADER', 'FOOTER', 'ASIDE', 'FORM', 'IFRAME', 'SVG', 'BUTTON', 'SELECT', 'TEMPLATE', 'HEAD']);
const BLOCK = new Set(['P', 'DIV', 'SECTION', 'ARTICLE', 'LI', 'UL', 'OL', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'TR', 'BLOCKQUOTE', 'PRE', 'TABLE', 'DL', 'DT', 'DD', 'FIGCAPTION', 'MAIN', 'BR']);

const letter = (i, type) => { const s = String.fromCharCode(97 + (i % 26)); return (type === 'A' ? s.toUpperCase() : s) + ')'; };

export function documentText(doc) {
  const out = []; let line = '';
  const flush = () => { const t = line.replace(/\s+/g, ' ').trim(); if (t) out.push(t); line = ''; };
  const walk = (node, ctx) => {
    if (node.nodeType === 3) { line += node.nodeValue; return; }
    if (node.nodeType !== 1) return;
    const tag = node.tagName.toUpperCase();
    if (DROP.has(tag)) return;
    if (node.getAttribute && (node.getAttribute('aria-hidden') === 'true' || node.hasAttribute('hidden'))) return;
    const block = BLOCK.has(tag);
    if (block) flush();
    if (tag === 'BR') { flush(); return; }
    let next = ctx;
    if (tag === 'OL') next = { list: 'ol', n: (parseInt(node.getAttribute('start') || '1', 10) || 1) - 1, type: node.getAttribute('type') || '1' };
    else if (tag === 'UL') next = { list: 'ul', n: 0 };
    if (tag === 'LI') {
      if (ctx && ctx.list === 'ol') { ctx.n++; line += /^[aA]$/.test(ctx.type) ? `${letter(ctx.n - 1, ctx.type)} ` : `${ctx.n}. `; }
    }
    for (const c of node.childNodes) walk(c, next);
    if (block) flush();
  };
  walk(doc.body || doc.documentElement, null); flush();
  // collapse accidental duplicates and absurd lengths
  return out.join('\n').replace(/\n{3,}/g, '\n\n').slice(0, 400000);
}

export const pageTitle = (doc) => ((doc.querySelector && doc.querySelector('title')) ? doc.querySelector('title').textContent : '').replace(/\s+/g, ' ').trim();

/** Only http(s) pages may be fetched. Returns the normalised URL, or null. */
export function safeUrl(input) {
  let s = String(input || '').trim(); if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s}`;
  try { const u = new URL(s); return /^https?:$/.test(u.protocol) && u.hostname.includes('.') || u.hostname === 'localhost' ? u.toString() : null; } catch { return null; }
}
