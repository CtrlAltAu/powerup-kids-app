// The real app, the real Firebase SDK and the real database rules, running
// against the local Firebase emulators, with a parent and a kid on two
// separate "devices". Run: npm run test:e2e (needs Java 25).
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { cp, readFile, rm, writeFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, collectionGroup, deleteField, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore';

const PROJECT = 'demo-powerup';
const AUTH = `http://127.0.0.1:9099`;
const site = resolve('test/.site-e2e');
await rm(site, { recursive: true, force: true });
await cp('product', site, { recursive: true });
const html = (await readFile(join(site, 'app.html'), 'utf8')).replace('projectId: "powerup-kids-app"', `projectId: "${PROJECT}"`);
assert.ok(html.includes(PROJECT), 'project id swapped for the emulator one');
await writeFile(join(site, 'index.html'), html);
const native = Object.fromEntries(['@capacitor/core', '@capacitor/app', '@capacitor/browser', '@capacitor/filesystem', '@capacitor/haptics',
  '@capacitor/local-notifications', '@capacitor/share', '@capacitor/splash-screen', '@revenuecat/purchases-capacitor'].map((m) => [m, resolve('test/fakes/native.js')]));
await build({
  entryPoints: { app: 'test/fakes/emulator.js' }, outdir: join(site, 'vendor'), bundle: true, splitting: true, format: 'esm',
  external: ['html2canvas', 'dompurify', 'canvg'], logLevel: 'error', alias: native
});
const types = { '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://x').pathname;
    const file = join(site, path === '/' ? 'index.html' : path);
    res.writeHead(200, { 'content-type': types[extname(file)] || 'text/plain' }).end(await readFile(file));
  } catch { res.writeHead(404).end(); }
}).listen(0);
const base = `http://localhost:${server.address().port}/?free`;

const env = await initializeTestEnvironment({ projectId: PROJECT });
// Reads and writes that skip the rules, the way the Firebase console would.
const admin = (fn) => { let out; return env.withSecurityRulesDisabled(async (ctx) => { out = await fn(ctx.firestore()); }).then(() => out); };
const read = (path) => admin(async (db) => (await getDoc(doc(db, path))).data());
const count = (name) => admin(async (db) => (await getDocs(name.includes('/') ? collection(db, name) : collectionGroup(db, name))).size);
async function until(what, check, ms = 15000) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check();
    if (value) return value;
    if (Date.now() > end) throw new Error(`Timed out waiting for: ${what}`);
    await new Promise((r) => setTimeout(r, 250));
  }
}
async function confirmEmail(email) {
  const { oobCodes } = await (await fetch(`${AUTH}/emulator/v1/projects/${PROJECT}/oobCodes`)).json();
  const mail = oobCodes.filter((c) => c.email === email && c.requestType === 'VERIFY_EMAIL').at(-1);
  assert.ok(mail, 'a confirmation email was sent');
  await fetch(mail.oobLink);
}

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
async function device() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
  page.on('dialog', (d) => d.accept());
  await page.goto(base);
  return page;
}
const EMAIL = 'mum@example.com', PASSWORD = 'secret123';
async function newFamily(page) {
  await page.click('#auth-toggle-btn');
  await page.fill('#auth-email', EMAIL);
  await page.fill('#auth-password', PASSWORD);
  await page.check('#auth-consent');
  await page.click('#auth-submit-btn');
  await page.fill('#setup-name', 'Ava');
  await page.click('#setup-next');
  await page.click('#setup-done');
  await page.click('#setup-finish');
  await page.waitForSelector('.task-card');
  const familyId = await admin(async (db) => (await getDocs(collection(db, 'families'))).docs[0].id);
  const family = await read(`families/${familyId}`);
  return { familyId, childId: family.activeChildId };
}
const menu = async (page, id) => { await page.click('#settings-btn'); await page.click(id); };
async function makeCode(page) {
  await menu(page, '#menu-link-code-btn');
  if (await page.locator('#confirmed-btn').count()) {
    await confirmEmail(EMAIL);
    await page.click('#confirmed-btn');
  }
  const before = await page.textContent('#link-code-value');
  await page.click('#generate-code-btn');
  await page.waitForFunction((old) => {
    const now = document.getElementById('link-code-value').textContent;
    return now !== old && /^[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(now);
  }, before);
  const code = await page.textContent('#link-code-value');
  await page.click('#close-link-code-btn');
  return code;
}
async function joinAsKid(page, code) {
  await page.click('#kid-mode-btn');
  await page.fill('#kid-code-input', code);
  await page.click('#kid-submit-btn');
  await page.waitForSelector('.task-card');
}
const card = (page, title) => page.locator('.task-card', { hasText: title });

let passed = 0;
async function scenario(name, run) {
  await env.clearFirestore();
  await fetch(`${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, { method: 'DELETE' });
  const pages = [];
  const open = async () => { const p = await device(); pages.push(p); return p; };
  try {
    await run(open);
    passed++;
    console.log(`ok   ${name}`);
  } catch (e) {
    console.log(`FAIL ${name}\n     ${String(e.message).split('\n').slice(0, 8).join('\n     ')}`);
    for (const [i, p] of pages.entries()) {
      console.log(`     device ${i + 1} errors: ${p.errors.join(' | ') || 'none'}`);
      console.log(`     device ${i + 1} shows: ${(await p.locator('body').innerText().catch(() => '?')).replace(/\s+/g, ' ').slice(0, 400)}`);
    }
    process.exitCode = 1;
  }
  for (const p of pages) await p.context().close();
}

await scenario('a parent and a kid on two devices stay in step', async (open) => {
  const parent = await open();
  const { familyId, childId } = await newFamily(parent);
  assert.equal((await read(`families/${familyId}`)).tier, 'free');
  const code = await makeCode(parent);

  const kid = await open();
  await joinAsKid(kid, code);
  assert.equal(await kid.locator('.task-card').count(), 5);
  assert.equal(await kid.isVisible('#settings-btn'), false);

  await card(kid, 'Brush teeth').click();
  await card(parent, 'Brush teeth').and(parent.locator('.completed')).waitFor();
  await card(parent, 'Breakfast').click();
  await card(kid, 'Breakfast').and(kid.locator('.completed')).waitFor();
  const today = Object.values((await read(`families/${familyId}/childLogs/${childId}`)).logs)[0];
  assert.equal(Object.values(today.tasks).filter(Boolean).length, 2, 'both ticks reached the database');

  // A kid asks for help; the parent sees it.
  await card(kid, 'Pack bag').locator('.help-btn').click();
  await card(parent, 'Pack bag').and(parent.locator('.needs-help')).waitFor();

  // Premium, as the billing webhook records it, unlocks both devices live.
  assert.equal(await kid.isVisible('#bonus-section'), false);
  await admin((db) => setDoc(doc(db, `entitlements/${familyId}`), { active: true, expiresAt: Date.now() + 864e5 }));
  await kid.waitForSelector('#bonus-section:not(.hidden)');
  await parent.waitForSelector('#bonus-section:not(.hidden)');
  assert.deepEqual(kid.errors, [], "nothing was refused on the kid's device");
  assert.deepEqual(parent.errors, [], "nothing was refused on the parent's device");

  // A new code switches the old device off.
  const second = await makeCode(parent);
  assert.notEqual(second, code);
  await kid.waitForSelector('text=Your code was changed');
  await kid.fill('#kid-code-input', second);
  await kid.click('#kid-submit-btn');
  await kid.waitForSelector('.task-card');
});

await scenario('a tablet linked during the beta keeps working until a new code is made', async (open) => {
  const parent = await open();
  const { familyId, childId } = await newFamily(parent);
  // Put the family in its beta state: a 6-letter code, and a device record
  // with no code on it.
  await admin(async (db) => {
    await updateDoc(doc(db, `families/${familyId}`), { [`children.${childId}.linkCode`]: 'ABC234' });
    await setDoc(doc(db, 'linkCodes/ABC234'), { familyId, childId });
  });
  const kid = await open();
  await joinAsKid(kid, 'abc234');
  const deviceId = await admin(async (db) => (await getDocs(collection(db, 'linkedDevices'))).docs[0].id);
  await admin((db) => updateDoc(doc(db, `linkedDevices/${deviceId}`), { code: deleteField() }));
  await kid.reload();
  await kid.waitForSelector('.task-card');
  await card(kid, 'Brush teeth').click();
  await card(parent, 'Brush teeth').and(parent.locator('.completed')).waitFor();
  assert.deepEqual(kid.errors, []);
  await makeCode(parent);
  await kid.waitForSelector('text=Your code was changed');
});

await scenario('a tick made with no signal arrives when the signal is back', async (open) => {
  const parent = await open();
  const { familyId, childId } = await newFamily(parent);
  await parent.context().setOffline(true);
  await card(parent, 'Pack bag').click();
  await card(parent, 'Pack bag').and(parent.locator('.completed')).waitFor();
  await new Promise((r) => setTimeout(r, 1500));
  assert.equal(await read(`families/${familyId}/childLogs/${childId}`), undefined, 'nothing reached the database while offline');
  await parent.context().setOffline(false);
  await until('the tick to sync', async () => {
    const log = await read(`families/${familyId}/childLogs/${childId}`);
    return log && Object.values(Object.values(log.logs)[0].tasks).filter(Boolean).length === 1;
  }, 30000);
});

await scenario('deleting the account really deletes everything', async (open) => {
  const parent = await open();
  const { familyId } = await newFamily(parent);
  const code = await makeCode(parent);
  const kid = await open();
  await joinAsKid(kid, code);
  await card(kid, 'Brush teeth').click();
  await card(parent, 'Brush teeth').and(parent.locator('.completed')).waitFor();
  assert.equal(await count('childLogs'), 1);

  await menu(parent, '#delete-account-btn');
  await parent.fill('#delete-password', PASSWORD);
  await parent.click('#delete-confirm-btn');
  await parent.waitForSelector('text=has been deleted');
  for (const name of ['families', 'childLogs', 'leaderboard', 'linkCodes', 'linkedDevices']) {
    assert.equal(await count(name), 0, `${name} is empty`);
  }
  assert.equal(await read(`families/${familyId}`), undefined);
  await kid.waitForSelector('#kid-code-input');
  // The login is gone too.
  const login = await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=test`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASSWORD, returnSecureToken: true })
  });
  assert.equal(login.status, 400, 'the old login no longer works');
});

await scenario('removing one kid erases only that kid', async (open) => {
  const parent = await open();
  const { familyId, childId } = await newFamily(parent);
  await card(parent, 'Brush teeth').click();
  await until('the tick to save', () => read(`families/${familyId}/childLogs/${childId}`));
  const code = await makeCode(parent);
  const kid = await open();
  await joinAsKid(kid, code);
  await menu(parent, '#menu-edit-kid-btn');
  await parent.click('#remove-kid-btn');
  await parent.waitForSelector('#setup-name');
  assert.equal(await count('childLogs'), 0);
  assert.equal(await count('linkCodes'), 0);
  assert.equal(await count('linkedDevices'), 0);
  assert.equal((await read(`families/${familyId}`)).children[childId], undefined);
});

await browser.close();
server.close();
await env.cleanup();
await rm(site, { recursive: true, force: true });
console.log(`${passed} passed${process.exitCode ? ', with failures' : ''}`);
process.exit(process.exitCode || 0);
