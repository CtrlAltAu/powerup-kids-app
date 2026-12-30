// Drives the real app in a real browser, with stand-ins for Google and the
// app stores (test/fakes). Run: npm run test:app
// Set SHOTS=folder to save screenshots.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { cp, mkdir, readFile, rm } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';

const site = resolve('test/.site');
await rm(site, { recursive: true, force: true });
await cp('product', site, { recursive: true });
const fake = (f) => resolve('test/fakes', f);
const native = Object.fromEntries(['@capacitor/core', '@capacitor/app', '@capacitor/browser', '@capacitor/filesystem', '@capacitor/haptics',
  '@capacitor/local-notifications', '@capacitor/share', '@capacitor/splash-screen', '@revenuecat/purchases-capacitor'].map((m) => [m, fake('native.js')]));
await build({
  entryPoints: { app: 'src/vendor.js' }, outdir: join(site, 'vendor'), bundle: true, splitting: true, format: 'esm',
  external: ['html2canvas', 'dompurify', 'canvg'], logLevel: 'error',
  alias: { 'firebase/app': fake('firebase.js'), 'firebase/auth': fake('firebase.js'), 'firebase/firestore': fake('firebase.js'), ...native },
  plugins: [{ name: 'keys', setup(b) {
    b.onLoad({ filter: /src[\\/]config\.js$/ }, async ({ path }) => ({
      contents: (await readFile(path, 'utf8')).replace("ios: '', android: ''", "ios: 'appl_test', android: 'goog_test'"), loader: 'js' }));
  } }]
});
const types = { '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://x').pathname;
    const file = join(site, path === '/' ? 'index.html' : path);
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': types[extname(file)] || 'text/plain' }).end(body);
  } catch { res.writeHead(404).end(); }
}).listen(0);
const base = `http://localhost:${server.address().port}/`;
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
  await page.click('#setup-finish');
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
  await page.waitForSelector('#setup-finish');
  await shot('04-setup-ready');
  await page.click('#setup-finish');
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
  await page.click('#setup-finish');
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
  await page.click('#setup-finish');
  await page.waitForSelector('text=Nothing on the list today');
  assert.equal(await page.locator('.task-card[role="button"]').count(), 0);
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

await browser.close();
server.close();
await rm(site, { recursive: true, force: true });
console.log(`${passed} passed${process.exitCode ? ', with failures' : ''}`);
