# PowerUp Kids: agent notes

Business context: `CtrlAltAu/tim-os/context/powerup-kids.md`. Launch to-do list: `product/launchplan (1).md`. This file is for working in the code.

**This repo is public.** Never commit secrets, real family data, kid names or anything private.

## What this is
A gamified daily routine app for kids who need help with timetables and planning (missions, bonus feats, 1000-level curve, Daily Check-In, Transition Cue, Calm Celebrations, mini-games Bubble Burst / Sky Hop / Pattern Match, family + worldwide leaderboards, PDF progress reports, multi-kid, free/premium gating). Built from Tim's family routine app, which lives in its own repo and Firebase project and must stay untouched.

## Layout
- `product/app.html`: the whole app in one file (HTML + CSS + JS, Firebase web SDK). **`product/index.html` is an identical copy**: change `app.html`, then copy it over `index.html` before deploying.
- `product/privacy.html`: privacy policy (linked from the Parent Menu).
- `product/FIREBASE_SETUP.md`: Firestore rules, Auth providers (Email/Password + Anonymous for kid link codes), worldwide leaderboard rules.
- `product/APPLE_KIDS_CATEGORY_NOTES.md`: Apple guidelines 1.2, 1.3, 5.1.4(b) and how the app meets them.
- `landing/index.html`: marketing landing page (single file, screenshots embedded as WebP).
- `roadmap.html`, `docs/field-report.html`: older/reference pages, not deployed.

## Deploy
- Firebase project `powerup-kids-app`, two Hosting targets (`firebase.json`): `app` → `product/` (https://powerup-kids-app.web.app) and `landing` → `landing/` (site `powerup-kids-landing`). `.md` and dotfiles are never deployed.
- Deployed from Tim's Windows PC with `firebase deploy` (target `app` or `landing`).
- The landing folder is lowercase `landing/`, matching `firebase.json`, so deploys work on Linux/CI as well as Windows.
- Firestore rules changes are pasted in the Firebase console (see `FIREBASE_SETUP.md`), not deployed from here.

## Rules
- Kid safety first: kids sign in by parent link code (anonymous auth), see a locked-down view, and appear on the worldwide leaderboard only if a parent opts in, under a generated nickname. Never add free text from one family that another can see without moderation (Apple 1.2).
- No third-party analytics or ads (Apple Kids Category 1.3). External links and purchases sit behind a parental gate.
- Keep Tim's family routine app (its own GitHub repo and Firebase project, named in the tim-os context file) out of every change.
- Public pages and repo files never use the family app's name. The working public name is PowerUp Kids.
- Remove the "Dev: Toggle Premium" button before any store submission.

## Testing
Playwright is installed (`package.json`). Test stubs (`product/firebase-stub.mjs`, `app.test.html`, `test-batch*.mjs`) are generated during testing and git-ignored; delete them before committing.

## Session end
Update `STATUS.md` before finishing.
