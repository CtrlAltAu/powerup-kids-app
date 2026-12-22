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
- `docs/LAUNCH.md`, `docs/STORE_LISTING.md`: runbook and store text.
- `roadmap.html`, `docs/field-report.html`, `product/launchplan (1).md`: older reference, superseded.

## Deploy
- Firebase project `powerup-kids-app`, two Hosting targets: `app` → `product/` (https://powerup-kids-app.web.app) and `landing` → `landing/` (https://powerup-kids-landing.web.app).
- From Tim's Windows PC: `firebase deploy --only firestore:rules`, `--only hosting:app,hosting:landing`, `--only functions`.
- Phone apps: GitHub Actions, `release.yml`, run by hand.

## Rules
- Kid safety first: kids sign in by parent link code (anonymous auth) or use kid view on a parent's phone, and see a locked-down screen. The worldwide leaderboard is off; nothing from one family may be shown to another.
- The app can never grant itself Premium. Paid status comes from the store or `/entitlements`, which only the webhook writes.
- Load no code from the web. Everything is bundled (Apple 2.5.2).
- Free plan: one kid, 10 missions, fully editable. Purchases, outside links and support go through `parentalGate`.
- No third-party analytics or ads (Apple Kids Category 1.3).
- Keep Tim's family routine app (its own GitHub repo and Firebase project, named in the tim-os context file) out of every change.
- Public pages and repo files never use the family app's name. The working public name is PowerUp Kids.
- `npm run preflight` must pass before any store submission.

## Testing
Node 24. `npm test` (logic), `npm run test:rules` (database rules, needs Java 25), `npm run test:app` (the whole app in a browser with stand-ins for Google and the stores; set `SHOTS=folder` for screenshots). GitHub runs all three and builds both phone apps on every push.

## Session end
Update `STATUS.md` before finishing.
