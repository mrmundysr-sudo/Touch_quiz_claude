// Study logic shared by flashcards and quizzes: recording progress, weighted ordering ("Review again" comes back more often),
// answer checking. Pure functions; the caller supplies the random source so tests are deterministic.
import { formatOf, correctChoices, normalize, attempts, successRate } from './model.js';

export const rngDefault = Math.random;

/** The only places progress is written, so the rules live in one spot. */
export function recordCorrectness(q, correct, now = Date.now()) {
  if (correct) q.stats.right = (q.stats.right || 0) + 1; else q.stats.wrong = (q.stats.wrong || 0) + 1;
  q.stats.last = now;
}
export function recordRating(q, rating, now = Date.now()) {
  if (rating === 'got') { q.stats.got = (q.stats.got || 0) + 1; q.needsReview = false; }
  else { q.stats.review = (q.stats.review || 0) + 1; q.needsReview = true; }
  q.stats.last = now;
}

/** How often a question should turn up: flagged "Review again" cards and weak ones weigh more (never less than 1). */
export function weightOf(q) {
  let w = 1;
  if (q.needsReview) w += 2;
  const r = successRate(q); if (r != null && attempts(q) >= 2) w += (1 - r) * 1.5;
  return w;
}
/** Weighted random order without replacement (Efraimidis-Spirakis): heavier questions tend to come earlier. */
export function weightedOrder(questions, rng = rngDefault) {
  return questions.map((q) => ({ q, k: Math.pow(Math.max(1e-9, rng()), 1 / weightOf(q)) })).sort((a, b) => b.k - a.k).map((x) => x.q);
}
export function shuffle(arr, rng = rngDefault) {
  const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a;
}

/** What the student picked (a Set of choice ids) against the saved correct choices: all or nothing, no partial credit. */
export function gradeChoices(q, picked) {
  const want = new Set(correctChoices(q).map((c) => c.id)); const got = new Set(picked);
  if (want.size === 0) return false;
  if (got.size !== want.size) return false;
  for (const id of want) if (!got.has(id)) return false;
  return true;
}
/** A hint for open-ended answers (the student still confirms): does the typed answer match the saved one once case, punctuation and accents are ignored? */
export function typedLooksRight(typed, saved) {
  const a = normalize(typed), b = normalize(saved); if (!a || !b) return false;
  return a === b || (b.length > 3 && a.includes(b)) || (a.length > 3 && b.includes(a) && a.length >= b.length * 0.8);
}

// ------------------------------------------------------------------------------------------------ flashcards
/**
 * A flashcard session over a list of questions.
 * - Bank order by default, or shuffled (weighted: "Review again" cards come up more).
 * - "Review again" puts the card back a few cards ahead (at most MAX_REPEATS times in one session), so it returns during the same sitting.
 */
export const REVIEW_GAP = 4, MAX_REPEATS = 3;
export class FlashSession {
  constructor(questions, { shuffle: sh = false, rng = rngDefault } = {}) {
    this.deck = (sh ? weightedOrder(questions, rng) : questions.slice()).map((q) => ({ q, repeat: 0 }));
    this.i = 0; this.seen = new Set(); this.ratings = new Map(); this.picks = new Map(); this.revealed = new Set();
    this.log = [];   // [{ id, rating, correct }]
    this.typed = new Map();   // what the student typed for an open-ended card before revealing it
  }
  get size() { return this.deck.length; }
  get current() { return this.deck[this.i] ? this.deck[this.i].q : null; }
  get position() { return this.i; }
  get done() { return this.i >= this.deck.length; }
  next() {
    if (this.i < this.deck.length) this.i++;
    const q = this.current; if (q && this.pendingReset && this.pendingReset.has(q.id) && this.deck[this.i] && !this.deck[this.i].rated && this.deck[this.i].repeat > 0) { this.pendingReset.delete(q.id); this.revealed.delete(q.id); this.picks.delete(q.id); this.ratings.delete(q.id); }
    return this.i < this.deck.length;
  }
  prev() { if (this.i > 0) this.i--; return this.i; }
  /** The student's tap on an MC choice before revealing. */
  pick(q, choiceId, multi) {
    const s = this.picks.get(q.id) || new Set();
    if (multi) { s.has(choiceId) ? s.delete(choiceId) : s.add(choiceId); } else { s.clear(); s.add(choiceId); }
    this.picks.set(q.id, s); return s;
  }
  reveal(q) { this.revealed.add(q.id); }
  /** Records the rating. Correctness: from the chosen choices when the student picked some, otherwise from the self-rating. Returns { correct }. */
  rate(q, rating, now = Date.now()) {
    const fmt = formatOf(q), picked = this.picks.get(q.id);
    const entry0 = this.deck[this.i];
    if (entry0 && entry0.rated) {   // coming back to a card already rated in this session: only the flag changes, the counts are not doubled
      if (rating === 'got') q.needsReview = false; else q.needsReview = true; this.ratings.set(q.id, rating); return { correct: rating === 'got', repeat: true };
    }
    if (entry0) entry0.rated = true;
    const objective = fmt !== 'open' && picked && picked.size > 0;
    const correct = objective ? gradeChoices(q, picked) : rating === 'got';
    recordCorrectness(q, correct, now); recordRating(q, rating, now);
    this.ratings.set(q.id, rating); this.log.push({ id: q.id, rating, correct });
    if (rating === 'review') {
      const entry = this.deck[this.i];
      if (entry && entry.repeat < MAX_REPEATS) {
        const at = Math.min(this.deck.length, this.i + 1 + REVIEW_GAP);
        this.deck.splice(at, 0, { q, repeat: entry.repeat + 1 });
        // the card comes back face down, with no choices picked
        this.pendingReset = (this.pendingReset || new Set()).add(q.id);
      }
    }
    return { correct };
  }
  /** Summary for the end screen. */
  summary() {
    const rated = new Map(); for (const l of this.log) rated.set(l.id, l);
    let got = 0, review = 0, right = 0, wrong = 0;
    for (const l of this.log) { if (l.rating === 'got') got++; else review++; if (l.correct) right++; else wrong++; }
    return { cards: new Set(this.deck.map((d) => d.q.id)).size, got, review, right, wrong, rated: rated.size };
  }
}

// ------------------------------------------------------------------------------------------------ quizzes
export const QUIZ_DEFAULTS = {
  length: 10,                 // number of questions; 0 = every eligible question
  formats: { mc: true, multi: true, open: true },
  openMode: 'type',           // 'type' | 'reveal'
  feedback: 'each',           // 'each' | 'end'
  timer: { mode: 'none', seconds: 600 },   // 'none' | 'total' | 'each'; seconds = the limit (the total, or per question)
  retryMissed: true,
};
export const mergeQuizSettings = (s) => ({
  ...QUIZ_DEFAULTS, ...(s || {}), formats: { ...QUIZ_DEFAULTS.formats, ...((s || {}).formats || {}) }, timer: { ...QUIZ_DEFAULTS.timer, ...((s || {}).timer || {}) },
});

/** How many included questions there are of each format. */
export function formatCounts(questions) {
  const c = { mc: 0, multi: 0, open: 0 }; for (const q of questions) c[formatOf(q)]++; return c;
}
/** The questions a quiz with these settings can draw from. */
export const quizPool = (questions, settings) => questions.filter((q) => settings.formats[formatOf(q)]);
/** A random quiz of the chosen length from the pool. */
export function buildQuiz(questions, settings, rng = rngDefault) {
  const pool = quizPool(questions, settings);
  const n = !settings.length || settings.length > pool.length ? pool.length : settings.length;
  return weightedOrder(pool, rng).slice(0, n);
}

/**
 * A quiz run. Each answer is { qid, picked:[choiceId], typed, correct, skipped, timedOut }.
 * Scoring: one point per correct question; multiple-correct questions are all-or-nothing (gradeChoices).
 * Open-ended questions are graded by the student (grade()), with a hint from typedLooksRight.
 */
export class QuizRun {
  constructor(questions, settings, { now = Date.now } = {}) {
    this.questions = questions; this.settings = settings; this.answers = new Map(); this.i = 0; this.now = now;
    this.startedAt = now(); this.deadline = settings.timer.mode === 'total' ? this.startedAt + settings.timer.seconds * 1000 : null;
    this.qStarted = this.startedAt;
  }
  get current() { return this.questions[this.i] || null; }
  get finished() { return this.i >= this.questions.length; }
  answerOf(q) { return this.answers.get(q.id) || null; }
  /** Per-question time left in ms (null when not per-question). */
  questionLeft() { return this.settings.timer.mode === 'each' ? Math.max(0, this.qStarted + this.settings.timer.seconds * 1000 - this.now()) : null; }
  totalLeft() { return this.deadline == null ? null : Math.max(0, this.deadline - this.now()); }
  timedOut() { return (this.deadline != null && this.now() >= this.deadline); }
  /** Submits a multiple-choice question. */
  submitChoices(q, picked, { timedOut = false } = {}) {
    const ids = [...picked]; const correct = gradeChoices(q, ids);
    this.answers.set(q.id, { qid: q.id, picked: ids, typed: '', correct, skipped: ids.length === 0, timedOut, graded: true });
    return this.answers.get(q.id);
  }
  /** Submits an open-ended question's typed text; correctness waits for grade(). */
  submitOpen(q, typed, { timedOut = false } = {}) {
    this.answers.set(q.id, { qid: q.id, picked: [], typed: String(typed || ''), correct: false, skipped: !typed && timedOut, timedOut, graded: false, hint: typedLooksRight(typed, q.answer) });
    return this.answers.get(q.id);
  }
  grade(q, correct) { const a = this.answers.get(q.id); if (a) { a.correct = !!correct; a.graded = true; } return a; }
  advance() { this.i++; this.qStarted = this.now(); }
  /** Anything unanswered counts as missed (a timer ran out, or the student ended the quiz early). */
  fillMissing() { for (const q of this.questions) if (!this.answers.has(q.id)) this.answers.set(q.id, { qid: q.id, picked: [], typed: '', correct: false, skipped: true, timedOut: this.timedOut(), graded: true }); }
  /** Open questions that still need the student's right/wrong. */
  ungraded() { return this.questions.filter((q) => formatOf(q) === 'open' && this.answers.has(q.id) && !this.answers.get(q.id).graded); }
  /** Writes the results into the questions' progress. Call once, after every question is graded. */
  commit(now = Date.now()) { for (const q of this.questions) { const a = this.answers.get(q.id); if (a && !a.skipped) recordCorrectness(q, a.correct, now); else if (a) recordCorrectness(q, false, now); } }
  result() {
    const rows = this.questions.map((q) => { const a = this.answers.get(q.id) || { picked: [], typed: '', correct: false, skipped: true }; return { q, a, correct: !!a.correct }; });
    const correct = rows.filter((r) => r.correct).length;
    return { total: rows.length, correct, percent: rows.length ? Math.round((100 * correct) / rows.length) : 0, rows, missed: rows.filter((r) => !r.correct).map((r) => r.q), seconds: Math.round((this.now() - this.startedAt) / 1000) };
  }
}
