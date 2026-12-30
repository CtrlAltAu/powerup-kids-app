# STATUS: PowerUp Kids (working name)
_Last updated: 2026-12-30 by Claude_

## Now
- Store-ready build is on branch `claude/store-ready`, not merged and not deployed as far as the repo shows.
- Second pass (30 Dec) added: school-day and weekend missions, tick celebrations on the free plan, store screenshots (`store/`), a launch-list box on the landing page, `npm run stats`, accessibility fixes, and a two-device test against the real database rules.
- That test found and fixed: a new sign-in code did not cut off old devices until they reloaded; removing a ticked mission could stop the day ever reading "all done"; a tablet left on overnight kept yesterday's reminders state.
- Games pass (30 Dec): Bubble Burst, Pattern Match, Sky Hop and the two parent games were rebuilt on one shared kit (one sheet layout, sound with a mute button, effects, end-of-round card, personal bests in `bestScores` on the kid's log). The parent's daily game limit now also stops "Play again". Game tests are in `test/app.test.mjs`.
- Tutorials (30 Dec): sign-up now runs a guided setup (`openSetup`): name, routine, fit the list, practice tick, game rules, hand over. `tourPending` on the family doc resumes it; parent menu > "Show me around" replays it. Kids get a six-card tour (`openKidTour`) once per kid per device, with read-aloud (`speak` in `src/platform.js`, plugin `@capacitor-community/text-to-speech`).
- Devices linked during the beta keep working after the rules deploy, until a new code is made for that kid.

## Next
0. Pre-launch review (30 Dec) is in the plan doc under "Before the stores: full review": 14 items. Small ones waiting on Tim's go-ahead: kid-first parent home, neutral cheers outside Australia, a daily welcome with the streak, hold the new-icon sheet until the list is done, own bests on the leaderboard. Needs his call: daily check-in as a parent's choice, mission timers, parent notifications.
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
- Read-aloud on a real iPhone and Android phone (the voice, and whether Australian English is installed).
- Real purchases, real push of reminders on a phone, and `release.yml`: they need the store accounts.

## Recent changes
- 2026-12-30: tutorials. Guided setup for parents, kid tour with read-aloud, 3 new app scenarios (24 in all).
- 2026-12-30: games polish. New look and sound for all five games, gold bonus bubble, feathers and changing sky in Sky Hop, Sudoku levels, level capped at 1000, new-icon offer waits for a round to end, short-phone layout. 4 new app scenarios (21 in all).
- 2026-12-30: second pass (see Now).
- 2026-12-23: store-ready build.
- 2026-12-02: UI overhaul, landing screenshots, report streak fix.
- 2026-11-30: added AGENTS.md / CLAUDE.md / STATUS.md.
- 2026-08-31: full feature update, landing page rework, beta launch.

## Links
- App: https://powerup-kids-app.web.app · Landing: https://powerup-kids-landing.web.app · Repo: CtrlAltAu/powerup-kids-app · Context: CtrlAltAu/tim-os/context/powerup-kids.md
