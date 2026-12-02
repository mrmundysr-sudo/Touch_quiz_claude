// Browser end-to-end check (phone-size Chromium). The on-device text reader is replaced by a mock that returns the recorded
// recognition results in tests/fixtures; everything else is the real app. Run: node tools/serve.mjs & node tools/e2e.cjs
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const FX = path.join(__dirname, '..', 'tests', 'fixtures'); const SHOTS = process.env.SHOTS || '/tmp/claude-0/shots'; fs.mkdirSync(SHOTS, { recursive: true });
const URL_ = process.env.URL || 'http://localhost:5188/';
let failed = 0, passed = 0; const errs = [];
const ok = (c, m) => { if (c) { passed++; } else { failed++; console.log('  FAIL:', m); } };
const section = (s) => console.log('\n' + s);

(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, acceptDownloads: true }); const p = await ctx.newPage(); globalThis.__p = p;
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', (e) => errs.push(String(e)));
  const quiz = JSON.parse(fs.readFileSync(path.join(FX, 'quiz-page.json'))), key = JSON.parse(fs.readFileSync(path.join(FX, 'key-page.json')));
  await p.addInitScript(([q, k]) => { window.__ocrQueue = []; window.__fx = { 'quiz-page': q, 'key-page': k }; window.__QUIZ_NATIVE__ = { recognize: async () => { const n = window.__ocrQueue.shift(); return window.__fx[n]; }, purgeTemp: async () => { window.__purged = (window.__purged || 0) + 1; } }; }, [quiz, key]);
  const T = (id) => `[data-testid="${id}"]`; const click = async (id, i = 0) => { await p.locator(T(id)).nth(i).click(); await p.waitForTimeout(150); };
  const shot = (n) => p.screenshot({ path: `${SHOTS}/${n}.png` }); const text = (id, i = 0) => p.locator(T(id)).nth(i).innerText();
  const count = (id) => p.locator(T(id)).count();
  await p.goto(URL_); await p.waitForTimeout(600);

  section('first launch'); ok(await count('welcome') === 1, 'welcome shown'); await click('welcome-ok'); await p.waitForTimeout(300);

  section('new project from pasted text');
  await click('empty-new'); await p.fill(T('np-title'), 'Geography'); await click('src-text');
  await p.fill(T('paste-field'), 'World capitals\n\n1. What is the capital of France?\nAnswer: Paris\n2. Which river flows through Cairo?\nAnswer: The Nile\nExplanation: It runs the length of Egypt.\n3. Which are Scandinavian countries?\nA. Norway\nB. Spain\nC. Sweden\nD. Italy\nAnswer: A, C');
  await click('paste-add'); await click('np-go'); await p.waitForTimeout(700); await shot('10-workup-source');
  ok(await count('wk') === 1, 'workup opens');
  await click('wk-tab-text'); await p.waitForTimeout(300); await shot('11-workup-text');
  ok(await count('wk-item') === 3, `3 items found (got ${await count('wk-item')})`);
  ok((await p.locator(T('it-text')).first().inputValue()) === 'What is the capital of France?', 'first question text, number stripped');
  ok((await p.locator(T('it-answer')).first().inputValue()) === 'Paris', 'first answer');
  ok((await p.locator(T('it-notes')).nth(1).inputValue()).startsWith('It runs'), 'explanation attached');
  ok(await p.locator(T('it-tick')).evaluateAll((els) => els.filter((e) => e.classList.contains('on')).length) === 2, 'two correct choices (A and C)');
  await click('wk-lock'); ok(await p.locator('.it.locked').count() === 3, 'lock all locks the 3 pairings'); await shot('12-locked');
  await click('wk-accept'); await p.waitForTimeout(700);
  ok((await text('stat-questions')) === '3', 'project has 3 questions'); await shot('13-project');
  ok((await p.evaluate(() => window.__purged || 0)) >= 1, 'native temp files purged on accept');

  section('second project from two photos: questions + separate answer key');
  await p.evaluate(() => window.__app.nav.go('home', {}, { root: true })); await p.waitForTimeout(400);
  await click('fab'); await click('add-project'); await p.fill(T('np-title'), 'Biology 4');
  await p.evaluate(() => { window.__ocrQueue.push('quiz-page', 'key-page'); });
  let fc = p.waitForEvent('filechooser'); await click('src-photo'); await (await fc).setFiles([path.join(FX, 'quiz-page.png'), path.join(FX, 'key-page.png')]); await p.waitForSelector(T('src-row'), { timeout: 8000 });
  ok(await count('src-row') === 1, 'one source row (2 pictures)'); await shot('20-hub');
  await click('np-go'); await p.waitForTimeout(1200); await shot('21-photo-source');
  await click('wk-tab-text'); await p.waitForTimeout(300); await shot('22-photo-text');
  ok(await count('wk-item') === 3, `3 items from the photos (got ${await count('wk-item')})`);
  const statuses = await p.locator(T('it-status')).allInnerTexts(); ok(statuses.every((s) => /number/i.test(s)), `all matched by number: ${statuses}`);
  const ticks = await p.locator('.it').evaluateAll((els) => els.map((e) => [...e.querySelectorAll('[data-testid=it-tick]')].map((t) => t.classList.contains('on') ? 1 : 0).join('')));
  ok(ticks[0] === '0100' && ticks[1] === '0101', `choices marked from the key: ${ticks}`);
  ok((await p.locator(T('it-answer')).first().inputValue()).includes('Plants make food'), 'open answer from the key');
  await click('wk-tab-source'); await p.waitForTimeout(300);
  // deselect with a right-to-left swipe, then select again with left-to-right
  const swipe = async (from, to) => { await p.mouse.move(from.x, from.y); await p.mouse.down(); for (let i = 1; i <= 12; i++) await p.mouse.move(from.x + ((to.x - from.x) * i) / 12, from.y + ((to.y - from.y) * i) / 12); await p.mouse.up(); await p.waitForTimeout(250); };
  const wordBox = async (needle) => p.evaluate((n) => { const els = [...document.querySelectorAll('.w')].filter((e) => e.textContent === n); const r = els[0].getBoundingClientRect(); return { x: r.left, y: r.top + r.height / 2, w: r.width }; }, needle);
  const selCount = () => p.evaluate(() => document.querySelectorAll('.w.sel').length);
  const before = await selCount(); const tri = await wordBox('Nucleus');
  await swipe({ x: tri.x + tri.w + 8, y: tri.y }, { x: tri.x - 40, y: tri.y }); const after = await selCount(); ok(after < before, `swipe right-to-left deselects (${before} -> ${after})`);
  await p.click(T('wk-undo')); await p.waitForTimeout(200); ok(await selCount() === before, 'undo restores the selection');
  // box tool
  await click('wk-box'); const a = await wordBox('Biology'); const c = await wordBox('Review');
  await p.mouse.move(a.x - 10, a.y - 14); await p.mouse.down(); await p.mouse.move(c.x + c.w + 10, c.y + 16, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(300); await shot('23-box-picker');
  ok(await p.locator(T('wk-picker')).isVisible(), 'category picker appears after a box');
  const lab0 = await text('wk-picker-label'); await p.click('.picker .pill:last-child'); await p.waitForTimeout(150); ok((await text('wk-picker-label')) !== lab0, 'picker steps the category');
  await click('wk-undo'); await click('wk-undo'); ok(await selCount() === before, 'undo removes the box and category change');
  await click('wk-lock'); await click('wk-accept'); await p.waitForTimeout(800);
  ok((await text('stat-questions')) === '3', 'Biology project has 3 questions');

  section('flashcards');
  await click('start-flash'); await p.waitForTimeout(400); await shot('30-flash-setup'); await click('fl-start'); await p.waitForTimeout(300);
  ok((await text('fl-progress')).startsWith('1 of'), 'flashcards start'); const q1 = await text('fl-q');
  await click('fl-choice', 1); await click('fl-reveal'); await shot('31-flash-revealed'); ok(await count('fl-answer') === 1, 'answer revealed');
  await click('fl-review'); await p.waitForTimeout(200); ok((await text('fl-progress')).includes('2 of 4'), 'Review again adds the card back to the session and moves on');
  for (let i = 0; i < 3; i++) { await click('fl-reveal'); await click('fl-got'); }
  await p.waitForSelector(T('fl-summary')); await shot('32-flash-summary'); ok(true, 'session reaches its summary after the repeat'); await click('fl-done'); await p.waitForTimeout(400);
  console.log('first card was:', q1.slice(0, 40));

  section('quiz');
  await click('start-quiz'); await p.waitForTimeout(400); await shot('40-quiz-setup'); await click('qz-start'); await p.waitForTimeout(300);
  for (let i = 0; i < 3; i++) {
    const kind = await p.locator('[data-testid=qz-card] .badge').first().innerText();
    if (/Open/.test(kind)) { if (await count('qz-typed')) await p.fill(T('qz-typed'), 'plants make food from light'); await click('qz-submit'); await shot('41-quiz-open-feedback'); await click('qz-right'); }
    else { await click('qz-choice', 1); if (/Multiple correct/.test(kind)) await click('qz-choice', 3); await click('qz-submit'); if (i === 0) await shot('41-quiz-feedback'); }
    await click('qz-next'); await p.waitForTimeout(150);
  }
  await p.waitForSelector(T('qz-score')); await shot('42-quiz-results'); ok((await count('qz-row')) === 3, 'breakdown has 3 rows'); console.log('score', await text('qz-score'));
  ok((await text('qz-score')) === '3/3', 'all three answered correctly');
  await click('qz-done'); await p.waitForTimeout(300);
  ok((await text('stat-correct')) !== '–', 'progress is kept on the project');

  section('choose questions');
  await click('open-select'); await p.waitForTimeout(300); await shot('50-select');
  ok((await text('sel-count')).startsWith('3 of 3'), 'all included by default'); await click('sel-led', 0); ok((await text('sel-count')).startsWith('2 of 3'), 'LED toggles one off');
  await p.selectOption(T('sel-sort'), 'wrong'); await p.waitForTimeout(150); ok(await count('sel-row') === 3, 'sorting keeps rows');
  await click('sel-none'); ok((await text('sel-count')).startsWith('0 of 3'), 'none'); await click('sel-box');
  const r0 = await p.locator(T('sel-row')).nth(0).boundingBox(), r1 = await p.locator(T('sel-row')).nth(1).boundingBox();
  await p.mouse.move(30, r0.y + 8); await p.mouse.down(); await p.mouse.move(360, r1.y + 20, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(250); await shot('51-select-box');
  await click('sel-include'); ok((await text('sel-count')).startsWith('2 of 3'), 'box includes the questions it touches');
  const r2 = await p.locator(T('sel-row')).nth(2).boundingBox(); await swipe({ x: 120, y: r2.y + 30 }, { x: 330, y: r2.y + 32 }); ok((await text('sel-count')).startsWith('3 of 3'), 'swipe right includes a row');
  await swipe({ x: 330, y: r2.y + 30 }, { x: 100, y: r2.y + 32 }); ok((await text('sel-count')).startsWith('2 of 3'), 'swipe left excludes a row');
  await p.evaluate(() => window.__app.nav.back()); await p.waitForTimeout(300);

  section('manual question, project search, edit'); await click('add-questions'); await click('add-manual'); await p.fill(T('ed-text'), 'Capital of Peru?'); await p.fill(T('ed-answer'), 'Lima'); await click('ed-save'); await p.waitForTimeout(300);
  ok((await text('stat-questions')) === '4', 'manual add'); await p.fill(T('proj-search'), 'peru'); await p.waitForTimeout(150); ok(await count('q-row') === 1, 'project search finds it'); await p.fill(T('proj-search'), 'france'); ok(await count('q-row') === 0, 'search is limited to this project');
  await p.fill(T('proj-search'), '');

  section('share file round trip');
  await click('proj-more'); const dl = p.waitForEvent('download'); await p.getByText('Share project…').click(); const d = await dl; const f = await d.path(); const doc = JSON.parse(fs.readFileSync(f, 'utf8'));
  ok(doc.format === 'touchquiz-project' && doc.questions.length === 4 && Object.keys(doc).sort().join() === 'format,questions,title,version', 'exported file has only title + bank'); ok(!/stats|right|included/.test(fs.readFileSync(f, 'utf8')), 'no progress in the file'); ok(d.suggestedFilename().endsWith('.touchquiz'), 'file name');
  fs.copyFileSync(f, '/tmp/claude-0/shared.touchquiz');
  await p.evaluate(() => window.__app.nav.go('home', {}, { root: true })); await p.waitForTimeout(300);
  await click('fab'); fc = p.waitForEvent('filechooser'); await p.getByText('Open a project file…').click(); await (await fc).setFiles('/tmp/claude-0/shared.touchquiz'); await p.waitForSelector(T('receive-add')); await shot('60-receive');
  ok((await text('receive-summary')).includes('4 questions'), 'receive preview'); await click('receive-where'); await p.waitForTimeout(300);
  await click('folder-new'); await p.fill(T('prompt-input'), 'Shared'); await click('prompt-ok'); await p.waitForTimeout(300); await click('folder-choice', 1); await p.waitForTimeout(300);
  await click('receive-add'); await p.waitForTimeout(600); ok((await text('stat-questions')) === '4', 'received project is a normal local project');

  section('folders, move, search');
  await p.evaluate(() => window.__app.nav.go('home', {}, { root: true })); await p.waitForTimeout(300); await shot('70-home');
  ok(await count('folder-row') === 1 && await count('project-row') === 2, 'tree: 1 folder + 2 projects at top');
  await p.fill(T('home-search'), 'peru'); await p.waitForTimeout(200); ok(await count('global-hit') >= 1, 'global search finds questions in other projects'); await p.fill(T('home-search'), '');
  await click('folder-row'); await p.waitForTimeout(300); ok(await count('project-row') === 1, 'project lives inside the folder'); await shot('71-folder');

  section('themes'); await p.evaluate(() => window.__app.nav.go('settings')); await p.waitForTimeout(300);
  for (const t of ['DARK', 'BERRY', 'GARDEN', 'HARVEST']) { await click(`theme-${t}`); await p.waitForTimeout(150); await shot(`80-theme-${t}`); }
  await click('theme-LIGHT');

  console.log(`\n${passed} passed, ${failed} failed; console errors: ${errs.length}`); if (errs.length) console.log(errs.slice(0, 5));
  await b.close(); process.exit(failed || errs.length ? 1 : 0);
})().catch(async (e) => { console.error('E2E crashed:', String(e).slice(0, 400)); try { await globalThis.__p.screenshot({ path: `${SHOTS}/crash.png` }); } catch {} process.exit(2); });
