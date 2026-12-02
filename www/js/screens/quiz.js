// Quiz Me: setup (remembered between sessions), the run (all-or-nothing scoring, optional timers, feedback now or at the end), and the results.
import { h, mount, plural } from '../ui/dom.js';
import { iconBtn, sheet, bigButton, textButton, toggleRow, segmented, say, fmtTime, confirmDialog } from '../ui/widgets.js';
import { formatOf, FORMAT_LABEL, correctChoices, answerText } from '../engine/model.js';
import { QuizRun, buildQuiz, mergeQuizSettings, formatCounts, quizPool } from '../engine/study.js';
import { timerControl, scopeControl, poolFor } from './studyparts.js';
import { haptic } from '../data/native.js';

export function quizScreen(params, ctx, nav) {
  const { store, prefs } = ctx; const project = store.project(params.id); let alive = true, run = null, settings = null, phase = 'answering', picks = new Set(), typed = '', interval = 0, qDeadline = null, committed = false;
  const root = h('div', { style: 'position:absolute;inset:0;display:flex;flex-direction:column' });
  const stage = h('div', { class: 'card-stage' }); const bottom = h('div', { class: 'study-bottom' });
  const prog = h('div', { class: 'prog', 'data-testid': 'qz-progress', 'aria-live': 'polite' }); const timerEl = h('div', { class: 'timer', 'data-testid': 'qz-timer' });
  const top = h('div', { class: 'study-top' }, iconBtn('End quiz', 'close', () => endEarly()), prog, timerEl);
  mount(root, top, stage, bottom);
  let state = { scope: params.questions ? 'all' : 'selected' };

  // ---------------------------------------------------------------- setup
  function setup() {
    settings = mergeQuizSettings(prefs.quizSettings); if (params.questions) settings.length = 0; const st = state;
    sheet({ label: 'Quiz settings', tall: true, onClose: () => { if (!run && alive) nav.back(); }, content: (close) => {
      const body = h('div', { class: 'sheet-col' });
      const draw = () => {
        const base = params.questions || poolFor(project, st.scope); const counts = formatCounts(base); const pool = quizPool(base, settings);
        const max = pool.length; if (settings.length > max && max) settings.length = settings.length;   // 0 = all
        const lenChips = [5, 10, 20, 0].map((n) => h('button', { type: 'button', class: `chip${settings.length === n ? ' on' : ''}`, 'data-testid': `len-${n}`, onclick: () => { settings.length = n; draw(); } }, n === 0 ? `All (${max})` : String(n)));
        const lenIn = h('input', { class: 'field', type: 'number', min: 1, max: Math.max(1, max), inputmode: 'numeric', value: settings.length && ![5, 10, 20].includes(settings.length) ? String(settings.length) : '', placeholder: 'Other', 'aria-label': 'Number of questions', style: 'width:110px;min-height:40px;padding:4px 12px;border-radius:20px', 'data-testid': 'len-custom', onchange: () => { const v = parseInt(lenIn.value, 10); if (v > 0) { settings.length = v; draw(); } } });
        const fmtRow = (k, label) => h('button', { type: 'button', class: `check${settings.formats[k] && counts[k] ? ' on' : ''}`, role: 'checkbox', 'aria-checked': String(!!(settings.formats[k] && counts[k])), disabled: !counts[k], 'data-testid': `fmt-${k}`, onclick: () => { settings.formats[k] = !settings.formats[k]; draw(); } }, h('span', { class: 'box' }, '✓'), h('span', null, `${label} (${counts[k]})`));
        const real = settings.length && settings.length < max ? settings.length : max;
        mount(body, h('h2', { class: 'sheet-title' }, 'Quiz Me'),
          params.questions ? h('p', { class: 'note' }, `Retrying ${plural(params.questions.length, 'missed question')}.`) : [h('label', { class: 'lbl' }, 'Questions from'), scopeControl(project, Object.assign(st, {}))],
          h('label', { class: 'lbl' }, 'How many questions'), h('div', { class: 'chipbar wrap', style: 'padding:0' }, lenChips, lenIn),
          h('label', { class: 'lbl' }, 'Question types'), fmtRow('mc', 'Multiple choice'), fmtRow('multi', 'Multiple correct choices (all or nothing)'), fmtRow('open', 'Open-ended'),
          settings.formats.open ? [h('label', { class: 'lbl' }, 'Open-ended questions'), segmented([['type', 'Type my answer first'], ['reveal', 'Show the answer directly']], settings.openMode, (v) => { settings.openMode = v; }, { label: 'Open-ended mode' })] : null,
          h('label', { class: 'lbl' }, 'Feedback'), segmented([['each', 'After each answer'], ['end', 'After the quiz']], settings.feedback, (v) => { settings.feedback = v; }, { label: 'Feedback' }),
          h('label', { class: 'lbl' }, 'Timer'), timerControl(settings.timer, { labels: { total: 'Whole quiz', each: 'Per question' } }),
          toggleRow('Offer to review and retry missed questions', 'Shown on the results screen', settings.retryMissed, (v) => { settings.retryMissed = v; }, 'qz-retry'),
          h('p', { class: 'note', 'data-testid': 'qz-count' }, real ? `${plural(real, 'question')} will be asked.` : 'No questions match these choices.'),
          h('div', { class: 'row' }, bigButton('Cancel', close, { primary: false }), bigButton('Start quiz', () => { const qs = buildQuiz(base, settings); if (!qs.length) { say('No questions match. Include more questions or choose more types.'); return; } prefs.quizSettings = settings; begin(qs); close(); }, { testid: 'qz-start' })));
      };
      st.scope = st.scope; draw(); body.addEventListener('click', () => {}); return body;
    } });
  }

  // ---------------------------------------------------------------- run
  function begin(qs) { run = new QuizRun(qs, settings); committed = false; clearInterval(interval); interval = setInterval(tick, 250); show(); }
  function tick() {
    if (!alive || !run) return;
    if (run.timedOut() && !run.finished) { timeUpTotal(); return; }
    const total = run.totalLeft(), each = phase === 'answering' ? run.questionLeft() : null; const left = total != null ? total : each;
    timerEl.textContent = left == null ? '' : fmtTime(left); timerEl.classList.toggle('low', left != null && left < 10000);
    if (each === 0 && phase === 'answering') timeUpQuestion();
  }
  function timeUpTotal() { const q = run.current; if (q && phase === 'answering') submit(true, true); say('Time is up.', { ms: 2000 }); run.fillMissing(); run.i = run.questions.length; finishRun(); }
  function timeUpQuestion() { say('Time is up for this question.', { ms: 1800 }); submit(true); }
  function show() {
    if (run.finished) { finishRun(); return; }
    const q = run.current; const fmt = formatOf(q); phase = 'answering'; picks = new Set(); typed = '';
    prog.textContent = `Question ${run.i + 1} of ${run.questions.length}`; tick(); stage.scrollTop = 0;
    drawQuestion(q, fmt); drawBottom(q, fmt);
  }
  function drawQuestion(q, fmt, a = null) {
    const fb = a && settings.feedback === 'each';
    const choices = fmt === 'open' ? null : h('div', { class: 'stack', role: fmt === 'multi' ? 'group' : 'radiogroup', 'aria-label': 'Choices' }, fmt === 'multi' ? h('div', { class: 'hint' }, 'Select all that apply. You need every correct choice and no wrong ones.') : null,
      q.choices.map((c, i) => { const on = (a ? a.picked : [...picks]).includes(c.id); const cls = fb ? (c.correct ? 'right' : on ? 'wrong' : '') : on ? 'picked' : '';
        return h('button', { type: 'button', class: `choice ${fmt === 'multi' ? 'multi' : ''} ${cls}`, role: fmt === 'multi' ? 'checkbox' : 'radio', 'aria-checked': String(on), 'data-testid': 'qz-choice', disabled: !!a, onclick: () => { if (fmt === 'multi') { picks.has(c.id) ? picks.delete(c.id) : picks.add(c.id); } else { picks = new Set([c.id]); } drawQuestion(q, fmt); drawBottom(q, fmt); } },
          h('span', { class: 'mark' }, fb ? (c.correct ? '✓' : on ? '✗' : String.fromCharCode(65 + i)) : on ? '✓' : String.fromCharCode(65 + i)), h('span', null, c.text)); }));
    let open = null;
    if (fmt === 'open' && !a && settings.openMode === 'type') { const t = h('textarea', { class: 'field', 'data-testid': 'qz-typed', 'aria-label': 'Your answer', placeholder: 'Type your answer', style: 'min-height:110px' }); t.value = typed; t.oninput = () => { typed = t.value; }; open = t; }
    mount(stage, h('div', { class: 'flash', 'data-testid': 'qz-card' }, h('span', { class: 'badge', style: 'align-self:flex-start' }, FORMAT_LABEL[fmt]), h('div', { class: 'q', 'data-testid': 'qz-q' }, q.text), choices, open,
      a && fb ? feedbackBox(q, fmt, a) : null));
  }
  function feedbackBox(q, fmt, a) {
    const verdict = fmt === 'open' ? (a.graded ? (a.correct ? 'Correct' : 'Not quite') : null) : a.skipped ? 'No answer' : a.correct ? 'Correct' : 'Incorrect';
    return h('div', { class: 'stack' }, verdict ? h('div', { class: 'hint', 'data-testid': 'qz-verdict', style: `color:var(--${a.correct ? 'good' : 'bad'});font-size:1.1em` }, a.timedOut ? `${verdict} (time ran out)` : verdict) : null,
      fmt === 'open' && a.typed ? h('div', { class: 'notes-box', style: 'background:var(--surface-var);border-color:var(--outline)' }, h('div', { class: 'lbl2' }, 'Your answer'), a.typed) : null,
      h('div', { class: 'answer-box', 'data-testid': 'qz-answer' }, h('div', { class: 'lbl2' }, fmt !== 'open' && correctChoices(q).length > 1 ? 'Correct answers' : fmt === 'open' ? 'Saved answer' : 'Correct answer'), h('div', { class: 'a' }, answerText(q))),
      q.explanation ? h('div', { class: 'notes-box' }, h('div', { class: 'lbl2' }, 'Explanation / Notes'), q.explanation) : null);
  }
  function drawBottom(q, fmt, a = null) {
    const each = settings.feedback === 'each';
    if (a) { // feedback showing
      if (fmt === 'open' && !a.graded) mount(bottom, a.hint ? h('p', { class: 'note', style: 'margin:0;text-align:center' }, 'Your answer looks close to the saved one.') : null, h('div', { class: 'row' }, bigButton('I missed it', () => grade(false), { primary: false, testid: 'qz-wrong' }), bigButton('I got it', () => grade(true), { testid: 'qz-right' })));
      else mount(bottom, bigButton(run.i + 1 >= run.questions.length ? 'See results' : 'Next question', () => { run.advance(); show(); }, { testid: 'qz-next' }));
      return;
    }
    if (fmt === 'open') mount(bottom, bigButton(each ? (settings.openMode === 'type' ? 'Check answer' : 'Show answer') : 'Next', () => submit(false), { testid: 'qz-submit' }));
    else { const b = bigButton(each ? 'Check answer' : run.i + 1 >= run.questions.length ? 'Finish' : 'Next', () => submit(false), { testid: 'qz-submit' }); b.disabled = picks.size === 0; mount(bottom, b, !picks.size ? h('p', { class: 'note', style: 'margin:0;text-align:center' }, 'Pick an answer, or leave it blank to skip.') : null); b.disabled = false; }
  }
  function submit(timedOut, silent) {
    const q = run.current; if (!q || phase !== 'answering') return; const fmt = formatOf(q); phase = 'feedback';
    const a = fmt === 'open' ? run.submitOpen(q, typed, { timedOut }) : run.submitChoices(q, picks, { timedOut });
    if (fmt !== 'open' && settings.feedback === 'each') haptic(a.correct ? 'ok' : 'bad');
    if (silent) return;
    if (settings.feedback === 'each') { drawQuestion(q, fmt, a); drawBottom(q, fmt, a); stage.scrollTop = stage.scrollHeight; }
    else { if (fmt === 'open') a.graded = false; run.advance(); show(); }
  }
  function grade(ok) { const q = run.current; run.grade(q, ok); haptic(ok ? 'ok' : 'bad'); drawQuestion(q, 'open', run.answerOf(q)); drawBottom(q, 'open', run.answerOf(q)); }
  function endEarly() { if (!run || run.finished) { nav.back(); return; } confirmDialog('End the quiz now?', 'Questions you have not answered count as missed.', 'End quiz', () => { run.fillMissing(); run.i = run.questions.length; finishRun(); }, true); }

  // ---------------------------------------------------------------- end: grade open-ended (when feedback waits), then results
  function finishRun() {
    clearInterval(interval); timerEl.textContent = ''; prog.textContent = 'Finished';
    const need = run.ungraded().filter((q) => !run.answerOf(q).skipped || true).filter((q) => !run.answerOf(q).graded);
    if (need.length) { gradeOpen(need); return; }
    results();
  }
  function gradeOpen(need) {
    const rows = need.map((q) => { const a = run.answerOf(q); const row = h('div', { class: 'card', 'data-testid': 'qz-grade-row' }, h('div', { class: 'q', style: 'font-weight:600' }, q.text), a.typed ? h('p', { class: 'note' }, `Your answer: ${a.typed}`) : h('p', { class: 'note' }, a.skipped ? 'You did not answer.' : 'You answered in your head.'), h('div', { class: 'answer-box' }, h('div', { class: 'lbl2' }, 'Saved answer'), h('div', { class: 'a' }, answerText(q))),
      h('div', { class: 'row', style: 'margin-top:10px' }, bigButton('I missed it', () => { run.grade(q, false); row.classList.add('done'); row.style.opacity = '.55'; upd(); }, { primary: false, testid: 'qz-g-wrong' }), bigButton('I got it', () => { run.grade(q, true); row.style.opacity = '.55'; upd(); }, { testid: 'qz-g-right' }))); return row; });
    const go = bigButton('See results', () => results(), { testid: 'qz-g-done' }); const upd = () => { go.disabled = run.ungraded().length > 0; };
    mount(stage, h('h2', { style: 'margin:4px 0' }, 'Grade your open-ended answers'), h('p', { class: 'note' }, 'Compare each answer with the saved one and say whether you got it. These are scored by you.'), rows);
    mount(bottom, go); upd();
  }
  function results() {
    if (!committed) { committed = true; run.fillMissing(); run.commit(); const r0 = run.result(); project.history = (project.history || []).concat([{ at: Date.now(), type: 'quiz', total: r0.total, correct: r0.correct }]).slice(-200); store.touch(project); }
    const r = run.result(); clearInterval(interval); prog.textContent = 'Results'; let showOnlyMissed = false;
    const list = h('div', { 'data-testid': 'qz-breakdown' });
    const drawList = () => mount(list, r.rows.filter((x) => !showOnlyMissed || !x.correct).map((x, i) => { const fmt = formatOf(x.q); const mine = fmt === 'open' ? x.a.typed : x.q.choices.filter((c) => (x.a.picked || []).includes(c.id)).map((c) => c.text).join('; ');
      return h('div', { class: 'rrow', 'data-testid': 'qz-row', 'data-correct': String(x.correct) }, h('span', { class: `rmark ${x.correct ? 'ok' : 'no'}`, 'aria-label': x.correct ? 'Correct' : 'Incorrect' }, x.correct ? '✓' : '✗'),
        h('div', { style: 'min-width:0' }, h('div', { class: 'qtext', style: '-webkit-line-clamp:3' }, x.q.text), x.correct ? null : h('div', { class: 'note' }, mine ? `Your answer: ${mine}` : 'No answer'), x.correct ? null : h('div', { class: 'note' }, `Correct: ${answerText(x.q)}`), !x.correct && x.q.explanation ? h('div', { class: 'note' }, x.q.explanation) : null)); }));
    drawList();
    mount(stage, h('div', null, h('div', { class: 'big-score', 'data-testid': 'qz-score' }, `${r.correct}/${r.total}`), h('p', { class: 'note', style: 'text-align:center;margin:0 0 6px' }, `${r.percent}% correct`), r.missed.length && settings.retryMissed ? h('div', { class: 'seg', style: 'margin:8px 0' }, h('button', { type: 'button', 'data-testid': 'qz-only-missed', onclick: (e) => { showOnlyMissed = !showOnlyMissed; e.currentTarget.classList.toggle('on', showOnlyMissed); drawList(); } }, `Review missed (${r.missed.length})`)) : null, list));
    mount(bottom, r.missed.length && settings.retryMissed ? bigButton(`Retry ${plural(r.missed.length, 'missed question')}`, () => { nav.go('quiz', { id: project.id, questions: r.missed }, { replace: true }); }, { testid: 'qz-retry-btn' }) : null, h('div', { class: 'row' }, bigButton('New quiz', () => nav.go('quiz', { id: project.id }, { replace: true }), { primary: false, testid: 'qz-new' }), bigButton('Done', () => nav.back(), { testid: 'qz-done' })));
  }
  setup();
  return { el: root, destroy() { alive = false; clearInterval(interval); } };
}
