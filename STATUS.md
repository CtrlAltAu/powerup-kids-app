# STATUS: PowerUp Kids (working name)
_Last updated: 2026-12-30 by Claude_

## Now
- Store-ready build is on branch `claude/store-ready`, not merged and not deployed as far as the repo shows.
- Second pass (30 Dec) added: school-day and weekend missions, tick celebrations on the free plan, store screenshots (`store/`), a launch-list box on the landing page, `npm run stats`, accessibility fixes, and a two-device test against the real database rules.
- That test found and fixed: a new sign-in code did not cut off old devices until they reloaded; removing a ticked mission could stop the day ever reading "all done"; a tablet left on overnight kept yesterday's reminders state.
- Devices linked during the beta keep working after the rules deploy, until a new code is made for that kid.

## Next
1. Tim: `firebase deploy --only firestore:rules`, then hosting, then the five console settings. See `docs/LAUNCH.md` step 1.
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
- 2026-12-30: second pass (see Now).
- 2026-12-23: store-ready build.
- 2026-12-02: UI overhaul, landing screenshots, report streak fix.
- 2026-11-30: added AGENTS.md / CLAUDE.md / STATUS.md.
- 2026-08-31: full feature update, landing page rework, beta launch.

## Links
- App: https://powerup-kids-app.web.app · Landing: https://powerup-kids-landing.web.app · Repo: CtrlAltAu/powerup-kids-app · Context: CtrlAltAu/tim-os/context/powerup-kids.md
