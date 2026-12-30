// Drives the real app in a real browser, with stand-ins for Google and the
// app stores (test/fakes). Run: npm run test:app
// Set SHOTS=folder to save screenshots.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { startSite } from './site.mjs';

const { base, stop } = await startSite('fake');
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const shots = process.env.SHOTS;
if (shots) await mkdir(shots, { recursive: true });

let passed = 0;
async function scenario(name, params, run, time = '2027-02-03T07:45:00') {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const errors = [];
  const outside = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('request', (q) => { if (!q.url().startsWith(base) && !/^(data|blob):/.test(q.url())) outside.push(q.url()); });
  page.on('dialog', (d) => d.accept());
  await page.clock.install({ time: new Date(time) });
  await page.goto(base + params);
  const shot = async (n) => { if (shots) { await page.waitForTimeout(350); await page.screenshot({ path: join(shots, `${n}.png`) }); } };
  try {
    await run(page, shot);
    assert.deepEqual(errors, [], 'no errors in the console');
    assert.deepEqual(outside, [], 'nothing loaded from other websites');
    passed++;
    console.log(`ok   ${name}`);
  } catch (e) {
    console.log(`FAIL ${name}\n     ${e.message.split('\n').slice(0, 6).join('\n     ')}\n     ${errors.join(' | ')}`);
    if (shots) await page.screenshot({ path: join(shots, `FAIL-${name.replace(/\W+/g, '-')}.png`) });
    process.exitCode = 1;
  }
  await ctx.close();
}
const db = (page, path) => page.evaluate((p) => { const v = window.__db.get(p); return v && JSON.parse(JSON.stringify(v)); }, path);
const FAMILY = 'families/uidmumexamplecom';
async function signUp(page) {
  await page.click('#auth-toggle-btn');
  await page.fill('#auth-email', 'mum@example.com');
  await page.fill('#auth-password', 'secret123');
  await page.check('#auth-consent');
  await page.click('#auth-submit-btn');
  await page.waitForSelector('#setup-name');
}
async function setUp(page, name = 'Ava') {
  await signUp(page);
  await page.fill('#setup-name', name);
  await page.click('#setup-next');
  await page.click('#setup-done');
  await page.click('#setup-skip');
}
async function passGate(page) {
  const [, a, b] = (await page.textContent('#gate-overlay p')).match(/(\d+) × (\d+)/);
  await page.fill('#gate-answer', String(a * b));
  await page.click('#gate-ok');
}
const menu = async (page, id) => { await page.click('#settings-btn'); await page.click(id); };

await scenario('sign-up needs consent and records it', '?free', async (page, shot) => {
  await page.click('#auth-toggle-btn');
  await page.fill('#auth-email', 'mum@example.com');
  await page.fill('#auth-password', 'secret123');
  await page.click('#auth-submit-btn');
  assert.match(await page.textContent('#auth-error'), /Tick the box/);
  await shot('01-signup');
  await page.check('#auth-consent');
  await page.click('#auth-submit-btn');
  await page.waitForSelector('#setup-name');
  const fam = await db(page, FAMILY);
  assert.equal(fam.tier, 'free');
  assert.ok(fam.consent.version && fam.consent.at);
});

await scenario('setup builds the list the parent picked', '?free', async (page, shot) => {
  await signUp(page);
  await page.fill('#setup-name', 'Ava');
  await shot('02-setup-name');
  await page.click('#setup-next');
  await page.click('[data-id="bedtime"]');
  await shot('03-setup-routine');
  await page.click('#setup-done');
  await page.waitForSelector('#setup-skip');
  await shot('04-setup-ready');
  await page.click('#setup-skip');
  assert.equal(await page.locator('.task-card').count(), 10);
  assert.equal(await page.textContent('#child-name-display'), 'Ava');
  const fam = await db(page, FAMILY);
  assert.equal('setupPending' in fam, false);
  await shot('05-parent-home');
});

await scenario('free plan edits missions but stops at the limit', '?free', async (page) => {
  await setUp(page);
  await page.click('#edit-tasks-btn');
  for (let i = 0; i < 5; i++) await page.click('#builder-add-btn');
  await page.locator('[data-field="title"]').first().fill('Feed the dog');
  await page.click('#builder-add-btn');
  assert.match(await page.textContent('#premium-sheet'), /holds 10 missions/);
  await page.click('#close-upgrade-btn');
  await page.click('#builder-save-btn');
  await page.waitForSelector('.task-card >> text=Feed the dog');
});

await scenario('web beta unlocks everything, with no switch in the menu', '', async (page) => {
  await setUp(page);
  assert.match(await page.textContent('#tier-banner-premium'), /Beta/);
  await page.click('#settings-btn');
  assert.equal(await page.locator('text=switch Premium').count(), 0);
});

await scenario('hand to kid locks the parent out until the sum is right', '?free', async (page, shot) => {
  await setUp(page);
  await page.click('#kid-view-btn');
  await page.click('#kid-tour-skip');
  assert.equal(await page.isVisible('#settings-btn'), false);
  assert.equal(await page.isVisible('#edit-tasks-btn'), false);
  await page.locator('.task-card').first().click();
  await shot('06-kid-view');
  await page.reload();
  await page.waitForSelector('.task-card');
  assert.equal(await page.isVisible('#settings-btn'), false, 'still locked after a restart');
  await page.click('#leave-kid-view-btn');
  await shot('07-gate');
  await page.fill('#gate-answer', '1');
  await page.click('#gate-ok');
  assert.equal(await page.isVisible('#settings-btn'), false, 'wrong answer stays locked');
  await passGate(page);
  await page.waitForSelector('#settings-btn');
});

await scenario('ticking saves today without touching other days', '?free', async (page) => {
  await setUp(page);
  const id = (await db(page, FAMILY)).activeChildId;
  await page.evaluate(([p]) => window.__db.set(p, { logs: { '2027-02-01': { tasks: { x: true } } }, points: 40 }), [`${FAMILY}/childLogs/${id}`]);
  await page.locator('.task-card').first().click();
  await page.waitForTimeout(100);
  const log = await db(page, `${FAMILY}/childLogs/${id}`);
  assert.deepEqual(log.logs['2027-02-01'], { tasks: { x: true } });
  assert.equal(Object.values(log.logs['2027-02-03'].tasks).filter(Boolean).length, 1);
});

await scenario("kid's code needs a confirmed email, then links a device", '?free', async (page, shot) => {
  await setUp(page);
  await menu(page, '#menu-link-code-btn');
  assert.match(await page.textContent('.modal-sheet'), /Confirm your email/);
  await page.evaluate(() => window.__fake.verify('mum@example.com'));
  await page.click('#confirmed-btn');
  await page.click('#generate-code-btn');
  await page.waitForFunction(() => /^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(document.getElementById('link-code-value').textContent));
  const code = await page.textContent('#link-code-value');
  await shot('08-code');
  await page.click('#close-link-code-btn');
  await menu(page, '#sign-out-btn');
  await page.click('#kid-mode-btn');
  await page.fill('#kid-code-input', code.toLowerCase());
  await shot('09-kid-code');
  await page.click('#kid-submit-btn');
  await page.waitForSelector('.task-card');
  assert.equal(await page.isVisible('#settings-btn'), false);
  assert.equal(await page.isVisible('#leave-kid-view-btn'), false, "a kid's own device has no way into parent mode");
});

await scenario('buying Premium on iPhone', '?native=ios', async (page, shot) => {
  await setUp(page);
  await page.waitForSelector('#buy-btn');
  const text = await page.textContent('#premium-sheet');
  assert.match(text, /\$79\.99/);
  assert.match(text, /Free for 7 days, then \$79\.99 a year/);
  assert.match(text, /Renews automatically\. Cancel any time/);
  await shot('10-premium');
  await page.evaluate(() => { window.__native.cancel = true; });
  await page.click('#buy-btn');
  await passGate(page);
  await page.waitForSelector('#buy-btn:not([disabled])');
  assert.equal(await page.isVisible('#bonus-section'), false);
  await page.evaluate(() => { window.__native.cancel = false; });
  await page.click('[data-plan="monthly"]');
  await page.click('#buy-btn');
  await passGate(page);
  await page.waitForSelector('#bonus-section:not(.hidden)');
  assert.equal(await page.evaluate(() => window.__native.bought), 'monthly');
  assert.equal(await page.evaluate(() => window.__native.customer), 'uidmumexamplecom');
  await shot('11-premium-on');
});

await scenario('restore says so when there is nothing to restore', '?native=android', async (page) => {
  await setUp(page);
  await page.waitForSelector('#restore-btn');
  await page.click('#restore-btn');
  await page.waitForSelector('text=No Premium purchase found');
});

await scenario('the webhook record turns Premium on, and expiry turns it off', '?native=ios', async (page) => {
  await setUp(page);
  await page.click('#close-upgrade-btn');
  const put = (active, ms) => page.evaluate(([a, m]) => {
    window.__db.set('entitlements/uidmumexamplecom', { active: a, expiresAt: Date.now() + m });
    window.__fake.save();
  }, [active, ms]);
  await put(true, 86400000);
  await page.reload();
  await page.waitForSelector('#bonus-section:not(.hidden)');
  await put(true, -1000);
  await page.reload();
  await page.waitForSelector('#feats-locked-panel:not(.hidden)');
});

await scenario('phone reminders are set for the kid and skip finished missions', '?native=ios', async (page, shot) => {
  await setUp(page);
  await page.click('#close-upgrade-btn');
  assert.equal(await page.evaluate(() => window.__native.scheduled.length), 0, 'none in parent mode');
  await page.click('#kid-view-btn');
  await page.click('#kid-tour-skip');
  await page.waitForSelector('#reminder-card:not(.hidden)');
  await shot('12-reminders');
  await page.click('#reminder-card-btn');
  await page.waitForFunction(() => window.__native.scheduled.length > 0);
  const before = await page.evaluate(() => window.__native.scheduled.length);
  await page.locator('.task-card', { hasText: 'Pack bag' }).click();
  await page.waitForFunction((n) => window.__native.scheduled.length === n - 1, before);
});

await scenario('the progress report PDF opens the share sheet on a phone', '?native=ios', async (page, shot) => {
  await setUp(page);
  await page.click('#buy-btn');
  await passGate(page);
  await page.locator('.task-card').first().click();
  await menu(page, '#menu-report-btn');
  await shot('13-report');
  await page.click('#report-pdf-btn');
  await page.waitForFunction(() => window.__native.shared.length === 1);
  assert.ok(await page.evaluate(() => window.__native.pdfBytes) > 2000);
});

await scenario('removing a kid erases them, and the last one restarts setup', '?free', async (page) => {
  await setUp(page);
  await page.locator('.task-card').first().click();
  const id = (await db(page, FAMILY)).activeChildId;
  await page.waitForTimeout(50);
  assert.ok(await db(page, `${FAMILY}/childLogs/${id}`));
  await menu(page, '#menu-edit-kid-btn');
  await page.click('#remove-kid-btn');
  await page.waitForSelector('#setup-name');
  assert.equal(await db(page, `${FAMILY}/childLogs/${id}`), undefined);
  assert.equal((await db(page, FAMILY)).children[id], undefined);
});

await scenario('deleting the account leaves nothing behind', '?free', async (page, shot) => {
  await setUp(page);
  await page.evaluate(() => window.__fake.verify('mum@example.com'));
  await page.locator('.task-card').first().click();
  await menu(page, '#menu-link-code-btn');
  await page.click('#confirmed-btn');
  await page.click('#generate-code-btn');
  await page.waitForFunction(() => /-/.test(document.getElementById('link-code-value').textContent) && document.getElementById('link-code-value').textContent !== '----');
  await page.click('#close-link-code-btn');
  await menu(page, '#delete-account-btn');
  await shot('14-delete');
  await page.fill('#delete-password', 'wrong');
  await page.click('#delete-confirm-btn');
  await page.waitForSelector("text=didn't match");
  await page.fill('#delete-password', 'secret123');
  await page.click('#delete-confirm-btn');
  await page.waitForSelector('#auth-screen:not(.hidden)');
  await page.waitForTimeout(100);
  assert.deepEqual(await page.evaluate(() => [...window.__db.keys()]), []);
  assert.deepEqual(await page.evaluate(() => Object.keys(window.__fake.users)), []);
});

await scenario('school-day missions disappear on Saturday and come back Monday', '?free', async (page, shot) => {
  await signUp(page);
  await page.fill('#setup-name', 'Ava');
  await page.click('#setup-next');
  await page.click('[data-id="bedtime"]');
  await page.check('#setup-school-only');
  await page.click('#setup-done');
  await page.waitForSelector('text=School ones show Monday to Friday');
  await page.click('#setup-skip');
  assert.equal(await page.locator('.task-card').count(), 5, 'only bedtime on a Saturday');
  for (const card of await page.locator('.task-card').all()) await card.click();
  await page.waitForSelector('.hype-toast, #hype-toast');
  await page.click('#edit-tasks-btn');
  assert.equal(await page.locator('select[data-field="days"]').first().inputValue(), 'school');
  await shot('15-days');
  await page.locator('select[data-field="days"]').nth(9).selectOption('weekend');
  await page.click('#builder-save-btn');
  await page.waitForSelector('.task-card');
  await page.clock.setFixedTime(new Date('2027-02-08T07:45:00'));
  await page.clock.runFor(31000);
  await page.waitForFunction(() => document.querySelectorAll('.task-card').length === 9);
}, '2027-02-06T18:45:00');

await scenario('a day with nothing on says so', '?free', async (page) => {
  await signUp(page);
  await page.fill('#setup-name', 'Ava');
  await page.click('#setup-next');
  await page.check('#setup-school-only');
  await page.click('#setup-done');
  await page.click('#setup-skip');
  await page.waitForSelector('text=Nothing on the list today');
  assert.equal(await page.locator('.task-hit').count(), 0);
}, '2027-02-06T09:00:00');

await scenario('removing a ticked mission still lets the day finish', '?free', async (page) => {
  await setUp(page);
  await page.locator('.task-card').first().click();
  await page.click('#edit-tasks-btn');
  await page.locator('.row-remove').first().click();
  await page.click('#builder-save-btn');
  await page.waitForFunction(() => document.querySelectorAll('.task-card').length === 4);
  while (await page.locator('.task-card:not(.completed)').count()) await page.locator('.task-card:not(.completed)').first().click();
  await page.waitForTimeout(100);
  const fam = await db(page, FAMILY);
  const log = await db(page, `${FAMILY}/childLogs/${fam.activeChildId}`);
  assert.equal(log.logs['2027-02-03'].allDoneCelebrated, true);
});

// ---- Games. Played the way a kid would: by what is on the screen. ----
async function kidWithGames(page, edit) {
  await setUp(page);
  await page.evaluate(([familyPath, edit]) => {
    const fam = window.__db.get(familyPath);
    const kid = fam.children[fam.activeChildId];
    if (edit.rules) kid.gameSettings = edit.rules;
    window.__db.set(familyPath, fam);
    if (edit.points) window.__db.set(`${familyPath}/childLogs/${fam.activeChildId}`, { logs: {}, totalPoints: edit.points });
    window.__fake.save();
  }, [FAMILY, edit]);
  await page.reload();
  await page.waitForSelector('.task-card');
  await page.click('#kid-view-btn');
  await page.click('#kid-tour-skip');
  await page.click('#game-btn');
}
const kidLog = async (page) => { const fam = await db(page, FAMILY); return db(page, `${FAMILY}/childLogs/${fam.activeChildId}`); };
const tap = (page, sel) => page.locator(sel).first().dispatchEvent('pointerdown');

await scenario('Bubble Burst: only the match scores, the clock ends it, and the parent limit holds', '', async (page, shot) => {
  await kidWithGames(page, {});
  assert.equal(await page.locator('#pick-starsmash-btn').count(), 0, 'the secret game stays hidden until it is earned');
  await page.click('#pick-powerpop-btn');
  await page.click('#game-start-btn');
  const target = () => page.getAttribute('#game-target-card', 'data-target');
  for (let i = 0; i < 12; i++) {
    const t = await target();
    assert.ok(await page.locator(`.game-bubble[data-emoji="${t}"]:not(.popping)`).count(), 'there is always a matching bubble to find');
    await tap(page, `.game-bubble[data-emoji="${t}"]:not(.popping)`);
    await page.clock.runFor(450);
  }
  assert.equal(await page.textContent('#game-score'), '14', '12 pops, plus one extra for each 5 in a row');
  const wrong = `.game-bubble:not(.popping):not(.bonus):not([data-emoji="${await target()}"])`;
  await tap(page, wrong);
  assert.equal(await page.textContent('#game-score'), '14', 'a wrong bubble scores nothing and costs nothing');
  assert.equal(await page.isHidden('#game-combo'), true, 'but it ends the run');
  for (let i = 0; i < 20 && !(await page.locator('.game-bubble.bonus').count()); i++) await page.clock.runFor(1000);
  await shot('20-bubble-burst');
  await tap(page, '.game-bubble.bonus');
  assert.equal(await page.textContent('#game-score'), '17', 'the gold bubble is worth 3');
  await page.clock.runFor(4000);
  assert.equal(await page.locator('.game-bubble.bonus').count(), 0);
  await page.clock.runFor(60000);
  await page.waitForSelector('.game-result');
  assert.match(await page.textContent('.game-result'), /New best!\s*17\s*bubble points/);
  await shot('21-bubble-result');
  const log = await kidLog(page);
  assert.equal(log.totalPoints, 17, 'game points land on the kid');
  assert.equal(log.bestScores.powerPop, 17);
  assert.ok(log.logs['2027-02-03'].gameMinutesUsed >= 1);
  assert.equal(await page.isDisabled('#game-start-btn'), true, "today's minute is used: no second round");
  assert.match(await page.textContent('#game-desc'), /used up for today/);
  // 17 points is a level-up with a new icon: that offer comes after the round, on top of the result.
  await page.clock.runFor(3000);
  await page.click('#skip-icon-btn');
  await page.click('#close-game-btn');
  await page.click('#game-btn');
  await page.waitForSelector('text=Not yet');
});

await scenario('Pattern Match: repeat the pattern, and a miss shows the right tile', '', async (page, shot) => {
  await kidWithGames(page, { rules: { unlockMode: 'always', dailyMinutesLimit: 0 } });
  await page.click('#pick-pattern-btn');
  // Write down each tile as it lights up while the app is showing the pattern.
  await page.evaluate(() => {
    window.__seen = [];
    new MutationObserver((changes) => changes.forEach((m) => {
      const watching = document.getElementById('pattern-status').textContent.startsWith('Watch');
      if (watching && m.target.classList.contains('flash') && !m.oldValue.includes('flash')) window.__seen.push([...m.target.parentNode.children].indexOf(m.target));
    })).observe(document.getElementById('pattern-grid'), { subtree: true, attributes: true, attributeOldValue: true, attributeFilter: ['class'] });
  });
  await page.click('#game-start-btn');
  const watch = async () => {
    for (let i = 0; i < 300 && !(await page.locator('.pattern-grid.your-turn').count()); i++) await page.clock.runFor(100);
    return page.evaluate(() => window.__seen.splice(0));
  };
  await tap(page, '.pattern-tile');
  assert.equal(await page.textContent('#pattern-status'), 'Watch…', 'taps while the pattern plays are ignored');
  for (let round = 1; round <= 3; round++) {
    const seq = await watch();
    assert.equal(seq.length, round, `round ${round} shows ${round} tiles`);
    for (const i of seq) await page.locator('.pattern-tile').nth(i).dispatchEvent('pointerdown');
    assert.equal(await page.locator('#pm-dots i.on').count(), round);
  }
  const seq = await watch();
  await shot('22-pattern-match');
  await page.locator('.pattern-tile').nth((seq[0] + 1) % 4).dispatchEvent('pointerdown');
  assert.match(await page.textContent('#pattern-status'), /It was this one/);
  await page.clock.runFor(500);
  assert.equal(await page.locator('.pattern-tile').nth(seq[0]).evaluate((el) => el.classList.contains('flash')), true, 'the tile that was next lights up');
  await page.clock.runFor(1500);
  assert.match(await page.textContent('.game-result'), /3\s*rounds/);
  assert.equal((await kidLog(page)).bestScores.pattern, 3);
  // A second, worse round keeps the best and says so.
  await page.click('#game-start-btn');
  const again = await watch();
  await page.locator('.pattern-tile').nth((again[0] + 1) % 4).dispatchEvent('pointerdown');
  await page.clock.runFor(2000);
  assert.match(await page.textContent('.game-result'), /0\s*rounds\s*Your best: 3/);
  assert.equal(await page.locator('.game-result-stamp').count(), 0);
  const log = await kidLog(page);
  assert.equal(log.bestScores.pattern, 3);
  assert.equal(log.totalPoints, 3);
  await page.click('#close-game-btn');
  await page.click('#game-btn');
  assert.match(await page.textContent('#pick-pattern-btn'), /3$/, 'the game list shows the best score');
});

await scenario('Sky Hop: earned at level 15, flaps are counted, the ground ends the round', '', async (page, shot) => {
  await kidWithGames(page, { rules: { unlockMode: 'always', dailyMinutesLimit: 0 }, points: 200 });
  await page.click('#pick-starsmash-btn');
  // The same towers every run, so this test flies the same course each time.
  await page.evaluate(() => { let seed = 7; Math.random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; });
  await page.click('#game-start-btn');
  await tap(page, '#game-area');
  assert.equal(await page.textContent('#game-flaps'), '14', 'no flaps are spent during the countdown');
  await page.clock.runFor(2300);
  assert.equal(await page.locator('.game-countdown').count(), 0);
  // Fly: flap whenever the flyer drops below the middle of the next gap.
  let cleared = 0, lastY = 0;
  for (let frame = 0; frame < 900 && cleared < 2; frame++) {
    await page.clock.runFor(34);
    const s = await page.evaluate(() => {
      const area = document.getElementById('game-area');
      const at = (el) => /translate3d\(([-\d.]+)px, ([-\d.]+)px/.exec(el.style.transform).slice(1).map(Number);
      const [bx, by] = at(area.querySelector('.sky-bird'));
      const next = [...area.querySelectorAll('.sky-pipe-top')].map((el) => ({ x: at(el)[0], gapTop: parseFloat(el.style.height) })).filter((p) => p.x + 46 > bx - 4).sort((a, b) => a.x - b.x)[0];
      return { by, aim: next ? next.gapTop + 78 : area.clientHeight / 2, score: Number(document.getElementById('game-score').textContent) };
    });
    cleared = s.score;
    if (s.by + 17 > s.aim && s.by - lastY > -2) await tap(page, '#game-area');
    lastY = s.by;
  }
  assert.equal(cleared, 2, 'a steady flyer clears the towers');
  assert.equal(await page.textContent('#game-goal-progress'), '2');
  assert.ok(Number(await page.textContent('#game-flaps')) < 14);
  await shot('23-sky-hop');
  // No more taps: gravity brings the round to an end by itself.
  await page.clock.runFor(5000);
  await page.waitForSelector('.game-result');
  assert.match(await page.textContent('.game-result'), /gaps? cleared\s*Level 1/);
  assert.ok((await kidLog(page)).bestScores.starSmash >= 2);
  assert.equal(await page.isEnabled('#game-start-btn'), true);
  // Sound off is remembered.
  await page.click('#game-sound-btn');
  assert.equal(await page.getAttribute('#game-sound-btn', 'aria-pressed'), 'false');
  await page.click('#close-game-btn');
  await page.click('#game-btn');
  await page.click('#pick-powerpop-btn');
  assert.equal(await page.getAttribute('#game-sound-btn', 'aria-pressed'), 'false');
});

await scenario("the parent's own games: Four in a Row answers back, Sudoku takes a number", '', async (page, shot) => {
  await setUp(page);
  await page.click('#parent-games-btn');
  await page.click('#pick-four-in-row-btn');
  await page.locator('.fr-col').nth(3).click();
  await page.clock.runFor(1000);
  assert.equal(await page.locator('.fr-cell.p1').count(), 1);
  assert.equal(await page.locator('.fr-cell.p2').count(), 1, 'the app plays its turn');
  assert.match(await page.textContent('#fr-status'), /Your move/);
  await shot('24-four-in-a-row');
  await page.click('#close-fr-btn');
  await page.click('#parent-games-btn');
  await page.click('#pick-sudoku-btn');
  await page.click('#sudoku-levels [data-level="easy"]');
  assert.equal(await page.locator('.sudoku-cell.given').count(), 45, 'easy leaves 45 numbers showing');
  await page.locator('.sudoku-cell:not(.given)').first().click();
  assert.equal(await page.locator('.sudoku-cell.peer').count(), 20, 'the row, column and box light up');
  await page.locator('.sudoku-pad-btn[data-n="5"]').click();
  assert.equal(await page.textContent('.sudoku-cell.selected'), '5');
  await shot('25-sudoku');
});

// ---- The tutorials ----
await scenario('guided setup: the parent builds the real thing step by step, then hands over to the kid tour', '', async (page, shot) => {
  await signUp(page);
  await page.fill('#setup-name', 'Ava');
  await page.click('#setup-next');
  await page.click('#setup-done');
  // Fit the list: drop one mission, move the first to 6:30.
  await page.waitForSelector('.tour-sheet[data-step="fit"]');
  assert.equal(await page.locator('.tour-fit-row').count(), 5);
  await page.locator('.tour-fit-row input[type="checkbox"]').nth(1).uncheck();
  await page.locator('.tour-fit-row input[type="time"]').first().fill('06:30');
  await shot('30-tour-fit');
  await page.click('#tour-next');
  // Try a tick. It is practice: nothing is saved.
  await page.waitForSelector('.tour-sheet[data-step="try"]');
  await page.click('#tour-demo .task-hit');
  assert.match(await page.textContent('#tour-try-text'), /Ava gets that sound/);
  await shot('31-tour-try');
  await page.click('#tour-next');
  // Game rules, saved for real.
  await page.selectOption('#tour-game-mode', 'always');
  await page.click('#tour-minutes [data-min="10"]');
  await shot('32-tour-games');
  await page.click('#tour-next');
  await shot('33-tour-hand');
  let fam = await db(page, FAMILY);
  const kid = fam.children[fam.activeChildId];
  assert.equal(kid.tasks.length, 4);
  assert.equal(kid.tasks[0].time, '06:30');
  assert.equal(kid.gameSettings.unlockMode, 'always');
  assert.equal(kid.gameSettings.dailyMinutesLimit, 10);
  assert.equal(fam.tourPending, true, 'still mid-tour');
  await page.click('#tour-hand-now');
  // The phone is now the kid's, and their own tour starts.
  await page.waitForSelector('#kid-tour');
  assert.equal(await page.isVisible('#settings-btn'), false);
  assert.match(await page.textContent('#kid-tour h2'), /Hi Ava!/);
  assert.equal(await page.locator('#kid-tour-read').count(), 0, 'no read-aloud button where the device has no voice of its own');
  await shot('34-kid-tour-hello');
  await page.click('#kid-tour-next');
  await page.click('#kid-tour-demo .task-hit');
  assert.equal(await page.textContent('#kid-tour-text'), 'Yes! Just like that.');
  await shot('35-kid-tour-tick');
  await page.click('#kid-tour-next');
  await page.click('#kid-tour-hand');
  assert.equal(await page.textContent('#kid-tour-text'), 'Good. Help is on the way.');
  await page.click('#kid-tour-next');
  assert.match(await page.textContent('#kid-tour h2'), /One at a time/);
  await page.click('#kid-tour-next');
  await shot('36-kid-tour-bar');
  await page.click('#kid-tour-next');
  await page.click('#kid-tour-next');
  assert.equal(await page.textContent('#kid-tour-next'), "Let's go!");
  await page.click('#kid-tour-next');
  assert.equal(await page.locator('#kid-tour').count(), 0);
  fam = await db(page, FAMILY);
  assert.equal(fam.tourPending, undefined);
  const log = await db(page, `${FAMILY}/childLogs/${fam.activeChildId}`);
  assert.equal(log.kidTourDone, true);
  assert.equal(log.totalPoints || 0, 0, 'practice ticks earn nothing');
  assert.deepEqual(log.logs || {}, {}, 'and tick nothing on the real list');
  // Once is enough, but the kid can ask for it again.
  await page.reload();
  await page.waitForSelector('.task-card');
  await page.waitForTimeout(200);
  assert.equal(await page.locator('#kid-tour').count(), 0);
  await page.click('#kid-tour-btn');
  await page.waitForSelector('#kid-tour');
});

await scenario('guided setup: closing the app part-way picks up where it stopped, and it can be skipped or replayed', '', async (page) => {
  await signUp(page);
  await page.fill('#setup-name', 'Ava');
  await page.click('#setup-next');
  await page.click('#setup-done');
  await page.waitForSelector('.tour-sheet[data-step="fit"]');
  await page.reload();
  await page.waitForSelector('.tour-sheet[data-step="fit"]');
  // Unticking everything is refused: a list needs a mission.
  for (const box of await page.locator('.tour-fit-row input[type="checkbox"]').all()) await box.uncheck();
  await page.click('#tour-next');
  assert.match(await page.textContent('#tour-fit-note'), /at least one/);
  await page.click('#setup-skip');
  const fam = await db(page, FAMILY);
  assert.equal(fam.tourPending, undefined);
  assert.equal(fam.children[fam.activeChildId].tasks.length, 5, 'skipping changes nothing');
  await page.reload();
  await page.waitForSelector('.task-card');
  assert.equal(await page.locator('.tour-sheet').count(), 0);
  await menu(page, '#menu-tour-btn');
  await page.waitForSelector('.tour-sheet[data-step="try"]');
  await page.click('#setup-skip');
  assert.equal(await page.locator('.tour-sheet').count(), 0);
});

await scenario('the kid tour reads itself aloud on a phone, once asked', '?native=ios', async (page) => {
  await setUp(page);
  await page.click('#close-upgrade-btn');
  await page.click('#kid-view-btn');
  await page.waitForSelector('#kid-tour');
  const spoken = () => page.evaluate(() => window.__native.spoken || []);
  assert.deepEqual(await spoken(), [], 'silent until the kid asks');
  await page.click('#kid-tour-read');
  assert.deepEqual(await spoken(), ['Hi Ava! This is your list for today.']);
  await page.click('#kid-tour-next');
  assert.equal((await spoken())[1], 'Finished one? Tap the box.');
  await page.click('#kid-tour-demo .task-hit');
  assert.equal((await spoken())[2], 'Yes! Just like that.');
  // The choice is remembered for next time.
  await page.click('#kid-tour-skip');
  await page.click('#kid-tour-btn');
  assert.equal(await page.getAttribute('#kid-tour-read', 'aria-pressed'), 'true');
});

// ---- What keeps a kid going, and what a parent sees ----
// Fills in `days` finished days before today (and optionally skips yesterday).
async function seedHistory(page, days, { skipYesterday = false, extra = {} } = {}) {
  await page.evaluate(([familyPath, days, skipYesterday, extra]) => {
    const fam = window.__db.get(familyPath);
    const kid = fam.children[fam.activeChildId];
    const logs = {};
    for (let back = skipYesterday ? 2 : 1; back <= days + (skipYesterday ? 1 : 0); back++) {
      const d = new Date(); d.setDate(d.getDate() - back);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const done = Object.fromEntries(kid.tasks.map((t) => [t.id, true]));
      logs[key] = { tasks: { ...done }, tasksEverDone: done, feats: {} };
    }
    window.__db.set(`${familyPath}/childLogs/${fam.activeChildId}`, { logs, totalPoints: days * 25, ...extra });
    window.__fake.save();
  }, [FAMILY, days, skipYesterday, extra]);
  await page.reload();
  await page.waitForSelector('.task-card');
}
const toKid = async (page) => { await page.click('#kid-view-btn'); await page.waitForTimeout(250); if (await page.locator('#kid-tour-skip').count()) await page.click('#kid-tour-skip'); };
const toParent = async (page) => { await page.click('#leave-kid-view-btn'); await passGate(page); };

await scenario('one at a time: the next mission, a timer you can see, and no penalty when it runs out', '', async (page, shot) => {
  await setUp(page);
  await page.click('#kid-view-btn');
  await page.click('#kid-tour-skip');
  assert.match(await page.textContent('#day-greeting'), /Good morning, Ava!.*Your first list/);
  await page.click('#focus-btn');
  assert.match(await page.textContent('#focus-sheet'), /1 of 5.*Get up and get dressed/s);
  assert.equal(await page.textContent('#focus-time'), '10:00');
  await page.click('#focus-start');
  await page.clock.runFor(61000);
  assert.equal(await page.textContent('#focus-time'), '8:59');
  await shot('40-focus-timer');
  await page.click('#focus-done');
  await page.clock.runFor(1000);
  assert.match(await page.textContent('#focus-sheet h2'), /Breakfast/);
  assert.match(await page.textContent('#day-greeting'), /1 done, 4 to go/);
  await page.click('#focus-done');
  await page.clock.runFor(1000);
  // Brush teeth has two minutes. Let them run out.
  assert.equal(await page.textContent('#focus-time'), '2:00');
  await page.click('#focus-start');
  await page.clock.runFor(121000);
  assert.equal(await page.textContent('#focus-time'), "Time's up");
  await shot('41-focus-times-up');
  await page.click('#focus-done');
  await page.clock.runFor(1000);
  await page.click('#focus-help');
  assert.equal(await page.getAttribute('#focus-help', 'aria-pressed'), 'true');
  await page.click('#focus-done');
  await page.clock.runFor(1000);
  await page.click('#focus-done');
  await page.clock.runFor(1000);
  assert.match(await page.textContent('#focus-sheet h2'), /All done!/);
  const fam = await db(page, FAMILY);
  const log = (await db(page, `${FAMILY}/childLogs/${fam.activeChildId}`)).logs['2027-02-03'];
  assert.equal(Object.values(log.tasks).filter(Boolean).length, 5);
  assert.equal(log.allDoneCelebrated, true);
  assert.equal(Object.keys(log.helpRequestedEver).length, 1, 'the help tap is kept for the report');
  await page.click('#focus-close');
  assert.equal(await page.isVisible('#focus-btn'), false, 'nothing left to focus on');
  assert.match(await page.textContent('#day-greeting'), /All done for today/);
});

await scenario('"I check it": the kid says done, the grown-up confirms, then the points land', '', async (page, shot) => {
  await setUp(page);
  await page.click('#edit-tasks-btn');
  await page.locator('.builder-check input').first().check();
  await page.locator('select[data-field="mins"]').first().selectOption('5');
  await page.click('#builder-save-btn');
  let fam = await db(page, FAMILY);
  assert.equal(fam.children[fam.activeChildId].tasks[0].check, true);
  assert.equal(fam.children[fam.activeChildId].tasks[0].mins, 5);
  await toKid(page);
  await page.locator('.task-card .task-hit').first().click();
  assert.match(await page.textContent('.task-card.waiting'), /Waiting for a grown-up to check/);
  assert.equal(await page.locator('.task-card.completed').count(), 0);
  let log = await db(page, `${FAMILY}/childLogs/${fam.activeChildId}`);
  assert.equal(log.totalPoints || 0, 0, 'no points until it is confirmed');
  await shot('42-waiting');
  await toParent(page);
  assert.match(await page.textContent('#pending-feats-wrap'), /Ava says they did these/);
  await shot('43-confirm');
  await page.click('[data-approve-task]');
  await page.waitForSelector('.task-card.completed');
  log = await db(page, `${FAMILY}/childLogs/${fam.activeChildId}`);
  assert.equal(log.totalPoints, 5);
  assert.deepEqual(log.logs['2027-02-03'].tasksPending, {});
  assert.equal(await page.isVisible('#pending-feats-wrap'), false);
});

await scenario('coming back: a run of days is cheered, a missed day is a fresh start, and new icons wait for the list', '', async (page, shot) => {
  await setUp(page);
  await seedHistory(page, 3);
  await toKid(page);
  assert.match(await page.textContent('#day-greeting'), /3 days in a row! Do today to make it 4/);
  await shot('44-greeting-streak');
  await toParent(page);
  await seedHistory(page, 3, { skipYesterday: true });
  await toKid(page);
  assert.match(await page.textContent('#day-greeting'), /New day, fresh start/);
  assert.doesNotMatch(await page.textContent('#day-greeting'), /lost|missed|broke/i);
  // A level-up mid-list does not stop the routine to pick an icon.
  await toParent(page);
  await seedHistory(page, 0);
  await toKid(page);
  for (let i = 0; i < 4; i++) { await page.locator('.task-card:not(.completed) .task-hit').first().click(); await page.clock.runFor(4000); }
  assert.equal(await page.locator('#icon-unlock-overlay').count(), 0, 'held back while missions remain');
  await page.locator('.task-card:not(.completed) .task-hit').first().click();
  await page.clock.runFor(4000);
  await page.waitForSelector('#icon-unlock-overlay');
  assert.equal(await page.locator('#icon-unlock-grid .emoji-opt').count(), 3, 'all three icons earned along the way, offered together');
  await page.click('#skip-icon-btn');
  // The check-in follows, and asks about the morning, because it is 7:45am.
  await page.clock.runFor(9000);
  assert.match(await page.textContent('#modal-root h2'), /How was this morning, Ava\?/);
});

await scenario("the parent's home: kid first, the week in a line, a plain voice, and a nudge to grow the routine", '', async (page, shot) => {
  await setUp(page);
  const order = await page.evaluate(() => document.getElementById('kid-detail-block').compareDocumentPosition(document.getElementById('parent-missions-inline')) & Node.DOCUMENT_POSITION_FOLLOWING);
  assert.ok(order, "the kid's missions come before the parent's own list");
  assert.match(await page.textContent('#parent-missions-inline'), /Nothing on your list yet/);
  let fam = await db(page, FAMILY);
  assert.equal(fam.children[fam.activeChildId].theme, 'plain', 'no Australian slang outside Australia');
  assert.equal(await page.isVisible('#week-card'), false, 'nothing to say about a week that has not happened');
  await seedHistory(page, 6, { extra: { bestScores: { powerPop: 21 } } });
  assert.match(await page.textContent('#week-card'), /Ava's week.*100% of missions done.*6 days in a row/s);
  assert.match(await page.textContent('.week-suggest'), /Ready to add another\?/);
  await shot('45-week-card');
  await page.click('#week-add-btn');
  await page.click('[data-add-routine="bedtime"]');
  fam = await db(page, FAMILY);
  assert.equal(fam.children[fam.activeChildId].tasks.length, 10);
  assert.equal(await page.locator('.week-suggest').count(), 0, 'asked once, not every day');
  // An only child still sees a score on the leaderboard: their own best.
  await toKid(page);
  await page.click('#leaderboard-btn');
  await page.waitForSelector('text=Your best');
  assert.match(await page.textContent('#modal-root'), /Your best\s*21/);
});

await scenario("notifications to a parent: asked for once, off while a kid holds the phone, and each kind has a switch", '?native=ios', async (page, shot) => {
  await signUp(page);
  await page.fill('#setup-name', 'Ava');
  await page.click('#setup-next');
  await page.click('#setup-done');
  await page.click('#tour-next');
  await page.click('#tour-next');
  if (await page.locator('.tour-sheet[data-step="games"]').count()) await page.click('#tour-next');
  const phones = () => page.evaluate((f) => [...window.__db.keys()].filter((k) => k.startsWith(f + '/parentDevices/')).map((k) => window.__db.get(k)), FAMILY);
  assert.deepEqual(await phones(), [], 'nothing is registered before the parent says yes');
  await page.click('#tour-notify');
  await page.waitForSelector('text=Notifications are on');
  const [phone] = await phones();
  assert.equal(phone.token, 'test-token-ios');
  assert.equal(phone.platform, 'ios');
  assert.equal(await page.evaluate(() => window.__native.pushAsked), 1);
  // Handing the phone to the kid takes it off the list; taking it back puts it on again without asking twice.
  await page.click('#tour-hand-now');
  await page.click('#kid-tour-skip');
  await page.waitForFunction((f) => ![...window.__db.keys()].some((k) => k.startsWith(f + '/parentDevices/')), FAMILY);
  await page.click('#leave-kid-view-btn');
  await passGate(page);
  await page.waitForFunction((f) => [...window.__db.keys()].some((k) => k.startsWith(f + '/parentDevices/')), FAMILY);
  assert.equal(await page.evaluate(() => window.__native.pushAsked), 1);
  if (await page.locator('#close-upgrade-btn').count()) await page.click('#close-upgrade-btn');
  await menu(page, '#menu-notify-btn');
  assert.match(await page.textContent('#modal-root'), /Never more than 4 a day.*On for this phone/s);
  await shot('46-notify');
  await page.uncheck('[data-notify="done"]');
  await page.waitForFunction((f) => window.__db.get(f).notify && window.__db.get(f).notify.done === false, FAMILY);
});

await browser.close();
await stop();
console.log(`${passed} passed${process.exitCode ? ', with failures' : ''}`);
