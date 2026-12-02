// The import "brain": turns the words the person selected (each in a category) into study items.
//
//   pages + categories ──buildSegments──▶ segments (runs of one category: a question, a choice, an answer, a note)
//   segments ──buildItems──▶ items (question + choices + answer + explanation), answer-key entries, and the pairings between them
//
// Pairing rules (all suggestions; nothing is added to the study bank until the person accepts):
//   * An Answer on the same source right after a question belongs to it ("inline").
//   * An answer-key entry ("3. B", or an answer on another source/page) is matched to the question with the same number.
//     When numbers repeat (several sections each restarting at 1) the n-th key with a number pairs with the n-th question with that number.
//     Un-numbered leftovers pair in order when their counts agree.
//   * Multiple choice: Choice segments are the choices. An Answer segment among the choices (or restating one, or just a letter list such as "B, D")
//     marks the correct choice(s). Any number of correct choices is allowed.
//   * The person can override any pairing, and lock (freeze) items so later changes to the selection cannot disturb them.
import { clean, normalize, problemsOf } from './model.js';

// ---------------------------------------------------------------------------------------------------- patterns
export const NUM_RE = /^\s*(?:(?:q(?:uestion)?|problem|prob|no)\.?\s*#?\s*)?\(?(\d{1,3})\s*(?:[.):\]](?!\d)|-(?=\s)|\.(?=\d+\s*[x×*]\s*\d+\s*=))\s*/i;   // the last form reads \"1.3 x4=12\" (a dropped space) as number 1, then \"3 x4=12\"
export const CHOICE_RE = /^\s*(?:\(([A-Ha-h])\)|([A-Ha-h])\s*[.):\]])\s*/;
const ANS_PREFIX = /^\s*(?:correct\s+)?(?:answers?(?:\s+key)?|ans|key|solutions?|sol)\b\s*[:.\-–—)]?\s*/i;
const NOTES_PREFIX = /^\s*(?:explanations?|rationale|notes?|reason|why)\b\s*[:.\-–—]?\s*/i;
/** Worksheet prompts and blanks ("Equation & Answer: ____", "Name: ___"): never part of a question or an answer. */
const FILLER = /^\s*(?:(?:equation\s*(?:&|and)?\s*answer|show your work|work|name|date|score|answer|ans)\s*:?\s*[_\s.\-–—]*|[_\s.\-–—]+)$/i;
const LETTERS_ONLY = /^\(?[A-Ha-h]\)?(?:\s*(?:,|&|\band\b|;|\/|\+)\s*\(?[A-Ha-h]\)?)*\.?$/i;

const isLetters = (t) => LETTERS_ONLY.test(String(t).trim());
function lev(a, b) { const m = a.length, n = b.length; let prev = Array.from({ length: n + 1 }, (_, j) => j); for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; } return prev[n]; }
/** The answer key is a second reading of the correct choice: when the two differ only slightly, the key's spelling replaces the choice's (fixes reader typos). */
function reconcile(choice, keyText) { const a = normalize(choice.text), b = normalize(keyText); if (a && b && a !== b && lev(a, b) <= Math.max(1, Math.floor(b.length * 0.25))) choice.text = keyText.trim(); }
const KEYLETTER = /^\(?([A-Ha-h])\)?\s*(?:[–—]|-|[.):])\s*(\S.*)$/;
export const lettersOf = (t) => (String(t).replace(/\band\b/gi, ',').match(/[A-Ha-h]/g) || []).map((l) => l.toUpperCase());

/** "12. What is…" -> { num: '12', rest: 'What is…' } */
export function stripNum(text) { const m = NUM_RE.exec(text); return m ? { num: m[1], rest: text.slice(m[0].length).trim() } : { num: null, rest: text.trim() }; }
export function stripChoice(text) { const m = CHOICE_RE.exec(text); return m ? { letter: (m[1] || m[2]).toUpperCase(), rest: text.slice(m[0].length).trim() } : { letter: null, rest: text.trim() }; }
const stripAnswerPrefix = (t) => { const m = ANS_PREFIX.exec(t); return m ? { text: t.slice(m[0].length).trim(), explicit: true } : { text: t.trim(), explicit: false }; };
const stripNotesPrefix = (t) => t.replace(NOTES_PREFIX, '').trim();

/** "A. Alaska B. Hawaii C. Arizona" on one row -> three choices (only when the letters run A, B, C… in order). */
export function splitInlineChoices(text) {
  const re = /(^|\s)\(?([A-Ha-h])[.)]\s+(?=\S)/g; const marks = []; let m;
  while ((m = re.exec(text))) marks.push({ L: m[2].toUpperCase(), at: m.index + m[1].length });
  if (marks.length < 2 || marks[0].at !== 0) return [text];
  for (let i = 1; i < marks.length; i++) if (marks[i].L.charCodeAt(0) !== marks[i - 1].L.charCodeAt(0) + 1) return [text];
  return marks.map((k, i) => text.slice(k.at, i + 1 < marks.length ? marks[i + 1].at : text.length).trim());
}

/** An answer-key line "1. B  2. D  3. A" -> [{ num, text }]. A single answer, numbered or not, gives one entry. */
export function splitKeyEntries(text) {
  const re = /(^|\s)(\d{1,3})\s*(?:[.):\]](?!\d)|-(?=[A-Ha-h]\b)|\.(?=\d+\s*[x×*]\s*\d+\s*=))\s*/g;
  const marks = []; let m;
  while ((m = re.exec(text))) marks.push({ num: m[2], at: m.index + m[1].length, end: m.index + m[0].length });
  if (!marks.length) return [{ num: null, text: text.trim() }];
  const lead = text.slice(0, marks[0].at).trim();
  if (lead) return [{ num: null, text: text.trim() }];   // text before the first number: one ordinary answer
  return marks.map((k, i) => ({ num: k.num, text: text.slice(k.end, i + 1 < marks.length ? marks[i + 1].at : text.length).trim() }));
}

// ---------------------------------------------------------------------------------------------------- reading order
/** Every word of every page in reading order with where it sits. Page `lines` are already in reading order (the reader's, or the text layout's). */
export function flatten(pages) {
  const out = []; let order = 0;
  pages.forEach((page, pi) => page.lines.forEach((line, li) => line.words.forEach((word, wi) => out.push({ word, line, page, pi, li, wi, order: order++ }))));
  return out;
}

const lineH = (line) => Math.max(1e-6, line.box.h);

// ---------------------------------------------------------------------------------------------------- the first sort
/**
 * What a line is, from how it starts. Strong = it starts with a marker we trust (a number, a choice letter, "Answer:", "Explanation:").
 * @returns { cat, strong }
 */
export function classifyLine(text, prevCat = null) {
  const t = text.trim();
  if (!t) return { cat: null, strong: false };
  if (FILLER.test(t)) return { cat: null, strong: false };
  if (NOTES_PREFIX.test(t) && /^(?:explanations?|rationale|notes?)\b/i.test(t)) return { cat: 'notes', strong: true };
  if (ANS_PREFIX.test(t) && /^(?:correct\s+answers?|answers?|ans|solutions?|key)\b/i.test(t)) return t.replace(ANS_PREFIX, '').trim() ? { cat: 'answer', strong: true } : { cat: null, strong: false };   // a bare "Answer key" is a heading
  if (CHOICE_RE.test(t)) { const { rest } = stripChoice(t); if (rest.length > 0) return { cat: prevCat === 'answer' && !/^\s*\(?[A-Ha-h]\)?\s*[.):]/.test(t) ? 'answer' : 'choice', strong: true }; }
  const n = NUM_RE.exec(t);
  if (n) {
    const rest = t.slice(n[0].length).trim();
    const words = rest.split(/\s+/).filter(Boolean).length;
    if (words === 0) return { cat: 'answer', strong: true };
    // "3. B" / "4. 12" / "5. True": a very short numbered line is an answer-key entry, not a question
    if (words <= 2 && !/[?]$/.test(rest) && (prevCat === 'answer' || isLetters(rest) || /^[\d.,/-]+$/.test(rest) || /^(true|false|yes|no)$/i.test(rest))) return { cat: 'answer', strong: true };
    if (/^\s*\d{1,3}\s*[.):]\s*[A-Ha-h]\s*[–—-]\s*\S/.test(t)) return { cat: 'answer', strong: true };   // "4. D – California"
    // an answer key written on one line: "1. B 2. D 3. A"
    if ((t.match(/(?:^|\s)\d{1,3}\s*[.)](?!\d)\s*[A-Ha-h]\b/g) || []).length >= 2 && words <= 14) return { cat: 'answer', strong: true };
    return { cat: 'question', strong: true };
  }
  return { cat: null, strong: false };
}

/**
 * The app's first guess for every page: lines that start with a marker are sorted into categories, and the lines that continue them
 * (a wrapped question, a long choice) follow. Headings, instructions and other text stay unselected for the person to add.
 * @returns Map(wordId -> categoryId)
 */
export function suggestCats(pages) {
  const cats = new Map(); let keyMode = false;   // true once an "Answer Key" heading was seen: later pages of numbered short lines are still the key
  for (const page of pages) {
    // pass 1: what each line is by how it starts
    const cls = page.lines.map((line) => ({ line, text: line.words.map((w) => w.text).join(' ') }));
    let prevCat = null;
    for (const c of cls) { const r = classifyLine(c.text, prevCat); c.cat = r.cat; c.strong = r.strong; prevCat = r.cat; }
    // an answer-key page: a heading such as "Answer Key", or numbered lines that are mostly very short ("1. B", "2. Rome") with no choices or questions marks
    const nums = cls.filter((c) => (c.cat === 'question' || c.cat === 'answer') && NUM_RE.test(c.text));
    const shortOnes = nums.filter((c) => c.text.replace(NUM_RE, '').trim().split(/\s+/).length <= 3 && !/[?]\s*$/.test(c.text));
    const headAt = cls.findIndex((c) => /^\s*(?:answers?(?:\s+key)?|key|solutions?)\s*:?\s*$/i.test(c.text));
    const hasChoices = cls.some((c) => c.cat === 'choice'), hasQ = cls.some((c) => /[?]\s*$/.test(c.text));
    if (headAt >= 0) { for (const c of nums) { if (cls.indexOf(c) > headAt) c.cat = 'answer'; } keyMode = true; }        // everything numbered below an "Answers" heading
    else if (keyMode && !hasChoices && !hasQ) for (const c of nums) c.cat = 'answer';                                       // the key carries on over the page
    else if (nums.length && !hasChoices && !hasQ && shortOnes.length >= 1 && (shortOnes.length === nums.length || (shortOnes.length >= 2 && shortOnes.length / nums.length >= 0.5))) for (const c of nums) c.cat = 'answer';
    if (hasChoices || hasQ) { if (headAt < 0) keyMode = false; }
    // pass 2: the lines that continue a sorted line (a wrapped question, a long choice)
    let prev = null, prevBottom = 0, run = 0;
    for (const c of cls) {
      let cat = c.cat;
      if (cat) run = 0;
      else if (prev && run < 3 && !FILLER.test(c.text) && c.line.box.y - prevBottom < lineH(c.line) * 1.1 && c.text.length > 0 && !/^[A-Z0-9 .:-]{4,}$/.test(c.text)) { cat = prev.cat; run++; }
      else run = 0;
      if (cat) for (const w of c.line.words) cats.set(w.id, cat);
      prev = cat ? { cat } : null; prevBottom = c.line.box.y + c.line.box.h;
    }
  }
  return cats;
}

/**
 * What a box the person drew probably holds. Mixed content (a question with its choices) is sorted line by line (`lineCats`),
 * so one box around a whole question does the job of several; the picker can then flatten it to one category.
 * @param lines [{ id, text }] the lines inside the box, in order
 * @param previous the category of the previous box (for an unsure guess, the next one in the sequence follows)
 * @returns { cat, lineCats: {lineId: cat}|null, confident }
 */
export function guessBox(lines, previous = null) {
  const per = []; let prev = null; let strong = 0;
  for (const l of lines) {
    const c = classifyLine(l.text, prev);
    let cat = c.cat; if (c.strong) strong++;
    if (!cat) cat = prev || null;
    per.push(cat); if (cat) prev = cat;
  }
  const filled = per.map((c) => c || (per.find(Boolean) || null));
  const distinct = [...new Set(filled.filter(Boolean))];
  if (!distinct.length) { return { cat: previous ? ({ question: 'choice', choice: 'answer', answer: 'notes', notes: 'question' }[previous] || 'question') : 'question', lineCats: null, confident: false }; }
  const first = filled.find(Boolean);
  if (distinct.length === 1) return { cat: first, lineCats: null, confident: strong >= Math.ceil(lines.length / 2) || lines.length === 1 && strong === 1 };
  const lc = {}; lines.forEach((l, i) => { if (filled[i]) lc[l.id] = filled[i]; });
  return { cat: first, lineCats: lc, confident: true };
}

// ---------------------------------------------------------------------------------------------------- segments
const joinParts = (parts) => parts.reduce((acc, p) => {
  if (!acc) return p.text;
  return /[A-Za-z]-$/.test(acc) && /^[a-z]/.test(p.text) ? acc.slice(0, -1) + p.text : `${acc} ${p.text}`;
}, '');

/**
 * Groups the selected words into segments: consecutive selected text of one category. A new segment starts at a category change, a page change,
 * a big vertical gap, a new number (question/answer) or a new choice letter (choice/answer).
 * @param cats Map(wordId -> categoryId)
 */
export function buildSegments(pages, cats) {
  const segs = []; let cur = null;
  const close = () => { if (cur) { cur.text = clean(joinParts(cur.parts), 8000); segs.push(cur); cur = null; } };
  for (const page of pages) {
    const pi = pages.indexOf(page);
    for (const line of page.lines) {
      // fragments of this line: consecutive selected words of one category
      const frags = []; let f = null;
      for (const w of line.words) {
        const cat = cats.get(w.id);
        if (!cat) { f = null; continue; }
        if (f && f.cat === cat) f.words.push(w); else { f = { cat, words: [w] }; frags.push(f); }
      }
      frags.forEach((fr, fi) => {
        const text = fr.words.map((w) => w.text).join(' ');
        const startsLine = fr.words[0] === line.words[0];
        let split = !cur || cur.cat !== fr.cat || cur.pi !== pi;
        if (!split) {
          const gap = line.box.y - cur.bottom;
          if (gap > Math.max(cur.lineH, lineH(line)) * 1.7) split = true;
          else if (fr.cat === 'question' && startsLine && (NUM_RE.test(text) || /[?]\s*$/.test(cur.parts[cur.parts.length - 1].text))) split = true;
          else if (fr.cat === 'answer' && (NUM_RE.test(text) || CHOICE_RE.test(text) || ANS_PREFIX.test(text)) && startsLine) split = true;
          else if (fr.cat === 'choice' && CHOICE_RE.test(text) && startsLine) split = true;
          else if (fr.cat === 'notes' && NOTES_PREFIX.test(text) && startsLine) split = true;
        }
        if (split) { close(); cur = { id: `s:${fr.words[0].id}`, cat: fr.cat, parts: [], wordIds: [], pi, pageId: page.id, sourceId: page.sourceId, firstWordId: fr.words[0].id, bottom: 0, lineH: lineH(line), y: line.box.y }; }
        cur.parts.push({ text, lineId: line.id }); cur.wordIds.push(...fr.words.map((w) => w.id));
        cur.bottom = Math.max(cur.bottom, line.box.y + line.box.h); cur.lineH = Math.max(cur.lineH, lineH(line));
      });
    }
  }
  close();
  // un-lettered choices written one per line become one choice per line
  const out = [];
  for (const s of segs) {
    if (s.cat === 'choice' && s.parts.length >= 2 && !CHOICE_RE.test(s.parts[0].text) && s.parts.every((p) => p.text.length <= 60 && !CHOICE_RE.test(p.text))) {
      s.parts.forEach((p, i) => out.push({ ...s, id: `${s.id}#${i}`, parts: [p], text: p.text, wordIds: i === 0 ? s.wordIds : [], firstWordId: s.firstWordId }));
    } else out.push(s);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------- items
const hasAnswer = (it) => (it.choices.length ? it.choices.some((c) => c.correct) : it.answerParts.length > 0);

/** Choices read across two columns arrive as a, c, b, d; a misread letter ("G." for "C.") is put right when exactly the missing letter is free. Sorts in place. */
const LETTER_CONFUSION = { G: 'C', E: 'B' };   // letters a reader mistakes for another ("G." for "C.")
function tidyChoices(item) {
  const cs = item.choices; if (cs.length < 2 || cs.length > 8 || cs.some((c) => !c.letter)) return;
  const exp = 'ABCDEFGH'.slice(0, cs.length).split(''); const have = new Set(cs.map((c) => c.letter)); if (have.size !== cs.length) return;
  const missing = exp.filter((l) => !have.has(l));
  for (const c of cs) { const fix = LETTER_CONFUSION[c.letter]; if (!exp.includes(c.letter) && fix && missing.includes(fix)) { missing.splice(missing.indexOf(fix), 1); c.letter = fix; } }   // only known look-alikes: a short list (a, c, d) is NOT renumbered
  cs.sort((a, b) => a.letter.localeCompare(b.letter));
}
function markLetters(item, letters) {
  tidyChoices(item);
  let missing = [];
  for (const L of letters) { const c = item.choices.find((x) => x.letter === L); if (c) c.correct = true; else missing.push(L); }
  return missing;
}
function applyKeyText(item, text) {
  const { text: t } = stripAnswerPrefix(text);
  if (item.choices.length) {
    if (isLetters(t)) { const miss = markLetters(item, lettersOf(t)); if (miss.length) item.flags.push(`The answer names choice ${miss.join(', ')}, which was not found.`); return; }
    const { letter, rest } = stripChoice(t);
    if (letter) { const c = item.choices.find((x) => x.letter === letter); if (c) { c.correct = true; return; } }
    const km = KEYLETTER.exec(t);   // "B – Sacramento": the letter says which choice; the words only confirm it
    if (km) { const c = item.choices.find((x) => x.letter === km[1].toUpperCase()); if (c) { c.correct = true; reconcile(c, km[2]); return; } const byText = item.choices.find((x) => normalize(x.text) === normalize(km[2])); if (byText) { byText.correct = true; return; } }
    const hit = item.choices.find((c) => normalize(c.text) === normalize(rest || t)); if (hit) { hit.correct = true; return; }
    item.flags.push('The answer could not be matched to a choice.'); item.answerParts.push(t); return;
  }
  // a fill-in equation ("4 x 9 =") whose key restates it ("4 x 9 = 36"): the answer is what comes after the last "="
  const eq = /=\s*$/.test(item.text.trim()) && t.includes('=') ? t.slice(t.lastIndexOf('=') + 1).trim() : '';
  item.answerParts.push(eq || t);
}

/**
 * @param segs     from buildSegments
 * @param opts.overrides  { [itemId]: keyId | null }  the person's own pairing (null = "no answer")
 * @param opts.frozen     Map(itemId -> item)  locked/edited items: used as they are
 * @param opts.deleted    Set(itemId)
 * @param opts.manual     [item]  items typed by hand (always kept)
 * @returns { items, keys, unusedKeys, orphans }
 */
export function buildItems(segs, { overrides = {}, frozen = new Map(), deleted = new Set(), manual = [] } = {}) {
  const live = []; const keys = []; const orphans = [];
  let cur = null, target = null, order = 0;
  segs.forEach((s, si) => {
    const prev = segs[si - 1], next = segs[si + 1];
    const pos = order++;
    if (s.cat === 'question') {
      const { num, rest } = stripNum(s.text);
      cur = { id: `q:${s.firstWordId}`, num, text: rest.replace(/\s*_{2,}\s*$/, ''), choices: [], answerParts: [], notes: [], flags: [], sourceId: s.sourceId, pageId: s.pageId, firstWordId: s.firstWordId, wordIds: [...s.wordIds], pos, how: null, keyId: null };
      live.push(cur); target = { kind: 'item', ref: cur };
    } else if (s.cat === 'choice') {
      if (!cur) { orphans.push(s); return; }
      splitInlineChoices(s.text).forEach((part, pi) => {
        const { letter, rest } = stripChoice(part);
        cur.choices.push({ id: `c:${s.firstWordId}${s.id.includes('#') ? s.id.slice(s.id.indexOf('#')) : ''}${pi ? `~${pi}` : ''}`, letter, text: rest, correct: false });
      });
      cur.wordIds.push(...s.wordIds); target = { kind: 'item', ref: cur };
    } else if (s.cat === 'notes') {
      const t = stripNotesPrefix(s.text);
      if (target) target.ref.notes.push(t); else orphans.push(s);
    } else if (s.cat === 'answer') {
      const entries = splitKeyEntries(s.text);
      entries.forEach((e, ei) => {
        const { text: body, explicit } = stripAnswerPrefix(e.text);
        if (!body) return;   // a heading such as "Answer key"
        const inline = cur && s.sourceId === cur.sourceId && entries.length === 1 && !(e.num != null && target && target.kind === 'key') && (e.num == null || (s.pageId === cur.pageId && (cur.num == null || e.num === cur.num)));
        if (!inline) {
          const k = { id: `k:${s.firstWordId}${entries.length > 1 ? `#${ei}` : ''}`, num: e.num, text: body, notes: [], sourceId: s.sourceId, pageId: s.pageId, firstWordId: s.firstWordId, wordIds: s.wordIds, pos };
          keys.push(k); target = { kind: 'key', ref: k }; return;
        }
        target = { kind: 'item', ref: cur }; cur.wordIds.push(...s.wordIds);
        const t = body;
        const amongChoices = (prev && prev.cat === 'choice') || (next && next.cat === 'choice');
        if (cur.choices.length && isLetters(t)) { const miss = markLetters(cur, lettersOf(t)); if (miss.length) cur.flags.push(`The answer names choice ${miss.join(', ')}, which was not found.`); return; }
        const { letter, rest } = stripChoice(t);
        if (letter && !explicit) {
          const c = cur.choices.find((x) => x.letter === letter);
          if (c) c.correct = true; else cur.choices.push({ id: `c:${s.firstWordId}`, letter, text: rest, correct: true });
          return;
        }
        const hit = cur.choices.find((c) => normalize(c.text) === normalize(t));
        if (hit) { hit.correct = true; return; }
        if (!explicit && amongChoices) { cur.choices.push({ id: `c:${s.firstWordId}`, letter: null, text: t, correct: true }); return; }
        cur.answerParts.push(t);
      });
    }
  });

  for (const it of live) tidyChoices(it);
  // frozen items are used as they are; their keys are spent
  const used = new Set();
  const finalFrozen = new Map();
  for (const it of live) if (frozen.has(it.id)) { const f = frozen.get(it.id); finalFrozen.set(it.id, f); if (f.keyId) used.add(f.keyId); }
  const free = live.filter((it) => !deleted.has(it.id) && !finalFrozen.has(it.id));
  const keyById = new Map(keys.map((k) => [k.id, k]));

  // 1. the person's own pairings
  const none = new Set();
  for (const it of free) if (Object.prototype.hasOwnProperty.call(overrides, it.id)) {
    const kid = overrides[it.id];
    if (kid == null) { none.add(it.id); continue; }
    const k = keyById.get(kid); if (!k || used.has(k.id)) { continue; }
    used.add(k.id); applyKeyText(it, k.text); it.notes.push(...k.notes); it.keyId = k.id; it.how = 'manual';
  }
  const needs = (it) => !none.has(it.id) && !hasAnswer(it) && !it.keyId && !(it.id in overrides);
  const unusedKeys = () => keys.filter((k) => !used.has(k.id));
  // 2. by number, n-th with n-th
  const byNum = (list) => { const m = new Map(); for (const x of list) if (x.num != null) { if (!m.has(x.num)) m.set(x.num, []); m.get(x.num).push(x); } return m; };
  const qn = byNum(free.filter(needs)), kn = byNum(unusedKeys());
  for (const [num, qs] of qn) { const ks = kn.get(num) || []; qs.forEach((it, i) => { const k = ks[i]; if (k) { used.add(k.id); applyKeyText(it, k.text); it.notes.push(...k.notes); it.keyId = k.id; it.how = 'number'; } }); }
  // 2b. by content: an answer key that restates the problem ("7 x 8 = 56" for "7 x 8 =") matches even when its number could not be read
  const squash = (x) => String(x).toLowerCase().replace(/[^a-z0-9=+×*÷/-]/g, '').replace(/×|\*/g, 'x');
  for (const it of free.filter(needs)) {
    const qn = squash(it.text); if (qn.length < 4 || !/[=]/.test(qn)) continue;
    const k = unusedKeys().find((kk) => squash(kk.text).includes(qn) || squash(`${kk.num || ''}${kk.text}`).includes(qn));
    if (k) { used.add(k.id); applyKeyText(it, k.text); it.notes.push(...k.notes); it.keyId = k.id; it.how = 'content'; }
  }
  // 3. in order, only when the leftovers agree in number
  const left = free.filter(needs), lk = unusedKeys();
  if (left.length && left.length === lk.length) left.forEach((it, i) => { const k = lk[i]; used.add(k.id); applyKeyText(it, k.text); it.notes.push(...k.notes); it.keyId = k.id; it.how = 'order'; });

  const toDraft = (it) => {
    const d = { id: it.id, num: it.num, text: it.text, choices: it.choices.map((c) => ({ id: c.id, letter: c.letter, text: c.text, correct: c.correct })), answer: it.choices.length ? '' : clean(it.answerParts.join('\n')), explanation: clean(it.notes.join('\n')),
      keyId: it.keyId, how: it.how || (hasAnswer(it) ? 'inline' : null), pos: it.pos, firstWordId: it.firstWordId, sourceId: it.sourceId, pageId: it.pageId, locked: false, edited: false, manual: false };
    d.problems = [...problemsOf(d), ...it.flags]; return d;
  };
  const items = [];
  for (const it of live) {
    if (deleted.has(it.id)) continue;
    if (finalFrozen.has(it.id)) { items.push({ ...finalFrozen.get(it.id), problems: problemsOf(finalFrozen.get(it.id)) }); continue; }
    items.push(toDraft(it));
  }
  // locked and manual items that no longer exist in the selection stay where they were
  for (const [id, f] of frozen) if (!live.some((x) => x.id === id) && !deleted.has(id) && (f.locked || f.manual)) items.push({ ...f, problems: problemsOf(f) });
  for (const m of manual) if (!items.some((x) => x.id === m.id) && !deleted.has(m.id)) items.push({ ...m, problems: problemsOf(m) });
  items.sort((a, b) => (a.pos ?? 1e9) - (b.pos ?? 1e9));
  return { items, keys: keys.map((k) => ({ ...k, usedBy: (items.find((i) => i.keyId === k.id) || {}).id || null })), unusedKeys: unusedKeys(), orphans };
}

/** Everything in one call from the pages and the resolved categories. */
export function workup(pages, cats, state = {}) { return buildItems(buildSegments(pages, cats), state); }

/** A study-bank question draft -> the final question fields (drops import-only fields). */
export function toQuestionFields(item) {
  return { text: item.text, choices: item.choices.map((c) => ({ text: c.text, correct: c.correct })), answer: item.choices.length ? '' : item.answer, explanation: item.explanation };
}
