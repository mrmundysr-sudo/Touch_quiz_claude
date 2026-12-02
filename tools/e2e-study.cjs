// Browser end-to-end checks for studying and organising: quiz options, timers, feedback modes, retry, remembered settings, flashcard options,
// copying between projects, duplicate / rename / move / delete, folder rules. Run with the dev server up: node tools/e2e-study.cjs
const { chromium } = require('playwright'); const fs = require('fs');
const SHOTS = process.env.SHOTS || '/tmp/claude-0/shots'; const URL_ = process.env.URL || 'http://localhost:5188/'; let failed = 0, passed = 0; const errs = [];
const ok = (c, m) => { c ? passed++ : (failed++, console.log('  FAIL:', m)); }; const section = (s) => console.log('\n' + s);
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }); const p = await ctx.newPage(); globalThis.__p = p;
  p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); }); p.on('pageerror', (e) => errs.push(String(e)));
  await p.addInitScript(() => localStorage.setItem('tq_welcomed', 'true'));
  const T = (id) => `[data-testid="${id}"]`; const click = async (id, i = 0) => { await p.locator(T(id)).nth(i).click(); await p.waitForTimeout(120); };
  const text = (id, i = 0) => p.locator(T(id)).nth(i).innerText(); const count = (id) => p.locator(T(id)).count(); const shot = (n) => p.screenshot({ path: `${SHOTS}/${n}.png` });
  await p.goto(URL_); await p.waitForTimeout(500);
  // seed through the app's own store
  const pid = await p.evaluate(async () => {
    const { ctx } = window.__app; const { newQuestion } = await import('./js/engine/model.js');
    const mc = (t, c) => newQuestion({ text: t, choices: ['One', 'Two', 'Three', 'Four'].map((x, i) => ({ text: x, correct: c.includes(i) })) });
    const qs = [mc('MC question A', [1]), mc('MC question B', [2]), mc('Multi question C', [0, 3]), mc('Multi question D', [1, 2]), newQuestion({ text: 'Open question E', answer: 'alpha' }), newQuestion({ text: 'Open question F', answer: 'beta', explanation: 'Because greek.' })];
    const proj = await ctx.store.createProject('Seed', null, qs); return proj.id;
  });
  await p.evaluate((id) => window.__app.nav.go('project', { id }), pid); await p.waitForTimeout(400);

  section('quiz: types, length, feedback at the end, open answers graded by the student, retry missed');
  await click('start-quiz'); await p.waitForTimeout(400);
  await click('fmt-mc'); await click('fmt-multi');                      // open-ended only
  ok((await text('qz-count')).startsWith('2 questions'), `open-only pool = 2 (got ${await text('qz-count')})`);
  await click('fmt-mc'); await click('fmt-multi'); await click('len-5'); await p.getByText('After the quiz').click(); await p.getByText('Show the answer directly').click();
  ok((await text('qz-count')).startsWith('5 questions'), 'length 5 of 6'); await click('qz-start'); await p.waitForTimeout(300);
  let guard = 0; const picked = [];
  while (!(await count('qz-grade-row')) && !(await count('qz-score')) && guard++ < 12) {
    const kind = await p.locator('[data-testid=qz-card] .badge').first().innerText();
    if (/Open/.test(kind)) { ok(await count('qz-typed') === 0, 'reveal mode: no typing box'); await click('qz-submit'); }
    else { await click('qz-choice', 0); await click('qz-submit'); }
    ok(await count('qz-answer') === 0, 'feedback is held back until the end'); picked.push(kind);
  }
  if (await count('qz-grade-row')) { await shot('90-grade-open'); const n = await count('qz-grade-row'); for (let i = 0; i < n; i++) await click('qz-g-wrong', i); await click('qz-g-done'); }
  await p.waitForSelector(T('qz-score')); await shot('91-results-missed');
  const score = await text('qz-score'); ok(/^\d\/5$/.test(score), `score shown ${score}`); const rows = await count('qz-row'); ok(rows === 5, '5 rows in the breakdown');
  const missed = await p.locator('[data-correct=false]').count(); ok(missed >= 2, `open questions graded wrong are missed (${missed})`);
  await click('qz-only-missed'); ok(await count('qz-row') === missed, 'review missed filters the breakdown');
  await click('qz-retry-btn'); await p.waitForTimeout(400); ok((await text('qz-count')).startsWith(`${missed} question`), 'retry quiz is built from the missed ones'); await click('qz-start'); await p.waitForTimeout(200);
  await p.evaluate(() => window.__app.nav.back()); await p.waitForTimeout(400);

  section('settings are remembered');
  await p.reload(); await p.waitForTimeout(600); await p.evaluate((id) => window.__app.nav.go('project', { id }), pid); await p.waitForTimeout(400); await click('start-quiz'); await p.waitForTimeout(400);
  const fb = await p.locator('.sheet [data-value=end]').getAttribute('aria-checked'); const om = await p.locator('.sheet [data-value=reveal]').getAttribute('aria-checked');
  ok(fb === 'true' && om === 'true', 'feedback and open-ended mode survive a restart'); await shot('92-remembered');

  section('quiz: typed open answers, immediate feedback, per-question timer');
  await p.locator('.sheet [data-value=each]').first().click(); await p.getByText('Type my answer first').click(); await p.locator('.sheet [data-value=each]').nth(1).click().catch(() => {});
  await p.locator('.sheet button[data-value=each]').last().click(); await p.waitForTimeout(150); await p.fill(T('timer-seconds'), '5'); await click('fmt-mc'); await click('fmt-multi'); await click('len-0'); await click('qz-start'); await p.waitForTimeout(300);
  ok(await count('qz-typed') === 1, 'open-ended shows a typing box'); await p.fill(T('qz-typed'), 'ALPHA'); await click('qz-submit'); ok(await count('qz-answer') === 1, 'saved answer shown after typing'); await click('qz-right'); await click('qz-next');
  await p.waitForTimeout(800); const t0 = await text('qz-timer'); ok(/^0:0[0-5]$/.test(t0), `per-question timer counts down (${t0})`);
  await p.waitForTimeout(5600); ok(await count('qz-answer') + await count('qz-score') >= 1, 'time running out submits the question and shows the answer'); await shot('93-timeout');
  await p.evaluate(() => window.__app.nav.back()); await p.waitForTimeout(300);

  section('flashcards: selected only, shuffle, per-card timer');
  await p.evaluate(async (id) => { const { ctx } = window.__app; const pr = ctx.store.project(id); pr.questions.forEach((q, i) => { q.included = i < 3; }); ctx.store.touch(pr); window.__app.nav.go('project', { id }); }, pid); await p.waitForTimeout(500);
  await click('start-flash'); await p.waitForTimeout(400); ok((await text('fl-count')).startsWith('3 cards'), 'selected only: 3 cards'); await p.getByText(/Whole bank/).click(); ok((await text('fl-count')).startsWith('6 cards'), 'whole bank: 6 cards');
  await p.getByText('Selected (3)').click(); await click('fl-shuffle'); await p.locator('.sheet [data-value=each]').click(); await p.fill(T('timer-seconds'), '5'); await click('fl-start'); await p.waitForTimeout(300);
  ok(await count('fl-answer') === 0, 'card starts face down'); await p.waitForTimeout(5600); ok(await count('fl-answer') === 1, 'per-card timer reveals the answer'); await shot('94-flash-timer');
  await p.evaluate(() => window.__app.nav.back()); await p.waitForTimeout(300);

  section('flashcards: type your answer first');
  await p.evaluate(async (id) => { const { ctx } = window.__app; const pr = ctx.store.project(id); pr.questions.forEach((q) => { q.included = !q.choices.length; }); ctx.store.touch(pr); window.__app.nav.go('project', { id }); }, pid); await p.waitForTimeout(500);
  await click('start-flash'); await p.waitForTimeout(400); await click('fl-typefirst'); await p.locator('.sheet [data-value=none]').click(); await click('fl-start'); await p.waitForTimeout(300);
  ok(await count('fl-typed') === 1, 'open-ended card offers a typing box'); await p.fill(T('fl-typed'), 'my guess'); await click('fl-reveal'); ok((await text('fl-mine')).includes('my guess') && await count('fl-answer') === 1, 'typed answer shown next to the saved one');
  await p.evaluate(() => window.__app.nav.back()); await p.waitForTimeout(300);

  section('organise: duplicate, rename, move, folders, copy independence');
  await p.evaluate(() => window.__app.nav.go('home', {}, { root: true })); await p.waitForTimeout(300);
  await click('fab'); await click('add-folder'); await p.fill(T('prompt-input'), 'Term 1'); await click('prompt-ok'); await p.waitForTimeout(300);
  await p.locator('[aria-label="More for Seed"]').click(); await p.getByText('Duplicate').click(); await p.waitForTimeout(400); ok(await count('project-row') === 2, 'duplicate adds a project');
  await p.locator('[aria-label="More for Seed copy"]').click(); await p.getByText('Rename').click(); await p.fill(T('prompt-input'), 'Seed B'); await click('prompt-ok'); await p.waitForTimeout(300); ok(await p.getByText('Seed B').count() >= 1, 'rename');
  await p.locator('[aria-label="More for Seed B"]').click(); await p.getByText('Move…').click(); await p.waitForTimeout(300); await click('folder-choice', 1); await p.waitForTimeout(300); ok(await count('project-row') === 1, 'moved into the folder');
  // nested subfolder + cannot move folder into itself
  await click('folder-row'); await p.waitForTimeout(300); await click('fab'); await click('add-folder'); await p.fill(T('prompt-input'), 'Week 1'); await click('prompt-ok'); await p.waitForTimeout(300);
  ok(await count('folder-row') === 1, 'subfolder created inside a folder'); await p.evaluate(() => window.__app.nav.go('home', {}, { root: true })); await p.waitForTimeout(300);
  await p.locator('[aria-label="More for Term 1"]').click(); await p.getByText('Move…').click(); await p.waitForTimeout(300); const choices = await count('folder-choice'); ok(choices === 1, `a folder cannot be moved into itself or its own subfolder (${choices} targets)`); await p.keyboard.press('Escape'); await p.mouse.click(190, 60); await p.waitForTimeout(300);
  // copy questions from Seed into a new project; editing the copy does not touch the original
  await click('fab'); await click('add-project'); await p.fill(T('np-title'), 'Copies'); await click('src-copy'); await p.waitForTimeout(300); await p.locator(T('copy-project')).filter({ hasText: 'Seed' }).first().click(); await p.waitForTimeout(300);
  await click('copy-q', 0); await click('copy-q', 4); await click('copy-done'); await p.waitForTimeout(300); ok((await text('copied-row')).includes('2 questions'), 'two questions copied'); await click('np-go'); await p.waitForTimeout(600);
  ok((await text('stat-questions')) === '2', 'new project has the copies');
  await p.evaluate(async () => { const { ctx } = window.__app; const c = ctx.store.all().find((x) => x.title === 'Copies'); c.questions[0].text = 'CHANGED'; c.questions[0].stats.right = 9; ctx.store.touch(c); });
  const orig = await p.evaluate(() => { const s = window.__app.ctx.store.all().find((x) => x.title === 'Seed'); return [s.questions[0].text, s.questions[0].stats.right]; }); ok(orig[0] === 'MC question A' && orig[1] === 0, 'editing a copy never changes the original');
  await p.evaluate(() => window.__app.nav.go('home', {}, { root: true })); await p.waitForTimeout(300);
  await p.locator('[aria-label="More for Term 1"]').click(); await p.getByText('Delete…').click(); await click('confirm-ok'); await p.waitForTimeout(400);
  ok(await p.evaluate(() => !window.__app.ctx.store.all().some((x) => x.title === 'Seed B')), 'deleting a folder deletes the projects inside it');

  section('accessibility: touch targets and names');
  await p.evaluate((id) => window.__app.nav.go('project', { id }), pid); await p.waitForTimeout(400);
  const small = await p.evaluate(() => [...document.querySelectorAll('button, [role=button], input, select')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.width < 40 || r.height < 40) && e.type !== 'hidden'; }).map((e) => (e.getAttribute('aria-label') || e.textContent || e.className).slice(0, 30)));
  ok(small.length === 0, `all controls >= 40px: ${small}`);
  const unnamed = await p.evaluate(() => [...document.querySelectorAll('button')].filter((e) => !(e.getAttribute('aria-label') || e.textContent.trim())).length); ok(unnamed === 0, `every button has a name (${unnamed} without)`);
  console.log(`\n${passed} passed, ${failed} failed; console errors: ${errs.length}`); if (errs.length) console.log(errs.slice(0, 5)); await b.close(); process.exit(failed || errs.length ? 1 : 0);
})().catch(async (e) => { console.error('E2E crashed:', String(e).slice(0, 500)); try { await globalThis.__p.screenshot({ path: `${process.env.SHOTS || '/tmp/claude-0/shots'}/crash2.png` }); } catch {} process.exit(2); });
