// Pieces shared by the flashcard and quiz setup sheets.
import { h, mount, plural } from '../ui/dom.js';
import { segmented, fmtTime } from '../ui/widgets.js';

const PRESETS = { total: [[300, '5 min'], [600, '10 min'], [900, '15 min'], [1800, '30 min'], [3600, '1 hr']], each: [[10, '10 s'], [20, '20 s'], [30, '30 s'], [60, '1 min'], [120, '2 min']] };

/** timer = { mode: 'none'|'total'|'each', seconds }. modes: which of 'total' and 'each' to offer. */
export function timerControl(timer, { modes = ['total', 'each'], labels = { total: 'Total time', each: 'Per question' } } = {}) {
  const host = h('div');
  const opts = [['none', 'No timer'], ...modes.map((m) => [m, labels[m]])];
  const draw = () => {
    const kids = [segmented(opts, timer.mode, (v) => { timer.mode = v; if (v !== 'none' && !PRESETS[v].some(([s]) => s === timer.seconds) && timer.seconds > 3600) timer.seconds = PRESETS[v][1][0]; draw(); }, { label: 'Timer' })];
    if (timer.mode !== 'none') {
      const num = h('input', { class: 'field', type: 'number', min: 5, max: 7200, inputmode: 'numeric', value: String(timer.seconds), 'aria-label': 'Time limit in seconds', 'data-testid': 'timer-seconds', style: 'max-width:140px', oninput: () => { const v = Math.max(5, Math.min(7200, parseInt(num.value, 10) || 0)); if (v >= 5) { timer.seconds = v; hint.textContent = `= ${fmtTime(v * 1000)}`; } } });
      const hint = h('span', { class: 'note' }, `= ${fmtTime(timer.seconds * 1000)}`);
      kids.push(h('div', { class: 'chipbar', style: 'margin-top:10px' }, PRESETS[timer.mode].map(([s, l]) => h('button', { type: 'button', class: `chip${timer.seconds === s ? ' on' : ''}`, onclick: () => { timer.seconds = s; draw(); } }, l))),
        h('div', { class: 'row', style: 'align-items:center' }, h('label', { class: 'lbl', style: 'margin:0;flex:none' }, `Seconds ${timer.mode === 'each' ? 'per question' : 'in total'}`), num, hint));
    }
    mount(host, kids);
  };
  draw(); return host;
}

/** Which questions to use: the selected (included) ones or the whole bank. value: { scope: 'selected'|'all' } */
export function scopeControl(project, state) {
  const sel = project.questions.filter((q) => q.included).length, all = project.questions.length;
  return segmented([['selected', `Selected (${sel})`], ['all', `Whole bank (${all})`]], state.scope, (v) => { state.scope = v; }, { label: 'Which questions' });
}
export const poolFor = (project, scope) => (scope === 'all' ? project.questions : project.questions.filter((q) => q.included));
