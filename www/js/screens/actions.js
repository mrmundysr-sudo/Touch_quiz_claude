// Actions shared by several screens: folder picker, project/folder menus, share & backup, receiving a project file.
import { h, mount, plural } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { sheet, actionSheet, confirmDialog, promptDialog, say, undoable, bigButton, textButton } from '../ui/widgets.js';
import * as T from '../engine/tree.js';
import { duplicateProject, clean } from '../engine/model.js';
import { exportProject, parseProjectFile, fileNameFor, MIME, ProjectFileError } from '../engine/projectfile.js';
import { shareFile, pickFile } from '../data/native.js';

/** Choose a place in the folder tree. Resolves to a folder id, null (top level) or undefined (cancelled). */
export function pickFolder(ctx, { title = 'Choose a folder', exclude = null, current } = {}) {
  return new Promise((resolve) => {
    let picked; // undefined until chosen
    sheet({ label: title, tall: true, onClose: () => resolve(picked), content: (close) => {
      const list = h('div', { class: 'stack', 'data-testid': 'folder-list' });
      const choose = (id) => { picked = id; close(); };
      const draw = () => {
        const row = (id, name, depth) => h('button', { type: 'button', class: `menu-item${current === id ? ' on' : ''}`, style: { paddingLeft: `${8 + depth * 22}px` }, 'data-testid': 'folder-choice', onclick: () => choose(id) }, icon(id === null ? 'home' : 'folder', 22), h('span', null, name), current === id ? h('span', { class: 'badge' }, 'here') : null);
        mount(list, row(T.ROOT, 'All projects (top level)', 0), T.folderList(ctx.store.tree, { exclude }).map((f) => row(f.id, f.name, f.depth + 1)));
      };
      draw();
      return h('div', { class: 'sheet-col' }, h('h2', { class: 'sheet-title' }, title), list,
        bigButton('New folder here…', async () => { const n = await promptDialog('New folder', { label: 'Folder name', ok: 'Create' }); if (!n) return; try { const f = await ctx.store.createFolder(n, null); say(`“${f.name}” created at the top level.`); draw(); } catch (e) { say(e.message); } }, { primary: false, testid: 'folder-new' }),
        textButton('Cancel', close));
    } });
  });
}

export async function newFolder(ctx, parentId) {
  const n = await promptDialog('New folder', { label: 'Folder name', ok: 'Create', placeholder: 'e.g. Biology' }); if (!n) return null;
  try { return await ctx.store.createFolder(n, parentId); } catch (e) { say(e.message); return null; }
}

export function folderMenu(ctx, f, after) {
  actionSheet(f.name, [
    { label: 'Rename', icon: 'edit', run: async () => { const n = await promptDialog('Rename folder', { value: f.name }); if (n) { try { await ctx.store.renameFolder(f.id, n); after(); } catch (e) { say(e.message); } } } },
    { label: 'Move…', icon: 'swap', run: async () => { const to = await pickFolder(ctx, { title: `Move “${f.name}” to`, exclude: f.id, current: f.parentId }); if (to !== undefined) { try { await ctx.store.moveFolder(f.id, to); after(); say('Folder moved.'); } catch (e) { say(e.message); } } } },
    { label: 'Delete…', icon: 'trash', danger: true, run: () => { const n = T.projectsUnder(ctx.store.tree, f.id); confirmDialog(`Delete “${f.name}”?`, n ? `This deletes the folder, its subfolders and the ${plural(n, 'project')} inside. This cannot be undone.` : 'This deletes the folder and any empty subfolders.', 'Delete', async () => { await ctx.store.deleteFolder(f.id); after(); say('Folder deleted.'); }, true); } },
  ]);
}

export function projectMenu(ctx, p, { after, afterDelete } = {}) {
  const full = () => ctx.store.project(p.id);
  actionSheet(p.title, [
    { label: 'Rename', icon: 'edit', run: async () => { const n = await promptDialog('Rename project', { value: p.title }); if (n) { await ctx.store.renameProject(p.id, n); after && after(); } } },
    { label: 'Duplicate', icon: 'copy', run: async () => { const d = duplicateProject(full()); await ctx.store.addProject(d, ctx.store.tree.projects[p.id].parentId); after && after(); say(`Created “${d.title}” (progress starts fresh).`); } },
    { label: 'Move…', icon: 'swap', run: async () => { const to = await pickFolder(ctx, { title: `Move “${p.title}” to`, current: ctx.store.tree.projects[p.id].parentId }); if (to !== undefined) { await ctx.store.moveProject(p.id, to); after && after(); say('Project moved.'); } } },
    { label: 'Share project…', icon: 'share', run: () => shareProject(ctx, full()) },
    { label: 'Save backup file…', icon: 'file', run: () => shareProject(ctx, full(), { backup: true }) },
    { label: 'Delete…', icon: 'trash', danger: true, run: () => confirmDialog(`Delete “${p.title}”?`, 'The project, its questions and all its progress will be deleted from this device. This cannot be undone. (Save a backup file first if you may want it back.)', 'Delete', async () => { await ctx.store.deleteProject(p.id); (afterDelete || after || (() => {}))(); say('Project deleted.'); }, true) },
  ]);
}

/** Sharing and the backup file are the same thing: one .touchquiz file with the title and the study bank, through the system share sheet. */
export async function shareProject(ctx, project, { backup = false } = {}) {
  if (!project.questions.length) { say('Add some questions first. There is nothing to share yet.'); return; }
  try {
    const r = await shareFile(fileNameFor(project.title), exportProject(project), MIME, backup ? `Touch Quiz backup: ${project.title}` : `Touch Quiz: ${project.title}`);
    if (r === 'downloaded') say('The project file was saved to your downloads.'); else if (r === 'shared') say(backup ? 'Choose where to save the backup (for example “Save to Files”).' : 'Shared.', { ms: 2500 });
  } catch (e) { console.error(e); say('The project could not be shared. Nothing was changed.'); }
}

/** A project file arrived (opened from a message or email, or chosen by the person). Review it, choose where it goes, then accept. */
export function receiveProject(ctx, input) {
  let parsed;
  try { parsed = parseProjectFile(input); } catch (e) { say(e instanceof ProjectFileError ? e.userMessage : 'That file could not be opened.', { ms: 6000 }); return false; }
  let where = null;
  sheet({ label: 'Add shared project', tall: true, content: (close) => {
    const title = h('input', { class: 'field', value: parsed.title, 'aria-label': 'Project title', 'data-testid': 'receive-title', maxlength: 120 });
    const whereBtn = h('button', { type: 'button', class: 'btn outline', 'data-testid': 'receive-where', onclick: async () => { const to = await pickFolder(ctx, { title: 'Where should it go?', current: where }); if (to !== undefined) { where = to; draw(); } } });
    const draw = () => mount(whereBtn, icon('folder', 22), h('span', null, T.pathLabel(ctx.store.tree, where)));
    draw();
    const preview = parsed.questions.slice(0, 6).map((q) => h('div', { class: 'qrow' }, h('div', { class: 'qmain' }, h('div', { class: 'qtext' }, q.text))));
    return h('div', { class: 'sheet-col' }, h('h2', { class: 'sheet-title' }, 'Add this project?'),
      h('p', { class: 'note', 'data-testid': 'receive-summary' }, `${plural(parsed.questions.length, 'question')}${parsed.skipped ? `, ${parsed.skipped} unreadable skipped` : ''}. It will be saved on this device as a new project of your own. Nothing is added until you tap Add.`),
      h('label', { class: 'lbl' }, 'Title'), title, h('label', { class: 'lbl' }, 'Place it in'), whereBtn, h('div', { class: 'h2' }, 'Preview'), ...preview,
      parsed.questions.length > 6 ? h('p', { class: 'note' }, `…and ${parsed.questions.length - 6} more`) : null,
      h('div', { class: 'row' }, bigButton('Not now', close, { primary: false }), bigButton('Add', async () => {
        const p = await ctx.store.createProject(clean(title.value, 120) || parsed.title, where, parsed.questions); close(); say(`“${p.title}” added.`); ctx.nav.go('project', { id: p.id });
      }, { testid: 'receive-add' })));
  } });
  return true;
}
export async function openProjectFile(ctx) {
  const f = await pickFile({ accept: '.touchquiz,application/x-touchquiz,application/json,.json,*/*' }); if (!f) return;
  receiveProject(ctx, new Uint8Array(await f.arrayBuffer()));
}
