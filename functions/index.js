// Billing webhook. RevenueCat calls this when someone buys, renews, cancels
// or lapses, and it records the result in /entitlements/{parentId}. The app
// can read that but never write it.
//
// Set up once:
//   firebase functions:secrets:set REVENUECAT_WEBHOOK_AUTH
//   firebase deploy --only functions
// then paste the function's URL and the same secret into RevenueCat, under
// Integrations > Webhooks > Authorization header.
import { timingSafeEqual } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { defineSecret } from 'firebase-functions/params';
import { onRequest } from 'firebase-functions/v2/https';
import { onDocumentWritten } from 'firebase-functions/v2/firestore';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { applyEvent, customerIds } from './entitlement.js';
import { logEvents, planPush, nudgeDue, isQuietTime } from './notify.js';
import { sendToDevices } from './push.js';

initializeApp();
const db = getFirestore();
const webhookAuth = defineSecret('REVENUECAT_WEBHOOK_AUTH');

function sameSecret(given, expected) {
  const a = Buffer.from(given || '');
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const revenuecatWebhook = onRequest(
  { region: 'australia-southeast1', secrets: [webhookAuth], maxInstances: 5 },
  async (req, res) => {
    if (req.method !== 'POST') { res.status(405).end(); return; }
    if (!sameSecret(req.get('authorization'), webhookAuth.value())) { res.status(401).end(); return; }
    const event = req.body?.event;
    const ids = [...customerIds(event), ...(event?.transferred_from || []), ...(event?.transferred_to || [])]
      .filter((id) => typeof id === 'string' && /^[A-Za-z0-9]{10,128}$/.test(id));
    await db.runTransaction(async (tx) => {
      const refs = [...new Set(ids)].map((id) => db.doc(`entitlements/${id}`));
      const snaps = refs.length ? await tx.getAll(...refs) : [];
      const current = Object.fromEntries(snaps.filter((s) => s.exists).map((s) => [s.id, s.data()]));
      for (const { familyId, data } of applyEvent(event, current)) tx.set(db.doc(`entitlements/${familyId}`), data);
    });
    res.status(200).end();
  }
);

// ---------------------------------------------------------------------
// Notifications to a parent's phone. What is sent, and how rarely, is
// decided in notify.js. These two functions only fetch and deliver.
//
// Set up once (see docs/LAUNCH.md, "Notifications to parents"):
//   firebase functions:secrets:set APNS_KEY   (and APNS_KEY_ID, APNS_TEAM_ID)
// ---------------------------------------------------------------------
const apnsKey = defineSecret('APNS_KEY');
const apnsKeyId = defineSecret('APNS_KEY_ID');
const apnsTeamId = defineSecret('APNS_TEAM_ID');
const apple = () => ({ key: apnsKey.value(), keyId: apnsKeyId.value(), teamId: apnsTeamId.value() });
const pushOptions = { region: 'australia-southeast1', secrets: [apnsKey, apnsKeyId, apnsTeamId], maxInstances: 10 };

async function parentDevices(familyId) {
  const snap = await db.collection(`families/${familyId}/parentDevices`).get();
  return snap.docs.map((d) => ({ ref: d.ref, ...d.data() }));
}

// A kid's log changed. Most changes are a tick and nobody is told.
export const tellParent = onDocumentWritten({ ...pushOptions, document: 'families/{familyId}/childLogs/{childId}' }, async (event) => {
  const after = event.data?.after?.data();
  if (!after) return;
  const events = logEvents(event.data.before?.data(), after);
  if (!events.length) return;
  const { familyId, childId } = event.params;
  const devices = await parentDevices(familyId);
  if (!devices.length) return;
  const family = (await db.doc(`families/${familyId}`).get()).data();
  const child = family?.children?.[childId];
  if (!child) return;
  const utcOffsetMin = devices[0].utcOffsetMin || 0;
  const stateRef = db.doc(`families/${familyId}/notifyState/${childId}`);
  // The limits are counted inside a transaction, so two quick taps can't both get through.
  const message = await db.runTransaction(async (tx) => {
    const state = (await tx.get(stateRef)).data() || {};
    const plan = planPush({ events, child, prefs: family.notify || {}, state, now: Date.now(), utcOffsetMin });
    if (plan.message) tx.set(stateRef, plan.state);
    return plan.message;
  });
  if (message) await sendToDevices(devices, message, apple());
});

// Once an hour: for parents whose local time is about 4pm, look for a kid
// who was using the list and has stopped. At most one nudge a week.
export const nudgeQuietKids = onSchedule({ ...pushOptions, schedule: 'every 60 minutes' }, async () => {
  const now = Date.now();
  const due = await db.collectionGroup('parentDevices').where('nudgeHourUtc', '==', new Date(now).getUTCHours()).get();
  const families = new Map();
  for (const d of due.docs) {
    const familyId = d.ref.parent.parent.id;
    if (!families.has(familyId)) families.set(familyId, []);
    families.get(familyId).push({ ref: d.ref, ...d.data() });
  }
  for (const [familyId, devices] of families) {
    const utcOffsetMin = devices[0].utcOffsetMin || 0;
    if (isQuietTime(now, utcOffsetMin)) continue;
    const family = (await db.doc(`families/${familyId}`).get()).data();
    if (!family || (family.notify && family.notify.nudge === false)) continue;
    for (const [childId, child] of Object.entries(family.children || {})) {
      const logs = (await db.doc(`families/${familyId}/childLogs/${childId}`).get()).data()?.logs;
      const stateRef = db.doc(`families/${familyId}/notifyState/${childId}`);
      const state = (await stateRef.get()).data() || {};
      const message = nudgeDue({ logs, child, prefs: family.notify || {}, state, now, utcOffsetMin });
      if (!message) continue;
      await stateRef.set({ ...state, lastNudgeAt: now });
      await sendToDevices(devices, message, apple());
      break; // one nudge per family per day, even with several quiet kids
    }
  }
});
