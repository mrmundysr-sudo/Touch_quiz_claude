import test from 'node:test';
import assert from 'node:assert/strict';
import { pagesFrom, catLines } from './helpers.mjs';
import { suggestCats, workup, buildSegments, buildItems, guessBox, splitKeyEntries, classifyLine, stripNum, stripChoice } from '../www/js/engine/segments.js';
import { resolve, swipeWords, wordsInRect, swipeMode } from '../www/js/engine/livesel.js';

const run = (pages) => workup(pages, suggestCats(pages));

test('inline open-ended questions and answers pair by position', () => {
  const pages = pagesFrom(`Chapter 1 review\n\n1. What is the capital of France?\nAnswer: Paris\n2. Who wrote Hamlet?\nAnswer: Shakespeare`);
  const { items } = run(pages);
  assert.equal(items.length, 2);
  assert.equal(items[0].text, 'What is the capital of France?'); assert.equal(items[0].answer, 'Paris'); assert.equal(items[0].how, 'inline');
  assert.equal(items[1].answer, 'Shakespeare'); assert.deepEqual(items[1].problems, []);
});

test('multiple choice with a lettered answer line', () => {
  const pages = pagesFrom(`1. Which planet is largest?\nA. Mars\nB. Jupiter\nC. Venus\nD. Earth\nAnswer: B`);
  const { items } = run(pages);
  assert.equal(items.length, 1);
  assert.deepEqual(items[0].choices.map((c) => [c.letter, c.text, c.correct]), [['A', 'Mars', false], ['B', 'Jupiter', true], ['C', 'Venus', false], ['D', 'Earth', false]]);
  assert.deepEqual(items[0].problems, []);
});

test('multiple correct answers: "Answer: B, D"', () => {
  const { items } = run(pagesFrom(`1. Select the prime numbers.\nA. 4\nB. 5\nC. 6\nD. 7\nAnswer: B, D`));
  assert.deepEqual(items[0].choices.filter((c) => c.correct).map((c) => c.letter), ['B', 'D']);
});

test('correct choice marked with the Answer category among the choices', () => {
  const pages = pagesFrom(`1. Which is a mammal?\nA. Trout\nB. Whale\nC. Gecko`);
  const cats = new Map();
  catLines(pages, /^1\./, 'question', cats); catLines(pages, /^A\.|^C\./, 'choice', cats); catLines(pages, /^B\./, 'answer', cats);
  const { items } = workup(pages, cats);
  assert.equal(items.length, 1);
  assert.deepEqual(items[0].choices.map((c) => [c.letter, c.correct]), [['A', false], ['B', true], ['C', false]]);
  assert.deepEqual(items[0].problems, []);
});

test('first choice marked as the answer still lands in order', () => {
  const pages = pagesFrom(`7. Pick one\nA. Yes\nB. No`);
  const cats = new Map(); catLines(pages, /^7\./, 'question', cats); catLines(pages, /^A\./, 'answer', cats); catLines(pages, /^B\./, 'choice', cats);
  const { items } = workup(pages, cats);
  assert.deepEqual(items[0].choices.map((c) => [c.letter, c.correct]), [['A', true], ['B', false]]);
});

test('answer key on another source pairs by number and suggests the match', () => {
  const q = pagesFrom(`1. What is 2 + 2?\n2. Capital of Italy?\n3. Largest ocean?`, 'src-q', 'q-');
  const k = pagesFrom(`Answer key\n1. 4\n2. Rome\n3. Pacific`, 'src-k', 'k-');
  const pages = [...q, ...k];
  const { items, unusedKeys } = run(pages);
  assert.equal(items.length, 3);
  assert.deepEqual(items.map((i) => [i.answer, i.how]), [['4', 'number'], ['Rome', 'number'], ['Pacific', 'number']]);
  assert.equal(unusedKeys.length, 0);
});

test('answer key as one line of letters pairs multiple-choice questions', () => {
  const q = pagesFrom(`1. First?\nA. x\nB. y\n2. Second?\nA. x\nB. y\nC. z`, 'sq', 'q-');
  const k = pagesFrom(`Answers\n1. B 2. C`, 'sk', 'k-');
  const { items } = run([...q, ...k]);
  assert.deepEqual(items.map((i) => i.choices.filter((c) => c.correct).map((c) => c.letter)), [['B'], ['C']]);
  assert.deepEqual(items.map((i) => i.how), ['number', 'number']);
});

test('numbering that restarts in sections pairs the n-th with the n-th', () => {
  const q = pagesFrom(`1. Alpha one?\n2. Alpha two?\n\n1. Beta one?\n2. Beta two?`, 'sq', 'q-');
  const k = pagesFrom(`1. A1\n2. A2\n\n1. B1\n2. B2`, 'sk', 'k-');
  const { items } = run([...q, ...k]);
  assert.deepEqual(items.map((i) => i.answer), ['A1', 'A2', 'B1', 'B2']);
});

test('un-numbered answers pair in order when the counts agree, not otherwise', () => {
  const q = pagesFrom(`What is red?\nWhat is blue?`, 'sq', 'q-');
  const cats = new Map(); for (const p of q) for (const l of p.lines) for (const w of l.words) cats.set(w.id, 'question');
  const k = pagesFrom(`Fire engine\nSky`, 'sk', 'k-'); for (const p of k) for (const l of p.lines) for (const w of l.words) cats.set(w.id, 'answer');
  // two lines of answers are one run (no gap): split them with a blank line so they are two segments
  const k2 = pagesFrom(`Fire engine\n\nSky`, 'sk', 'k-'); for (const p of k2) for (const l of p.lines) for (const w of l.words) cats.set(w.id, 'answer');
  const r = workup([...q, ...k2], cats);
  assert.deepEqual(r.items.map((i) => [i.answer, i.how]), [['Fire engine', 'order'], ['Sky', 'order']]);
  // mismatched counts: nothing is guessed
  const k3 = pagesFrom(`Only one`, 'sk3', 'z-'); const c3 = new Map(cats); for (const p of k3) for (const l of p.lines) for (const w of l.words) c3.set(w.id, 'answer');
  const r3 = workup([...q, ...k3], c3);
  assert.deepEqual(r3.items.map((i) => i.answer), ['', '']); assert.equal(r3.unusedKeys.length, 1);
});

test('the person can override a pairing, or say there is none', () => {
  const q = pagesFrom(`1. One?\n2. Two?`, 'sq', 'q-'); const k = pagesFrom(`1. alpha\n2. beta`, 'sk', 'k-');
  const pages = [...q, ...k]; const cats = suggestCats(pages);
  const base = workup(pages, cats);
  const [i1, i2] = base.items; const [k1, k2] = base.keys;
  const swapped = workup(pages, cats, { overrides: { [i1.id]: k2.id, [i2.id]: k1.id } });
  assert.deepEqual(swapped.items.map((i) => [i.answer, i.how]), [['beta', 'manual'], ['alpha', 'manual']]);
  const none = workup(pages, cats, { overrides: { [i1.id]: null } });
  assert.equal(none.items[0].answer, ''); assert.equal(none.items[1].answer, 'beta');
});

test('locked items survive the selection changing underneath them', () => {
  const pages = pagesFrom(`1. What is red?\nAnswer: Blood\n2. What is blue?\nAnswer: Sky`); const cats = suggestCats(pages);
  const base = workup(pages, cats);
  const frozen = new Map([[base.items[0].id, { ...base.items[0], locked: true }]]);
  // deselect every word: the locked item stays, the other disappears
  const none = workup(pages, new Map(), { frozen });
  assert.equal(none.items.length, 1); assert.equal(none.items[0].answer, 'Blood');
  // an edited (not locked) item vanishes with its words
  const f2 = new Map([[base.items[0].id, { ...base.items[0], edited: true }]]);
  assert.equal(workup(pages, new Map(), { frozen: f2 }).items.length, 0);
  // deleted stays deleted
  assert.equal(workup(pages, cats, { deleted: new Set([base.items[1].id]) }).items.length, 1);
});

test('wrapped lines join; hyphenation is repaired', () => {
  const pages = pagesFrom(`1. Which of the following best describes the process of photo-\nsynthesis in green plants?\nAnswer: Light to sugar`);
  const { items } = run(pages);
  assert.equal(items[0].text, 'Which of the following best describes the process of photosynthesis in green plants?');
});

test('key line splitting, markers', () => {
  assert.deepEqual(splitKeyEntries('1. B 2. D 3. A'), [{ num: '1', text: 'B' }, { num: '2', text: 'D' }, { num: '3', text: 'A' }]);
  assert.deepEqual(splitKeyEntries('3. Paris'), [{ num: '3', text: 'Paris' }]);
  assert.deepEqual(splitKeyEntries('The value is 3.5 metres'), [{ num: null, text: 'The value is 3.5 metres' }]);
  assert.deepEqual(splitKeyEntries('1-B 2-C'), [{ num: '1', text: 'B' }, { num: '2', text: 'C' }]);
  assert.deepEqual(stripNum('Q12) Why?'), { num: '12', rest: 'Why?' });
  assert.deepEqual(stripNum('(3) Why?'), { num: '3', rest: 'Why?' });
  assert.deepEqual(stripChoice('(c) Gamma'), { letter: 'C', rest: 'Gamma' });
  assert.equal(stripNum('2020 was a year').num, null);
});

test('un-lettered choices become one choice per line', () => {
  const pages = pagesFrom(`1. Pick the colour\nRed\nGreen\nBlue`); const cats = new Map();
  catLines(pages, /^1\./, 'question', cats); catLines(pages, /^(Red|Green|Blue)$/, 'choice', cats);
  const { items } = workup(pages, cats); assert.deepEqual(items[0].choices.map((c) => c.text), ['Red', 'Green', 'Blue']);
});

test('explanation lines attach to the question, or to the key entry they follow', () => {
  const pages = pagesFrom(`1. Why is the sky blue?\nAnswer: Scattering\nExplanation: Short wavelengths scatter more.`);
  const { items } = run(pages); assert.equal(items[0].explanation, 'Short wavelengths scatter more.');
  const q = pagesFrom(`1. Why?`, 'sq', 'q-'); const k = pagesFrom(`1. Because\nNotes: a reason`, 'sk', 'k-');
  const r = run([...q, ...k]); assert.equal(r.items[0].answer, 'Because'); assert.equal(r.items[0].explanation, 'a reason');
});

test('the first guess sorts markers and leaves headings alone', () => {
  const pages = pagesFrom(`BIOLOGY QUIZ\nName the organelle\n\n1. What makes ATP?\nA. Nucleus\nB. Mitochondrion\nAnswer: B`);
  const cats = suggestCats(pages); const byText = (re) => { const l = pages[0].lines.find((x) => re.test(x.text)); return cats.get(l.words[0].id); };
  assert.equal(byText(/BIOLOGY/), undefined); assert.equal(byText(/^1\./), 'question'); assert.equal(byText(/^A\./), 'choice'); assert.equal(byText(/^Answer/), 'answer');
});

test('a box over a whole question and its choices is sorted line by line', () => {
  const lines = [{ id: 'a', text: '4. Which are noble gases?' }, { id: 'b', text: 'A. Neon' }, { id: 'c', text: 'B. Oxygen' }, { id: 'd', text: 'C. Argon' }];
  const g = guessBox(lines); assert.equal(g.cat, 'question'); assert.deepEqual(g.lineCats, { a: 'question', b: 'choice', c: 'choice', d: 'choice' });
  const only = guessBox([{ id: 'x', text: 'A. one' }, { id: 'y', text: 'B. two' }]); assert.equal(only.cat, 'choice'); assert.equal(only.lineCats, null);
  assert.equal(guessBox([{ id: 'z', text: 'Answer: 12' }]).cat, 'answer');
  assert.equal(classifyLine('3. B').cat, 'answer'); assert.equal(classifyLine('3. Explain how the heart works.').cat, 'question');
});

// ---------------------------------------------------------------- box / swipe rules (adapted from Touch Recipe)
test('swipe right selects, swipe left deselects, only on the line it started on; undo is a shorter list', () => {
  const W = (id, x, y, line) => ({ id, text: id, x, y, w: 40, h: 20, lineId: line });
  const words = [W('a', 0, 0, 'L1'), W('b', 50, 0, 'L1'), W('c', 100, 0, 'L1'), W('d', 0, 30, 'L2')];
  const right = [{ x: 2, y: 10 }, { x: 120, y: 12 }], left = [{ x: 120, y: 10 }, { x: 40, y: 10 }];
  assert.equal(swipeMode(right), 'add'); assert.equal(swipeMode(left), 'remove');
  const hit = swipeWords(words, right).map((w) => w.id); assert.deepEqual(hit, ['a', 'b', 'c']);
  const a1 = { type: 'mark', mode: 'add', cat: 'question', ids: hit };
  let r = resolve([a1]); assert.equal(r.cats.size, 3);
  const a2 = { type: 'mark', mode: 'remove', ids: swipeWords(words, left).map((w) => w.id) };
  r = resolve([a1, a2]); assert.deepEqual([...r.cats.keys()], ['a']);
  assert.equal(resolve([a1]).cats.size, 3);   // undo of a2
  assert.deepEqual(wordsInRect(words, { x: 0, y: 25, w: 60, h: 30 }).map((w) => w.id), ['d']);
});
test('a box: newest wins, category change follows the box, a sorted box keeps per-line categories', () => {
  const lineOf = new Map([['a', 'L1'], ['b', 'L2'], ['c', 'L2']]);
  const box1 = { type: 'box', id: 'b1', cat: 'question', ids: ['a', 'b'], lineCats: { L1: 'question', L2: 'choice' } };
  let r = resolve([box1], { lineOf }); assert.equal(r.cats.get('a'), 'question'); assert.equal(r.cats.get('b'), 'choice');
  const box2 = { type: 'box', id: 'b2', cat: 'answer', ids: ['b', 'c'] };
  r = resolve([box1, box2], { lineOf }); assert.equal(r.cats.get('b'), 'answer');
  r = resolve([box1, box2, { type: 'cat', boxId: 'b1', cat: 'notes' }], { lineOf }); assert.equal(r.cats.get('a'), 'notes'); assert.equal(r.cats.get('b'), 'answer');   // b now belongs to box2
});
