# Launch runbook

How to get from this repo to both stores. Do the steps in order, one at a time. Dates, pricing and marketing are in the launch plan document, not here.

**App ID: `au.com.ctrlalt.powerupkids`.** It can never change once the app exists in a store. If you want a different one, change it before step 2 (`capacitor.config.json`, `android/app/build.gradle`, `ios/App/App.xcodeproj/project.pbxproj`).

## 1. Put this version live on the web

1. `firebase deploy --only firestore:rules` (always before hosting)
2. `firebase deploy --only hosting:app,hosting:landing`

Kids' devices that are already linked keep working. Afterwards, make a new sign-in code for each kid (parent menu). New codes are longer, and making one signs out anything still using the old code.

Then, in the Firebase console, five two-minute settings:

- **Authentication > Settings > Password policy:** require at least 8 characters.
- **Authentication > Settings > User actions:** turn on email enumeration protection.
- **Authentication > Settings > User account linking / anonymous:** turn on automatic clean-up of anonymous accounts (30 days).
- **Authentication > Templates > Email address verification:** set the sender name to PowerUp Kids, so the confirm-your-email message looks like yours.
- **Google Cloud console > APIs & Services > Credentials > Browser key:** restrict it to your two web addresses and the Firebase APIs. Add your own domain here when you buy one.

## 2. Store accounts

- **Apple Developer Program**, US$99 a year: developer.apple.com/programs/enroll
- **Google Play Console**, US$25 once: play.google.com/console/signup

Register as a company if you have one with a D-U-N-S number. A personal Google account has to run a 14-day test with 12 people first.

## 3. Create the app in each store

Use the App ID above, and the text in `docs/STORE_LISTING.md`. Create two subscriptions in each:

| Product ID | Length | Free trial |
| --- | --- | --- |
| `premium_annual` | 1 year | 7 days |
| `premium_monthly` | 1 month | 7 days |

Apple: also accept the Paid Apps agreement, add bank and tax details, and join the Small Business Program for the 15% rate.

## 4. RevenueCat (handles payments)

1. Make a free account at revenuecat.com and a project called PowerUp Kids.
2. Add the iPhone and Android apps, and connect each store as it asks.
3. Entitlement: `premium`. Attach both products from both stores.
4. Offering: `default`, with the **Annual** and **Monthly** packages.
5. Copy the two **public** keys (`appl_...` and `goog_...`) into `src/config.js`.

## 5. Billing webhook

This lets a kid's tablet know the parent has paid.

1. Switch the Firebase project to Blaze and set a budget alert.
2. Make up a long random password. `firebase functions:secrets:set REVENUECAT_WEBHOOK_AUTH` and paste it in.
3. `cd functions && npm install && cd ..` then `firebase deploy --only functions`
4. RevenueCat > Integrations > Webhooks: paste the function's URL, and the same password as the Authorization header. Send a test event. It should say 200.

## 6. Build and upload

GitHub > Settings > Environments > New environment called `release`. Add yourself as a required reviewer, then add these secrets:

| Secret | Where it comes from |
| --- | --- |
| `APPLE_TEAM_ID` | developer.apple.com > Membership |
| `APPLE_API_KEY`, `APPLE_API_KEY_ID`, `APPLE_API_ISSUER_ID` | App Store Connect > Users and Access > Integrations. Admin role. The key is the text inside the .p8 file |
| `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` | Your upload key, made once with `keytool`. Keep a backup |

Then Actions > Release > Run workflow. iPhone builds land in TestFlight. Android gives you a file to upload to Play Console. The run stops if `npm run preflight` finds anything unfinished.

## Store images

They are ready in `store/`: six screenshots each for iPhone, iPad and Google Play, plus the Play feature graphic. `npm run shots` remakes them from the real app if the design changes.

## Your numbers

`npm run stats` prints sign-ups, finished setups, families active this week, who is still going after two weeks, and paid families. It reads your own database, so there is still no analytics company involved. One-time setup is at the top of `scripts/stats.mjs`. The key file it needs is a password to your whole database: keep it out of this folder and never share it.

Emails from the website's "Tell me at launch" box are in Firebase console > Firestore > `launchList`.

## 7. Before you press Submit

- [ ] `npm run preflight` says "Ready to submit"
- [ ] Bought, cancelled and restored on a real iPhone and a real Android phone (test purchases are free)
- [ ] A kid's device unlocks within a minute of the parent buying
- [ ] Reminder arrives with the app closed
- [ ] Ticked a mission in flight mode, and it synced after
- [ ] Made an account, linked a tablet, then deleted the account
- [ ] Lawyer has read `privacy.html` and `terms.html`
- [ ] Review account made, with its email confirmed, and its details in the review notes

## On launch day

Set `webBetaPremium: false` in `src/config.js`, run `npm run build`, commit, and deploy hosting. Until then the web version gives Premium away.
