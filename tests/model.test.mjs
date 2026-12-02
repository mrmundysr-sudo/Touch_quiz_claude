import test from 'node:test';
import assert from 'node:assert/strict';
import { newQuestion, formatOf, answerText, problemsOf, successRate, copyQuestion, duplicateProject, newProject, normalize } from '../www/js/engine/model.js';
import * as T from '../www/js/engine/tree.js';
import { exportProject, parseProjectFile, ProjectFileError, fileNameFor } from '../www/js/engine/projectfile.js';
import { searchProject, searchAll } from '../www/js/engine/search.js';

const mc = (text, correct = [1]) => newQuestion({ text, choices: ['a', 'b', 'c', 'd'].map((t, i) => ({ text: t, correct: correct.includes(i) })) });

test('formats: open, multiple choice, multiple correct', () => {
  assert.equal(formatOf(newQuestion({ text: 'Q', answer: 'x' })), 'open');
  assert.equal(formatOf(mc('Q', [1])), 'mc');
  assert.equal(formatOf(mc('Q', [0, 2])), 'multi');
  assert.equal(answerText(mc('Q', [0, 2])), 'a; c');
});

test('problems: empty question, no answer, no correct choice, one choice', () => {
  assert.ok(problemsOf(newQuestion({ text: '', answer: 'x' })).length);
  assert.ok(problemsOf(newQuestion({ text: 'Q' })).some((p) => /no answer/i.test(p)));
  assert.ok(problemsOf(newQuestion({ text: 'Q', choices: [{ text: 'a' }, { text: 'b' }] })).some((p) => /correct/i.test(p)));
  assert.ok(problemsOf(newQuestion({ text: 'Q', choices: [{ text: 'a', correct: true }] })).some((p) => /two/i.test(p)));
  assert.deepEqual(problemsOf(mc('Q')), []);
});

test('copies are independent and progress is reset', () => {
  const q = mc('Q'); q.stats.right = 5; q.stats.wrong = 2; q.needsReview = true;
  const c = copyQuestion(q);
  assert.notEqual(c.id, q.id); assert.notEqual(c.choices[0].id, q.choices[0].id);
  assert.equal(c.stats.right, 0); assert.equal(c.needsReview, false);
  c.text = 'changed'; c.choices[0].text = 'zzz';
  assert.equal(q.text, 'Q'); assert.equal(q.choices[0].text, 'a');
  assert.equal(successRate(q), 5 / 7);
});

test('duplicate project is independent', () => {
  const p = newProject('Bio'); p.questions.push(mc('Q1'), mc('Q2')); p.questions[0].stats.right = 3;
  const d = duplicateProject(p);
  assert.equal(d.title, 'Bio copy'); assert.equal(d.questions.length, 2);
  d.questions[0].text = 'edited'; assert.equal(p.questions[0].text, 'Q1');
  assert.equal(d.questions[0].stats.right, 0);
});

// ------------------------------------------------------------------ tree
test('folders nest without limit, move, rename, and refuse cycles', () => {
  const t = T.emptyTree();
  let parent = T.ROOT; const ids = [];
  for (let i = 0; i < 25; i++) { const f = T.createFolder(t, `F${i}`, parent); ids.push(f.id); parent = f.id; }
  assert.equal(T.pathOf(t, ids[24]).length, 25);
  assert.equal(T.canMoveFolder(t, ids[0], ids[24]), false);
  assert.throws(() => T.moveFolder(t, ids[3], ids[10]));
  T.moveFolder(t, ids[10], T.ROOT); assert.equal(T.pathOf(t, ids[24]).length, 15);
  T.renameFolder(t, ids[0], 'Top'); assert.equal(t.folders[ids[0]].name, 'Top');
  assert.throws(() => T.createFolder(t, '   '));
});
test('projects move anywhere; deleting a folder removes what is inside', () => {
  const t = T.emptyTree();
  const a = T.createFolder(t, 'A'), b = T.createFolder(t, 'B', a.id);
  const p1 = newProject('One'), p2 = newProject('Two'), p3 = newProject('Three');
  T.putProject(t, p1, b.id); T.putProject(t, p2, a.id); T.putProject(t, p3, T.ROOT);
  T.moveProject(t, p3.id, b.id); assert.equal(t.projects[p3.id].parentId, b.id);
  assert.equal(T.projectsUnder(t, a.id), 3);
  const removed = T.deleteFolder(t, a.id);
  assert.deepEqual(removed.sort(), [p1.id, p2.id, p3.id].sort());
  assert.equal(Object.keys(t.folders).length, 0); assert.equal(Object.keys(t.projects).length, 0);
});
test('repair re-homes orphans and breaks cycles', () => {
  const t = { folders: { a: { id: 'a', name: 'A', parentId: 'b' }, b: { id: 'b', name: 'B', parentId: 'a' }, c: { id: 'c', name: 'C', parentId: 'gone' } }, projects: { p: { id: 'p', title: 'P', parentId: 'gone' } } };
  T.repair(t);
  assert.equal(t.folders.c.parentId, null); assert.equal(t.projects.p.parentId, null);
  assert.ok(t.folders.a.parentId === null || t.folders.b.parentId === null);
});
test('children are sorted naturally and the move picker hides a folder and its subtree', () => {
  const t = T.emptyTree(); const f2 = T.createFolder(t, 'Unit 2'), f10 = T.createFolder(t, 'Unit 10'), f1 = T.createFolder(t, 'Unit 1'); T.createFolder(t, 'Sub', f2.id);
  assert.deepEqual(T.childrenOf(t, null).folders.map((f) => f.name), ['Unit 1', 'Unit 2', 'Unit 10']);
  assert.equal(T.folderList(t).length, 4);
  assert.equal(T.folderList(t, { exclude: f2.id }).length, 2);
});

// ------------------------------------------------------------------ project file
test('project file round trip keeps content and drops everything else', () => {
  const p = newProject('Chem'); const q = mc('Which?', [0, 2]); q.explanation = 'because'; q.stats.right = 9; q.included = false;
  p.questions.push(q, newQuestion({ text: 'Open?', answer: 'yes' }));
  const text = exportProject(p);
  const doc = JSON.parse(text);
  assert.deepEqual(Object.keys(doc).sort(), ['format', 'questions', 'title', 'version']);
  assert.ok(!/stats|included|right|wrong|id"/.test(text));
  const back = parseProjectFile(text);
  assert.equal(back.title, 'Chem'); assert.equal(back.questions.length, 2);
  assert.equal(formatOf(back.questions[0]), 'multi'); assert.equal(back.questions[0].explanation, 'because');
  assert.equal(back.questions[0].stats.right, 0); assert.notEqual(back.questions[0].id, q.id);
  assert.equal(back.questions[1].answer, 'yes');
});
test('project file rejects junk with plain messages', () => {
  for (const bad of ['', 'not json', '{"format":"other"}', JSON.stringify({ format: 'touchquiz-project', version: 99, questions: [] }), JSON.stringify({ format: 'touchquiz-project', version: 1, questions: [] }), JSON.stringify({ format: 'touchquiz-project', version: 1, questions: [{ question: '' }] })])
    assert.throws(() => parseProjectFile(bad), (e) => e instanceof ProjectFileError && e.userMessage.length > 5);
  const ok = parseProjectFile(new TextEncoder().encode(JSON.stringify({ format: 'touchquiz-project', version: 1, title: 'T', questions: [{ question: 'a', answer: 'b' }, 7, { question: '' }] })));
  assert.equal(ok.questions.length, 1); assert.equal(ok.skipped, 2);
  assert.equal(fileNameFor('Bio 101: Cells!'), 'Bio-101-Cells.touchquiz');
});

// ------------------------------------------------------------------ search
test('search: all terms, accents and case ignored; project search stays inside the project', () => {
  const a = newProject('Biology'); a.questions.push(newQuestion({ text: 'What does the mitochondria do?', answer: 'Makes ATP' }), mc('Capital of France?'));
  const b = newProject('Géographie'); b.questions.push(newQuestion({ text: 'Capital of Spain?', answer: 'Madrid' }));
  assert.equal(searchProject(a, 'MITOCHONDRIA atp').length, 1);
  assert.equal(searchProject(a, 'madrid').length, 0);
  const t = T.emptyTree(); T.putProject(t, a); T.putProject(t, b);
  const r = searchAll([a, b], t, 'capital');
  assert.equal(r.questions.length, 2);
  assert.equal(searchAll([a, b], t, 'geographie').projects.length, 1);
  assert.equal(normalize('Café'), 'cafe');
});
