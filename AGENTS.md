# PowerUp Kids: agent notes

Business context: `CtrlAltAu/tim-os/context/powerup-kids.md`. Launch steps: `docs/LAUNCH.md`. This file is for working in the code.

**This repo is public.** Never commit secrets, real family data, kid names or anything private.

## What this is
A gamified daily routine app for kids who need help with timetables and planning (missions, bonus feats, 1000-level curve, Daily Check-In, Transition Cue, Calm Celebrations, mini-games Bubble Burst / Sky Hop / Pattern Match, family leaderboard, PDF progress reports, multi-kid, free/premium gating). Built from Tim's family routine app, which lives in its own repo and Firebase project and must stay untouched.

## Layout
- `product/app.html`: the whole app in one file (HTML + CSS + JS). Edit this one. **`npm run build` copies it to `product/index.html`**, bundles `src/` into `product/vendor/`, and fills `www/` for the phone apps. Commit the built files: Tim deploys straight from them.
- `src/config.js`: every launch switch and key. `src/platform.js`: phone features and billing. `src/reminders.js`, `src/routines.js`: plain logic.
- `firestore.rules`: the only copy of the database rules. `functions/`: the billing webhook.
- `android/`, `ios/`: Capacitor 9 projects. After changing anything run `npm run sync`.
- `product/privacy.html`, `terms.html`, `delete-account.html`: public legal pages. Keep them true to what the code does.
- `landing/index.html`: marketing page (single file, screenshots embedded as WebP).
- `docs/LAUNCH.md`, `docs/STORE_LISTING.md`: runbook and store text. `store/`: store screenshots, made by `npm run shots`.
- `scripts/stats.mjs`: Tim's private numbers (sign-ups, activity, paid). Counts only, never names.
- `roadmap.html`, `docs/field-report.html`, `product/launchplan (1).md`: older reference, superseded.

## Deploy
- Firebase project `powerup-kids-app`, two Hosting targets: `app` → `product/` (https://powerup-kids-app.web.app) and `landing` → `landing/` (https://powerup-kids-landing.web.app).
- From Tim's Windows PC: `firebase deploy --only firestore:rules`, `--only hosting:app,hosting:landing`, `--only functions`.
- Phone apps: GitHub Actions, `release.yml`, run by hand.

## Rules
- Kid safety first: kids sign in by parent link code (anonymous auth) or use kid view on a parent's phone, and see a locked-down screen. The worldwide leaderboard is off; nothing from one family may be shown to another.
- The app can never grant itself Premium. Paid status comes from the store or `/entitlements`, which only the webhook writes.
- Load no code from the web. Everything is bundled (Apple 2.5.2).
- Missions can be every day, school days or weekends (`days` on a mission). Always go through `tasksFor(child, day)`, never `child.tasks`, when the question is "what's on that day".
- Free plan: one kid, 10 missions, fully editable, with tick celebrations (`freeCelebrations`). Purchases, outside links and support go through `parentalGate`.
- Games: all three kid games share one kit in `product/app.html` (`openGameSheet`, `gameNote`, `fxBurst`, `showGameResult`, `recordBest`). Every round start goes through `gameRoundAllowed()` so the parent's Game rules hold. Effects must respect `gameCalm()` (Calm Celebrations) and `gameStill()` (reduce motion). Sky Hop's physics numbers were tuned with kids: don't change them casually.
- Tutorials: `openSetup(from)` is the parent's guided setup and must keep doing real setup, not describing it. `openKidTour()` is the kid's: a few big words per card, practice that saves nothing, and read-aloud that only ever uses the device's own voice.
- Notifications to parents: every limit lives in `functions/notify.js` and is tested in `test/logic.test.mjs`. Do not add a new kind of notification without a limit and a switch. Parents asked for few. Switched on by `parentPush` in `src/config.js`.
- A missed day is never shown to a kid as a loss (`renderDayGreeting`). The timer in the one-at-a-time view (`openFocusView`) is a guide: nothing is taken away when it runs out.
- No third-party analytics or ads (Apple Kids Category 1.3).
- Keep Tim's family routine app (its own GitHub repo and Firebase project, named in the tim-os context file) out of every change.
- Public pages and repo files never use the family app's name. The working public name is PowerUp Kids.
- `npm run preflight` must pass before any store submission.

## Testing
Node 24. `npm test` (logic), `npm run test:rules` (database rules, needs Java 25), `npm run test:app` (the whole app in a browser with stand-ins for Google and the stores; set `SHOTS=folder` for screenshots), `npm run test:e2e` (the real SDK and real rules on the Firebase emulators, parent and kid on two devices; Java 25, so in practice it runs on GitHub). GitHub runs all four and builds both phone apps on every push.

## Session end
Update `STATUS.md` before finishing.
