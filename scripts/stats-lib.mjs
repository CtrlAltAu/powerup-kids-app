// Turns raw database records into the handful of numbers that say whether
// the app is working. No names or emails come out of this, only counts.
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const daysAgo = (today, n) => { const d = new Date(today); d.setDate(d.getDate() - n); return dayKey(d); };
const pct = (a, b) => (b ? ` (${Math.round((a / b) * 100)}%)` : '');

// families: [{ id, createdAt, setupPending, children, tier }]
// logs:     [{ familyId, logs: { 'YYYY-MM-DD': { tasks: { id: true } } } }]
export function summarise({ families, logs, entitlements = [], devices = 0, launchList = 0 }, today = new Date()) {
  const weekAgo = daysAgo(today, 7), fortnightAgo = daysAgo(today, 14);
  const activeDays = new Map(); // familyId -> Set of days with at least one tick
  for (const { familyId, logs: byDay } of logs) {
    const days = activeDays.get(familyId) || new Set();
    for (const [day, log] of Object.entries(byDay || {})) {
      if (Object.values((log && log.tasks) || {}).some(Boolean)) days.add(day);
    }
    activeDays.set(familyId, days);
  }
  const activeSince = (id, since) => [...(activeDays.get(id) || [])].some((day) => day > since);
  const everTicked = families.filter((f) => (activeDays.get(f.id) || new Set()).size > 0);
  const old = families.filter((f) => f.createdAt && f.createdAt <= fortnightAgo);
  return {
    families: families.length,
    finishedSetup: families.filter((f) => !f.setupPending).length,
    everTicked: everTicked.length,
    joinedThisWeek: families.filter((f) => f.createdAt && f.createdAt > weekAgo).length,
    activeThisWeek: families.filter((f) => activeSince(f.id, weekAgo)).length,
    twoWeeksOld: old.length,
    stillGoing: old.filter((f) => activeSince(f.id, weekAgo)).length,
    kids: families.reduce((n, f) => n + Object.keys(f.children || {}).length, 0),
    devices,
    paid: entitlements.filter((e) => e.active && e.expiresAt > today.getTime()).length,
    trials: entitlements.filter((e) => e.active && e.trial && e.expiresAt > today.getTime()).length,
    launchList
  };
}

export function report(s, today = new Date()) {
  const row = (label, value, note = '') => `${label.padEnd(30)}${String(value).padStart(5)}${note}`;
  return [
    `PowerUp Kids, ${today.toDateString()}`,
    '',
    row('Families signed up', s.families),
    row('  finished setup', s.finishedSetup, pct(s.finishedSetup, s.families)),
    row('  ticked at least one mission', s.everTicked, pct(s.everTicked, s.families)),
    row('  joined in the last 7 days', s.joinedThisWeek),
    row('Active in the last 7 days', s.activeThisWeek, pct(s.activeThisWeek, s.families)),
    row('Still going after 2 weeks', s.stillGoing, s.twoWeeksOld ? ` of ${s.twoWeeksOld}${pct(s.stillGoing, s.twoWeeksOld)}` : '  (nobody is 2 weeks old yet)'),
    row('Kids', s.kids),
    row('Kid devices linked', s.devices),
    row('Premium, including trials', s.paid),
    row('  on a free trial now', s.trials),
    row('Launch list emails', s.launchList)
  ].join('\n');
}
