# Firebase setup — do this before testing the new app

`app.html` is now wired to the new **powerup-kids-app** project (separate from the family app's own Firebase project, which stays untouched running your son's actual daily app). Same three steps as before, just in the new project this time.

## 1. Enable Firestore Database

1. Go to https://console.firebase.google.com and open the **powerup-kids-app** project.
2. In the left sidebar, under **Build**, click **Firestore Database**.
3. Click **Create database**.
4. Choose **Production mode** (we're pasting in our own rules below, so this is safe — this is the one you already confirmed).
5. Pick a location — **australia-southeast1 (Sydney)** or **australia-southeast2 (Melbourne)** will be fastest for you.
6. Click **Enable**.

## 2. Enable sign-in methods

1. Click **Authentication** in the left sidebar.
2. Click **Sign-in method** (or **Get started** if this is your first time here).
3. Click **Email/Password**, toggle it **on**, click **Save**. (You've likely already done this one.)
4. Click **Add new provider** (or find it in the list) and enable **Anonymous** too — this is new, needed for the kid link-code sign-in. It's a one-click toggle, no extra info required.

## 3. Publish the security rules

The rules live in `firestore.rules` at the top of this repo. That file is the only copy to trust. Every rule has a test in `test/rules.test.mjs`, run on GitHub on every push.

From the repo folder on your PC:

```
firebase deploy --only firestore:rules
```

No command line handy? Open `firestore.rules`, copy all of it, paste it over everything in **Firestore Database → Rules**, and click **Publish**.

## 4. Billing webhook (only when payments are being set up)

`functions/index.js` records who has paid. It needs the pay-as-you-go **Blaze** plan. Steps are in `docs/LAUNCH.md`.

## Cost

Everything except the webhook runs on the free Spark plan. The webhook needs Blaze, which has the same free allowance each month and charges only beyond it. Set a budget alert when you switch.
