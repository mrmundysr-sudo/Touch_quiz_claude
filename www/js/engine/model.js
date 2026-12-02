// The study-bank model. A project is { id, title, questions: [Question], history: [] }. Pure functions, no DOM, no storage.
//
// Question: {
//   id, text,
//   choices: [{ id, text, correct }]   // empty for an open-ended question
//   answer,                            // the saved answer text of an open-ended question ('' for multiple choice)
//   explanation,                       // Explanation / Notes (one field, one colour)
//   included,                          // study selection (the LED)
//   stats: { right, wrong, got, review, last },
//   needsReview                        // flagged by "Review again" until a "Got it"
// }
import { newId } from './ids.js';

export const MAX_TEXT = 4000;
export const MAX_CHOICES = 12;
export const MAX_QUESTIONS = 5000;

/** The four import categories, in the order the picker loops through them. Colours live in the theme (css --cat-*). */
export const CATS = [
  { id: 'question', label: 'Question', short: 'Q' },
  { id: 'answer', label: 'Answer', short: 'A' },
  { id: 'choice', label: 'Choice', short: 'C' },
  { id: 'notes', label: 'Explanation / Notes', short: 'N' },
];
export const catOf = (id) => CATS.find((c) => c.id === id) || CATS[0];

export const clean = (s, max = MAX_TEXT) => String(s ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, max);

export const newStats = () => ({ right: 0, wrong: 0, got: 0, review: 0, last: 0 });

export function newChoice(text = '', correct = false) { return { id: newId(), text: clean(text, 1000), correct: !!correct }; }

export function newQuestion({ text = '', choices = [], answer = '', explanation = '', included = true } = {}) {
  return {
    id: newId(), text: clean(text), choices: choices.map((c) => newChoice(c.text, c.correct)).slice(0, MAX_CHOICES),
    answer: clean(answer), explanation: clean(explanation), included, stats: newStats(), needsReview: false,
  };
}

/** 'open' | 'mc' (one correct choice) | 'multi' (more than one correct choice) */
export function formatOf(q) {
  if (!q.choices || q.choices.length === 0) return 'open';
  return q.choices.filter((c) => c.correct).length > 1 ? 'multi' : 'mc';
}
export const FORMAT_LABEL = { open: 'Open-ended', mc: 'Multiple choice', multi: 'Multiple correct' };

export const correctChoices = (q) => (q.choices || []).filter((c) => c.correct);
/** The answer(s) as one readable string: the saved answer, or every correct choice together. */
export function answerText(q) {
  if (formatOf(q) === 'open') return q.answer || '';
  return correctChoices(q).map((c) => c.text).join('; ');
}

/** Problems that make a question unusable for study. [] means fine. */
export function problemsOf(q) {
  const out = [];
  if (!clean(q.text)) out.push('The question is empty.');
  if (!q.choices || q.choices.length === 0) {
    if (!clean(q.answer)) out.push('There is no answer.');
  } else {
    if (q.choices.length < 2) out.push('A multiple-choice question needs at least two choices.');
    if (q.choices.some((c) => !clean(c.text))) out.push('A choice is empty.');
    if (!q.choices.some((c) => c.correct)) out.push('Mark at least one correct choice.');
    if (q.choices.every((c) => c.correct) && q.choices.length > 1) out.push('Every choice is marked correct.');
  }
  return out;
}

export const attempts = (q) => (q.stats.right || 0) + (q.stats.wrong || 0);
/** 0..1, or null when never answered. */
export const successRate = (q) => { const n = attempts(q); return n ? q.stats.right / n : null; };
export const pct = (r) => (r == null ? '–' : `${Math.round(r * 100)}%`);

export function newProject(title = 'Untitled project') { return { id: newId(), title: clean(title, 120) || 'Untitled project', questions: [], history: [], createdAt: Date.now(), updatedAt: Date.now() }; }

/** An independent copy of a question: new ids everywhere, progress reset. */
export function copyQuestion(q, { keepIncluded = false } = {}) {
  return {
    id: newId(), text: q.text, choices: (q.choices || []).map((c) => ({ id: newId(), text: c.text, correct: !!c.correct })),
    answer: q.answer || '', explanation: q.explanation || '', included: keepIncluded ? !!q.included : true, stats: newStats(), needsReview: false,
  };
}
/** A duplicate project (progress reset, independent of the original). */
export function duplicateProject(p, title) {
  const d = newProject(title || `${p.title} copy`);
  d.questions = p.questions.map((q) => copyQuestion(q));
  return d;
}

const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const normalize = norm;

/** Two questions that say the same thing (used to warn about duplicates on import). */
export const sameQuestion = (a, b) => norm(a.text) === norm(b.text);
