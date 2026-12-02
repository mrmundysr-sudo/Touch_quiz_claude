// Box and swipe selection rules, adapted from Touch Recipe (www/js/engine/livesel.js) for study material.
// Same behaviour: a swipe left-to-right selects the words it touches on the line it started on; right-to-left deselects them; a box gives
// every word inside it one category. Everything the person does is a list of actions and resolve() replays the list, so undo and redo are just a
// shorter or longer list. No DOM here, so it runs under node --test.
//
// Actions (each one undo step):
//   box ... a rectangle: words inside take the box's category (a uniform `cat`, or `lineCats` = lineId -> category when the app sorted the box)
//   cat ... the person picked another category for a box: the words that box still owns follow (uniform)
//   mark .. a horizontal swipe: right adds the words it touches in category `cat`, left removes them
//   clear . every word of one page is deselected
// A word: { id, text, x, y, w, h, order, lineId } in document coordinates.
export const SEQUENCE = ['question', 'choice', 'answer', 'notes'];
const SEQUENCE_DEFAULT = SEQUENCE;
export const cycle = (id, dir = 1, seq = SEQUENCE_DEFAULT) => { const i = Math.max(0, seq.indexOf(id)); return seq[(i + (dir < 0 ? -1 : 1) + seq.length) % seq.length]; };

const centre = (w) => ({ x: w.x + w.w / 2, y: w.y + w.h / 2 });

/** The words whose middle lies inside the rectangle { x, y, w, h }. */
export function wordsInRect(words, r) {
  const out = []; for (const w of words) { const c = centre(w); if (c.x >= r.x && c.x <= r.x + r.w && c.y >= r.y && c.y <= r.y + r.h) out.push(w); } return out;
}

/** The words a horizontal swipe touches: the words on the line it started on whose middle lies between where the finger started and where it is now. */
export function swipeWords(words, path) {
  if (!path || path.length < 2) return [];
  const a = path[0], b = path[path.length - 1];
  let best = null, bestD = Infinity;
  for (const w of words) {
    const dy = a.y < w.y ? w.y - a.y : a.y > w.y + w.h ? a.y - (w.y + w.h) : 0;
    const dx = a.x < w.x ? w.x - a.x : a.x > w.x + w.w ? a.x - (w.x + w.w) : 0;
    const d = dy * 3 + dx; if (dy <= w.h * 0.6 && dx < 60 && d < bestD) { best = w; bestD = d; }
  }
  if (!best) return [];
  const cy = centre(best).y, lo = Math.min(a.x, b.x), hi = Math.max(a.x, b.x);
  return words.filter((w) => { const c = centre(w); return Math.abs(c.y - cy) <= best.h * 0.55 && c.x >= lo - 1 && c.x <= hi + 1; });
}
export const swipeMode = (path) => (path && path.length > 1 && path[path.length - 1].x < path[0].x ? 'remove' : 'add');

/**
 * Replays the actions. Returns { cats: Map(wordId -> categoryId), active, lastBox, chosen }.
 * The newest box wins: a word inside two boxes belongs to the one made later. Picking another category for a box only changes the words that box still owns.
 * `initial` (wordId -> categoryId) is the app's own first sort; `active` is the category a swipe uses before any box or choice was made.
 * `lineOf` (wordId -> lineId) lets a sorted box (`lineCats`) give each line its own category.
 */
export function resolve(actions, { initial = null, active: startActive = 'question', lineOf = null } = {}) {
  const cats = new Map(initial || []), owner = new Map(), boxCat = new Map();
  let active = startActive, lastBox = null, chosen = false;
  actions.forEach((a, i) => {
    if (a.type === 'box') {
      const cat = a.cat || active; chosen = true; boxCat.set(a.id, cat); lastBox = a.id; active = cat;
      for (const id of a.ids) { const c = a.lineCats && lineOf && a.lineCats[lineOf.get(id)] ? a.lineCats[lineOf.get(id)] : cat; cats.set(id, c); owner.set(id, a.id); }
    } else if (a.type === 'cat') {
      if (!boxCat.has(a.boxId)) return;
      chosen = true; boxCat.set(a.boxId, a.cat); if (a.boxId === lastBox) active = a.cat;
      for (const [id, o] of owner) if (o === a.boxId) cats.set(id, a.cat);
    } else if (a.type === 'mark') {
      if (a.mode === 'remove') { for (const id of a.ids) { cats.delete(id); owner.delete(id); } }
      else { const cat = a.cat || active; for (const id of a.ids) { cats.set(id, cat); owner.set(id, `m${i}`); } }
    } else if (a.type === 'clear') {
      for (const id of a.ids) { cats.delete(id); owner.delete(id); }
    }
  });
  return { cats, active, lastBox, chosen };
}
