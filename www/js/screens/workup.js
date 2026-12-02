// The import workup. One screen, two views the person flips between with one tap:
//   Source: the original pictures / text with the Touch Recipe selection tools
//           - drag left to right across words to select them, right to left to deselect
//           - the box tool draws one box; the app sorts what is inside and a floating picker lets you change it
//           - categories: Question, Answer, Choice, Explanation/Notes (each its own theme-aware colour)
//   Text:   the study items built from the selection: edit the text, check and correct pairings, lock them.
// Nothing is added to a study bank until Accept.
import { h, mount, plural } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { iconBtn, sheet, bigButton, textButton, say, undoable, confirmDialog, actionSheet } from '../ui/widgets.js';
import { CATS, catOf, newQuestion, newChoice, problemsOf, clean, sameQuestion } from '../engine/model.js';
import { resolve, swipeWords, swipeMode, wordsInRect, cycle } from '../engine/livesel.js';
import { suggestCats, workup, guessBox, classifyLine, toQuestionFields } from '../engine/segments.js';
import { newId } from '../engine/ids.js';
import * as Src from '../data/sources.js';

const AXIS_PX = 10, MIN_BOX = 12, MIN_MARK = 14, TAP = 8;

export function workupScreen(params, ctx, nav) {
  const imp = ctx.imp; const pages = imp.sources.flatMap((s) => s.pages); const isNew = imp.target.mode === 'new';
  const proj = isNew ? null : ctx.store.project(imp.target.projectId);
  const initial = suggestCats(pages);
  const lineOf = new Map(); const lineText = new Map();
  for (const p of pages) for (const l of p.lines) { lineText.set(l.id, l.words.map((w) => w.text).join(' ')); for (const w of l.words) lineOf.set(w.id, l.id); }
  let actions = [], redo = [], boxSeq = 0, view = params.view || 'source', boxMode = false, userActive = null, pickerBox = null;
  let res = null, wk = null, items = [];
  const frozen = new Map(), edits = new Map(), deleted = new Set(), overrides = {}, manual = [];
  let W = 320, layout = null; const wordEls = new Map(), lastCls = new Map(); let words = [];

  // ------------------------------------------------------------------ computing
  const compute = (extra = null) => resolve(extra ? [...actions, extra] : actions, { initial, active: 'question', lineOf });
  function present(list) {
    return list.map((it) => {
      if (frozen.has(it.id)) { const o = { ...it, locked: true }; o.problems = problemsOf(o).concat((it.problems || []).filter((p) => !problemsOf(o).includes(p) && /not found|matched/.test(p))); return o; }
      const e = edits.get(it.id); const o = e ? { ...it, ...e, edited: true } : { ...it }; o.problems = problemsOf(o).concat(e && (e.choices || e.answer != null) ? [] : (it.problems || []).filter((p) => /not found|matched/.test(p))); return o;
    });
  }
  function recompute() { res = compute(); wk = workup(pages, res.cats, { overrides, frozen, deleted, manual }); items = present(wk.items); }

  // ------------------------------------------------------------------ frame
  const back = iconBtn('Back', 'back', () => leave()); const boxBtn = iconBtn('Box tool: draw a box around words', 'box', () => setBox(!boxMode)); boxBtn.dataset.testid = 'wk-box'; boxBtn.setAttribute('aria-pressed', 'false');
  const undoBtn = iconBtn('Undo', 'undo', () => undo()); undoBtn.dataset.testid = 'wk-undo'; const redoBtn = iconBtn('Redo', 'redo', () => redoIt()); redoBtn.dataset.testid = 'wk-redo';
  const lockBtn = iconBtn('Lock question and answer pairings', 'lock', () => lockAll()); lockBtn.dataset.testid = 'wk-lock';
  const moreBtn = iconBtn('More', 'more', () => moreMenu()); moreBtn.dataset.testid = 'wk-more';
  const head = h('div', { class: 'wk-head' }, back, boxBtn, h('span', { class: 'sp' }), undoBtn, redoBtn, lockBtn, moreBtn);
  const tSource = h('button', { type: 'button', 'data-testid': 'wk-tab-source', onclick: () => setView('source') }, icon('image', 20), 'Source');
  const tText = h('button', { type: 'button', 'data-testid': 'wk-tab-text', onclick: () => setView('text') }, icon('edit', 20), h('span', null, 'Text'));
  const toggle = h('div', { class: 'viewtoggle', role: 'tablist' }, tSource, tText);
  const docEl = h('div', { class: 'wk-doc', 'data-testid': 'wk-doc' }); const trail = h('canvas', { class: 'trail' });
  const scrollEl = h('div', { class: 'wk-scroll', 'data-testid': 'wk-scroll' }, docEl);
  const catbar = h('div', { class: 'catbar', role: 'radiogroup', 'aria-label': 'Category to use' });
  const pageNo = h('span', { 'data-testid': 'wk-pageno' }); const pgUp = h('button', { type: 'button', 'aria-label': 'Previous page', onclick: () => gotoPage(-1) }, icon('up', 20)); const pgDn = h('button', { type: 'button', 'aria-label': 'Next page', onclick: () => gotoPage(1) }, icon('down', 20));
  const pager = h('div', { class: 'pager' }, pgUp, pageNo, pgDn); pager.style.display = pages.length > 1 ? '' : 'none';
  const textEl = h('div', { class: 'wk-text', 'data-testid': 'wk-text' });
  const picker = makePicker(); const footerBtn = bigButton('', () => accept(), { testid: 'wk-accept' }); const footer = h('div', { class: 'footer-bar' }, footerBtn);
  const sourceBox = h('div', { style: 'display:contents' }, scrollEl, pager, picker.el, catbar);
  const root = h('div', { class: 'wk', 'data-testid': 'wk' }, head, toggle, sourceBox, textEl, footer, trail);

  // ------------------------------------------------------------------ category picker (floating, like Touch Recipe's)
  function makePicker() {
    const el = h('div', { class: 'picker', role: 'group', 'aria-label': 'What is the boxed text?', 'aria-live': 'polite', 'data-testid': 'wk-picker' });
    const prev = h('button', { type: 'button', class: 'pill', 'aria-label': 'Previous category', onclick: () => step(-1) }, '‹'); const next = h('button', { type: 'button', class: 'pill', 'aria-label': 'Next category', onclick: () => step(1) }, '›');
    const lab = h('button', { type: 'button', class: 'pill lab', 'data-testid': 'wk-picker-label', onclick: () => hidePicker() });
    el.append(prev, lab, next);
    let p = null; el.addEventListener('pointerdown', (e) => { p = { id: e.pointerId, x: e.clientX, moved: false }; });
    el.addEventListener('pointermove', (e) => { if (!p || e.pointerId !== p.id || p.moved) return; const dx = e.clientX - p.x; if (Math.abs(dx) >= 28) { p.moved = true; el._swallow = true; step(dx < 0 ? 1 : -1); } });
    el.addEventListener('pointerup', () => { p = null; }); el.addEventListener('click', (e) => { if (el._swallow) { el._swallow = false; e.stopPropagation(); e.stopImmediatePropagation(); } }, true);
    return { el, set(cat) { const c = catOf(cat); lab.style.background = `var(--cat-${cat})`; lab.textContent = c.label; lab.setAttribute('aria-label', `${c.label}. Tap to accept. Swipe or use the arrows to change.`); }, show(cat) { this.set(cat); el.style.display = 'flex'; }, hide() { el.style.display = 'none'; } };
  }
  const boxCatNow = (id) => { let c = null; for (const a of actions) { if (a.type === 'box' && a.id === id) c = a.cat; else if (a.type === 'cat' && a.boxId === id) c = a.cat; } return c; };
  function showPicker(id) { pickerBox = id; picker.show(boxCatNow(id)); }
  function hidePicker() { pickerBox = null; picker.hide(); }
  function syncPicker() { if (!pickerBox) return; const c = boxCatNow(pickerBox); c ? picker.set(c) : hidePicker(); }
  function step(dir) { if (!pickerBox) return; const next = cycle(boxCatNow(pickerBox), dir); push({ type: 'cat', boxId: pickerBox, cat: next }); picker.set(next); say(catOf(next).label, { ms: 1200 }); }

  // ------------------------------------------------------------------ category bar (Auto + the four categories)
  function drawCatbar() {
    const act = userActive; const chip = (id, label, dot) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(act === id), class: `catchip${act === id ? ' on' : ''}`, 'data-cat': dot || undefined, 'data-testid': `cat-${id || 'auto'}`, onclick: () => { userActive = id; hidePicker(); drawCatbar(); } }, dot ? h('span', { class: 'dot' }) : null, label);
    mount(catbar, chip(null, 'Auto'), CATS.map((c) => chip(c.id, c.id === 'notes' ? 'Notes' : c.label, c.id)));
  }

  // ------------------------------------------------------------------ layout and drawing the source view
  function measure() { W = Math.max(260, Math.floor(scrollEl.clientWidth - 24)); }
  function buildLayout() {
    let y = 0; const frames = []; words = [];
    pages.forEach((pg, i) => { const H = Math.round((W * pg.height) / pg.width); const top = y + 22; frames.push({ pg, i, top, H }); y = top + H + 10; });
    let order = 0;
    for (const f of frames) for (const l of f.pg.lines) for (const w of l.words) words.push({ id: w.id, text: w.text, x: w.box.x * W, y: f.top + w.box.y * f.H, w: Math.max(4, w.box.w * W), h: Math.max(6, w.box.h * f.H), order: order++, lineId: l.id, fi: f.i });
    layout = { frames, height: y };
  }
  const byId = new Map();
  function renderDoc() {
    wordEls.clear(); lastCls.clear(); byId.clear(); buildLayout(); mount(docEl); docEl.style.width = `${W}px`; docEl.style.height = `${layout.height}px`;
    for (const w of words) byId.set(w.id, w);
    for (const f of layout.frames) {
      docEl.append(h('div', { class: 'pg-label', style: { top: `${f.top - 22}px` } }, f.pg.label || `Page ${f.i + 1}`));
      const pg = h('div', { class: `pg${f.pg.kind === 'text' ? ' textpg' : ''}`, 'data-testid': `wk-page-${f.i}`, style: { top: `${f.top}px`, height: `${f.H}px`, width: `${W}px` }, role: 'img', 'aria-label': `${f.pg.label || 'Page'} of the source` });
      if (f.pg.url) pg.append(h('img', { src: f.pg.url, alt: '', draggable: 'false' }));
      f.pg.lines.forEach((l) => l.words.forEach((w) => { const r = byId.get(w.id); const span = h('span', null, w.text); span.style.fontSize = `${Math.max(7, r.h * 0.78)}px`; const el = h('div', { class: 'w', 'data-w': w.id, style: { left: `${r.x}px`, top: `${r.y - f.top}px`, width: `${r.w}px`, height: `${r.h}px` } }, span); pg.append(el); wordEls.set(w.id, { el, span, r, f }); }));
      docEl.append(pg); f.el = pg; f.runs = new Map();
    }
    const nat = [...wordEls.values()].map((o) => o.span.offsetWidth);
    [...wordEls.values()].forEach((o, i) => { const n = nat[i] || 1; o.span.style.transform = `scaleX(${Math.max(0.4, Math.min(1.9, o.r.w / n)).toFixed(3)})`; });
    paint(res); applyPager();
  }
  /** Colour the selected words; one rounded bubble behind each unbroken run of one category on a line. */
  function paint(r) {
    for (const [id, o] of wordEls) { const cat = r.cats.get(id) || ''; if (lastCls.get(id) !== cat) { lastCls.set(id, cat); o.el.classList.toggle('sel', !!cat); o.el.dataset.cat = cat; } }
    for (const f of layout.frames) {
      for (const l of f.pg.lines) {
        const sig = l.words.map((w) => r.cats.get(w.id) || '').join(','); if (f.runs.get(l.id) && f.runs.get(l.id).sig === sig) continue;
        if (f.runs.get(l.id)) f.runs.get(l.id).els.forEach((e) => e.remove()); const els = []; const cats = sig.split(',');
        let i = 0; while (i < cats.length) { if (!cats[i]) { i++; continue; } let j = i; while (j + 1 < cats.length && cats[j + 1] === cats[i]) j++;
          const a = byId.get(l.words[i].id), b = byId.get(l.words[j].id); const run = h('div', { class: 'run', 'data-cat': cats[i], style: { left: `${a.x - 3}px`, top: `${a.y - f.top - 2}px`, width: `${b.x + b.w - a.x + 6}px`, height: `${Math.max(a.h, b.h) + 4}px` } }); f.el.insertBefore(run, f.el.firstChild); els.push(run); i = j + 1; }
        f.runs.set(l.id, { sig, els });
      }
    }
    undoBtn.disabled = !actions.length; redoBtn.disabled = !redo.length;
  }
  function applyPager() { const f = targetFrame(); if (f) pageNo.textContent = `Page ${f.i + 1} of ${pages.length}`; pgUp.disabled = !f || f.i === 0; pgDn.disabled = !f || f.i === pages.length - 1; }
  function targetFrame() { if (!layout) return null; const t = scrollEl.scrollTop, b = t + scrollEl.clientHeight; let best = null, bv = -1; for (const f of layout.frames) { const v = Math.max(0, Math.min(f.top + f.H, b) - Math.max(f.top, t)); if (v > bv) { best = f; bv = v; } } return best; }
  function gotoPage(d) { const f = targetFrame(); const n = layout.frames[Math.max(0, Math.min(pages.length - 1, f.i + d))]; scrollEl.scrollTop = Math.max(0, n.top - 26); setTimeout(applyPager, 50); }
  scrollEl.addEventListener('scroll', applyPager, { passive: true });

  // ------------------------------------------------------------------ actions (each one is one undo step)
  function push(a) { actions.push(a); redo = []; refreshAll(); }
  function undo() { if (!actions.length) return; redo.push(actions.pop()); refreshAll(); syncPicker(); }
  function redoIt() { if (!redo.length) return; actions.push(redo.pop()); refreshAll(); syncPicker(); }
  function refreshAll() { recompute(); if (layout) paint(res); updateChrome(); if (view === 'text') drawText(); }
  function setBox(on) {
    boxMode = !!on; if (drag) abortDrag(); if (boxMode) hidePicker();
    root.classList.toggle('boxing', boxMode); boxBtn.classList.toggle('on', boxMode); boxBtn.setAttribute('aria-pressed', String(boxMode));
    if (boxMode) say('Draw a box around the words you want.', { ms: 3000 });
  }
  function moreMenu() {
    actionSheet('More', [
      { label: 'Select none', icon: 'close', testid: 'wk-clear', run: () => { const ids = [...res.cats.keys()]; if (ids.length) push({ type: 'clear', ids }); else say('Nothing is selected.'); } },
      { label: 'Suggest again', icon: 'check', run: () => { const s = suggestCats(pages); const ids = [...s.keys()].filter((id) => !res.cats.has(id)); if (!ids.length) { say('No further suggestions.'); return; } const byCat = {}; for (const id of ids) (byCat[s.get(id)] = byCat[s.get(id)] || []).push(id); Object.entries(byCat).forEach(([cat, i]) => push({ type: 'mark', mode: 'add', cat, ids: i })); say('Suggested the lines that start with numbers, letters or “Answer”.'); } },
      { label: 'Add a question by hand', icon: 'edit', testid: 'wk-manual', run: () => addManual() },
      { label: 'Help with selecting', icon: 'info', run: () => help() },
    ]);
  }
  function help() { sheet({ label: 'Selecting', content: (close) => h('div', { class: 'sheet-col' }, h('h2', { class: 'sheet-title' }, 'Selecting material'),
    h('p', null, 'Drag left to right across words to select them. Drag right to left to deselect. A drag only touches the line it started on.'), h('p', null, 'The box tool draws one box and the app sorts what is inside. Swipe the floating label to change it, or tap it to accept.'),
    h('p', null, 'Pick Question, Answer, Choice or Notes at the bottom to paint with one category. For multiple choice, select the question and all the choices, then swipe over the correct choice(s) with Answer.'),
    h('p', null, 'Flip to Text to fix wording, correct pairings, and lock them.'), bigButton('Got it', close)) }); }

  // ------------------------------------------------------------------ touch: scroll up/down, drag right/left to select/deselect, box tool
  let drag = null, raf = 0;
  const toDoc = (cx, cy) => { const r = docEl.getBoundingClientRect(); return { x: cx - r.left, y: cy - r.top }; };
  const boxRect = (d) => { const a = d.path[0], b = d.path[d.path.length - 1]; return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) }; };
  const linesIn = (ids) => { const seen = new Set(), out = []; for (const id of ids) { const lid = lineOf.get(id); if (!seen.has(lid)) { seen.add(lid); out.push({ id: lid, text: lineText.get(lid) }); } } return out; };
  const prevCat = () => (res.chosen ? res.active : null);
  function swipeCat(ids) { if (userActive) return userActive; if (res.chosen) return res.active; const g = guessBox(linesIn(ids), null); return g.cat; }
  function previewOf(d) {
    if (d.kind === 'box') { const ids = wordsInRect(words, boxRect(d)).map((w) => w.id); if (!ids.length) return null; const g = userActive ? { cat: userActive, lineCats: null } : guessBox(linesIn(ids), prevCat()); return { type: 'box', id: 'preview', ids, cat: g.cat, lineCats: g.lineCats }; }
    const ids = swipeWords(words, d.path).map((w) => w.id); if (!ids.length) return null; const mode = swipeMode(d.path); return { type: 'mark', mode, cat: swipeCat(ids), ids };
  }
  function frame() { raf = 0; if (!drag) return; if (drag.kind !== 'box' && drag.axis !== 'h') return; const pv = previewOf(drag); paint(pv ? resolve([...actions, pv], { initial, active: 'question', lineOf }) : res); drawTrail(); }
  function drawTrail() {
    const dpr = window.devicePixelRatio || 1; const hr = root.getBoundingClientRect(); if (trail.width !== Math.round(hr.width * dpr)) { trail.width = Math.round(hr.width * dpr); trail.height = Math.round(hr.height * dpr); trail.style.width = `${hr.width}px`; trail.style.height = `${hr.height}px`; }
    const g = trail.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, hr.width, hr.height); if (!drag) return;
    const d = docEl.getBoundingClientRect(); const ox = d.left - hr.left, oy = d.top - hr.top; const css = getComputedStyle(root); const prim = css.getPropertyValue('--primary').trim() || '#1F4D3A';
    if (drag.kind === 'box') { const r = boxRect(drag); g.fillStyle = 'rgba(80,160,255,.18)'; g.strokeStyle = prim; g.lineWidth = 2.5; g.setLineDash([8, 6]); g.fillRect(r.x + ox, r.y + oy, r.w, r.h); g.strokeRect(r.x + ox, r.y + oy, r.w, r.h); return; }
    const rem = swipeMode(drag.path) === 'remove'; g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = 12; g.strokeStyle = rem ? 'rgba(240,80,60,.6)' : 'rgba(60,160,255,.5)'; g.setLineDash(rem ? [2, 14] : []);
    g.beginPath(); drag.path.forEach((p, i) => { const x = p.x + ox, y = p.y + oy; i ? g.lineTo(x, y) : g.moveTo(x, y); }); g.stroke();
  }
  const clearTrail = () => { const g = trail.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, trail.width, trail.height); };
  function abortDrag() { drag = null; clearTrail(); if (res && layout) paint(res); }
  function endDrag() {
    const d = drag; drag = null; clearTrail(); if (!d) return;
    if (d.kind === 'box') {
      const r = boxRect(d); if (r.w < MIN_BOX || r.h < MIN_BOX) { paint(res); return; }
      const pv = previewOf(d); setBox(false); if (!pv) { paint(res); say('No words in that box.'); return; }
      const id = `b${++boxSeq}`; push({ ...pv, id });
      if (!userActive) { showPicker(id); const sorted = pv.lineCats && new Set(Object.values(pv.lineCats)).size > 1; say(sorted ? 'Sorted into questions and choices. Swipe the label to make it all one category.' : `${catOf(pv.cat).label}? Swipe the label to change it.`, { ms: 3800 }); }
      return;
    }
    if (d.moved < TAP) { paint(res); return; }
    const first = d.path[0], last = d.path[d.path.length - 1];
    if (d.axis !== 'h' || Math.abs(last.x - first.x) < MIN_MARK) { paint(res); return; }
    const pv = previewOf(d); if (!pv) { paint(res); return; }
    const changed = pv.mode === 'remove' ? pv.ids.some((id) => res.cats.has(id)) : pv.ids.some((id) => res.cats.get(id) !== pv.cat);
    if (!changed) { paint(res); return; }
    hidePicker(); push(pv);
  }
  scrollEl.addEventListener('pointerdown', (e) => {
    if (e.target.closest && e.target.closest('button')) return; if (drag) { abortDrag(); return; }
    if (e.pointerType === 'mouse') { try { scrollEl.setPointerCapture(e.pointerId); } catch { /* ok */ } }
    const p = toDoc(e.clientX, e.clientY); drag = { id: e.pointerId, type: e.pointerType, kind: boxMode ? 'box' : 'swipe', path: [p], x0: e.clientX, y0: e.clientY, lastY: e.clientY, moved: 0, axis: boxMode ? 'box' : null };
  });
  scrollEl.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return; const dx = e.clientX - drag.x0, dy = e.clientY - drag.y0; drag.moved = Math.max(drag.moved, Math.hypot(dx, dy));
    if (drag.kind === 'box') { drag.path = [drag.path[0], toDoc(e.clientX, e.clientY)]; if (!raf) raf = requestAnimationFrame(frame); return; }
    if (!drag.axis && drag.moved >= AXIS_PX) drag.axis = Math.abs(dx) >= Math.abs(dy) ? 'h' : 'v';
    if (drag.axis === 'v') { if (drag.type !== 'touch') scrollEl.scrollTop -= e.clientY - drag.lastY; drag.lastY = e.clientY; return; }
    drag.lastY = e.clientY; const p = toDoc(e.clientX, e.clientY); const l = drag.path[drag.path.length - 1]; if (Math.hypot(p.x - l.x, p.y - l.y) < 2) return; drag.path.push(p); if (drag.axis === 'h' && !raf) raf = requestAnimationFrame(frame);
  });
  scrollEl.addEventListener('pointerup', (e) => { if (drag && e.pointerId === drag.id) endDrag(); });
  scrollEl.addEventListener('pointercancel', (e) => { if (drag && e.pointerId === drag.id) abortDrag(); });

  // ------------------------------------------------------------------ text view
  const kindLabel = (it) => ({ inline: 'Answer found with the question', number: 'Matched by number', content: 'Matched by what it says', order: 'Matched by order', manual: 'Matched by you' }[it.how] || (it.manual ? 'Typed by you' : 'No answer yet'));
  function patch(it, p) {
    if (frozen.has(it.id)) frozen.set(it.id, { ...frozen.get(it.id), ...p, edited: true });
    else if (it.manual) { const m = manual.find((x) => x.id === it.id); if (m) Object.assign(m, p); }
    else edits.set(it.id, { ...(edits.get(it.id) || {}), ...p });
  }
  function drawText() {
    const need = items.filter((i) => i.problems.length).length;
    const lockable = items.filter((i) => !i.problems.length);
    mount(textEl,
      h('p', { class: 'note', style: 'margin:4px 2px 10px' }, items.length ? `${plural(items.length, 'question')} found${need ? `, ${need} need${need === 1 ? 's' : ''} attention` : ''}. Edit anything, check each answer, and lock pairings you are happy with.` : 'Nothing is selected yet. Flip back to Source and swipe or box some text, or add a question by hand.'),
      items.map((it, n) => itemCard(it, n)),
      wk.unusedKeys.length ? h('div', { class: 'it', 'data-testid': 'wk-unmatched' }, h('div', { class: 'h2', style: 'margin-top:0' }, `Answers not matched (${wk.unusedKeys.length})`), h('p', { class: 'note' }, 'These were selected as answers but belong to no question yet.'),
        wk.unusedKeys.map((k) => h('div', { class: 'pairing' }, h('span', { class: 'grow' }, `${k.num ? k.num + '. ' : ''}${k.text}`), h('button', { type: 'button', class: 'small-btn', onclick: () => assignKey(k) }, 'Assign to…')))) : null,
      h('div', { style: 'display:flex;gap:8px;margin-top:6px' }, h('button', { type: 'button', class: 'small-btn', onclick: () => addManual(), 'data-testid': 'wk-add-manual' }, icon('plus', 18), 'Add a question by hand')));
    updateChrome();
  }
  function itemCard(it, n) {
    const locked = it.locked; const field = (cat, val, on, rows = 2, testid) => { const t = h('textarea', { class: 'field', rows, 'aria-label': catOf(cat).label, 'data-testid': testid }); t.value = val; t.oninput = () => on(t.value); t.onblur = () => softRefresh(); t.style.minHeight = '48px'; return t; };
    const body = [];
    body.push(h('div', { class: 'tag', 'data-cat': 'question' }, h('i'), 'Question'), field('question', it.text, (v) => patch(it, { text: v }), 2, 'it-text'));
    if (it.choices.length) {
      body.push(h('div', { class: 'tag', 'data-cat': 'choice' }, h('i'), 'Choices · tick the correct ones'));
      it.choices.forEach((c, ci) => body.push(h('div', { class: 'crow' },
        h('button', { type: 'button', class: `tick${c.correct ? ' on' : ''}`, role: 'checkbox', 'aria-checked': String(c.correct), 'aria-label': `Choice ${c.letter || ci + 1} is correct`, 'data-testid': 'it-tick', onclick: () => { patch(it, { choices: it.choices.map((x, xi) => ({ ...x, correct: xi === ci ? !x.correct : x.correct })) }); recompute(); drawText(); } }, icon('check', 22)),
        h('input', { class: 'field', value: (c.letter ? c.letter + '. ' : '') + c.text, 'aria-label': `Choice ${ci + 1}`, 'data-testid': 'it-choice', oninput: (e) => { const v = e.target.value.replace(/^\s*\(?[A-Ha-h]\)?[.):]\s+/, ''); patch(it, { choices: it.choices.map((x, xi) => (xi === ci ? { ...x, text: v } : x)) }); }, onblur: () => softRefresh() }),
        iconBtn('Remove choice', 'close', () => { patch(it, { choices: it.choices.filter((_, xi) => xi !== ci) }); recompute(); drawText(); }))));
      body.push(h('div', { class: 'row' }, h('button', { type: 'button', class: 'small-btn', onclick: () => { patch(it, { choices: [...it.choices, { id: newId(), letter: null, text: '', correct: false }] }); recompute(); drawText(); } }, icon('plus', 16), 'Add choice'), h('button', { type: 'button', class: 'small-btn', onclick: () => { patch(it, { choices: [], answer: it.choices.filter((c) => c.correct).map((c) => c.text).join('; ') }); recompute(); drawText(); } }, 'Make open-ended')));
    } else {
      body.push(h('div', { class: 'tag', 'data-cat': 'answer' }, h('i'), 'Answer'), field('answer', it.answer, (v) => patch(it, { answer: v }), 2, 'it-answer'));
      body.push(h('div', null, h('button', { type: 'button', class: 'small-btn', onclick: () => { patch(it, { choices: [{ id: newId(), letter: 'A', text: it.answer || '', correct: !!it.answer }, { id: newId(), letter: 'B', text: '', correct: false }], answer: '' }); recompute(); drawText(); } }, 'Make multiple choice')));
    }
    body.push(h('div', { class: 'tag', 'data-cat': 'notes' }, h('i'), 'Explanation / Notes (optional)'), field('notes', it.explanation, (v) => patch(it, { explanation: v }), 1, 'it-notes'));
    const pairing = h('div', { class: `pairing${it.problems.length ? ' warn' : ''}` }, h('span', { class: 'grow', 'data-testid': 'it-status' }, it.problems.length ? it.problems[0] : kindLabel(it)),
      it.keyId || (!it.choices.length && !it.answer) || it.how ? h('button', { type: 'button', class: 'small-btn', 'data-testid': 'it-change', disabled: locked && !!it.keyId, onclick: () => changePair(it) }, locked ? 'Unlock to change' : 'Change match') : null);
    return h('div', { class: `it${locked ? ' locked' : ''}${it.problems.length ? ' problem' : ''}`, 'data-testid': 'wk-item', 'data-id': it.id },
      h('div', { class: 'it-head' }, h('span', { class: 'it-num' }, it.num ? `#${it.num}` : `Q${n + 1}`), h('span', { class: 'sp' }), !it.manual && it.firstWordId ? iconBtn('Show in the source', 'eye', () => jump(it.firstWordId)) : null,
        lockItemBtn(it, locked), iconBtn('Delete this question', 'trash', () => removeItem(it))), ...body, pairing);
  }
  /** After typing: recompute and update the status lines in place, without rebuilding the cards (that would steal the focus from the next field). */
  function softRefresh() {
    recompute(); updateChrome();
    for (const it of items) { const card = textEl.querySelector(`[data-id="${CSS.escape(it.id)}"]`); if (!card) continue; card.classList.toggle('problem', it.problems.length > 0); const st = card.querySelector('[data-testid=it-status]'); if (st) st.textContent = it.problems.length ? it.problems[0] : kindLabel(it); const pr = st && st.parentElement; if (pr) pr.classList.toggle('warn', it.problems.length > 0); }
  }
  function lockItemBtn(it, locked) { const b = iconBtn(locked ? 'Unlock this pairing' : 'Lock this pairing', locked ? 'lock' : 'unlock', () => toggleLock(it), locked ? 'on' : ''); b.dataset.testid = 'lock-btn'; b.setAttribute('aria-pressed', String(locked)); return b; }
  function toggleLock(it) {
    if (frozen.has(it.id)) frozen.delete(it.id); else { if (it.problems.length) { say('Fix what needs attention before locking.'); return; } frozen.set(it.id, { ...it, locked: true }); edits.delete(it.id); }
    recompute(); drawText();
  }
  function lockAll() {
    const lockable = items.filter((i) => !i.problems.length && !i.manual); if (!lockable.length) { say('There are no complete pairings to lock yet.'); return; }
    if (lockable.every((i) => frozen.has(i.id))) { lockable.forEach((i) => frozen.delete(i.id)); say('Pairings unlocked.', { ms: 1800 }); } else { lockable.forEach((i) => { if (!frozen.has(i.id)) { frozen.set(i.id, { ...i, locked: true }); edits.delete(i.id); } }); say(`${plural(lockable.length, 'pairing')} locked together.`, { ms: 2200 }); }
    recompute(); if (view === 'text') drawText(); updateChrome();
  }
  function removeItem(it) { const wasFrozen = frozen.get(it.id), wasEdit = edits.get(it.id), man = manual.findIndex((m) => m.id === it.id); if (man >= 0) manual.splice(man, 1); else deleted.add(it.id); frozen.delete(it.id); edits.delete(it.id); recompute(); drawText();
    undoable('Question removed from this import.', () => { deleted.delete(it.id); if (man >= 0) manual.splice(man, 0, it); if (wasFrozen) frozen.set(it.id, wasFrozen); if (wasEdit) edits.set(it.id, wasEdit); recompute(); drawText(); }); }
  function changePair(it) {
    if (it.locked) { toggleLock(it); return; }
    sheet({ label: 'Choose the answer for this question', tall: true, content: (close) => h('div', { class: 'sheet-col' }, h('h2', { class: 'sheet-title' }, 'Which answer belongs to this question?'), h('p', { class: 'note' }, it.text),
      ...wk.keys.map((k) => { const taken = k.usedBy && k.usedBy !== it.id; return h('button', { type: 'button', class: 'menu-item', 'data-testid': 'pair-choice', onclick: () => { close(); edits.delete(it.id); overrides[it.id] = k.id; if (taken) overrides[k.usedBy] = null; recompute(); drawText(); } }, h('span', null, `${k.num ? k.num + '. ' : ''}${k.text}${taken ? '  (used by another question)' : ''}`)); }),
      !wk.keys.length ? h('p', { class: 'note' }, 'There are no separate answers selected. In Source, select the answers (Answer category), or type the answer into the question here.') : null,
      textButton('No answer from the key', () => { close(); overrides[it.id] = null; recompute(); drawText(); }), textButton('Cancel', close)) });
  }
  function assignKey(k) {
    sheet({ label: 'Assign this answer', tall: true, content: (close) => h('div', { class: 'sheet-col' }, h('h2', { class: 'sheet-title' }, 'Assign this answer to…'), h('p', { class: 'note' }, `${k.num ? k.num + '. ' : ''}${k.text}`),
      ...items.filter((i) => !frozen.has(i.id)).map((i) => h('button', { type: 'button', class: 'menu-item', onclick: () => { close(); edits.delete(i.id); overrides[i.id] = k.id; recompute(); drawText(); } }, h('span', { class: 'qtext' }, `${i.num ? i.num + '. ' : ''}${i.text}`))), textButton('Cancel', close)) });
  }
  function addManual() {
    const id = `m:${newId()}`; manual.push({ id, num: null, text: '', choices: [], answer: '', explanation: '', pos: 1e9 + manual.length, manual: true, how: null, keyId: null, locked: false });
    setView('text'); recompute(); drawText(); setTimeout(() => { const cards = textEl.querySelectorAll('[data-testid=wk-item]'); const c = cards[cards.length - 1]; if (c) { c.scrollIntoView({ block: 'center' }); const t = c.querySelector('textarea'); if (t) t.focus(); } }, 50);
  }
  function jump(wordId) { setView('source'); setTimeout(() => { const w = byId.get(wordId); if (w) { scrollEl.scrollTop = Math.max(0, w.y - 120); const o = wordEls.get(wordId); if (o) { o.el.animate([{ outline: '3px solid var(--accent)' }, { outline: '3px solid transparent' }], { duration: 1400 }); } applyPager(); } }, 60); }

  // ------------------------------------------------------------------ chrome, views, finishing
  function updateChrome() {
    const ok = items.filter((i) => !i.problems.length).length, bad = items.length - ok;
    tText.lastChild.textContent = `Text (${items.length})`;
    footerBtn.querySelector('span').textContent = ok ? `Add ${plural(ok, 'question')} to ${isNew ? 'the new project' : 'this project'}` : 'Nothing to add yet'; footerBtn.disabled = ok === 0;
    const lockable = items.filter((i) => !i.problems.length && !i.manual); const all = lockable.length && lockable.every((i) => frozen.has(i.id)); lockBtn.classList.toggle('on', !!all); lockBtn.setAttribute('aria-pressed', String(!!all)); lockBtn.setAttribute('aria-label', all ? 'Unlock all pairings' : 'Lock question and answer pairings');
    lockBtn.replaceChildren(icon(all ? 'lock' : 'unlock'));
  }
  function setView(v) {
    view = v; tSource.classList.toggle('on', v === 'source'); tText.classList.toggle('on', v === 'text'); tSource.setAttribute('aria-selected', String(v === 'source')); tText.setAttribute('aria-selected', String(v === 'text'));
    sourceBox.style.display = v === 'source' ? 'contents' : 'none'; textEl.style.display = v === 'text' ? '' : 'none'; boxBtn.style.visibility = v === 'source' ? '' : 'hidden'; if (v === 'text') { if (boxMode) setBox(false); hidePicker(); drawText(); } else if (!layout || !wordEls.size) { measure(); renderDoc(); }
  }
  function leave() { const out = () => { Src.purge(imp.sources); ctx.imp = null; trimStack(); }; (actions.length || frozen.size || edits.size || manual.length) ? confirmDialog('Leave without adding?', 'Your selection and edits will be lost. Nothing has been added to any project.', 'Leave', out, true) : (nav.back()); }
  const trimStack = () => { while (nav.depth > 1 && ['workup', 'importhub', 'newproject', 'copypicker'].includes(nav.current.name)) nav.stack.pop(); nav.refresh(); };
  async function accept() {
    const good = items.filter((i) => !i.problems.length); if (!good.length) return;
    let list = good; let dupNote = '';
    if (proj) { const keep = good.filter((i) => !proj.questions.some((q) => sameQuestion(q, { text: i.text }))); if (keep.length < good.length) { dupNote = ` ${plural(good.length - keep.length, 'question')} already in this project will be skipped.`; list = keep; } }
    const bad = items.length - good.length;
    const go = async () => {
      const qs = list.map((i) => newQuestion(toQuestionFields(i)));
      const extra = imp.copied.map((q) => ({ ...q }));
      let id;
      if (isNew) { const p = await ctx.store.createProject(clean(imp.title, 120) || 'Untitled project', imp.parentId, [...extra, ...qs]); id = p.id; }
      else { proj.questions.push(...extra, ...qs); ctx.store.touch(proj); id = proj.id; }
      await Src.purge(imp.sources); ctx.imp = null;
      while (nav.depth > 1 && ['workup', 'importhub', 'newproject', 'copypicker'].includes(nav.current.name)) nav.stack.pop();
      if (isNew) nav.go('project', { id }); else nav.refresh();
      say(`Added ${plural(qs.length, 'question')}. The imported pictures and files were deleted from the app.`, { ms: 5000 });
    };
    if (bad || dupNote) confirmDialog(`Add ${plural(list.length, 'question')}?`, `${bad ? `${plural(bad, 'item')} still need attention and will be left out.` : ''}${dupNote}`, 'Add', go); else go();
  }

  // ------------------------------------------------------------------ start
  drawCatbar(); recompute(); updateChrome();
  setTimeout(() => { measure(); renderDoc(); setView(view); if (!initial.size) say('Nothing was recognised automatically. Drag right across the text you want, or use the box tool.', { ms: 6000 }); else say('Selected what looks like questions and answers. Drag right to add, left to remove.', { ms: 5000 }); }, 0);
  nav.guards.push(() => true);
  return { el: root, destroy() { cancelAnimationFrame(raf); } };
}
