// npm run shots: makes every image the two stores ask for, from the real
// app with made-up demo data, into store/.
//   iphone-*.png  1320 x 2868   App Store, 6.9" iPhone
//   ipad-*.png    2064 x 2752   App Store, 13" iPad
//   play-*.png    1080 x 1920   Google Play phone
//   play-feature.png 1024 x 500 Google Play feature graphic
import { mkdir, rm } from 'node:fs/promises';
import { chromium } from 'playwright';
import { startSite } from '../test/site.mjs';

const OUT = 'store';
const SIZES = {
  iphone: { w: 1320, h: 2868, app: [390, 760], scale: 3, shotW: 1120, top: 600, title: 104, sub: 46 },
  ipad: { w: 2064, h: 2752, app: [560, 640], scale: 3, shotW: 1600, top: 740, title: 132, sub: 58 },
  play: { w: 1080, h: 1920, app: [390, 640], scale: 3, shotW: 900, top: 410, title: 78, sub: 36 }
};
const { base, stop } = await startSite('fake');
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

const FAMILY = 'families/uiddemoexamplecom';
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

// A signed-up family with a kid called Ava and three weeks of history.
async function demoFamily(size, time = '2027-02-03T07:45:00', stopAtSetup = false) {
  const ctx = await browser.newContext({ viewport: { width: size.app[0], height: size.app[1] }, deviceScaleFactor: size.scale, hasTouch: true, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.clock.install({ time: new Date(time) });
  await page.goto(base);
  await page.click('#auth-toggle-btn');
  await page.fill('#auth-email', 'demo@example.com');
  await page.fill('#auth-password', 'secret123');
  await page.check('#auth-consent');
  await page.click('#auth-submit-btn');
  await page.fill('#setup-name', 'Ava');
  await page.click('#setup-next');
  if (stopAtSetup) return page;
  await page.click('#setup-done');
  await page.click('#setup-skip');
  const history = {};
  for (let back = 1; back <= 21; back++) {
    const d = new Date(time);
    d.setDate(d.getDate() - back);
    history[dayKey(d)] = back;
  }
  await page.evaluate(([familyPath, history]) => {
    const fam = window.__db.get(familyPath);
    const kid = fam.children[fam.activeChildId];
    kid.transitionCue = { enabled: true, minutesBefore: 5 };
    const logs = {};
    for (const [key, back] of Object.entries(history)) {
      const done = {};
      kid.tasks.forEach((t, i) => { if ((back * 7 + i * 3) % 11 !== 0) done[t.id] = true; });
      logs[key] = { tasks: { ...done }, tasksEverDone: done, feats: {}, featsEverDone: back % 3 === 0 ? { [kid.feats[0].id]: true } : {},
        helpRequestedEver: back % 6 === 0 ? { [kid.tasks[3].id]: true } : {},
        checkin: back % 2 ? { mood: 3 + (back % 3), focus: 2 + (back % 4), energy: 3 + ((back + 1) % 3), tags: [], savedAt: 1 } : undefined };
      if (!logs[key].checkin) delete logs[key].checkin;
    }
    window.__db.set(familyPath, fam);
    window.__db.set(`${familyPath}/childLogs/${fam.activeChildId}`, { logs, totalPoints: 640 });
    window.__fake.save();
  }, [FAMILY, history]);
  await page.reload();
  await page.waitForSelector('.task-card');
  return page;
}
const tick = (page, title) => page.locator('.task-card', { hasText: title }).click();
async function settle(page) {
  // Let toasts and confetti clear so the shot shows the screen itself.
  await page.clock.runFor(6000);
  await page.evaluate(() => document.querySelectorAll('.hype-toast, .nudge-toast').forEach((el) => el.classList.remove('show')));
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(400);
}

const SCENES = [
  { title: 'They run the list', sub: 'You drink the coffee', async make(size) {
    const page = await demoFamily(size);
    await page.click('#kid-view-btn');
    await page.click('#kid-tour-skip');
    await tick(page, 'Get up');
    await tick(page, 'Breakfast');
    await settle(page);
    return page;
  } },
  { title: 'Set up in a minute', sub: 'Pick the hard part of the day', make: (size) => demoFamily(size, '2027-02-03T07:45:00', true) },
  { title: 'A heads-up before the switch', sub: 'No more sudden stops', async make(size) {
    const page = await demoFamily(size, '2027-02-03T07:36:20');
    await page.click('#kid-view-btn');
    await page.click('#kid-tour-skip');
    await tick(page, 'Get up');
    await tick(page, 'Breakfast');
    await settle(page);
    await page.clock.runFor(31000);
    await page.waitForTimeout(500);
    return page;
  } },
  { title: 'A raised hand', sub: 'Help without the meltdown', async make(size) {
    const page = await demoFamily(size, '2027-02-03T07:52:00');
    await page.click('#kid-view-btn');
    await page.click('#kid-tour-skip');
    await tick(page, 'Get up');
    await tick(page, 'Breakfast');
    await tick(page, 'Brush teeth');
    await page.locator('.task-card', { hasText: 'Pack bag' }).locator('.help-btn').click();
    await settle(page);
    return page;
  } },
  { title: 'Something to show the OT', sub: 'A progress report you can share', async make(size) {
    const page = await demoFamily(size, '2027-02-03T08:30:00');
    for (const m of ['Get up', 'Breakfast', 'Brush teeth', 'Pack bag']) await tick(page, m);
    await settle(page);
    await page.click('#settings-btn');
    await page.click('#menu-report-btn');
    await page.waitForTimeout(400);
    return page;
  } }
];

const FONTS = `
  @font-face { font-family: 'Lilita One'; src: url('${base}fonts/lilita-one-latin.woff2') format('woff2'); }
  @font-face { font-family: 'Lexend'; src: url('${base}fonts/lexend-latin-var.woff2') format('woff2'); font-weight: 100 900; }
  * { box-sizing: border-box; margin: 0; }
  body { background: #CFE4F7; color: #23254A; font-family: 'Lexend', sans-serif; overflow: hidden; }
  h1 { font-family: 'Lilita One', sans-serif; font-weight: 400; line-height: 1.04; }
  .bolt { background: #FFC633; border: 0.05em solid #23254A; border-radius: 0.24em; box-shadow: 0 0.07em 0 #23254A; display: inline-grid; place-items: center; }`;
const BOLT = '<svg viewBox="40 16 120 160" width="62%"><path d="M110,30 L68,108 L92,108 L80,162 L132,78 L104,78 Z" fill="#fff" stroke="#23254A" stroke-width="10" stroke-linejoin="round"/></svg>';
const composer = await browser.newPage();
await composer.goto(base + 'terms.html');
async function compose(file, w, h, body) {
  await composer.setViewportSize({ width: w, height: h });
  await composer.setContent(`<style>${FONTS}</style>${body}`, { waitUntil: 'domcontentloaded' });
  await composer.evaluate(() => document.fonts.ready);
  await composer.waitForTimeout(150);
  await composer.screenshot({ path: `${OUT}/${file}` });
}
const caption = (s, scene) => `
  <div style="position:absolute; inset:0 0 auto 0; height:${s.top}px; display:flex; flex-direction:column; justify-content:center; align-items:center; text-align:center; padding:0 ${s.w * 0.07}px; gap:${s.sub * 0.5}px;">
    <h1 style="font-size:${s.title}px;">${scene.title}</h1>
    <p style="font-size:${s.sub}px; font-weight:500; color:#4A4D75;">${scene.sub}</p>
  </div>`;

for (const [name, s] of Object.entries(SIZES)) {
  for (const [i, scene] of SCENES.entries()) {
    const page = await scene.make(s);
    const shot = (await page.screenshot()).toString('base64');
    await page.context().close();
    const r = s.shotW * 0.065;
    await compose(`${name}-${i + 1}.png`, s.w, s.h, `${caption(s, scene)}
      <img src="data:image/png;base64,${shot}" style="position:absolute; top:${s.top}px; left:${(s.w - s.shotW) / 2}px; width:${s.shotW}px; border:${s.shotW * 0.011}px solid #23254A; border-radius:${r}px; box-shadow:0 ${s.shotW * 0.016}px 0 #23254A;">`);
  }
  // Last frame: the privacy promise, no screenshot.
  const row = (text) => `<div style="background:#fff; border:${s.title * 0.05}px solid #23254A; border-radius:${s.title * 0.36}px; box-shadow:0 ${s.title * 0.09}px 0 #23254A; padding:${s.title * 0.5}px ${s.title * 0.6}px; font-family:'Lilita One'; font-size:${s.title * 0.82}px;">${text}</div>`;
  await compose(`${name}-${SCENES.length + 1}.png`, s.w, s.h, `
    <div style="position:absolute; inset:0; display:flex; flex-direction:column; justify-content:center; padding:0 ${s.w * 0.09}px; gap:${s.title * 0.5}px;">
      <div class="bolt" style="width:${s.title * 2}px; height:${s.title * 2}px; font-size:${s.title * 2}px; margin-bottom:${s.title * 0.3}px;">${BOLT}</div>
      <h1 style="font-size:${s.title * 1.25}px; margin-bottom:${s.title * 0.3}px;">Private by design</h1>
      ${row('No ads')}${row('No tracking')}${row('No strangers')}
      <p style="font-size:${s.sub}px; font-weight:500; color:#4A4D75; margin-top:${s.title * 0.3}px;">Delete everything, any time, in the app.</p>
    </div>`);
  console.log(`${name}: ${SCENES.length + 1} images`);
}
await compose('play-feature.png', 1024, 500, `
  <div style="position:absolute; inset:0; display:flex; align-items:center; gap:44px; padding:0 72px;">
    <div class="bolt" style="width:210px; height:210px; font-size:210px; flex-shrink:0;">${BOLT}</div>
    <div><h1 style="font-size:92px;">PowerUp Kids</h1><p style="font-size:34px; font-weight:500; color:#4A4D75; margin-top:14px;">Routines kids tick off themselves</p></div>
  </div>`);
await browser.close();
await stop();
console.log(`Saved to ${OUT}/`);
