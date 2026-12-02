// Flashcards: question first, tap to reveal, Got it / Review again, optional timer, shuffle, previous/next.
import { h, mount, plural } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { iconBtn, sheet, bigButton, textButton, toggleRow, say, fmtTime, confirmDialog } from '../ui/widgets.js';
import { formatOf, correctChoices, answerText } from '../engine/model.js';
import { FlashSession } from '../engine/study.js';
import { timerControl, scopeControl, poolFor } from './studyparts.js';
import { haptic } from '../data/native.js';

export function flashScreen(params, ctx, nav) {
  const { store, prefs } = ctx; const project = store.project(params.id); let s = null; let alive = true; let revealed = false; let interval = 0; let cardDeadline = null, sessionDeadline = null, settings = null;
  const root = h('div', { style: 'position:absolute;inset:0;display:flex;flex-direction:column' });
  const stage = h('div', { class: 'card-stage' }); const bottom = h('div', { class: 'study-bottom' });
  const prog = h('div', { class: 'prog', 'data-testid': 'fl-progress', 'aria-live': 'polite' }); const timerEl = h('div', { class: 'timer', 'data-testid': 'fl-timer', 'aria-live': 'off' });
  const top = h('div', { class: 'study-top' }, iconBtn('End session', 'close', () => end(true)), prog, timerEl);

  function setup() {
    settings = { ...prefs.flashSettings, timer: { mode: 'none', seconds: 20, ...(prefs.flashSettings.timer || {}) }, scope: 'selected' };
    sheet({ label: 'Flashcard settings', tall: true, onClose: () => { if (!s && alive) nav.back(); }, content: (close) => {
      const info = h('p', { class: 'note', 'data-testid': 'fl-count' });
      const upd = () => { info.textContent = `${plural(poolFor(project, settings.scope).length, 'card')} in this session.`; };
      const scope = scopeControl(project, settings); scope.addEventListener('click', upd);
      upd();
      return h('div', { class: 'sheet-col' }, h('h2', { class: 'sheet-title' }, 'Flashcards'), h('label', { class: 'lbl' }, 'Cards'), scope, info,
        toggleRow('Type my answer first', 'Open-ended cards get a box to type in before you reveal the saved answer', settings.typeFirst, (v) => { settings.typeFirst = v; }, 'fl-typefirst'),
        toggleRow('Shuffle', 'Cards you marked Review again come up more often', settings.shuffle, (v) => { settings.shuffle = v; }, 'fl-shuffle'),
        h('label', { class: 'lbl' }, 'Timer (optional)'), timerControl(settings.timer, { labels: { total: 'Whole session', each: 'Per card' } }),
        h('div', { style: 'flex:1' }), h('div', { class: 'row' }, bigButton('Cancel', () => { close(); }, { primary: false }), bigButton('Start', () => { const pool = poolFor(project, settings.scope); if (!pool.length) { say('There are no questions to study. Include some first.'); return; } prefs.flashSettings = { shuffle: settings.shuffle, typeFirst: settings.typeFirst, timer: settings.timer }; s = new FlashSession(pool, { shuffle: settings.shuffle }); close(); begin(); }, { testid: 'fl-start' })));
    } });
  }
  function begin() {
    if (settings.timer.mode === 'total') sessionDeadline = Date.now() + settings.timer.seconds * 1000;
    clearInterval(interval); interval = setInterval(tick, 250); show();
  }
  function tick() {
    if (!alive || !s) return; const now = Date.now();
    if (sessionDeadline && now >= sessionDeadline) { done('Time is up.'); return; }
    if (cardDeadline && !revealed && now >= cardDeadline) { reveal(); say('Time is up for this card.', { ms: 1600 }); }
    const left = settings.timer.mode === 'total' ? sessionDeadline - now : settings.timer.mode === 'each' && cardDeadline && !revealed ? cardDeadline - now : null;
    timerEl.textContent = left == null ? '' : fmtTime(Math.max(0, left)); timerEl.classList.toggle('low', left != null && left < 10000);
  }
  function show() {
    if (s.done) { done(); return; }
    const q = s.current; revealed = s.revealed.has(q.id); cardDeadline = settings.timer.mode === 'each' && !revealed ? Date.now() + settings.timer.seconds * 1000 : null; tick();
    const fmt = formatOf(q); const picks = s.picks.get(q.id) || new Set();
    prog.textContent = `${Math.min(s.position + 1, s.size)} of ${s.size}`;
    const rated = s.ratings.get(q.id);
    const choices = fmt === 'open' ? null : h('div', { class: 'stack', role: fmt === 'multi' ? 'group' : 'radiogroup', 'aria-label': 'Choices' },
      fmt === 'multi' ? h('div', { class: 'hint' }, 'Select all that apply') : null,
      q.choices.map((c, i) => { const on = picks.has(c.id); const cls = revealed ? (c.correct ? 'right' : on ? 'wrong' : '') : on ? 'picked' : '';
        return h('button', { type: 'button', class: `choice ${fmt === 'multi' ? 'multi' : ''} ${cls}`, role: fmt === 'multi' ? 'checkbox' : 'radio', 'aria-checked': String(on), 'data-testid': 'fl-choice', disabled: revealed, onclick: () => { s.pick(q, c.id, fmt === 'multi'); show(); } },
          h('span', { class: 'mark' }, revealed ? (c.correct ? '✓' : on ? '✗' : String.fromCharCode(65 + i)) : (on ? '✓' : String.fromCharCode(65 + i))), h('span', null, c.text)); }));
    const typedBox = fmt === 'open' && settings.typeFirst && !revealed ? (() => { const t = h('textarea', { class: 'field', 'data-testid': 'fl-typed', 'aria-label': 'Your answer', placeholder: 'Type your answer (optional)', style: 'min-height:96px' }); t.value = s.typed.get(q.id) || ''; t.oninput = () => s.typed.set(q.id, t.value); return t; })() : null;
    const mine = fmt === 'open' && revealed && (s.typed.get(q.id) || '').trim() ? h('div', { class: 'notes-box', 'data-testid': 'fl-mine', style: 'background:var(--surface-var);border-color:var(--outline)' }, h('div', { class: 'lbl2' }, 'Your answer'), s.typed.get(q.id)) : null;
    const card = h('div', { class: 'flash', 'data-testid': 'fl-card', onclick: (e) => { if (!revealed && !e.target.closest('.choice,textarea')) reveal(); } },
      h('div', { class: 'q', 'data-testid': 'fl-q' }, q.text), choices, typedBox, mine,
      revealed ? h('div', { class: 'answer-box', 'data-testid': 'fl-answer' }, h('div', { class: 'lbl2' }, fmt === 'open' ? 'Answer' : correctChoices(q).length > 1 ? 'Correct answers' : 'Correct answer'), h('div', { class: 'a' }, answerText(q))) : null,
      revealed && q.explanation ? h('div', { class: 'notes-box', 'data-testid': 'fl-notes' }, h('div', { class: 'lbl2' }, 'Explanation / Notes'), q.explanation) : null,
      !revealed ? h('div', { class: 'reveal-hint' }, typedBox ? 'Type an answer if you like, then tap Show answer' : 'Tap the card to reveal the answer') : rated ? h('div', { class: 'reveal-hint' }, rated === 'got' ? 'Marked “Got it”' : 'Marked “Review again”') : null);
    mount(stage, card);
    mount(bottom, revealed ? h('div', { class: 'row' }, bigButton('Review again', () => rate('review'), { primary: false, testid: 'fl-review' }), bigButton('Got it', () => rate('got'), { testid: 'fl-got' })) : bigButton('Show answer', reveal, { testid: 'fl-reveal' }),
      h('div', { class: 'row' }, bigButton('Previous', () => { s.prev(); show(); }, { primary: false, testid: 'fl-prev' }), bigButton('Next', () => { s.next(); show(); }, { primary: false, testid: 'fl-next' })));
    bottom.querySelector('[data-testid=fl-prev]').disabled = s.position === 0;
  }
  function reveal() { const q = s.current; s.reveal(q); const fmt = formatOf(q); if (fmt !== 'open' && (s.picks.get(q.id) || new Set()).size) { /* correctness is recorded on rating */ } show(); }
  function rate(r) {
    const q = s.current; const out = s.rate(q, r); store.touch(project); if (prefs.haptics) haptic(r === 'got' ? 'ok' : 'light');
    s.next(); show(); if (out.repeat) return;
  }
  function done(msg) {
    clearInterval(interval); const sm = s.summary(); const flagged = project.questions.filter((q) => q.needsReview && s.deck.some((d) => d.q.id === q.id));
    prog.textContent = 'Finished'; timerEl.textContent = '';
    mount(stage, h('div', { class: 'flash', 'data-testid': 'fl-summary' }, h('h2', { style: 'margin:0' }, msg || 'Session complete'), h('div', { class: 'stats' }, [['Cards', sm.cards], ['Got it', sm.got], ['Review again', sm.review]].map(([l, v]) => h('div', { class: 'stat' }, h('b', null, v), h('span', null, l)))),
      h('p', { class: 'note' }, `Correct answers recorded: ${sm.right}. Missed or unsure: ${sm.wrong}.`), flagged.length ? h('p', { class: 'note' }, `${plural(flagged.length, 'card')} marked Review again will come back more often.`) : null));
    mount(bottom, flagged.length ? bigButton(`Study the ${flagged.length} to review`, () => { s = new (s.constructor)(flagged, { shuffle: settings.shuffle }); begin(); }, { testid: 'fl-again' }) : null, bigButton('Done', () => nav.back(), { primary: false, testid: 'fl-done' }));
  }
  function end(ask) { if (s && !s.done && s.log.length && ask) confirmDialog('End this session?', 'Your ratings so far are saved.', 'End', () => nav.back()); else nav.back(); }
  mount(root, top, stage, bottom);
  setup();
  return { el: root, destroy() { alive = false; clearInterval(interval); } };
}
