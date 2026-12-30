import { runsOn } from './routines.js';

// Works out which reminders to put on the phone. Plain dates in, plain list
// out, so it can be tested without a phone.
//
// iPhones keep at most 64 pending reminders per app, so we fill the next
// seven days in time order and stop at 60. The app tops this up each time it
// opens. Missions already done today are skipped, and so are days a mission
// doesn't run (school days only, weekends only).
export function planReminders({ missions, cueMinutes = 0, doneToday = {}, now = Date.now(), days = 7, max = 60 }) {
  const out = [];
  for (let day = 0; day < days; day++) {
    for (const m of missions || []) {
      if (!/^\d{1,2}:\d{2}$/.test(m.time || '')) continue;
      if (day === 0 && doneToday[m.id]) continue;
      const [h, min] = m.time.split(':').map(Number);
      const at = new Date(now);
      at.setDate(at.getDate() + day);
      at.setHours(h, min, 0, 0);
      if (!runsOn(m, at)) continue;
      out.push({ at: at.getTime(), title: m.title, body: "It's time. Tap to tick it off." });
      if (cueMinutes > 0) {
        out.push({ at: at.getTime() - cueMinutes * 60000, title: 'Almost time to switch', body: `${m.title} is in ${cueMinutes} min.` });
      }
    }
  }
  return out
    .filter((r) => r.at > now)
    .sort((a, b) => a.at - b.at)
    .slice(0, max)
    .map((r, i) => ({ id: i + 1, ...r }));
}
