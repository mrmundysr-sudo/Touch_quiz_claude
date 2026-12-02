import test from 'node:test';
import assert from 'node:assert/strict';
import { newQuestion } from '../www/js/engine/model.js';
import { FlashSession, QuizRun, buildQuiz, mergeQuizSettings, gradeChoices, weightedOrder, typedLooksRight, formatCounts } from '../www/js/engine/study.js';

const mc = (t, correct) => newQuestion({ text: t, choices: ['a', 'b', 'c', 'd'].map((x, i) => ({ text: x, correct: correct.includes(i) })) });
const open = (t) => newQuestion({ text: t, answer: 'ans ' + t });
const seq = (...v) => { let i = 0; return () => v[i++ % v.length]; };

test('multiple-correct is all or nothing', () => {
  const q = mc('Q', [0, 2]); const id = (i) => q.choices[i].id;
  assert.equal(gradeChoices(q, [id(0), id(2)]), true);
  assert.equal(gradeChoices(q, [id(0)]), false);
  assert.equal(gradeChoices(q, [id(0), id(2), id(1)]), false);
  assert.equal(gradeChoices(q, []), false);
});

test('flashcards: Review again returns the card in the same session and flags it; Got it clears the flag', () => {
  const qs = [open('1'), open('2'), open('3'), open('4'), open('5'), open('6')];
  const s = new FlashSession(qs);
  assert.equal(s.size, 6);
  s.rate(s.current, 'review'); assert.equal(s.size, 7); assert.equal(qs[0].needsReview, true); assert.equal(qs[0].stats.wrong, 1);
  s.next();
  for (let i = 0; i < 4; i++) { s.rate(s.current, 'got'); s.next(); }
  assert.equal(s.current, qs[0]);                      // came back
  s.rate(s.current, 'got'); assert.equal(qs[0].needsReview, false); assert.equal(qs[0].stats.right, 1);
  const sm = s.summary(); assert.equal(sm.cards, 6);
});
test('flashcards: correctness comes from the picked choices when there are some', () => {
  const q = mc('Q', [1]); const s = new FlashSession([q]);
  s.pick(q, q.choices[1].id, false); const r = s.rate(q, 'review');
  assert.equal(r.correct, true); assert.equal(q.stats.right, 1); assert.equal(q.stats.review, 1);
});
test('review-flagged questions come earlier on average', () => {
  const qs = Array.from({ length: 10 }, (_, i) => open(String(i))); qs[9].needsReview = true; qs[9].stats.wrong = 4;
  let pos = 0; for (let n = 0; n < 400; n++) pos += weightedOrder(qs).indexOf(qs[9]);
  assert.ok(pos / 400 < 4.2, `average position ${pos / 400}`);
});

test('quiz: length, formats, scoring, per-question breakdown, retry list', () => {
  const qs = [mc('a', [0]), mc('b', [0, 1]), open('c'), open('d')];
  assert.deepEqual(formatCounts(qs), { mc: 1, multi: 1, open: 2 });
  const st = mergeQuizSettings({ length: 3, formats: { open: false } });
  const picked = buildQuiz(qs, st); assert.equal(picked.length, 2);
  const run = new QuizRun(qs, mergeQuizSettings({}));
  run.submitChoices(qs[0], [qs[0].choices[0].id]); run.advance();
  run.submitChoices(qs[1], [qs[1].choices[0].id]); run.advance();                 // missing one correct: wrong
  run.submitOpen(qs[2], 'ans c'); run.grade(qs[2], true); run.advance();
  run.fillMissing();
  const r = run.result(); assert.equal(r.total, 4); assert.equal(r.correct, 2); assert.equal(r.percent, 50);
  assert.deepEqual(r.missed.map((q) => q.text), ['b', 'd']);
  run.commit(); assert.equal(qs[0].stats.right, 1); assert.equal(qs[1].stats.wrong, 1); assert.equal(qs[3].stats.wrong, 1);
});
test('quiz timers: total deadline and per-question clock', () => {
  let t = 1000; const now = () => t;
  const run = new QuizRun([open('x')], mergeQuizSettings({ timer: { mode: 'total', seconds: 60 } }), { now });
  assert.equal(run.totalLeft(), 60000); t += 61000; assert.equal(run.timedOut(), true);
  const r2 = new QuizRun([open('x'), open('y')], mergeQuizSettings({ timer: { mode: 'each', seconds: 10 } }), { now });
  t += 4000; assert.equal(r2.questionLeft(), 6000); r2.advance(); assert.equal(r2.questionLeft(), 10000);
});
test('settings merge keeps defaults for missing fields; typed answers get a hint only', () => {
  const s = mergeQuizSettings({ feedback: 'end', timer: { mode: 'each' } });
  assert.equal(s.feedback, 'end'); assert.equal(s.timer.seconds, 600); assert.equal(s.formats.multi, true);
  assert.equal(typedLooksRight('  The Pacific!', 'pacific'), true); assert.equal(typedLooksRight('atlantic', 'pacific'), false);
});
