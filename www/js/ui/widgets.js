// Shared building blocks: top bar, buttons, sheets, dialogs, snack bar, the LED indicator.
import { h, mount } from './dom.js';
import { icon } from './icons.js';

let overlay, snackHost;
export function initOverlays(root) { overlay = h('div', { class: 'overlay-host' }); snackHost = h('div', { class: 'snack-host', 'aria-live': 'polite' }); root.append(overlay, snackHost); }

export function say(msg, { ms = 3200, action = null } = {}) {
  const s = h('div', { class: 'snack', role: 'status' }, h('span', null, msg),
    action ? h('button', { type: 'button', class: 'snack-action', onclick: () => { action.run(); s.remove(); } }, action.label) : null);
  mount(snackHost, s); clearTimeout(say._t); say._t = setTimeout(() => s.remove(), action ? Math.max(ms, 6000) : ms);
}
export const undoable = (msg, undo) => say(msg, { action: { label: 'Undo', run: undo } });

export function iconBtn(label, name, onClick, cls = '') { const b = h('button', { type: 'button', class: `icon-btn ${cls}`, 'aria-label': label, title: label, onclick: onClick }, typeof name === 'string' ? icon(name) : name); return b; }
export function bigButton(label, onClick, { primary = true, testid, iconName, danger = false, full = true } = {}) {
  return h('button', { type: 'button', class: `btn ${primary ? 'primary' : 'outline'}${danger ? ' danger' : ''}${full ? '' : ' auto'}`, 'data-testid': testid, onclick: onClick }, iconName ? icon(iconName, 22) : null, h('span', null, label));
}
export const textButton = (label, onClick, { danger = false, testid } = {}) => h('button', { type: 'button', class: `text-btn${danger ? ' danger' : ''}`, 'data-testid': testid, onclick: onClick }, label);

/** Top bar. left: node(s); right: array of nodes. */
export function topBar(title, { back = null, right = [], sub = null } = {}) {
  return h('header', { class: 'topbar' }, back ? iconBtn('Back', 'back', back, 'back') : h('span', { class: 'bar-pad' }),
    h('div', { class: 'bar-title' }, h('h1', null, title), sub ? h('div', { class: 'bar-sub' }, sub) : null), h('div', { class: 'bar-right' }, ...right));
}

/** The LED-style included/excluded indicator. */
export function led(on) { return h('span', { class: `led ${on ? 'on' : 'off'}`, 'aria-hidden': 'true' }); }

/** A bottom sheet. content(close) returns a node. close(restoreFocus?) */
export function sheet({ label, content, tall = false, onClose }) {
  const back = h('div', { class: 'sheet-backdrop' }); const body = h('div', { class: 'sheet-body' });
  const box = h('div', { class: `sheet${tall ? ' tall' : ''}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': label }, h('div', { class: 'sheet-grab' }), body);
  const wrap = h('div', { class: 'sheet-wrap' }, back, box);
  let closed = false;
  const close = () => { if (closed) return; closed = true; box.classList.remove('in'); back.classList.remove('in'); setTimeout(() => wrap.remove(), 200); if (onClose) onClose(); };
  back.addEventListener('click', close);
  body.append(content(close)); overlay.append(wrap);
  requestAnimationFrame(() => { box.classList.add('in'); back.classList.add('in'); });
  wrap.close = close; return wrap;
}
/** A list of actions in a sheet (the "more" menu). items: [{label, icon, run, danger}] */
export function actionSheet(title, items) {
  return sheet({ label: title, content: (close) => h('div', { class: 'sheet-col' }, h('h2', { class: 'sheet-title' }, title),
    ...items.filter(Boolean).map((it) => h('button', { type: 'button', class: `menu-item${it.danger ? ' danger' : ''}`, 'data-testid': it.testid, onclick: () => { close(); setTimeout(it.run, 120); } }, it.icon ? icon(it.icon, 22) : null, h('span', null, it.label))),
    textButton('Cancel', close)) });
}
export function confirmDialog(title, text, okLabel, onOk, danger = false) {
  const back = h('div', { class: 'dialog-backdrop' });
  const dlg = h('div', { class: 'dialog', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': title }, h('h2', { class: 'dialog-title' }, title), h('p', null, text),
    h('div', { class: 'dialog-actions' }, textButton('Cancel', () => wrap.remove()), textButton(okLabel, () => { wrap.remove(); onOk(); }, { danger, testid: 'confirm-ok' })));
  const wrap = h('div', { class: 'dialog-wrap' }, back, dlg); back.addEventListener('click', () => wrap.remove()); overlay.append(wrap);
  dlg.querySelector('button').focus();
}
/** Asks for one line of text. Resolves to the text or null. */
export function promptDialog(title, { label = '', value = '', ok = 'Save', placeholder = '', note = '' } = {}) {
  return new Promise((resolve) => {
    const input = h('input', { class: 'field', type: 'text', value, placeholder, 'aria-label': label || title, 'data-testid': 'prompt-input', maxlength: 120 });
    const done = (v) => { wrap.remove(); resolve(v); };
    const dlg = h('div', { class: 'dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, h('h2', { class: 'dialog-title' }, title), note ? h('p', { class: 'note' }, note) : null, input,
      h('div', { class: 'dialog-actions' }, textButton('Cancel', () => done(null)), textButton(ok, () => done(input.value.trim() || null), { testid: 'prompt-ok' })));
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(input.value.trim() || null); });
    const back = h('div', { class: 'dialog-backdrop' }); back.addEventListener('click', () => done(null));
    const wrap = h('div', { class: 'dialog-wrap' }, back, dlg); overlay.append(wrap); setTimeout(() => { input.focus(); input.select(); }, 50);
  });
}
/** Segmented choice: options [[value,label]] */
export function segmented(options, value, onChange, { label = '' } = {}) {
  const el = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label });
  const draw = (v) => mount(el, options.map(([val, text]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(v === val), class: v === val ? 'on' : '', 'data-value': val, onclick: () => { draw(val); onChange(val); } }, text)));
  draw(value); return el;
}
export function toggleRow(label, detail, value, onChange, testid) {
  const cb = h('input', { type: 'checkbox', class: 'switch', role: 'switch', 'aria-label': label, checked: !!value, 'data-testid': testid, onchange: () => onChange(cb.checked) });
  return h('label', { class: 'toggle-row' }, h('span', { class: 'grow' }, h('span', { class: 'tr-label' }, label), detail ? h('small', null, detail) : null), cb);
}
export function emptyState(title, text, ...actions) { return h('div', { class: 'empty' }, h('div', { class: 'empty-art', 'aria-hidden': 'true' }, icon('deck', 44)), h('h2', null, title), h('p', null, text), ...actions); }
export const fmtTime = (ms) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** Closes the top sheet or dialog (the Android back button and Escape use this). Returns true when something was closed. */
export function closeTopOverlay() {
  const top = overlay && overlay.lastElementChild; if (!top) return false;
  if (typeof top.close === 'function') { top.close(); return true; }
  top.remove(); return true;
}
