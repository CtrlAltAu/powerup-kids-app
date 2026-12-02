# STATUS: PowerUp Kids (working name)
_Last updated: 2026-12-02 by Claude Code_

## Now
- Beta app live at https://powerup-kids-app.web.app (Firebase Hosting target `app`, folder `product/`).
- Landing page live at https://powerup-kids-landing.web.app (target `landing`, folder `landing/`).
- Both URLs checked on 2026-12-02: they return 200 but still serve the **old** design. The redesign (light tactile UI, Phosphor icons, new copy, new landing screenshots) is on branch `claude/clever-lamport-8zd87v` and goes live on the next deploy.
- Privacy policy drafted and linked in the app.

## Next
1. Merge `claude/clever-lamport-8zd87v` into `main`, then deploy both sites from Tim's PC: `firebase deploy --only hosting:app,hosting:landing`.
2. Developer accounts (Apple, Google Play) and the Individual vs Organisation decision (from `product/launchplan (1).md`).
3. Capacitor native wrapper for iOS and Android.
4. Real payments (StoreKit / Play Billing) and the Premium price.
5. Store assets and build pipeline, then submit.

## Blocked on Tim
- Deploys: cloud sessions have no Firebase login, so `firebase deploy` runs from Tim's PC.
- Final public name (replacing "PowerUp Kids") and domain.
- Real contact inbox for the privacy policy and landing page (placeholders now).
- Lawyer review of the privacy policy.
- Apple Developer and Google Play accounts.

## Recent changes
- 2026-08-31: full feature update, landing page rework, beta launch, mini-game and bubble fixes.
- 2026-11-30: added AGENTS.md / CLAUDE.md / STATUS.md (shared rulebook setup).
- 2026-12-02: de-slop UI overhaul (design tokens, Phosphor icons, Lilita One + Lexend, rewritten copy, kid-mode guards).
- 2026-12-02: landing screenshots retaken from the new UI; `Landing/` renamed to `landing/` to match `firebase.json`; family-app name removed from the repo (its old reference copy at the repo root was deleted; it's still in git history). Hosting config checked with the Firebase emulator: both targets serve the right folders.
- 2026-12-02: progress report day streak fixed: an unfinished today is skipped instead of breaking the streak, and counts once all its missions are done. Fixes "Days in a row, all done", the PDF streak, the weekly streak insight and the secret-game streak bonus.

## Links
- App: https://powerup-kids-app.web.app · Landing: https://powerup-kids-landing.web.app · Repo: CtrlAltAu/powerup-kids-app · Context: CtrlAltAu/tim-os/context/powerup-kids.md
