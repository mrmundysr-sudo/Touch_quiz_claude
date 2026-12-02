// The file tree: folders and projects, global search, and the + button.
import { h, mount, plural } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { topBar, iconBtn, actionSheet, emptyState, bigButton } from '../ui/widgets.js';
import * as T from '../engine/tree.js';
import { searchAll } from '../engine/search.js';
import { successRate, pct, attempts } from '../engine/model.js';
import { folderMenu, projectMenu, newFolder, openProjectFile } from './actions.js';

export function homeScreen(params, ctx, nav) {
  const { store } = ctx; let folderId = params.folderId ?? null; let query = '';
  if (folderId != null && !store.tree.folders[folderId]) folderId = null;
  const list = h('div', { 'data-testid': 'home-list' });
  const input = h('input', { class: 'field', type: 'search', placeholder: 'Search all projects and questions', 'aria-label': 'Search all projects and questions', 'data-testid': 'home-search', oninput: () => { query = input.value; draw(); } });
  const addMenu = () => actionSheet('Add', [
    { label: 'New project', icon: 'deck', testid: 'add-project', run: () => nav.go('newproject', { parentId: folderId }) },
    { label: 'New folder', icon: 'folder', testid: 'add-folder', run: async () => { const f = await newFolder(ctx, folderId); if (f) draw(); } },
    { label: 'Open a project file…', icon: 'file', run: () => openProjectFile(ctx) },
  ]);
  const plus = iconBtn('New project or folder', 'plus', addMenu, 'bar-add'); plus.dataset.testid = 'add';
  const fab = h('button', { type: 'button', class: 'fab', 'aria-label': 'New project or folder', 'data-testid': 'fab', onclick: addMenu }, icon('plus', 30));
  const gear = iconBtn('Settings', 'gear', () => nav.go('settings'));
  const title = folderId == null ? 'Touch Quiz' : store.tree.folders[folderId].name;
  const bar = topBar(title, { back: folderId == null ? null : () => nav.back(), right: [plus, gear] });
  const body = h('div', { class: 'body' }, h('div', { class: 'search' }, icon('search', 20), input), list);

  function projectRow(p) {
    const full = store.project(p.id); const done = full ? full.questions.filter((q) => attempts(q) > 0) : [];
    const rate = full && done.length ? done.reduce((a, q) => a + (successRate(q) || 0), 0) / done.length : null;
    return h('div', { class: 'item-row', 'data-testid': 'project-row' },
      h('button', { type: 'button', class: 'item-main', onclick: () => nav.go('project', { id: p.id }) }, h('span', { class: 'item-ic proj' }, icon('deck', 24)), h('div', null, h('div', { class: 'item-t' }, p.title), h('div', { class: 'item-s' }, `${plural(p.count, 'question')}${rate != null ? ` · ${pct(rate)} correct` : ''}`))),
      iconBtn(`More for ${p.title}`, 'more', () => projectMenu(ctx, p, { after: draw })));
  }
  function folderRow(f) {
    const n = T.projectsUnder(store.tree, f.id);
    return h('div', { class: 'item-row', 'data-testid': 'folder-row' },
      h('button', { type: 'button', class: 'item-main', onclick: () => nav.go('home', { folderId: f.id }) }, h('span', { class: 'item-ic' }, icon('folder', 24)), h('div', null, h('div', { class: 'item-t' }, f.name), h('div', { class: 'item-s' }, n ? plural(n, 'project') : 'Empty'))),
      iconBtn(`More for ${f.name}`, 'more', () => folderMenu(ctx, f, draw)));
  }
  function crumbs() {
    if (folderId == null) return null;
    const path = T.pathOf(store.tree, folderId);
    return h('nav', { class: 'crumbs', 'aria-label': 'Folder path' }, h('button', { type: 'button', onclick: () => nav.go('home', {}, { root: true }) }, 'All projects'), ...path.flatMap((f, i) => [h('span', null, '›'), i === path.length - 1 ? h('b', null, f.name) : h('button', { type: 'button', onclick: () => nav.go('home', { folderId: f.id }, { replace: false }) }, f.name)]));
  }
  function draw() {
    if (query.trim()) {
      const r = searchAll(store.all(), store.tree, query);
      const byProject = new Map(); for (const m of r.questions) { if (!byProject.has(m.projectId)) byProject.set(m.projectId, { title: m.projectTitle, qs: [] }); byProject.get(m.projectId).qs.push(m.question); }
      mount(list,
        r.projects.length ? [h('div', { class: 'h2' }, 'Projects'), ...r.projects.map((p) => projectRow(store.tree.projects[p.id]))] : null,
        [...byProject].map(([pid, g]) => h('div', null, h('div', { class: 'h2' }, `${g.title} · ${plural(g.qs.length, 'match', 'matches')}`),
          ...g.qs.slice(0, 8).map((q) => h('div', { class: 'qrow' }, h('button', { type: 'button', class: 'qmain', 'data-testid': 'global-hit', onclick: () => nav.go('project', { id: pid, query }) }, h('div', { class: 'qtext' }, q.text)))))),
        !r.projects.length && !byProject.size ? h('p', { class: 'note', 'data-testid': 'no-results' }, `Nothing matches “${query.trim()}”.`) : null);
      return;
    }
    const { folders, projects } = T.childrenOf(store.tree, folderId);
    if (!folders.length && !projects.length) {
      mount(list, crumbs(), emptyState(folderId == null ? 'Make your first study project' : 'This folder is empty', folderId == null ? 'Turn your own notes, textbook pages, PDFs or web pages into flashcards and quizzes. Everything stays on this phone.' : 'Add a project or a subfolder here.',
        bigButton('New project', () => nav.go('newproject', { parentId: folderId }), { testid: 'empty-new', full: false }), bigButton('Open a project file', () => openProjectFile(ctx), { primary: false, full: false })));
      return;
    }
    mount(list, crumbs(), folders.map(folderRow), projects.map(projectRow));
  }
  draw();
  const unsub = store.subscribe(() => { if (!query.trim()) draw(); });
  const el = h('div', { class: 'home', style: 'display:contents' }, bar, body, fab);
  el.style.position = 'relative';
  const wrap = h('div', { style: 'position:absolute;inset:0;display:flex;flex-direction:column' }, bar, body, fab);
  return { el: wrap, destroy() { unsub(); } };
}
