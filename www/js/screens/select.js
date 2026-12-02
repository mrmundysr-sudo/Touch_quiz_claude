// "Choose questions": which questions flashcards and quizzes include. LED on = included. Swipe a row right to include, left to exclude (the Touch
// Recipe gestures), or use the box tool to include/exclude many at once. Shows success % and right/wrong counts; sortable.
import { h, mount, plural } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { topBar, iconBtn, led, say } from '../ui/widgets.js';
import { successRate, pct, attempts, formatOf, FORMAT_LABEL } from '../engine/model.js';
import { haptic } from '../data/native.js';

const SORTS = [['bank', 'Bank order'], ['success-asc', 'Lowest success'], ['success-desc', 'Highest success'], ['wrong', 'Most wrong'], ['right', 'Most right'], ['attempts', 'Most attempts']];
export function sortQuestions(qs, how) {
  const idx = new Map(qs.map((q, i) => [q.id, i])); const a = qs.slice();
  const rate = (q) => { const r = successRate(q); return r == null ? 2 : r; };   // never-answered sort last for "lowest"
  const cmp = { bank: () => 0, 'success-asc': (x, y) => rate(x) - rate(y), 'success-desc': (x, y) => (successRate(y) ?? -1) - (successRate(x) ?? -1), wrong: (x, y) => y.stats.wrong - x.stats.wrong, right: (x, y) => y.stats.right - x.stats.right, attempts: (x, y) => attempts(y) - attempts(x) }[how];
  return a.sort((x, y) => cmp(x, y) || idx.get(x.id) - idx.get(y.id));
}

export function selectScreen(params, ctx, nav) {
  const { store } = ctx; const p = store.project(params.id); let sort = 'bank'; let boxMode = false; let drag = null;
  const list = h('div', { 'data-testid': 'sel-list' }); const count = h('div', { class: 'bar-sub', 'data-testid': 'sel-count' });
  const sortSel = h('select', { class: 'field', 'aria-label': 'Sort questions', 'data-testid': 'sel-sort', style: 'flex:1;min-width:140px', onchange: () => { sort = sortSel.value; draw(); } }, SORTS.map(([v, l]) => h('option', { value: v }, l)));
  const boxBtn = iconBtn('Box tool: draw a box over questions to include or exclude them', 'box', () => setBox(!boxMode)); boxBtn.dataset.testid = 'sel-box';
  const scroll = h('div', { class: 'body sel-scroll', style: 'position:relative' }, h('div', { class: 'row', style: 'align-items:center;margin-bottom:10px' }, sortSel, h('button', { type: 'button', class: 'small-btn', 'data-testid': 'sel-all', onclick: () => setAll(true) }, 'All'), h('button', { type: 'button', class: 'small-btn', 'data-testid': 'sel-none', onclick: () => setAll(false) }, 'None'), h('button', { type: 'button', class: 'small-btn', 'data-testid': 'sel-weak', onclick: weak }, 'Weak')), list,
    h('p', { class: 'note' }, 'Lit LED = included in flashcards and quizzes. Tap an LED, swipe a row right to include or left to exclude, or use the box tool.'));
  const chooser = h('div', { class: 'floatbar', style: 'display:none', 'data-testid': 'sel-chooser' });
  const bar = h('div'); const setBar = () => mount(bar, topBar('Choose questions', { back: () => nav.back(), sub: count, right: [boxBtn] }));
  function summary() { const n = p.questions.filter((q) => q.included).length; count.textContent = `${n} of ${p.questions.length} included`; }
  function setAll(on) { p.questions.forEach((q) => { q.included = on; }); store.touch(p); draw(); say(on ? 'Every question is included.' : 'No questions are included.', { ms: 1600 }); }
  function weak() { let n = 0; p.questions.forEach((q) => { const r = successRate(q); const on = r == null ? false : r < 0.7 || q.needsReview; q.included = on; if (on) n++; }); store.touch(p); draw(); say(n ? `Included ${plural(n, 'weak question')} (under 70% or marked Review again).` : 'No weak questions yet. Study first and they will show up here.', { ms: 3000 }); }
  function setBox(on) { boxMode = on; boxBtn.classList.toggle('on', on); scroll.classList.toggle('boxing', on); chooser.style.display = 'none'; if (on) say('Draw a box over the questions.', { ms: 2500 }); }
  function toggle(q) { q.included = !q.included; store.touch(p); haptic(); draw(); }
  function draw() {
    const qs = sortQuestions(p.questions, sort);
    mount(list, qs.map((q) => { const r = successRate(q); const row = h('div', { class: 'sel-row', 'data-qid': q.id, 'data-testid': 'sel-row' },
      h('button', { type: 'button', class: 'led-btn', role: 'switch', 'aria-checked': String(q.included), 'aria-label': `${q.included ? 'Included' : 'Excluded'}: ${q.text.slice(0, 60)}`, 'data-testid': 'sel-led', onclick: () => toggle(q) }, led(q.included)),
      h('div', { class: 'qmain' }, h('div', { class: 'qtext' }, q.text), h('div', { class: 'qmeta' }, h('span', { class: 'badge' }, FORMAT_LABEL[formatOf(q)]), h('b', { 'data-testid': 'sel-rate' }, r == null ? 'No attempts' : pct(r)), r == null ? null : h('span', null, `${q.stats.right} right · ${q.stats.wrong} wrong`), q.needsReview ? h('span', { class: 'badge warn' }, 'Review again') : null)));
      return row; }));
    summary(); setBar();
  }
  // gestures on rows: horizontal swipe right = include, left = exclude; box tool = rectangle
  const rows = () => [...list.querySelectorAll('.sel-row')];
  const rectOf = (d) => ({ l: Math.min(d.x0, d.x1), t: Math.min(d.y0, d.y1), r: Math.max(d.x0, d.x1), b: Math.max(d.y0, d.y1) });
  const boxEl = h('div', { class: 'sel-box', style: 'display:none' }); document.body.append(boxEl);
  scroll.addEventListener('pointerdown', (e) => { if (!boxMode && e.target.closest('button,select')) return; if (boxMode && e.target.closest('select')) return; drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY, axis: boxMode ? 'box' : null, row: e.target.closest('.sel-row') }; chooser.style.display = 'none'; if (e.pointerType === 'mouse') { try { scroll.setPointerCapture(e.pointerId); } catch { /* ok */ } } });
  scroll.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return; drag.x1 = e.clientX; drag.y1 = e.clientY; const dx = drag.x1 - drag.x0, dy = drag.y1 - drag.y0;
    if (!drag.axis && Math.hypot(dx, dy) > 10) drag.axis = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v';
    if (drag.axis === 'box') { const r = rectOf(drag); Object.assign(boxEl.style, { display: '', left: `${r.l}px`, top: `${r.t}px`, width: `${r.r - r.l}px`, height: `${r.b - r.t}px` }); rows().forEach((rw) => { const b = rw.getBoundingClientRect(); rw.classList.toggle('hit', b.bottom > r.t && b.top < r.b && b.right > r.l && b.left < r.r); }); }
    else if (drag.axis === 'h' && drag.row) drag.row.style.transform = `translateX(${Math.max(-60, Math.min(60, dx / 3))}px)`;
  });
  const finish = (e) => {
    if (!drag || e.pointerId !== drag.id) return; const d = drag; drag = null; boxEl.style.display = 'none'; rows().forEach((r) => { r.style.transform = ''; r.classList.remove('hit'); });
    const dx = d.x1 - d.x0;
    if (d.axis === 'box') {
      const r = rectOf(d); const hit = rows().filter((rw) => { const b = rw.getBoundingClientRect(); return b.bottom > r.t && b.top < r.b && b.right > r.l && b.left < r.r; }).map((rw) => rw.dataset.qid);
      if (!hit.length) { say('No questions in that box.'); return; }
      const anyOff = hit.some((id) => !p.questions.find((q) => q.id === id).included);
      mount(chooser, h('button', { type: 'button', 'data-testid': 'sel-include', onclick: () => apply(hit, true) }, `Include ${hit.length}`), h('button', { type: 'button', class: 'alt', 'data-testid': 'sel-exclude', onclick: () => apply(hit, false) }, `Exclude ${hit.length}`), h('button', { type: 'button', class: 'alt', 'aria-label': 'Cancel', onclick: () => { chooser.style.display = 'none'; } }, '✕'));
      chooser.style.display = 'flex'; if (!anyOff) chooser.firstChild.classList.add('alt'), chooser.children[1].classList.remove('alt'); return;
    }
    if (d.axis === 'h' && d.row && Math.abs(dx) > 50) { const q = p.questions.find((x) => x.id === d.row.dataset.qid); q.included = dx > 0; store.touch(p); haptic(); draw(); }
  };
  scroll.addEventListener('pointerup', finish); scroll.addEventListener('pointercancel', (e) => { if (drag && e.pointerId === drag.id) { drag = null; boxEl.style.display = 'none'; rows().forEach((r) => { r.style.transform = ''; r.classList.remove('hit'); }); } });
  function apply(ids, on) { ids.forEach((id) => { p.questions.find((q) => q.id === id).included = on; }); store.touch(p); chooser.style.display = 'none'; setBox(false); draw(); say(`${on ? 'Included' : 'Excluded'} ${plural(ids.length, 'question')}.`, { ms: 1800 }); }
  draw();
  const el = h('div', { style: 'position:absolute;inset:0;display:flex;flex-direction:column' }, bar, scroll, chooser);
  return { el, destroy() { boxEl.remove(); } };
}
