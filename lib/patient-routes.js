// Public API: a patient sees only their own place in line.
const express = require('express');
const { pool } = require('./db');
const { loadBoard } = require('./board');
const { failureLimiter } = require('./auth');
const { HttpError, text } = require('./http');

const router = express.Router();

router.post('/status', failureLimiter(), async (req, res) => {
  const lastName = text(req.body, 'last_name', 50);
  const code = text(req.body, 'code', 3).toUpperCase();

  const found = await pool.query(`
    SELECT v.visit_id, v.status, p.first_name
      FROM visits v JOIN patients p USING (patient_id)
     WHERE v.access_code = $1 AND lower(p.last_name) = lower($2)
     ORDER BY v.arrival_time DESC LIMIT 1`, [code, lastName]);
  const visit = found.rows[0];
  if (!visit) throw new HttpError(404, 'No visit matches that last name and code.');

  const board = await loadBoard();
  const inLine = board.waiting.find((v) => v.visit_id === visit.visit_id);
  const treating = board.inTreatment.find((v) => v.visit_id === visit.visit_id);
  // The status may have changed between the two reads, so trust the newer one.
  let status = visit.status;
  if (inLine) status = 'waiting';
  if (treating) status = 'in_treatment';

  res.json({
    first_name: visit.first_name,
    status,
    estimated_minutes: inLine?.estimated_minutes ?? null,
    people_ahead: inLine ? inLine.position - 1 : null,
    waited_minutes: inLine?.waited_minutes ?? null,
    room_number: treating?.room_number ?? null,
  });
});

module.exports = router;
