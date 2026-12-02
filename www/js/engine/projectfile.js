// The Touch Quiz project file (.touchquiz). The ONE format for both "Share project" and "Save a backup file".
// A UTF-8 JSON document holding only the title and the study bank: questions, answers, choices (with which are correct),
// explanations/notes. Pairings are the structure itself (every answer sits inside its question). Nothing else is written:
// no sender identity, folder location, scores, success rates, selection, settings or progress, and no ids.
import { newQuestion, clean, MAX_QUESTIONS, MAX_CHOICES } from './model.js';

export const FORMAT = 'touchquiz-project';
export const VERSION = 1;
export const EXT = 'touchquiz';
export const MIME = 'application/x-touchquiz';
export const MAX_BYTES = 25 * 1024 * 1024;

export class ProjectFileError extends Error { constructor(m) { super(m); this.name = 'ProjectFileError'; this.userMessage = m; } }

/** project -> the file's text. */
export function exportProject(project) {
  const doc = {
    format: FORMAT, version: VERSION, title: project.title,
    questions: project.questions.map((q) => {
      const o = { question: q.text };
      if (q.choices && q.choices.length) o.choices = q.choices.map((c) => ({ text: c.text, correct: !!c.correct }));
      else o.answer = q.answer || '';
      if (q.explanation) o.explanation = q.explanation;
      return o;
    }),
  };
  return JSON.stringify(doc, null, 1);
}

export function fileNameFor(title) {
  const base = String(title || 'project').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'project';
  return `${base}.${EXT}`;
}

/** The file's text (or bytes) -> { title, questions } with fresh ids, or throws ProjectFileError with a plain-language message. Touches nothing. */
export function parseProjectFile(input) {
  let text = input;
  if (input instanceof Uint8Array || input instanceof ArrayBuffer) {
    const b = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (b.length > MAX_BYTES) throw new ProjectFileError('This file is too large to be a Touch Quiz project.');
    text = new TextDecoder('utf-8').decode(b);
  }
  if (typeof text !== 'string' || !text.trim()) throw new ProjectFileError('This file is empty.');
  text = text.replace(/^﻿/, '');
  let doc; try { doc = JSON.parse(text); } catch { throw new ProjectFileError('This is not a Touch Quiz project file, or it is damaged.'); }
  if (!doc || doc.format !== FORMAT) throw new ProjectFileError('This is not a Touch Quiz project file.');
  if (typeof doc.version !== 'number' || doc.version > VERSION) throw new ProjectFileError('This project was made with a newer version of Touch Quiz. Update the app to open it.');
  if (!Array.isArray(doc.questions)) throw new ProjectFileError('This project file has no questions.');
  if (doc.questions.length > MAX_QUESTIONS) throw new ProjectFileError(`This project has more than ${MAX_QUESTIONS} questions.`);
  const questions = []; let skipped = 0;
  for (const raw of doc.questions) {
    if (!raw || typeof raw !== 'object') { skipped++; continue; }
    const choices = Array.isArray(raw.choices) ? raw.choices.filter((c) => c && typeof c === 'object').slice(0, MAX_CHOICES).map((c) => ({ text: clean(c.text, 1000), correct: c.correct === true })) : [];
    const q = newQuestion({ text: clean(raw.question), choices, answer: choices.length ? '' : clean(raw.answer), explanation: clean(raw.explanation) });
    if (!q.text) { skipped++; continue; }
    questions.push(q);
  }
  if (!questions.length) throw new ProjectFileError('This project file has no usable questions.');
  return { title: clean(doc.title, 120) || 'Shared project', questions, skipped };
}
