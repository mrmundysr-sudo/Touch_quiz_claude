// Search. Outside a project: global (project titles and every question in every project). Inside a project: that project only.
// All words must appear (any order), case and accents ignored.
import { normalize } from './model.js';

const terms = (q) => normalize(q).split(' ').filter(Boolean);
const hay = (q) => normalize([q.text, q.answer, q.explanation, ...(q.choices || []).map((c) => c.text)].join(' \n '));

export function matchQuestion(q, query) {
  const t = terms(query); if (!t.length) return false;
  const h = hay(q); return t.every((w) => h.includes(w));
}

/** Questions of one project that match, in bank order. */
export function searchProject(project, query) {
  if (!terms(query).length) return project.questions.slice();
  return project.questions.filter((q) => matchQuestion(q, query));
}

/** @param projects Iterable of full projects. @returns { projects: [{id,title,parentId}], questions: [{ projectId, projectTitle, question }] } */
export function searchAll(projects, tree, query) {
  const t = terms(query); const out = { projects: [], questions: [] };
  if (!t.length) return out;
  for (const p of projects) {
    const title = normalize(p.title);
    if (t.every((w) => title.includes(w))) out.projects.push({ id: p.id, title: p.title, parentId: tree && tree.projects[p.id] ? tree.projects[p.id].parentId : null });
    for (const q of p.questions) if (matchQuestion(q, query)) out.questions.push({ projectId: p.id, projectTitle: p.title, question: q });
  }
  return out;
}
