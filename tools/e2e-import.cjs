// End-to-end checks for the import workup edge cases: web pages, manual questions (handwriting), correcting and locking pairings, un-matched answers,
// select none / undo, leaving without adding, and that nothing is stored until Add. Run with the dev server up.
const { chromium } = require('playwright'); const SHOTS = process.env.SHOTS || '/tmp/claude-0/shots'; let failed = 0, passed = 0; const errs = [];
const ok = (c, m) => { c ? passed++ : (failed++, console.log('  FAIL:', m)); }; const section = (s) => console.log('\n' + s);
const HTML = `<html><head><title>Practice Test</title><style>.x{}</style><script>var a=1</script></head><body><nav>Home | About</nav><h1>Practice test</h1>
<ol><li>What is 2+2?</li><li>Name a primary colour.</li></ol><h2>Answers</h2><ol><li>4</li><li>Red</li></ol><footer>Copyright</footer></body></html>`;
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 }); const p = await ctx.newPage(); globalThis.__p = p;
  p.on('console', (m) => { if (m.type() === 'error' && !/status of 403/.test(m.text())) errs.push(m.text()); }); p.on('pageerror', (e) => errs.push(String(e)));
  await p.route('https://quiz.example.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: HTML, headers: { 'access-control-allow-origin': '*' } }));
  await p.route('https://blocked.example.com/**', (r) => r.fulfill({ status: 403, body: 'no' , headers: { 'access-control-allow-origin': '*' } }));
  await p.addInitScript(() => localStorage.setItem('tq_welcomed', 'true'));
  const T = (id) => `[data-testid="${id}"]`; const click = async (id, i = 0) => { await p.locator(T(id)).nth(i).click(); await p.waitForTimeout(150); };
  const text = (id, i = 0) => p.locator(T(id)).nth(i).innerText(); const count = (id) => p.locator(T(id)).count(); const shot = (n) => p.screenshot({ path: `${SHOTS}/${n}.png` });
  const nQ = () => p.evaluate(() => window.__app.ctx.store.all().reduce((a, x) => a + x.questions.length, 0));
  await p.goto('http://localhost:5188/'); await p.waitForTimeout(500);

  section('web page import (numbered lists keep their numbers)');
  await click('empty-new'); await p.fill(T('np-title'), 'Web'); await click('src-web'); await p.fill(T('prompt-input'), 'quiz.example.com/practice'); await click('prompt-ok'); await p.waitForSelector(T('src-row'), { timeout: 8000 });
  await click('np-go'); await p.waitForTimeout(800); await click('wk-tab-text'); await shot('95-web-text');
  ok(await count('wk-item') === 2, `2 questions from the web page (got ${await count('wk-item')})`); const sts = await p.locator(T('it-status')).allInnerTexts(); ok(sts.every((s) => /number/i.test(s)), `answers matched by number: ${sts}`);
  ok(await nQ() === 0, 'nothing is stored before Accept');

  section('correcting a pairing');
  await click('it-change', 0); await p.waitForTimeout(300); await shot('96-change-pairing'); await p.locator(T('pair-choice')).nth(1).click(); await p.waitForTimeout(300);
  const a0 = await p.locator(T('it-answer')).nth(0).inputValue(), a1 = await p.locator(T('it-answer')).nth(1).inputValue(); ok(a0 === 'Red' && a1 === '', `swapped answer lands on question 1 and frees question 2 (${a0}|${a1})`);
  ok((await text('it-status', 1)).length > 0 && (await p.locator('.it.problem').count()) === 1, 'question 2 now shows it needs an answer'); ok(await count('wk-unmatched') === 1, 'the freed answer shows under "Answers not matched"');
  await p.locator('#app .small-btn', { hasText: 'Assign to…' }).first().click(); await p.waitForTimeout(250); await p.locator('.sheet .menu-item').nth(1).click(); await p.waitForTimeout(250);
  ok((await p.locator(T('it-answer')).nth(1).inputValue()) === '4', 'assign puts the answer on the chosen question');
  await p.locator(T('it-change')).nth(0).click(); await p.waitForTimeout(250); await p.locator(T('pair-choice')).nth(0).click(); await p.waitForTimeout(250); await p.locator(T('it-change')).nth(1).click(); await p.waitForTimeout(250); await p.locator(T('pair-choice')).nth(1).click(); await p.waitForTimeout(250);
  ok((await p.locator(T('it-answer')).nth(0).inputValue()) === '4' && (await p.locator(T('it-answer')).nth(1).inputValue()) === 'Red', 'corrected back by hand');

  section('lock survives a change of selection; manual (handwritten) question; undo');
  await click('wk-lock'); ok(await p.locator('.it.locked').count() === 2, 'both locked'); await click('wk-tab-source'); await click('wk-more'); await click('wk-clear'); await click('wk-tab-text'); await p.waitForTimeout(250);
  ok(await count('wk-item') === 2, 'locked pairings stay after Select none'); await click('wk-tab-source'); await click('wk-undo'); await click('wk-tab-text');
  await click('wk-add-manual'); await p.waitForTimeout(300); const ti = p.locator(T('it-text')).last(); await ti.fill('What is H2O?'); await p.locator(T('it-answer')).last().fill('Water'); await p.locator(T('it-notes')).last().click(); await p.waitForTimeout(250);
  ok(await count('wk-item') === 3, 'typed question added'); ok((await text('wk-accept')).includes('3 questions'), `button says 3 questions (${await text('wk-accept')})`);
  await click('lock-btn', 0); ok(await p.locator('.it.locked').count() === 1, 'one pairing unlocked individually');
  await click('wk-accept'); await p.waitForTimeout(700); ok((await text('stat-questions')) === '3', 'accepted into the new project'); ok(await nQ() === 3, 'exactly 3 stored');

  section('leaving without adding stores nothing');
  await p.evaluate(() => window.__app.nav.go('home', {}, { root: true })); await p.waitForTimeout(300); await click('fab'); await click('add-project'); await p.fill(T('np-title'), 'Discard'); await click('src-text'); await p.fill(T('paste-field'), '1. Q one?\nAnswer: A one'); await click('paste-add'); await click('np-go'); await p.waitForTimeout(500);
  await click('wk-more'); await click('wk-clear'); await p.locator('[aria-label=Back]').first().click(); await p.waitForTimeout(250);
  if (await count('confirm-ok')) await click('confirm-ok'); await p.waitForTimeout(400); ok(await p.evaluate(() => !window.__app.ctx.store.all().some((x) => x.title === 'Discard')), 'no project created');
  section('a blocked page gives a plain message'); await click('fab'); await click('add-project'); await p.fill(T('np-title'), 'X'); await click('src-web'); await p.fill(T('prompt-input'), 'https://blocked.example.com/a'); await click('prompt-ok'); await p.waitForTimeout(900);
  ok(/does not allow|could not be loaded/i.test(await p.locator('.snack').innerText()), 'blocked page message');
  console.log(`\n${passed} passed, ${failed} failed; console errors: ${errs.length}`); if (errs.length) console.log(errs.slice(0, 5)); await b.close(); process.exit(failed || errs.length ? 1 : 0);
})().catch(async (e) => { console.error('E2E crashed:', String(e).slice(0, 500)); try { await globalThis.__p.screenshot({ path: `${process.env.SHOTS || '/tmp/claude-0/shots'}/crash3.png` }); } catch {} process.exit(2); });
