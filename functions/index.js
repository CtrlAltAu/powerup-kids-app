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
import { applyEvent, customerIds } from './entitlement.js';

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
