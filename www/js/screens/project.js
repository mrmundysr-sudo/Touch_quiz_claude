// A project: its bank, its study actions, search inside the project, manual question editing.
import { h, mount, plural } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { topBar, iconBtn, sheet, actionSheet, bigButton, textButton, segmented, say, undoable, confirmDialog, emptyState } from '../ui/widgets.js';
import { formatOf, FORMAT_LABEL, newQuestion, newChoice, problemsOf, successRate, pct, attempts, clean } from '../engine/model.js';
import { searchProject } from '../engine/search.js';
import { projectMenu, shareProject } from './actions.js';

export function projectScreen(params, ctx, nav) {
  const { store } = ctx; let p = store.project(params.id); let query = params.query || '';
  if (!p) { return { el: h('div', { class: 'body' }, emptyState('Project not found', 'It may have been deleted.', bigButton('Back', () => nav.back(), { full: false }))) }; }
  const list = h('div', { 'data-testid': 'q-list' }); const stats = h('div', { class: 'stats' }); const tiles = h('div', { class: 'actions-grid' });
  const input = h('input', { class: 'field', type: 'search', value: query, placeholder: 'Search this project', 'aria-label': 'Search this project', 'data-testid': 'proj-search', oninput: () => { query = input.value; drawList(); } });
  const more = iconBtn('Project options', 'more', () => projectMenu(ctx, store.tree.projects[p.id], { after: refresh, afterDelete: () => nav.back() })); more.dataset.testid = 'proj-more';
  const barHost = h('div'); const body = h('div', { class: 'body' });
  const searchBox = h('div', { class: 'search' }, icon('search', 20), input);

  function addMenu() {
    actionSheet('Add questions', [
      { label: 'Type a question', icon: 'edit', testid: 'add-manual', run: () => editQuestion(ctx, p, null, refresh) },
      { label: 'Photos or screenshots', icon: 'image', testid: 'add-photo', run: () => nav.go('importhub', { target: { mode: 'existing', projectId: p.id }, start: 'photo' }) },
      { label: 'PDF', icon: 'doc', run: () => nav.go('importhub', { target: { mode: 'existing', projectId: p.id }, start: 'pdf' }) },
      { label: 'Web page', icon: 'globe', run: () => nav.go('importhub', { target: { mode: 'existing', projectId: p.id }, start: 'web' }) },
      { label: 'Paste or type text', icon: 'text', testid: 'add-text', run: () => nav.go('importhub', { target: { mode: 'existing', projectId: p.id }, start: 'text' }) },
      { label: 'Copy from another project', icon: 'copy', testid: 'add-copy', run: () => nav.go('copypicker', { target: { mode: 'existing', projectId: p.id } }) },
    ]);
  }
  function drawHead() {
    const incl = p.questions.filter((q) => q.included), att = p.questions.filter((q) => attempts(q) > 0);
    const rate = att.length ? att.reduce((a, q) => a + successRate(q), 0) / att.length : null;
    mount(stats, [['Questions', p.questions.length], ['Included', incl.length], ['Correct', pct(rate)]].map(([l, v]) => h('div', { class: 'stat' }, h('b', { 'data-testid': `stat-${l.toLowerCase()}` }, v), h('span', null, l))));
    const none = incl.length === 0;
    mount(tiles,
      h('button', { type: 'button', class: 'tile', disabled: none, 'data-testid': 'start-flash', onclick: () => nav.go('flash', { id: p.id }) }, icon('cards', 30), h('span', null, 'Flashcards'), h('small', null, `${plural(incl.length, 'card')}`)),
      h('button', { type: 'button', class: 'tile alt', disabled: none, 'data-testid': 'start-quiz', onclick: () => nav.go('quiz', { id: p.id }) }, icon('quiz', 30), h('span', null, 'Quiz Me'), h('small', null, 'Random quiz from the bank')));
  }
  function drawList() {
    const qs = searchProject(p, query);
    if (!p.questions.length) { mount(list, emptyState('No questions yet', 'Add questions by typing them, importing a photo, PDF or web page, or copying from another project.', bigButton('Add questions', addMenu, { full: false, testid: 'empty-add' }))); return; }
    if (!qs.length) { mount(list, h('p', { class: 'note', 'data-testid': 'no-results' }, `Nothing in this project matches “${query.trim()}”.`)); return; }
    mount(list, h('div', { class: 'h2' }, query.trim() ? plural(qs.length, 'match', 'matches') : 'Questions'),
      qs.map((q) => { const f = formatOf(q), r = successRate(q);
        return h('div', { class: 'qrow' }, h('button', { type: 'button', class: 'qmain', 'data-testid': 'q-row', onclick: () => editQuestion(ctx, p, q, refresh) }, h('div', { class: 'qtext' }, q.text),
          h('div', { class: 'qmeta' }, h('span', { class: 'badge' }, FORMAT_LABEL[f]), q.included ? null : h('span', { class: 'badge' }, 'Not included'), r != null ? h('span', null, `${pct(r)} · ${q.stats.right}✓ ${q.stats.wrong}✗`) : null, q.needsReview ? h('span', { class: 'badge warn' }, 'Review again') : null)));
      }));
  }
  function refresh() { p = store.project(p.id); if (!p) return nav.back(); mount(barHost, topBar(p.title, { back: () => nav.back(), right: [more] })); drawHead(); drawList(); }
  const actions = h('div', { class: 'row' }, bigButton('Choose questions', () => nav.go('select', { id: p.id }), { primary: false, iconName: 'check', testid: 'open-select' }), bigButton('Add questions', addMenu, { primary: false, iconName: 'plus', testid: 'add-questions' }));
  body.append(stats, tiles, h('div', { style: 'height:10px' }), actions, h('div', { style: 'height:14px' }), searchBox, list);
  refresh();
  const unsub = store.subscribe(() => { const np = store.project(p.id); if (np) { p = np; drawHead(); } });
  return { el: h('div', { style: 'position:absolute;inset:0;display:flex;flex-direction:column' }, barHost, body), destroy() { unsub(); } };
}

/** The question editor: manual create / edit / delete. */
export function editQuestion(ctx, project, q, done) {
  const isNew = !q;
  const draft = q ? { text: q.text, mode: q.choices.length ? 'mc' : 'open', choices: q.choices.map((c) => ({ ...c })), answer: q.answer, explanation: q.explanation } : { text: '', mode: 'open', choices: [], answer: '', explanation: '' };
  sheet({ label: isNew ? 'New question' : 'Edit question', tall: true, content: (close) => {
    const text = h('textarea', { class: 'field', 'aria-label': 'Question', 'data-testid': 'ed-text', placeholder: 'Type the question', style: 'min-height:96px' }); text.value = draft.text; text.oninput = () => { draft.text = text.value; };
    const notes = h('textarea', { class: 'field', 'aria-label': 'Explanation or notes', 'data-testid': 'ed-notes', placeholder: 'Optional: why the answer is right, or a memory aid' }); notes.value = draft.explanation; notes.oninput = () => { draft.explanation = notes.value; };
    const answer = h('textarea', { class: 'field', 'aria-label': 'Answer', 'data-testid': 'ed-answer', placeholder: 'The saved answer' }); answer.value = draft.answer; answer.oninput = () => { draft.answer = answer.value; };
    const typeHost = h('div'); const choicesHost = h('div'); const err = h('p', { class: 'note', style: 'color:var(--error)', 'aria-live': 'polite', 'data-testid': 'ed-error' });
    const drawChoices = () => {
      mount(choicesHost, draft.choices.map((c, i) => h('div', { class: 'crow' },
        h('button', { type: 'button', class: `tick${c.correct ? ' on' : ''}`, role: 'checkbox', 'aria-checked': String(c.correct), 'aria-label': `Choice ${i + 1} is correct`, 'data-testid': `ed-tick-${i}`, onclick: () => { c.correct = !c.correct; drawChoices(); } }, icon('check', 22)),
        h('input', { class: 'field', value: c.text, 'aria-label': `Choice ${i + 1}`, 'data-testid': `ed-choice-${i}`, oninput: (e) => { c.text = e.target.value; } }),
        iconBtn(`Remove choice ${i + 1}`, 'close', () => { draft.choices.splice(i, 1); drawChoices(); }))),
        textButton('Add a choice', () => { draft.choices.push(newChoice('', false)); drawChoices(); }, { testid: 'ed-add-choice' }),
        h('p', { class: 'note' }, 'Tick every correct choice. More than one is fine: the student must pick all of them.'));
    };
    const drawType = () => {
      mount(typeHost, segmented([['open', 'Open-ended'], ['mc', 'Multiple choice']], draft.mode, (v) => { draft.mode = v; if (v === 'mc' && draft.choices.length < 2) draft.choices = [newChoice(), newChoice()]; show(); }, { label: 'Question type' }));
      show();
    };
    const show = () => { answerBox.style.display = draft.mode === 'open' ? '' : 'none'; choicesBox.style.display = draft.mode === 'mc' ? '' : 'none'; if (draft.mode === 'mc') drawChoices(); };
    const answerBox = h('div', null, h('label', { class: 'lbl' }, 'Answer'), answer); const choicesBox = h('div', null, h('label', { class: 'lbl' }, 'Choices'), choicesHost);
    drawType();
    const save = () => {
      const fields = { text: draft.text, choices: draft.mode === 'mc' ? draft.choices.map((c) => ({ text: c.text, correct: c.correct })) : [], answer: draft.mode === 'open' ? draft.answer : '', explanation: draft.explanation };
      const probe = newQuestion(fields); const bad = problemsOf(probe);
      if (bad.length) { err.textContent = bad[0]; return; }
      if (isNew) { project.questions.push(probe); } else { q.text = probe.text; q.choices = draft.mode === 'mc' ? draft.choices.map((c) => ({ id: c.id, text: clean(c.text, 1000), correct: !!c.correct })) : []; q.answer = probe.answer; q.explanation = probe.explanation; }
      ctx.store.touch(project); close(); done && done(); say(isNew ? 'Question added.' : 'Question saved.', { ms: 1800 });
    };
    return h('div', { class: 'sheet-col' }, h('h2', { class: 'sheet-title' }, isNew ? 'New question' : 'Edit question'), h('label', { class: 'lbl' }, 'Question'), text, h('label', { class: 'lbl' }, 'Type'), typeHost, answerBox, choicesBox, h('label', { class: 'lbl' }, 'Explanation / Notes (optional)'), notes, err,
      h('div', { class: 'row' }, bigButton('Cancel', close, { primary: false }), bigButton('Save', save, { testid: 'ed-save' })),
      !isNew ? bigButton('Delete question', () => { close(); const idx = project.questions.indexOf(q); project.questions.splice(idx, 1); ctx.store.touch(project); done && done(); undoable('Question deleted.', () => { project.questions.splice(idx, 0, q); ctx.store.touch(project); done && done(); }); }, { primary: false, danger: true, testid: 'ed-delete' }) : null);
  } });
}
