import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRead, dropBullets } from '../www/js/engine/textlayout.js';
import { suggestCats, workup, splitInlineChoices } from '../www/js/engine/segments.js';

// A 3+3-page document like a real printed quiz: numbered questions (some wrapping), bulleted "o A. …" choices (the reader sees the ○ as "o"),
// a choice list that crosses a page break, and an answer key "1. B – Sacramento" whose second page has no heading.
const Q = [
  ['What is the capital of California?', ['Los Angeles', 'Sacramento', 'San Francisco', 'San Diego'], 1],
  ['Which state is the largest by land area?', ['Texas', 'California', 'Alaska', 'Montana'], 2],
  ['Which state was the first to ratify the U.S. Constitution?', ['Delaware', 'Virginia', 'Massachusetts', 'Pennsylvania'], 0],
  ['Which state is nicknamed the \'Sunshine State\'?', ['Florida', 'California', 'Arizona', 'Hawaii'], 0],
];
function build({ mergeRows = false } = {}) {
  const W = 830, H = 1180, rowsByPage = [[], [], [], []]; let page = 0, y = 70;
  const push = (text) => { if (y > H - 80) { page++; y = 70; } rowsByPage[page].push({ text, y }); y += 56; };
  Q.forEach(([q, ch, _], i) => { const words = q.split(' '); const mid = Math.ceil(words.length / 2); if (q.length > 40) { push(`${i + 1}. ${words.slice(0, mid).join(' ')}`); push(words.slice(mid).join(' ')); } else push(`${i + 1}. ${q}`); ch.forEach((c, k) => push(`o ${'ABCD'[k]}. ${c}`)); });
  const key = []; Q.forEach(([, ch, a], i) => key.push(`${i + 1}. ${'ABCD'[a]} – ${ch[a]}`));
  page = 2; y = 70; push('Answer Key'); key.slice(0, 2).forEach(push); page = 3; y = 70; key.slice(2).forEach(push);   // no heading on the last page
  return rowsByPage.map((rows, pi) => {
    const wordsOf = (r) => { let x = 60; return r.text.split(' ').map((t) => { const w = t.length * 17; const o = { text: t, box: { x: x / W, y: r.y / H, w: w / W, h: 34 / H } }; x += w + 12; return o; }); };
    const lines = []; let i = 0;
    while (i < rows.length) {
      const n = mergeRows ? 1 + (i % 3) : 1; const take = rows.slice(i, i + n); i += n;   // a reader that glues several rows into one "line"
      const words = take.flatMap(wordsOf); lines.push({ text: words.map((w) => w.text).join(' '), box: { x: 0.07, y: take[0].y / H, w: 0.6, h: (take.length * 56) / H }, words });
    }
    return normalizeRead({ width: W, height: H, lines }, { sourceId: 's', pageId: `p${pi}` });
  });
}
for (const merged of [false, true]) {
  test(`printed quiz with bullets and a key, reader ${merged ? 'merges rows into lines' : 'keeps rows'}`, () => {
    const pages = build({ mergeRows: merged });
    assert.ok(pages[0].lines.every((l) => !/^o\s/.test(l.text)), 'bullets dropped');
    const { items, unusedKeys } = workup(pages, suggestCats(pages));
    assert.equal(items.length, Q.length, `items: ${items.length}`);
    items.forEach((it, i) => {
      assert.equal(it.choices.length, 4, `question ${i + 1} choices: ${it.choices.map((c) => c.text)}`);
      assert.deepEqual(it.choices.filter((c) => c.correct).map((c) => c.text), [Q[i][1][Q[i][2]]], `question ${i + 1} correct`);
      assert.deepEqual(it.problems, [], `question ${i + 1} problems`);
      assert.equal(it.how, 'number');
    });
    assert.equal(items[2].text, 'Which state was the first to ratify the U.S. Constitution?');
    assert.equal(unusedKeys.length, 0);
  });
}
test('inline choices and bullets', () => {
  assert.deepEqual(splitInlineChoices('A. Alaska B. Hawaii C. Arizona D. New Mexico'), ['A. Alaska', 'B. Hawaii', 'C. Arizona', 'D. New Mexico']);
  assert.deepEqual(splitInlineChoices('A. Texas'), ['A. Texas']);
  assert.deepEqual(splitInlineChoices('A. Alpha C. Gamma'), ['A. Alpha C. Gamma']);
  assert.deepEqual(dropBullets([{ text: 'o' }, { text: 'A.' }, { text: 'Houston' }]).map((w) => w.text), ['A.', 'Houston']);
  assert.equal(dropBullets([{ text: 'o' }, { text: 'clock' }]).length, 2);
});

test('the answer key corrects a reader typo in the correct choice', () => {
  const pages = build(); const w = pages[0].lines.flatMap((l) => l.words).find((x) => x.text === 'Sacramento'); w.text = 'Sacrmaento';
  const { items } = workup(pages, suggestCats(pages));
  assert.deepEqual(items[0].choices.filter((c) => c.correct).map((c) => c.text), ['Sacramento']);
});
