// New project / add material: title, folder, any mix of sources (photos, PDFs, web pages, pasted text) and questions copied from other projects.
// Nothing reaches a study bank until the person accepts it in the workup; sources live in memory only.
import { h, mount, plural } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { topBar, iconBtn, sheet, bigButton, textButton, promptDialog, say, confirmDialog } from '../ui/widgets.js';
import * as T from '../engine/tree.js';
import { copyQuestion, clean } from '../engine/model.js';
import * as Src from '../data/sources.js';
import { pickFile } from '../data/native.js';
import { pickFolder } from './actions.js';

/** The import session (held on ctx while a person builds a project). */
export function startSession(ctx, target) { if (ctx.imp) Src.purge(ctx.imp.sources); ctx.imp = { target, sources: [], copied: [], title: '', parentId: target.parentId ?? null }; return ctx.imp; }

export function importhubScreen(params, ctx, nav) {
  if (!ctx.imp || params.fresh) startSession(ctx, params.target || { mode: 'new', parentId: params.parentId ?? null });
  const imp = ctx.imp; const isNew = imp.target.mode === 'new';
  const proj = isNew ? null : ctx.store.project(imp.target.projectId);
  const list = h('div'); const busy = h('div', { class: 'busy', style: 'display:none' }); let cancelled = false;
  const titleIn = h('input', { class: 'field', value: imp.title, placeholder: 'e.g. Biology chapter 4', 'aria-label': 'Project title', 'data-testid': 'np-title', maxlength: 120, oninput: () => { imp.title = titleIn.value; update(); } });
  const whereBtn = h('button', { type: 'button', class: 'btn outline', 'data-testid': 'np-where', onclick: async () => { const to = await pickFolder(ctx, { title: 'Where should it go?', current: imp.parentId }); if (to !== undefined) { imp.parentId = to; drawWhere(); } } });
  const drawWhere = () => mount(whereBtn, icon('folder', 22), h('span', null, T.pathLabel(ctx.store.tree, imp.parentId)));
  const primary = bigButton('', () => go(), { testid: 'np-go' });

  const showBusy = (msg, cancellable = true) => { cancelled = false; mount(busy, h('div', { class: 'busy-card', 'aria-live': 'polite' }, h('h2', { class: 'sheet-title' }, 'Working on it'), h('div', { class: 'bar-ind' }, h('i')), h('p', { 'data-testid': 'busy-msg', class: 'note' }, msg), cancellable ? bigButton('Cancel', () => { cancelled = true; hideBusy(); }, { primary: false }) : null)); busy.style.display = ''; };
  const hideBusy = () => { busy.style.display = 'none'; };
  const status = (m) => { const p = busy.querySelector('[data-testid=busy-msg]'); if (p) p.textContent = m; };
  async function run(fn) {
    showBusy('Starting…');
    try { const s = await fn({ onStatus: status, isCancelled: () => cancelled }); if (cancelled) { Src.purge(s ? [s] : []); return; } if (s) { imp.sources.push(s); say(`Added ${s.title}.`, { ms: 1800 }); } }
    catch (e) { if (!cancelled) say(e.userMessage || 'That could not be added. Nothing was changed.', { ms: 6500 }); }
    finally { hideBusy(); draw(); }
  }
  const addPhotos = async () => { const files = await pickFile({ accept: 'image/*', multiple: true }); if (files && files.length) run((o) => Src.fromPhotos(files, o)); };
  const addCamera = async () => {
    if (!ctx.prefs.cameraExplained) { const go = await new Promise((res) => confirmDialog('Use the camera?', 'Touch Quiz uses the camera only to photograph a page you want to study. The photo is read on this phone and deleted from the app when you finish. Your phone will ask for permission.', 'Continue', () => res(true))); if (!go) return; ctx.prefs.cameraExplained = true; }
    const f = await pickFile({ accept: 'image/*', capture: 'environment' }); if (f) run((o) => Src.fromPhotos([f], o));
  };
  const addPdf = async () => { const f = await pickFile({ accept: 'application/pdf,.pdf' }); if (f) run((o) => Src.fromPdf(f, o)); };
  const addWeb = async () => { const u = await promptDialog('Import a web page', { label: 'Web address', ok: 'Fetch', placeholder: 'example.com/practice-test', note: 'The app will download this one page from the internet. Nothing from your projects is sent.' }); if (u) run(() => Src.fromWeb(u)); };
  const addText = () => sheet({ label: 'Paste or type text', tall: true, content: (close) => {
    const t = h('textarea', { class: 'field', 'data-testid': 'paste-field', 'aria-label': 'Text to import', placeholder: '1. What is the capital of France?\nAnswer: Paris', style: 'min-height:260px' });
    return h('div', { class: 'sheet-col' }, h('h2', { class: 'sheet-title' }, 'Paste or type text'), h('p', { class: 'note' }, 'Paste questions and answers, or type them. Handwriting is not read by the app, so type handwritten material here.'), t,
      h('div', { class: 'row' }, bigButton('Cancel', close, { primary: false }), bigButton('Add', () => { try { imp.sources.push(Src.fromText(t.value, 'Pasted text')); close(); draw(); } catch (e) { say(e.userMessage); } }, { testid: 'paste-add' })));
  } });
  const SOURCES = [['image', 'Photos or screenshots', 'Printed pages, textbook questions, answer keys', addPhotos, 'src-photo'], ['camera', 'Take a photo', 'Photograph a printed page', addCamera, 'src-camera'], ['doc', 'PDF', 'Question sets and answer keys', addPdf, 'src-pdf'], ['globe', 'Web page', 'Needs the internet for this one step', addWeb, 'src-web'], ['text', 'Paste or type text', 'Also for handwritten material you type in', addText, 'src-text'], ['copy', 'Copy from another project', 'Independent copies of questions you pick', () => nav.go('copypicker', { resume: true }), 'src-copy']];
  function draw() {
    mount(list,
      imp.sources.length || imp.copied.length ? h('div', { class: 'h2' }, 'In this import') : null,
      imp.sources.map((s, i) => h('div', { class: 'src', 'data-testid': 'src-row' }, icon({ photo: 'image', pdf: 'doc', web: 'globe', text: 'text' }[s.kind] || 'doc', 24), h('div', { class: 'grow' }, h('div', { class: 'item-t' }, s.title), h('div', { class: 'item-s' }, plural(s.pages.length, 'page'))),
        iconBtn(`Remove ${s.title}`, 'trash', () => { Src.purge([s]); imp.sources.splice(i, 1); draw(); }))),
      imp.copied.length ? h('div', { class: 'src', 'data-testid': 'copied-row' }, icon('copy', 24), h('div', { class: 'grow' }, h('div', { class: 'item-t' }, `${plural(imp.copied.length, 'question')} copied`), h('div', { class: 'item-s' }, 'Independent copies, progress starts fresh')), iconBtn('Remove copied questions', 'trash', () => { imp.copied = []; draw(); })) : null,
      h('div', { class: 'h2' }, imp.sources.length ? 'Add another source' : 'Add material'),
      SOURCES.map(([ic, t, d, fn, id]) => h('div', { class: 'item-row' }, h('button', { type: 'button', class: 'item-main', 'data-testid': id, onclick: fn }, h('span', { class: 'item-ic' }, icon(ic, 24)), h('div', null, h('div', { class: 'item-t' }, t), h('div', { class: 'item-s' }, d))))),
      h('p', { class: 'note' }, 'Pictures and files you add here are only read on this phone and are deleted from the app as soon as you accept or cancel. Keep your own originals.'));
    update();
  }
  function update() {
    const has = imp.sources.length > 0;
    primary.disabled = false;
    primary.querySelector('span').textContent = has ? 'Review and select questions' : imp.copied.length ? `Create project with ${plural(imp.copied.length, 'question')}` : isNew ? 'Create empty project' : 'Done';
  }
  async function go() {
    const title = clean(imp.title, 120);
    if (isNew && !title) { say('Give the project a title first.'); titleIn.focus(); return; }
    if (imp.sources.length) { nav.go('workup', {}); return; }
    if (isNew) { const p = await ctx.store.createProject(title, imp.parentId, imp.copied.map((q) => copyQuestion(q))); ctx.imp = null; nav.go('project', { id: p.id }, { replace: true }); return; }
    if (imp.copied.length) { proj.questions.push(...imp.copied.map((q) => copyQuestion(q))); ctx.store.touch(proj); say(`Added ${plural(imp.copied.length, 'question')}.`); }
    ctx.imp = null; nav.back();
  }
  const leave = () => { const dirty = imp.sources.length || imp.copied.length; const out = () => { Src.purge(imp.sources); ctx.imp = null; nav.back(); }; dirty ? confirmDialog('Discard this import?', 'The pictures and text you added will be dropped. Nothing has been saved.', 'Discard', out, true) : out(); };
  const body = h('div', { class: 'body' },
    isNew ? [h('label', { class: 'lbl' }, 'Project title'), titleIn, h('label', { class: 'lbl' }, 'Place it in'), whereBtn] : h('p', { class: 'note' }, `Adding to “${proj.title}”. Pick one or more sources; you review everything before it is added.`), list);
  drawWhere(); draw();
  nav.guards.push(guard); function guard() { return true; }
  const el = h('div', { style: 'position:absolute;inset:0;display:flex;flex-direction:column' }, topBar(isNew ? 'New project' : 'Add questions', { back: leave }), body, h('div', { class: 'footer-bar' }, primary), busy);
  if (params.start && !params.started) { params.started = true; setTimeout(() => ({ photo: addPhotos, pdf: addPdf, web: addWeb, text: addText }[params.start] || (() => {}))(), 250); }
  return { el };
}

/** Pick questions from any other project on the device. They become independent copies. */
export function copypickerScreen(params, ctx, nav) {
  const imp = ctx.imp; const { store } = ctx; let proj = null; let query = '';
  const picked = new Set(imp.copied.map((q) => q._src).filter(Boolean));
  const body = h('div', { class: 'body' }); const host = h('div', { style: 'position:absolute;inset:0;display:flex;flex-direction:column' });
  const exclude = imp.target.mode === 'existing' ? imp.target.projectId : null;
  function drawProjects() {
    const ps = store.all().filter((p) => p.id !== exclude && p.questions.length).sort((a, b) => a.title.localeCompare(b.title));
    mount(body, h('p', { class: 'note' }, 'Choose a project, then the questions to copy. Copies are independent: changing one never changes the other, and progress starts fresh.'),
      ps.length ? ps.map((p) => h('div', { class: 'item-row' }, h('button', { type: 'button', class: 'item-main', 'data-testid': 'copy-project', onclick: () => { proj = p; drawQuestions(); } }, h('span', { class: 'item-ic proj' }, icon('deck', 24)), h('div', null, h('div', { class: 'item-t' }, p.title), h('div', { class: 'item-s' }, `${plural(p.questions.length, 'question')} · ${T.pathLabel(store.tree, store.tree.projects[p.id].parentId)}`))))) : h('p', { class: 'note' }, 'There are no other projects with questions yet.'));
    mount(host, topBar('Copy from a project', { back: () => nav.back() }), body);
  }
  function drawQuestions() {
    const qs = proj.questions.filter((q) => !query.trim() || (q.text + ' ' + q.answer).toLowerCase().includes(query.trim().toLowerCase()));
    const done = () => { for (const q of proj.questions) { if (picked.has(q.id) && !imp.copied.some((c) => c._src === q.id)) { const c = copyQuestion(q); c._src = q.id; imp.copied.push(c); } } imp.copied = imp.copied.filter((c) => !c._src || picked.has(c._src) || !proj.questions.some((q) => q.id === c._src)); say(`${plural(imp.copied.length, 'question')} will be copied.`); nav.back(); };
    const rows = h('div'); const count = h('span');
    const draw = () => { mount(rows, qs.map((q) => { const on = picked.has(q.id); return h('div', { class: 'qrow' }, h('button', { type: 'button', class: `check${on ? ' on' : ''}`, role: 'checkbox', 'aria-checked': String(on), 'data-testid': 'copy-q', style: 'padding:6px 12px', onclick: () => { on ? picked.delete(q.id) : picked.add(q.id); draw(); } }, h('span', { class: 'box' }, icon('check', 18)), h('span', { class: 'qtext' }, q.text))); })); count.textContent = `${picked.size} selected`; };
    mount(body,
      h('div', { class: 'search' }, icon('search', 20), h('input', { class: 'field', type: 'search', placeholder: 'Search this project', 'aria-label': 'Search this project', oninput: (e) => { query = e.target.value; drawQuestions(); } })),
      h('div', { class: 'row' }, textButton('Select all', () => { qs.forEach((q) => picked.add(q.id)); draw(); }), textButton('Select none', () => { qs.forEach((q) => picked.delete(q.id)); draw(); })), h('p', { class: 'note' }, count), rows);
    mount(host, topBar(proj.title, { back: () => drawProjects(), sub: 'Pick questions to copy' }), body, h('div', { class: 'footer-bar' }, bigButton('Copy selected', done, { testid: 'copy-done' })));
    draw();
  }
  drawProjects();
  return { el: host };
}
