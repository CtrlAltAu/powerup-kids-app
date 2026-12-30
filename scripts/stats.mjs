// npm run stats: how many families signed up, set up, came back and paid.
// It reads your own database directly, so no analytics company is involved.
//
// One-time setup on your PC:
//   1. Firebase console > Project settings > Service accounts >
//      Generate new private key. Save the file OUTSIDE this folder.
//   2. Windows:  set GOOGLE_APPLICATION_CREDENTIALS=C:\path\to\key.json
// Then: npm run stats
import { applicationDefault, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { report, summarise } from './stats-lib.mjs';

const emulator = !!process.env.FIRESTORE_EMULATOR_HOST;
const projectId = process.env.GCLOUD_PROJECT || 'powerup-kids-app';
if (!emulator && !process.env.GOOGLE_APPLICATION_CREDENTIALS) {
  console.log('Set GOOGLE_APPLICATION_CREDENTIALS to your key file first. See the top of scripts/stats.mjs.');
  process.exit(1);
}
initializeApp(emulator ? { projectId } : { credential: applicationDefault(), projectId });
const db = getFirestore();

const [families, logs, entitlements, devices, launchList] = await Promise.all([
  db.collection('families').select('createdAt', 'setupPending', 'children', 'tier').get(),
  db.collectionGroup('childLogs').get(),
  db.collection('entitlements').get(),
  db.collection('linkedDevices').count().get(),
  db.collection('launchList').count().get()
]);
console.log(report(summarise({
  families: families.docs.map((d) => ({ id: d.id, ...d.data() })),
  logs: logs.docs.map((d) => ({ familyId: d.ref.parent.parent.id, logs: d.data().logs })),
  entitlements: entitlements.docs.map((d) => d.data()),
  devices: devices.data().count,
  launchList: launchList.data().count
})));
