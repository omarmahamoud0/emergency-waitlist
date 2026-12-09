// Loads the current state of the emergency room from the database.
const { pool } = require('./db');
const { estimateQueue } = require('./queue');

async function loadBoard() {
  // One statement for visits, so a patient can never appear in both lists.
  const [visits, rooms] = await Promise.all([
    pool.query(`
      SELECT v.visit_id, v.access_code, v.chief_complaint, v.status,
             v.arrival_time, v.treatment_start_time,
             p.first_name, p.last_name, p.allergies,
             pr.level, pr.label, pr.max_wait_minutes,
             r.room_number,
             s.last_name AS physician_name
        FROM visits v
        JOIN patients p    USING (patient_id)
        JOIN priorities pr USING (priority_id)
        LEFT JOIN rooms r  USING (room_id)
        LEFT JOIN staff s  ON s.staff_id = v.physician_id
       WHERE v.status IN ('waiting', 'in_treatment')
       ORDER BY v.treatment_start_time, v.visit_id`),
    pool.query('SELECT room_id, room_number, room_type, is_available FROM rooms ORDER BY room_number'),
  ]);

  const waiting = visits.rows.filter((v) => v.status === 'waiting');
  const inTreatment = visits.rows.filter((v) => v.status === 'in_treatment');
  const openRooms = rooms.rows.filter((r) => r.is_available);

  return {
    waiting: estimateQueue(waiting, inTreatment, openRooms.length),
    inTreatment,
    rooms: rooms.rows,
  };
}

module.exports = { loadBoard };
