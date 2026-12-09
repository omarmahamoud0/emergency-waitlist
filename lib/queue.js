// Pure queue logic (no database, no web server), so it is easy to test.

// Rough number of minutes a room is busy for a patient of each triage level.
const TREATMENT_MINUTES = { 1: 60, 2: 45, 3: 30, 4: 20, 5: 15 };
// A room running past its expected time is assumed to need a few more minutes.
const MIN_REMAINING = 5;

const minutesBetween = (from, to) => (to - from) / 60000;

// Orders waiting visits using BOTH severity and time already waited:
//   1. Level 1, then level 2, always go first (safety).
//   2. Levels 3-5 are ordered by their deadline (arrival + max wait), so a
//      long-waiting minor case eventually moves ahead of newer, more urgent ones.
function sortQueue(visits) {
  const tier = (v) => Math.min(v.level, 3);
  const deadline = (v) => v.arrival_time.getTime() + v.max_wait_minutes * 60000;
  return [...visits].sort((a, b) =>
    tier(a) - tier(b) ||
    deadline(a) - deadline(b) ||
    a.arrival_time - b.arrival_time ||
    a.visit_id - b.visit_id);
}

// Simulates the queue: each patient in order takes whichever room frees up first.
// waiting:     visits with { level, max_wait_minutes, arrival_time, visit_id }
// inTreatment: visits with { level, treatment_start_time }
// openRooms:   number of rooms that are empty and usable right now
// Returns the sorted queue with position, waited_minutes, estimated_minutes, overdue.
// estimated_minutes is null when no room is in service.
function estimateQueue(waiting, inTreatment, openRooms, now = new Date()) {
  const freeIn = Array(openRooms).fill(0);
  for (const v of inTreatment) {
    const elapsed = minutesBetween(v.treatment_start_time, now);
    freeIn.push(Math.max(TREATMENT_MINUTES[v.level] - elapsed, MIN_REMAINING));
  }

  return sortQueue(waiting).map((v, index) => {
    let estimate = null;
    if (freeIn.length > 0) {
      freeIn.sort((a, b) => a - b);
      estimate = Math.round(freeIn[0]);
      freeIn[0] += TREATMENT_MINUTES[v.level];
    }
    const waited = Math.max(0, Math.floor(minutesBetween(v.arrival_time, now)));
    return {
      ...v,
      position: index + 1,
      waited_minutes: waited,
      estimated_minutes: estimate,
      overdue: waited > v.max_wait_minutes,
    };
  });
}

module.exports = { sortQueue, estimateQueue, TREATMENT_MINUTES };
