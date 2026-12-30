// Everything that changes between now and launch lives here.
// `npm run preflight` refuses to pass while any launch value is missing.
export const CONFIG = {
  // Public contact inbox. Must be an address someone reads.
  supportEmail: 'hello@powerupkids.app',

  // Where the public pages live. Used by the native apps for links.
  siteUrl: 'https://powerup-kids-app.web.app',

  // RevenueCat PUBLIC SDK keys (safe to commit; they start appl_ and goog_).
  // Never put a secret key (sk_...) in this repo.
  revenueCat: { ios: '', android: '' },
  entitlement: 'premium',

  // While true, the browser version unlocks Premium for everyone, so beta
  // families can test all of it. Turn off when the store apps go live.
  // It never applies inside the iPhone and Android apps.
  webBetaPremium: true,

  // Off for launch: the one place a stranger's child could appear in the app.
  worldLeaderboard: false,

  // Free families still get the tick sound and the little celebration.
  // Points, levels, feats and games stay Premium.
  freeCelebrations: true,

  // Notifications to a parent's phone (asked for help, finished, gone
  // quiet). Leave off until the steps in docs/LAUNCH.md are done: the
  // Android app needs google-services.json and the server needs Apple's key.
  parentPush: false,

  freeMissionLimit: 10,
  consentVersion: '2026-12-23',

  // Daily logs older than this are deleted automatically (see privacy.html).
  keepLogDays: 400
};
