// npm run preflight: the "are we really ready to submit?" check.
// The release workflow runs this first and stops if anything fails.
import { readFile, readdir } from 'node:fs/promises';
import { CONFIG } from '../src/config.js';

const problems = [];
const need = (ok, message) => { if (!ok) problems.push(message); };
const read = (p) => readFile(p, 'utf8');
const app = await read('product/app.html');

need(CONFIG.revenueCat.ios.startsWith('appl_'), 'src/config.js: add the RevenueCat iPhone key (starts appl_)');
need(CONFIG.revenueCat.android.startsWith('goog_'), 'src/config.js: add the RevenueCat Android key (starts goog_)');
need(!CONFIG.supportEmail.endsWith('@powerupkids.app') || process.env.EMAIL_CONFIRMED === 'yes',
  'src/config.js: hello@powerupkids.app is a placeholder. Use an inbox you read, here and in product/*.html and landing/index.html');
need(!CONFIG.worldLeaderboard, 'src/config.js: the worldwide leaderboard must stay off');
need(await read('product/index.html') === app, 'product/index.html is out of date: run npm run build');
need(await read('www/index.html').catch(() => '') === app, 'www/ is out of date: run npm run build');
need(!/dev-toggle|switch Premium on\/off/.test(app), 'product/app.html: a test-only Premium switch is back');
need(!/<script[^>]+src=["']https?:|from ["']https?:/.test(app), 'product/app.html loads code from the web, which Apple rejects');
for (const file of ['privacy.html', 'terms.html', 'delete-account.html']) {
  const page = await read(`product/${file}`);
  need(page.includes(CONFIG.supportEmail), `product/${file}: contact email doesn't match src/config.js`);
}
for (const file of await readdir('src')) {
  need(!/sk_[A-Za-z0-9]{8,}/.test(await read(`src/${file}`)), `src/${file}: contains a SECRET key. Remove it and revoke it now`);
}
if (CONFIG.parentPush) {
  need(await read('android/app/google-services.json').then(() => true, () => false), 'android/app/google-services.json is missing: notifications to parents are switched on but Android cannot register without it');
} else console.log('Note: notifications to parents are off (parentPush). See docs/LAUNCH.md to turn them on.\n');
if (CONFIG.webBetaPremium) console.log('Note: the web version still unlocks Premium for everyone. Turn off webBetaPremium at launch.\n');
if (problems.length) {
  console.log(`Not ready to submit. ${problems.length} to fix:\n`);
  problems.forEach((p, i) => console.log(`  ${i + 1}. ${p}`));
  process.exit(1);
}
console.log('Ready to submit.');
