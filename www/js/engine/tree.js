// The file tree: user-made folders (unlimited nesting) and projects placed anywhere in it. Pure data operations on
//   tree = { folders: { id: { id, name, parentId } }, projects: { id: { id, title, parentId, updatedAt, count } } }
// parentId null is the top level. Every operation returns nothing and mutates the tree; callers save it.
import { newId } from './ids.js';

export const ROOT = null;
export const emptyTree = () => ({ folders: {}, projects: {} });
export const cleanName = (s, max = 80) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export function createFolder(tree, name, parentId = ROOT) {
  const n = cleanName(name); if (!n) throw new Error('Give the folder a name.');
  if (parentId != null && !tree.folders[parentId]) throw new Error('That folder no longer exists.');
  const f = { id: newId(), name: n, parentId }; tree.folders[f.id] = f; return f;
}
export function renameFolder(tree, id, name) {
  const n = cleanName(name); if (!n) throw new Error('Give the folder a name.');
  if (!tree.folders[id]) throw new Error('That folder no longer exists.');
  tree.folders[id].name = n;
}
/** All folder ids under `id` (not including it). */
export function descendantFolders(tree, id) {
  const out = []; const stack = [id];
  while (stack.length) { const cur = stack.pop(); for (const f of Object.values(tree.folders)) if (f.parentId === cur) { out.push(f.id); stack.push(f.id); } }
  return out;
}
export function canMoveFolder(tree, id, parentId) {
  if (id === parentId) return false;
  if (parentId != null && !tree.folders[parentId]) return false;
  if (parentId != null && descendantFolders(tree, id).includes(parentId)) return false;   // never into itself
  return true;
}
export function moveFolder(tree, id, parentId) {
  if (!canMoveFolder(tree, id, parentId)) throw new Error("A folder can't be moved into itself.");
  tree.folders[id].parentId = parentId;
}
/** Deletes the folder, everything nested in it and every project inside. Returns the ids of the deleted projects (the caller removes their data). */
export function deleteFolder(tree, id) {
  const ids = new Set([id, ...descendantFolders(tree, id)]);
  const removed = [];
  for (const p of Object.values(tree.projects)) if (p.parentId != null && ids.has(p.parentId)) { removed.push(p.id); delete tree.projects[p.id]; }
  for (const f of ids) delete tree.folders[f];
  return removed;
}
export function putProject(tree, p, parentId) {
  const prev = tree.projects[p.id];
  tree.projects[p.id] = { id: p.id, title: p.title, parentId: parentId !== undefined ? parentId : prev ? prev.parentId : ROOT, updatedAt: p.updatedAt || Date.now(), count: p.questions.length };
}
export function moveProject(tree, id, parentId) {
  if (!tree.projects[id]) throw new Error('That project no longer exists.');
  if (parentId != null && !tree.folders[parentId]) throw new Error('That folder no longer exists.');
  tree.projects[id].parentId = parentId;
}
export const removeProject = (tree, id) => { delete tree.projects[id]; };

const byName = (a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true });
/** The folders and projects directly inside `parentId`, each sorted by name. */
export function childrenOf(tree, parentId) {
  return {
    folders: Object.values(tree.folders).filter((f) => f.parentId === parentId).sort((a, b) => byName(a.name, b.name)),
    projects: Object.values(tree.projects).filter((p) => p.parentId === parentId).sort((a, b) => byName(a.title, b.title)),
  };
}
/** Breadcrumb from the top level down to (and including) folder `id`. */
export function pathOf(tree, id) {
  const out = []; let cur = id; const seen = new Set();
  while (cur != null && tree.folders[cur] && !seen.has(cur)) { seen.add(cur); out.unshift(tree.folders[cur]); cur = tree.folders[cur].parentId; }
  return out;
}
export const pathLabel = (tree, parentId) => ['All projects', ...pathOf(tree, parentId).map((f) => f.name)].join(' › ');
/** Count of projects inside a folder, nested ones included. */
export function projectsUnder(tree, id) {
  const ids = new Set([id, ...descendantFolders(tree, id)]);
  return Object.values(tree.projects).filter((p) => p.parentId != null && ids.has(p.parentId)).length;
}
/** Every folder as a flat list with its depth, for a "move to…" picker. `exclude` hides a folder and everything inside it. */
export function folderList(tree, { exclude = null } = {}) {
  const out = [];
  const walk = (parentId, depth) => {
    for (const f of childrenOf(tree, parentId).folders) {
      if (f.id === exclude) continue;
      out.push({ id: f.id, name: f.name, depth }); walk(f.id, depth + 1);
    }
  };
  walk(ROOT, 0); return out;
}
/** Repairs a loaded tree: a folder or project whose parent is gone moves to the top level (so nothing is ever lost). */
export function repair(tree) {
  const t = tree && typeof tree === 'object' ? tree : emptyTree();
  t.folders = t.folders || {}; t.projects = t.projects || {};
  for (const f of Object.values(t.folders)) if (f.parentId != null && !t.folders[f.parentId]) f.parentId = ROOT;
  for (const f of Object.values(t.folders)) { const seen = new Set([f.id]); let c = f.parentId; while (c != null) { if (seen.has(c)) { f.parentId = ROOT; break; } seen.add(c); c = t.folders[c] ? t.folders[c].parentId : null; } }
  for (const p of Object.values(t.projects)) if (p.parentId != null && !t.folders[p.parentId]) p.parentId = ROOT;
  return t;
}
