// Decides what, if anything, a parent's phone is told. Parents are busy,
// so the rules are strict and live in one place:
//   - only three things are ever sent: "asked for help", "waiting for your
//     tick", and "finished the whole list"
//   - one message per change, never a burst
//   - at most LIMITS.perDay a day for each kid, with gaps between repeats
//   - nothing at night
//   - one nudge a week, at most, when a kid has gone quiet
// Plain functions, no network: index.js feeds them and sends the result.
export const LIMITS = {
  perDay: 4,           // messages a day, per kid, all kinds together
  helpGapMin: 15,      // between two "asked for help"
  checkGapMin: 60,     // between two "waiting for your tick"
  nudgeGapDays: 7,     // between two "gone quiet" nudges
  nudgeAfterDays: 2,   // quiet days before the first nudge
  nudgeGiveUpDays: 14, // after this long, stop asking
  quietFrom: 20 * 60,  // 8:00pm, parent's local time
  quietTo: 6 * 60 + 30 // 6:30am
};

const local = (now, utcOffsetMin) => new Date(now + (utcOffsetMin || 0) * 60000);
export function localDay(now, utcOffsetMin) { return local(now, utcOffsetMin).toISOString().slice(0, 10); }
export function localMinutes(now, utcOffsetMin) { const d = local(now, utcOffsetMin); return d.getUTCHours() * 60 + d.getUTCMinutes(); }
export function isQuietTime(now, utcOffsetMin) {
  const m = localMinutes(now, utcOffsetMin);
  return m >= LIMITS.quietFrom || m < LIMITS.quietTo;
}
const cleanName = (name) => String(name || 'Your kid').replace(/[\u0000-\u001f]/g, '').slice(0, 20);
const gained = (before, after) => Object.keys(after || {}).filter((id) => after[id] && !(before && before[id]));

// What changed between two saves of a kid's log that a parent might want to know.
export function logEvents(before, after) {
  const events = [];
  const was = (before && before.logs) || {};
  const now = (after && after.logs) || {};
  for (const day of Object.keys(now)) {
    const a = now[day] || {}, b = was[day] || {};
    for (const taskId of gained(b.helpRequested, a.helpRequested)) events.push({ type: 'help', taskId, day });
    for (const taskId of gained(b.tasksPending, a.tasksPending)) events.push({ type: 'check', taskId, day });
    if (a.allDoneCelebrated && !b.allDoneCelebrated) events.push({ type: 'done', day });
  }
  return events;
}

// prefs: { needsYou, done, nudge }, each on unless set to false.
// state: what was sent so far, kept per kid. Returns { message, state }.
export function planPush({ events, child, prefs = {}, state = {}, now, utcOffsetMin = 0 }) {
  const today = localDay(now, utcOffsetMin);
  const next = state.day === today ? { ...state } : { lastNudgeAt: state.lastNudgeAt || 0, day: today, count: 0 };
  const none = { message: null, state: next };
  const todays = (events || []).filter((e) => e.day === today);
  if (!todays.length || isQuietTime(now, utcOffsetMin) || next.count >= LIMITS.perDay) return none;
  const name = cleanName(child && child.name);
  const title = (id) => { const t = ((child && child.tasks) || []).find((x) => x.id === id); return t ? String(t.title).slice(0, 40) : 'a mission'; };
  const minsSince = (t) => (t ? (now - t) / 60000 : Infinity);
  const help = todays.find((e) => e.type === 'help');
  const check = todays.find((e) => e.type === 'check');
  const done = todays.find((e) => e.type === 'done');
  let message = null;
  if (help && prefs.needsYou !== false && minsSince(next.lastHelpAt) >= LIMITS.helpGapMin) {
    message = { type: 'help', title: `${name} asked for help`, body: `Stuck on: ${title(help.taskId)}.` };
    next.lastHelpAt = now;
  } else if (done && prefs.done !== false && next.doneDay !== today) {
    message = { type: 'done', title: `${name} finished the whole list`, body: 'Every mission done today.' };
    next.doneDay = today;
  } else if (check && prefs.needsYou !== false && minsSince(next.lastCheckAt) >= LIMITS.checkGapMin) {
    message = { type: 'check', title: `${name} says a mission is done`, body: `${title(check.taskId)} is waiting for your tick.` };
    next.lastCheckAt = now;
  }
  if (!message) return none;
  next.count += 1;
  return { message, state: next };
}

// The one nudge: a kid who was using the list and has stopped. The parent
// opening it with them is what restarts it, so that is all it asks for.
export function nudgeDue({ logs, child, prefs = {}, state = {}, now, utcOffsetMin = 0 }) {
  if (prefs.nudge === false || !child || !(child.tasks || []).length) return null;
  const used = Object.keys(logs || {}).filter((day) => Object.values((logs[day] || {}).tasksEverDone || {}).some(Boolean)).sort();
  if (!used.length) return null;
  const today = localDay(now, utcOffsetMin);
  const quietDays = Math.round((Date.parse(today) - Date.parse(used[used.length - 1])) / 86400000);
  if (quietDays < LIMITS.nudgeAfterDays || quietDays > LIMITS.nudgeGiveUpDays) return null;
  if (state.lastNudgeAt && now - state.lastNudgeAt < LIMITS.nudgeGapDays * 86400000) return null;
  const name = cleanName(child.name);
  return { type: 'nudge', title: `${name}'s list has been quiet`, body: `Nothing ticked for ${quietDays} days. Opening it together for two minutes usually gets it going again.` };
}
