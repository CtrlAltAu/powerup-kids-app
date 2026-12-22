# STATUS: PowerUp Kids (working name)
_Last updated: 2026-12-23 by Claude_

## Now
- Store-ready build is on branch `claude/store-ready`: updated database rules, first-run setup, Premium screen and billing, account deletion, iPhone and Android projects, tests.
- The live sites and database rules are the older version until the next deploy. Rules go first, then hosting.

## Next
1. Tim: `firebase deploy --only firestore:rules`, then hosting. See `docs/LAUNCH.md` step 1.
2. Tim: Apple and Google accounts (step 2).
3. RevenueCat keys, webhook, store products (steps 3 to 5).
4. TestFlight and Google testing, then submit (steps 6 and 7).

## Blocked on Tim
- Deploys, store accounts, RevenueCat account.
- A real contact inbox (hello@powerupkids.app is a placeholder everywhere).
- Final name, and a trade mark search on it.
- Lawyer review of `privacy.html` and `terms.html`.

## Not tested yet
- Real purchases, real push of reminders on a phone, and `release.yml`: they need the store accounts.

## Recent changes
- 2026-12-23: store-ready build (see the pull request).
- 2026-12-02: UI overhaul, landing screenshots, report streak fix.
- 2026-11-30: added AGENTS.md / CLAUDE.md / STATUS.md.
- 2026-08-31: full feature update, landing page rework, beta launch.

## Links
- App: https://powerup-kids-app.web.app · Landing: https://powerup-kids-landing.web.app · Repo: CtrlAltAu/powerup-kids-app · Context: CtrlAltAu/tim-os/context/powerup-kids.md
