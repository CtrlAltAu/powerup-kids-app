import test from 'node:test';
import assert from 'node:assert/strict';
import { planReminders } from '../src/reminders.js';
import { ROUTINES, buildTasks } from '../src/routines.js';
import { applyEvent } from '../functions/entitlement.js';
import { CONFIG } from '../src/config.js';

const FAMILY = 'abcDEF1234567890abcdEFGH1234';
const OTHER = 'zyxWVU0987654321zyxwVUTS0987';
const buy = (over = {}) => ({ type: 'INITIAL_PURCHASE', app_user_id: FAMILY, entitlement_ids: ['premium'],
  event_timestamp_ms: 1000, expiration_at_ms: 9000, product_id: 'annual', store: 'APP_STORE', period_type: 'TRIAL', ...over });

test('buying turns Premium on until the paid-up date', () => {
  const [{ familyId, data }] = applyEvent(buy());
  assert.equal(familyId, FAMILY);
  assert.equal(data.active, true);
  assert.equal(data.expiresAt, 9000);
  assert.equal(data.trial, true);
});
test('cancelling keeps Premium until it runs out, expiry ends it', () => {
  assert.equal(applyEvent(buy({ type: 'CANCELLATION', event_timestamp_ms: 2000 }))[0].data.active, true);
  assert.equal(applyEvent(buy({ type: 'EXPIRATION', event_timestamp_ms: 9001 }))[0].data.active, false);
});
test('a refund that moves the expiry into the past ends Premium', () => {
  assert.equal(applyEvent(buy({ type: 'CANCELLATION', event_timestamp_ms: 5000, expiration_at_ms: 4000 }))[0].data.active, false);
});
test('a failed card payment keeps Premium through the grace period', () => {
  const [{ data }] = applyEvent(buy({ type: 'BILLING_ISSUE', event_timestamp_ms: 9100, grace_period_expiration_at_ms: 20000 }));
  assert.equal(data.active, true);
  assert.equal(data.expiresAt, 20000);
});
test('late, unrelated and anonymous events are ignored', () => {
  assert.deepEqual(applyEvent(buy(), { [FAMILY]: { active: false, updatedAt: 5000 } }), []);
  assert.deepEqual(applyEvent(buy({ entitlement_ids: ['other'] })), []);
  assert.deepEqual(applyEvent(buy({ app_user_id: '$RCAnonymousID:abc' })), []);
  assert.deepEqual(applyEvent({ type: 'TEST' }), []);
  assert.deepEqual(applyEvent(undefined), []);
});
test('a transfer moves Premium to the new account', () => {
  const held = { active: true, expiresAt: 9000, updatedAt: 1 };
  const out = applyEvent({ type: 'TRANSFER', event_timestamp_ms: 3000, transferred_from: [FAMILY], transferred_to: [OTHER] }, { [FAMILY]: held });
  assert.equal(out.find((x) => x.familyId === FAMILY).data.active, false);
  assert.equal(out.find((x) => x.familyId === OTHER).data.active, true);
});

const now = new Date(2027, 1, 3, 7, 30).getTime();
const missions = [{ id: 'a', time: '07:00', title: 'Up' }, { id: 'b', time: '08:00', title: 'Bag' }, { id: 'c', time: '', title: 'No time' }];
test('reminders are in the future, in order, and skip what is done', () => {
  const plan = planReminders({ missions, now, days: 2 });
  assert.deepEqual(plan.map((r) => r.title), ['Bag', 'Up', 'Bag']);
  assert.ok(plan.every((r) => r.at > now));
  assert.equal(planReminders({ missions, now, days: 1, doneToday: { b: true } }).length, 0);
});
test('heads-up reminders come before the mission', () => {
  const [cue, due] = planReminders({ missions, now, days: 1, cueMinutes: 5 });
  assert.equal(due.at - cue.at, 5 * 60000);
});
test('never more than 60, the most an iPhone can hold safely', () => {
  const many = Array.from({ length: 30 }, (_, i) => ({ id: `${i}`, title: `${i}`, time: `${String(8 + (i % 12)).padStart(2, '0')}:00` }));
  const plan = planReminders({ missions: many, now, cueMinutes: 3 });
  assert.equal(plan.length, 60);
  assert.equal(new Set(plan.map((r) => r.id)).size, 60);
});

test('any two starter routines fit the free plan, in time order', () => {
  let n = 0;
  for (const a of ROUTINES) for (const b of ROUTINES) {
    const tasks = buildTasks([a.id, b.id], () => `id${n++}`);
    assert.ok(tasks.length <= CONFIG.freeMissionLimit);
    assert.deepEqual(tasks.map((t) => t.time), tasks.map((t) => t.time).toSorted());
  }
});

import { runsOn, tasksOn } from '../src/routines.js';
test('school-day missions skip weekends, and their reminders do too', () => {
  const sat = new Date(2027, 1, 6, 6, 0), mon = new Date(2027, 1, 8, 6, 0);
  const list = [{ id: 'a', time: '07:00', title: 'Bag', days: 'school' }, { id: 'b', time: '09:00', title: 'Footy', days: 'weekend' }, { id: 'c', time: '19:00', title: 'Teeth' }];
  assert.deepEqual(tasksOn(list, sat).map((t) => t.id), ['b', 'c']);
  assert.deepEqual(tasksOn(list, mon).map((t) => t.id), ['a', 'c']);
  assert.equal(runsOn({}, sat), true);
  const plan = planReminders({ missions: list, now: sat.getTime(), days: 3 });
  assert.deepEqual(plan.map((r) => r.title), ['Footy', 'Teeth', 'Footy', 'Teeth', 'Bag', 'Teeth']);
  assert.ok(buildTasks(['morning', 'bedtime'], () => 'x', true).some((t) => t.days === 'school' ) && buildTasks(['bedtime'], () => 'x', true).every((t) => !t.days));
});
test('the webhook finds the family id among aliases', () => {
  const [{ familyId }] = applyEvent(buy({ app_user_id: '$RCAnonymousID:abc', aliases: ['$RCAnonymousID:abc', FAMILY] }));
  assert.equal(familyId, FAMILY);
});

import { report, summarise } from '../scripts/stats-lib.mjs';
test('the stats count sign-ups, setup, activity and who is still going', () => {
  const today = new Date(2027, 1, 20);
  const tick = { tasks: { a: true } };
  const s = summarise({
    families: [
      { id: 'old-active', createdAt: '2027-02-01', children: { a: {}, b: {} } },
      { id: 'old-gone', createdAt: '2027-02-02', children: { a: {} } },
      { id: 'new', createdAt: '2027-02-18', children: { a: {} } },
      { id: 'never-set-up', createdAt: '2027-02-19', setupPending: true, children: { a: {} } }
    ],
    logs: [
      { familyId: 'old-active', logs: { '2027-02-02': tick, '2027-02-19': tick } },
      { familyId: 'old-gone', logs: { '2027-02-03': tick, '2027-02-19': { tasks: { a: false } } } },
      { familyId: 'new', logs: { '2027-02-18': tick } }
    ],
    entitlements: [{ active: true, trial: true, expiresAt: today.getTime() + 1 }, { active: true, expiresAt: 5 }],
    devices: 2, launchList: 7
  }, today);
  assert.deepEqual(s, { families: 4, finishedSetup: 3, everTicked: 3, joinedThisWeek: 2, activeThisWeek: 2, twoWeeksOld: 2, stillGoing: 1, kids: 5, devices: 2, paid: 1, trials: 1, launchList: 7 });
  assert.match(report(s, today), /Still going after 2 weeks\s+1 of 2 \(50%\)/);
});
