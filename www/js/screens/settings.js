// Settings, privacy and help.
import { h, mount } from '../ui/dom.js';
import { topBar, bigButton, toggleRow, confirmDialog, say, textButton } from '../ui/widgets.js';
import { THEMES, TEXT_SIZES } from '../data/prefs.js';
import { openProjectFile } from './actions.js';

const SW = { SYSTEM: ['#F4F1EA', '#121714', '#1F4D3A'], LIGHT: ['#F4F1EA', '#FFFFFF', '#1F4D3A'], DARK: ['#121714', '#1C2420', '#8FD1AE'], GARDEN: ['#E8F1E2', '#F6FAF2', '#2E6B3F'], HARVEST: ['#FBE9CF', '#FFF6E8', '#9A3412'], BERRY: ['#241421', '#33202F', '#E6A8D7'] };
const BG = { SYSTEM: '#F4F1EA', LIGHT: '#F4F1EA', DARK: '#121714', GARDEN: '#E8F1E2', HARVEST: '#FBE9CF', BERRY: '#241421' }, FG = { SYSTEM: '#1F2420', LIGHT: '#1F2420', DARK: '#ECE7DA', GARDEN: '#14231A', HARVEST: '#2E1A0B', BERRY: '#F7E8F2' };

export function settingsScreen(params, ctx, nav) {
  const { prefs, store } = ctx; const body = h('div', { class: 'body' });
  const draw = () => mount(body,
    h('div', { class: 'h2' }, 'Appearance'),
    h('div', { class: 'swatches', role: 'radiogroup', 'aria-label': 'Theme' }, THEMES.map(([id, label]) => h('button', { type: 'button', class: `swatch${prefs.theme === id ? ' sel' : ''}`, role: 'radio', 'aria-checked': String(prefs.theme === id), 'data-testid': `theme-${id}`, style: { background: BG[id], color: FG[id] }, onclick: () => { prefs.theme = id; draw(); } }, h('span', { class: 'dots' }, SW[id].map((c) => h('i', { style: { background: c } }))), label))),
    h('label', { class: 'lbl' }, 'Text size'), h('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Text size' }, Object.entries(TEXT_SIZES).map(([k, v]) => h('button', { type: 'button', role: 'radio', 'aria-checked': String(prefs.textSize === k), class: prefs.textSize === k ? 'on' : '', 'data-testid': `size-${k}`, onclick: () => { prefs.textSize = k; draw(); } }, v.label))),
    toggleRow('Reduce motion', 'Turns off screen transitions', prefs.reduceMotion, (v) => { prefs.reduceMotion = v; }, 'set-motion'),
    toggleRow('Haptics', 'A small tap for correct and incorrect answers', prefs.haptics, (v) => { prefs.haptics = v; }, 'set-haptics'),
    h('div', { class: 'h2' }, 'Files'), bigButton('Open a project file…', () => openProjectFile(ctx), { primary: false }),
    h('p', { class: 'note' }, 'A project file (.touchquiz) holds one project’s title and study bank. Use it to share a project or keep a backup. Progress, scores and settings are never included.'),
    h('div', { class: 'h2' }, 'Privacy'),
    h('div', { class: 'card' }, h('p', { class: 'note', style: 'margin:0' }, 'Your projects, study material, progress and settings stay on this device. Text in pictures and PDFs is read on the device. There are no accounts, no sync and no tracking. The internet is used only when you import a web page or share a project through the phone’s share menu. The camera and photo permissions are asked by your phone only when you pick or take a picture, and imported pictures and files are deleted from the app when you accept or cancel.')),
    h('div', { class: 'h2' }, 'Help'),
    h('div', { class: 'card' }, h('p', { class: 'note', style: 'margin:0' }, '1. Tap + to make a project. 2. Add material: photos, PDFs, web pages, pasted text, or copy questions from another project. 3. In the workup, drag right to select and left to deselect; use the box tool for groups; check the Text view; lock pairings; Add. 4. Study with Flashcards or Quiz Me. 5. Choose questions to study only some.')),
    h('div', { class: 'h2' }, 'About'), h('p', { class: 'note' }, `Touch Quiz ${ctx.version || '1.0.0'}. Mundy Morning Studios.`),
    h('div', { class: 'h2' }, 'Danger zone'), bigButton('Erase all data on this device…', () => confirmDialog('Erase everything?', 'All projects, folders and progress will be deleted from this device. Backup files you saved elsewhere are not affected. This cannot be undone.', 'Erase', async () => { await store.eraseAll(); say('All data erased.'); nav.go('home', {}, { root: true }); }, true), { primary: false, danger: true, testid: 'erase-all' }));
  draw();
  return { el: h('div', { style: 'position:absolute;inset:0;display:flex;flex-direction:column' }, topBar('Settings', { back: () => nav.back() }), body) };
}
