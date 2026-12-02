import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRead } from '../www/js/engine/textlayout.js';
import { suggestCats, workup } from '../www/js/engine/segments.js';

// A printed math worksheet: a 3-column table of equations, word problems with "Equation & Answer: ____" prompts, then an answer-key TABLE of
// restated equations whose cells are read as "1.3 x4=12" (the reader dropped the space after the number), several cells to a row.
const W = 1700, H = 2200;
function rowOf(cells, y) {   // cells: [[x, "text with spaces"]]
  const words = [];
  for (const [x0, t] of cells) { let x = x0; for (const tok of t.split(' ')) { const w = tok.length * 20; words.push({ text: tok, box: { x: x / W, y: y / H, w: w / W, h: 34 / H } }); x += w + 14; } }
  return { text: words.map((w) => w.text).join(' '), box: { x: 0.03, y: y / H, w: 0.9, h: 34 / H }, words };
}
function page1() {
  const L = []; let y = 200; const mul = [[3, 4], [6, 2], [5, 7], [8, 3], [4, 9], [7, 6]];
  L.push(rowOf([[60, 'Multiplication Practice']], y)); y += 120; L.push(rowOf([[60, 'Part 1: Basic Multiplication Facts']], y)); y += 70;
  for (let r = 0; r < 2; r++) { L.push(rowOf([0, 1, 2].map((c) => { const n = r * 3 + c; return [60 + c * 560, `${n + 1}. ${mul[n][0]}x${mul[n][1]}= ____`]; }), y)); y += 80; }
  L.push(rowOf([[60, 'Part 3: Word Problems']], y)); y += 80;
  L.push(rowOf([[60, '7. Maya has 4 packs of markers. Each pack contains 8 markers. How many markers does Maya']], y)); y += 50; L.push(rowOf([[60, 'have in all?']], y)); y += 50; L.push(rowOf([[60, 'Equation & Answer: ____________']], y));
  return normalizeRead({ width: W, height: H, lines: L }, { sourceId: 's', pageId: 'p0' });
}
function page2() {
  const L = []; let y = 200; L.push(rowOf([[60, 'Answer Key']], y)); y += 100;
  const key = [['1.3 x4=12', '4.6 x2=12'.replace('4.6', '4. 6')], ['2.', ''], []];
  // cells: column 1 holds problems 1-3 (as "1.3 x4=12"), column 2 problems 4-6, column 3 the word problem
  const col1 = ['1.3 x4=12', '2. 6 x2=12', '3. 5x7= 35'], col2 = ['4. 8x3= 24', '5. 4x9=36', '6. 7x6 =42'];
  for (let r = 0; r < 3; r++) { L.push(rowOf([[60, col1[r]], [420, col2[r]], ...(r === 0 ? [[780, '7. 4x8=32 markers']] : [])], y)); y += 80; }
  return normalizeRead({ width: W, height: H, lines: L }, { sourceId: 's', pageId: 'p1' });
}
test('table of equations: cells become separate questions, the key table pairs by number or by what it says', () => {
  const pages = [page1(), page2()];
  const cats = suggestCats(pages);
  const { items, unusedKeys } = workup(pages, cats);
  const eq = items.filter((i) => /x\d?=?/.test(i.text) || /=\s*(_*)?$/.test(i.text));
  assert.equal(items.length, 7, items.map((i) => `${i.num}:${i.text}`).join(' | '));
  const ans = Object.fromEntries(items.map((i) => [i.num, i.answer]));
  assert.deepEqual(ans, { 1: '12', 2: '12', 3: '35', 4: '24', 5: '36', 6: '42', 7: ans[7] });
  assert.ok(/32 markers/.test(ans[7]), ans[7]);
  assert.ok(!items.some((i) => /Equation/i.test(i.text)), 'the "Equation & Answer" prompt is not part of the question');
  assert.deepEqual(items.map((i) => i.problems), items.map(() => []));
  assert.equal(unusedKeys.length, 0);
});
