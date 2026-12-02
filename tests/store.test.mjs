import test from 'node:test';
import assert from 'node:assert/strict';
import { Store, MemoryBackend } from '../www/js/data/store.js';
import { newQuestion } from '../www/js/engine/model.js';

test('projects and the folder tree survive a restart; a lost index entry is re-attached, not dropped', async () => {
  const b = new MemoryBackend(); let s = await new Store(b).init();
  const f = await s.createFolder('Term', null); const sub = await s.createFolder('Week', f.id);
  const p = await s.createProject('Bio', sub.id, [newQuestion({ text: 'Q?', answer: 'A' })]);
  p.questions[0].stats.right = 4; s.touch(p); await s.flush();
  s = await new Store(b).init();
  assert.equal(s.project(p.id).questions[0].stats.right, 4); assert.equal(s.tree.projects[p.id].parentId, sub.id); assert.equal(s.tree.folders[sub.id].parentId, f.id);
  await b.put('tree', { folders: {}, projects: {} });                       // index lost
  s = await new Store(b).init(); assert.equal(s.all().length, 1); assert.equal(s.tree.projects[p.id].parentId, null);
});
test('deleting and erasing remove stored data', async () => {
  const b = new MemoryBackend(); const s = await new Store(b).init(); const p = await s.createProject('X', null, []); const f = await s.createFolder('F', null); const q = await s.createProject('Y', f.id, []);
  assert.equal(await s.deleteFolder(f.id), 1); assert.equal(await b.get(`p:${q.id}`), null); await s.deleteProject(p.id); assert.deepEqual(await b.keys(), ['tree']);
  await s.createProject('Z', null, []); await s.eraseAll(); assert.deepEqual(await b.keys(), []);
});
