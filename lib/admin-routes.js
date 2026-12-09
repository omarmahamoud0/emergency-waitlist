// Staff-only API: triage, the waiting list, rooms and clinical notes.
const crypto = require('crypto');
const express = require('express');
const { pool, transaction } = require('./db');
const { loadBoard } = require('./board');
const auth = require('./auth');
const { HttpError, text, oneOf, id, measurement, birthDate } = require('./http');

const router = express.Router();

router.post('/login', auth.failureLimiter(), (req, res) => {
  res.json({ token: auth.login(req.body?.password ?? '') });
});

router.use(auth.requireStaff); // every route below needs a signed-in staff member

router.post('/logout', (req, res) => {
  auth.logout(req);
  res.status(204).end();
});

router.get('/board', async (req, res) => res.json(await loadBoard()));

router.get('/options', async (req, res) => {
  const [priorities, staff] = await Promise.all([
    pool.query('SELECT priority_id, level, label, description FROM priorities ORDER BY level'),
    pool.query('SELECT staff_id, first_name, last_name, role FROM staff ORDER BY last_name'),
  ]);
  res.json({ priorities: priorities.rows, staff: staff.rows });
});

// ---------- helpers ----------

// 3 random letters. I and O are left out because they look like 1 and 0.
function randomCode() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  return Array.from({ length: 3 }, () => letters[crypto.randomInt(letters.length)]).join('');
}

async function requireRole(db, staffId, role) {
  const { rowCount } = await db.query('SELECT 1 FROM staff WHERE staff_id = $1 AND role = $2', [staffId, role]);
  if (!rowCount) throw new HttpError(400, `Please choose a valid ${role}.`);
}

// Reads a visit and locks the row until the transaction ends.
async function lockVisit(db, visitId, allowedStatuses) {
  const { rows } = await db.query('SELECT * FROM visits WHERE visit_id = $1 FOR UPDATE', [visitId]);
  if (!rows[0]) throw new HttpError(404, 'Visit not found.');
  if (!allowedStatuses.includes(rows[0].status)) {
    throw new HttpError(409, 'This visit has already changed. The list will refresh.');
  }
  return rows[0];
}

async function insertVitals(db, visitId, body) {
  const values = [
    measurement(body, 'temperature_c', 25, 45, { decimal: true }),
    measurement(body, 'heart_rate', 0, 300),
    measurement(body, 'systolic_bp', 0, 300),
    measurement(body, 'diastolic_bp', 0, 200),
    measurement(body, 'respiratory_rate', 0, 100),
    measurement(body, 'oxygen_saturation', 0, 100),
  ];
  if (values.every((v) => v === null)) return false;
  await db.query(`
    INSERT INTO vital_signs (visit_id, temperature_c, heart_rate, systolic_bp,
                             diastolic_bp, respiratory_rate, oxygen_saturation)
    VALUES ($1, $2, $3, $4, $5, $6, $7)`, [visitId, ...values]);
  return true;
}

// ---------- check-in ----------

router.post('/visits', async (req, res) => {
  const body = req.body;
  const patient = {
    first_name: text(body, 'first_name', 50),
    last_name: text(body, 'last_name', 50),
    date_of_birth: birthDate(body),
    sex: oneOf(body, 'sex', ['F', 'M', 'X']),
    health_card_number: text(body, 'health_card_number', 20).replace(/[\s-]/g, '').toUpperCase(),
    phone: text(body, 'phone', 20, { required: false }),
    emergency_contact: text(body, 'emergency_contact', 100, { required: false }),
    allergies: text(body, 'allergies', 1000, { required: false }),
  };
  const priorityId = id(body.priority_id, 'priority');
  const nurseId = id(body.triage_nurse_id, 'triage nurse');
  const complaint = text(body, 'chief_complaint', 255);

  // Retry in the rare case the random code is already in use.
  for (let attempt = 1; ; attempt += 1) {
    const code = randomCode();
    try {
      const visitId = await transaction(async (db) => {
        await requireRole(db, nurseId, 'nurse');

        let { rows } = await db.query(
          'SELECT * FROM patients WHERE health_card_number = $1 FOR UPDATE', [patient.health_card_number]);
        const existing = rows[0];
        if (existing) {
          // Returning patient: make sure the card really belongs to this person.
          if (existing.last_name.toLowerCase() !== patient.last_name.toLowerCase()
              || existing.date_of_birth !== patient.date_of_birth) {
            throw new HttpError(409, 'That health card number belongs to a different patient. Please check it.');
          }
          await db.query(`
            UPDATE patients SET phone = COALESCE($2, phone),
                   emergency_contact = COALESCE($3, emergency_contact),
                   allergies = COALESCE($4, allergies)
             WHERE patient_id = $1`,
          [existing.patient_id, patient.phone, patient.emergency_contact, patient.allergies]);
        } else {
          ({ rows } = await db.query(`
            INSERT INTO patients (first_name, last_name, date_of_birth, sex, health_card_number,
                                  phone, emergency_contact, allergies)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING patient_id`, Object.values(patient)));
        }

        const visit = await db.query(`
          INSERT INTO visits (patient_id, priority_id, triage_nurse_id, chief_complaint, access_code)
          VALUES ($1, $2, $3, $4, $5) RETURNING visit_id`,
        [rows[0].patient_id, priorityId, nurseId, complaint, code]);
        await insertVitals(db, visit.rows[0].visit_id, body);
        return visit.rows[0].visit_id;
      });
      return res.status(201).json({ visit_id: visitId, access_code: code, last_name: patient.last_name });
    } catch (err) {
      if (err.constraint === 'one_active_code_each' && attempt < 10) continue;
      throw err;
    }
  }
});

// ---------- queue actions ----------

router.patch('/visits/:id/priority', async (req, res) => {
  const visitId = id(req.params.id, 'visit');
  const priorityId = id(req.body?.priority_id, 'priority');
  await transaction(async (db) => {
    await lockVisit(db, visitId, ['waiting']);
    await db.query('UPDATE visits SET priority_id = $2 WHERE visit_id = $1', [visitId, priorityId]);
  });
  res.status(204).end();
});

router.post('/visits/:id/start', async (req, res) => {
  const visitId = id(req.params.id, 'visit');
  const roomId = id(req.body?.room_id, 'room');
  const physicianId = id(req.body?.physician_id, 'physician');
  await transaction(async (db) => {
    await lockVisit(db, visitId, ['waiting']);
    await requireRole(db, physicianId, 'physician');
    const room = await db.query(
      'UPDATE rooms SET is_available = FALSE WHERE room_id = $1 AND is_available', [roomId]);
    if (!room.rowCount) throw new HttpError(409, 'That room is no longer available.');
    await db.query(`
      UPDATE visits SET status = 'in_treatment', room_id = $2, physician_id = $3,
             treatment_start_time = now()
       WHERE visit_id = $1`, [visitId, roomId, physicianId]);
  });
  res.status(204).end();
});

// Ends a visit: discharge a treated patient, or record that a waiting patient left.
async function endVisit(visitId, fromStatus, toStatus) {
  await transaction(async (db) => {
    const visit = await lockVisit(db, visitId, [fromStatus]);
    await db.query('UPDATE visits SET status = $2, discharge_time = now() WHERE visit_id = $1',
      [visitId, toStatus]);
    if (visit.room_id) {
      await db.query('UPDATE rooms SET is_available = TRUE WHERE room_id = $1', [visit.room_id]);
    }
  });
}

router.post('/visits/:id/discharge', async (req, res) => {
  await endVisit(id(req.params.id, 'visit'), 'in_treatment', 'discharged');
  res.status(204).end();
});

router.post('/visits/:id/left', async (req, res) => {
  await endVisit(id(req.params.id, 'visit'), 'waiting', 'left');
  res.status(204).end();
});

// ---------- chart: vital signs and treatments ----------

router.get('/visits/:id', async (req, res) => {
  const visitId = id(req.params.id, 'visit');
  const [visit, vitals, treatments] = await Promise.all([
    pool.query(`
      SELECT v.visit_id, v.access_code, v.chief_complaint, v.status, v.arrival_time,
             p.first_name, p.last_name, p.date_of_birth, p.sex, p.health_card_number,
             p.phone, p.emergency_contact, p.allergies
        FROM visits v JOIN patients p USING (patient_id) WHERE v.visit_id = $1`, [visitId]),
    pool.query('SELECT * FROM vital_signs WHERE visit_id = $1 ORDER BY recorded_at DESC', [visitId]),
    pool.query(`
      SELECT t.*, s.last_name AS staff_name FROM treatments t JOIN staff s USING (staff_id)
       WHERE t.visit_id = $1 ORDER BY t.performed_at DESC`, [visitId]),
  ]);
  if (!visit.rows[0]) throw new HttpError(404, 'Visit not found.');
  res.json({ ...visit.rows[0], vitals: vitals.rows, treatments: treatments.rows });
});

router.post('/visits/:id/vitals', async (req, res) => {
  const visitId = id(req.params.id, 'visit');
  await transaction(async (db) => {
    await lockVisit(db, visitId, ['waiting', 'in_treatment']);
    if (!await insertVitals(db, visitId, req.body)) {
      throw new HttpError(400, 'Enter at least one measurement.');
    }
  });
  res.status(201).end();
});

router.post('/visits/:id/treatments', async (req, res) => {
  const visitId = id(req.params.id, 'visit');
  const staffId = id(req.body?.staff_id, 'staff member');
  const type = oneOf(req.body, 'treatment_type',
    ['assessment', 'medication', 'procedure', 'imaging', 'lab_test']);
  const description = text(req.body, 'description', 255);
  await transaction(async (db) => {
    await lockVisit(db, visitId, ['waiting', 'in_treatment']);
    await db.query(`
      INSERT INTO treatments (visit_id, staff_id, treatment_type, description)
      VALUES ($1, $2, $3, $4)`, [visitId, staffId, type, description]);
  });
  res.status(201).end();
});

module.exports = router;
