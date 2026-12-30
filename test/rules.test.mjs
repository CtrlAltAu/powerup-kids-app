// Runs the real firestore.rules against the Firestore emulator:
//   npm run test:rules
import test, { after, before, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';

let env;
const MUM = 'mum', STRANGER = 'stranger', TABLET = 'tablet', HACKER = 'hacker';
const kid = { firebase: { sign_in_provider: 'anonymous' } };
const as = (id, token) => env.authenticatedContext(id, token).firestore();

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-powerup', firestore: { rules: readFileSync('firestore.rules', 'utf8') } });
});
after(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'families/mum'), { tier: 'free', children: {} });
    await setDoc(doc(db, 'families/mum/childLogs/ava'), { logs: {} });
    await setDoc(doc(db, 'families/mum/childLogs/ben'), { logs: {} });
    await setDoc(doc(db, 'linkCodes/ABCD2345'), { familyId: MUM, childId: 'ava' });
    await setDoc(doc(db, 'linkedDevices/tablet'), { familyId: MUM, childId: 'ava', code: 'ABCD2345' });
    await setDoc(doc(db, 'entitlements/mum'), { active: false, expiresAt: 0 });
  });
});

test('a parent runs their own family and nobody else can look', async () => {
  await assertSucceeds(getDoc(doc(as(MUM), 'families/mum')));
  await assertSucceeds(updateDoc(doc(as(MUM), 'families/mum'), { children: { ava: {} } }));
  await assertFails(getDoc(doc(as(STRANGER), 'families/mum')));
  await assertFails(getDoc(doc(as(STRANGER), 'families/mum/childLogs/ava')));
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'families/mum')));
  await assertFails(getDocs(collection(as(STRANGER), 'families')));
});
test('nobody can give themselves Premium', async () => {
  await assertFails(updateDoc(doc(as(MUM), 'families/mum'), { tier: 'premium' }));
  await assertFails(setDoc(doc(as(STRANGER), 'families/stranger'), { tier: 'premium' }));
  await assertSucceeds(setDoc(doc(as(STRANGER), 'families/stranger'), { tier: 'free' }));
  await assertFails(setDoc(doc(as(MUM), 'entitlements/mum'), { active: true, expiresAt: 9e15 }));
  await assertSucceeds(getDoc(doc(as(MUM), 'entitlements/mum')));
  await assertFails(getDoc(doc(as(STRANGER), 'entitlements/mum')));
});
test('kid codes cannot be listed, hijacked or changed', async () => {
  await assertFails(getDocs(collection(as(HACKER, kid), 'linkCodes')));
  await assertFails(getDocs(collection(as(STRANGER), 'linkCodes')));
  await assertFails(setDoc(doc(as(STRANGER), 'linkCodes/ABCD2345'), { familyId: STRANGER, childId: 'x' }));
  await assertFails(deleteDoc(doc(as(STRANGER), 'linkCodes/ABCD2345')));
  await assertFails(setDoc(doc(as(STRANGER), 'linkCodes/WXYZ2345'), { familyId: MUM, childId: 'ava' }));
  await assertSucceeds(setDoc(doc(as(MUM), 'linkCodes/WXYZ2345'), { familyId: MUM, childId: 'ava' }));
});
test('a device joins only with a real code for that kid', async () => {
  await assertSucceeds(setDoc(doc(as('new', kid), 'linkedDevices/new'), { familyId: MUM, childId: 'ava', code: 'ABCD2345' }));
  await assertFails(setDoc(doc(as(HACKER, kid), 'linkedDevices/hacker'), { familyId: MUM, childId: 'ben', code: 'ABCD2345' }));
  await assertFails(setDoc(doc(as(HACKER, kid), 'linkedDevices/hacker'), { familyId: MUM, childId: 'ava', code: 'NOPE2345' }));
});
test('a kid device ticks its own list and nothing else', async () => {
  const db = as(TABLET, kid);
  await assertSucceeds(getDoc(doc(db, 'families/mum')));
  await assertSucceeds(updateDoc(doc(db, 'families/mum/childLogs/ava'), { points: 5 }));
  await assertSucceeds(getDoc(doc(db, 'entitlements/mum')));
  await assertFails(updateDoc(doc(db, 'families/mum'), { children: {} }));
  await assertFails(getDoc(doc(db, 'families/mum/childLogs/ben')));
  await assertFails(deleteDoc(doc(db, 'families/mum/childLogs/ava')));
});
test('a new code switches the old device off', async () => {
  await assertSucceeds(deleteDoc(doc(as(MUM), 'linkCodes/ABCD2345')));
  await assertFails(getDoc(doc(as(TABLET, kid), 'families/mum')));
  await assertFails(updateDoc(doc(as(TABLET, kid), 'families/mum/childLogs/ava'), { points: 5 }));
});
test('a device linked during the beta works until a new code is made', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'families/mum'), { tier: 'free', children: { ava: { linkCode: 'ABC234' } } });
    await setDoc(doc(db, 'linkCodes/ABC234'), { familyId: MUM, childId: 'ava' });
    await setDoc(doc(db, 'linkedDevices/oldtablet'), { familyId: MUM, childId: 'ava' });
  });
  const db = as('oldtablet', kid);
  await assertSucceeds(getDoc(doc(db, 'families/mum')));
  await assertSucceeds(updateDoc(doc(db, 'families/mum/childLogs/ava'), { points: 1 }));
  await assertFails(getDoc(doc(db, 'families/mum/childLogs/ben')));
  // The parent makes a new (8-letter) code.
  await updateDoc(doc(as(MUM), 'families/mum'), { children: { ava: { linkCode: 'WXYZ2345' } } });
  await setDoc(doc(as(MUM), 'linkCodes/WXYZ2345'), { familyId: MUM, childId: 'ava' });
  await deleteDoc(doc(as(MUM), 'linkCodes/ABC234'));
  await assertFails(getDoc(doc(db, 'families/mum')));
});
test('a parent can erase everything', async () => {
  const db = as(MUM);
  const devices = await assertSucceeds(getDocs(query(collection(db, 'linkedDevices'), where('familyId', '==', MUM))));
  for (const d of devices.docs) await assertSucceeds(deleteDoc(d.ref));
  for (const path of ['linkCodes/ABCD2345', 'families/mum/childLogs/ava', 'families/mum/leaderboard/ava', 'globalLeaderboard/mum_ava', 'families/mum']) {
    await assertSucceeds(deleteDoc(doc(db, path)));
  }
});
test('anyone can join the launch list, nobody can read it', async () => {
  const visitor = env.unauthenticatedContext().firestore();
  await assertSucceeds(setDoc(doc(visitor, 'launchList/a'), { email: 'dad@example.com' }));
  await assertFails(setDoc(doc(visitor, 'launchList/b'), { email: 'not an email' }));
  await assertFails(setDoc(doc(visitor, 'launchList/c'), { email: 'dad@example.com', admin: true }));
  await assertFails(setDoc(doc(visitor, 'launchList/d'), { email: `${'x'.repeat(120)}@example.com` }));
  await assertFails(setDoc(doc(visitor, 'launchList/a'), { email: 'other@example.com' }));
  await assertFails(getDoc(doc(visitor, 'launchList/a')));
  await assertFails(getDocs(collection(as(MUM), 'launchList')));
});
test("a parent's phone address is theirs alone, and only the server counts notifications", async () => {
  const phone = { token: 'abc', platform: 'ios', utcOffsetMin: 660, nudgeHourUtc: 5, updatedAt: '2027-02-03' };
  await assertSucceeds(setDoc(doc(as(MUM), `families/${MUM}/parentDevices/p1`), phone));
  await assertFails(setDoc(doc(as(MUM), `families/${MUM}/parentDevices/p2`), { ...phone, platform: 'web' }));
  await assertFails(setDoc(doc(as(MUM), `families/${MUM}/parentDevices/p3`), { ...phone, extra: true }));
  await assertFails(getDoc(doc(as(STRANGER), `families/${MUM}/parentDevices/p1`)));
  await assertFails(setDoc(doc(as(STRANGER), `families/${MUM}/parentDevices/p9`), phone));
  await assertFails(setDoc(doc(as(MUM), `families/${MUM}/notifyState/ava`), { count: 0 }));
  await assertFails(getDoc(doc(as(MUM), `families/${MUM}/notifyState/ava`)));
  await assertSucceeds(deleteDoc(doc(as(MUM), `families/${MUM}/notifyState/ava`)));
  await assertSucceeds(deleteDoc(doc(as(MUM), `families/${MUM}/parentDevices/p1`)));
});
test('the worldwide leaderboard is shut', async () => {
  await assertFails(getDocs(collection(as(MUM), 'globalLeaderboard')));
  await assertFails(setDoc(doc(as(MUM), 'globalLeaderboard/mum_ava'), { familyId: MUM, nickname: 'Swift Fox 1' }));
});
