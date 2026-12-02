import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeRead } from '../www/js/engine/textlayout.js';
import { suggestCats, workup } from '../www/js/engine/segments.js';

// A photographed textbook page: slightly tilted, choices in TWO columns (a./c. on one row, b./d. on the next), one letter misread ("G." for "C.").
const W = 1000, H = 1400, TILT = 0.04;   // 4 px drift per 100 px across the page
const QS = [
  ['Algae and euglena are examples of', ['bacteria.', 'carnivores.', 'herbivores.', 'protists.']],
  ['Carnivores eat', ['other animals.', 'plants.', 'plants and animals.', 'rotting plants and animals.']],
  ['Organisms that cannot make their own food are', ['producers.', 'decomposers.', 'herbivores.', 'consumers.']],
];
function line(text, x0, y) {   // a printed line whose words drift with the tilt
  let x = x0; const words = text.split(' ').map((t) => { const w = t.length * 16 + 4; const yy = y + TILT * (x - W / 2); const o = { text: t, box: { x: x / W, y: yy / H, w: w / W, h: 26 / H } }; x += w + 12; return o; });
  return { text, box: { x: x0 / W, y: y / H, w: (x - x0) / W, h: 26 / H }, words };
}
test('tilted two-column page: rows stay apart, choices come out a-b-c-d, a misread letter is put right', () => {
  const L = []; let y = 120;
  QS.forEach(([q, ch], i) => {
    L.push(line(`${i + 1}. ${q}`, 80, y)); y += 50;
    const lab = ['a.', 'b.', 'c.', 'd.'].map((l, k) => (i === 1 && k === 2 ? 'G.' : l));   // "c." misread as "G." in question 2
    L.push(line(`${lab[0]} ${ch[0]}`, 140, y), line(`${lab[2]} ${ch[2]}`, 520, y)); y += 40;
    L.push(line(`${lab[1]} ${ch[1]}`, 140, y), line(`${lab[3]} ${ch[3]}`, 520, y)); y += 70;
  });
  const page = normalizeRead({ width: W, height: H, lines: L }, { sourceId: 's', pageId: 'p' });
  const { items } = workup([page], suggestCats([page]));
  assert.equal(items.length, 3, items.map((i) => i.text).join(' | '));
  items.forEach((it, i) => {
    assert.equal(it.text, QS[i][0], `question ${i + 1} text`);
    assert.deepEqual(it.choices.map((c) => c.text), QS[i][1], `question ${i + 1} choices in order`);
    assert.deepEqual(it.choices.map((c) => c.letter), ['A', 'B', 'C', 'D']);
  });
});

test('a choice marker misread as "d," still starts its own choice', () => {
  const L = [line('3. What do plants make through photosynthesis?', 80, 120), line('b. carbon dioxide', 140, 170), line('d, water', 520, 170)];
  const page = normalizeRead({ width: W, height: H, lines: L.map((l) => ({ ...l })) }, { sourceId: 's', pageId: 'p' });
  const { items } = workup([page], suggestCats([page]));
  assert.deepEqual(items[0].choices.map((c) => [c.letter, c.text]), [['B', 'carbon dioxide'], ['D', 'water']]);
});

test('a key line with several letters ("2. B, D") stays one entry', () => {
  const q = normalizeRead({ width: W, height: H, lines: [line('2. Select all primes', 80, 120), line('A. 4', 140, 170), line('B. 5', 140, 210), line('C. 6', 140, 250), line('D. 7', 140, 290)] }, { sourceId: 's', pageId: 'q' });
  const k = normalizeRead({ width: W, height: H, lines: [line('Answer Key', 80, 100), line('2. B, D', 80, 150)] }, { sourceId: 'k', pageId: 'k' });
  const { items } = workup([q, k], suggestCats([q, k]));
  assert.deepEqual(items[0].choices.filter((c) => c.correct).map((c) => c.letter), ['B', 'D']);
});
