// Creates the database (if needed), its tables and the reference data.
//   npm run db:setup    first-time setup
//   npm run db:reset    DELETES all data in this app's database and starts over
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');
const { config } = require('../lib/db');

const sql = (file) => fs.readFileSync(path.join(__dirname, '..', 'sql', file), 'utf8');

async function main() {
  const reset = process.argv.includes('--reset');

  const admin = new Client({ ...config, database: 'postgres' });
  await admin.connect();
  const found = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [config.database]);
  if (!found.rowCount) await admin.query(`CREATE DATABASE ${admin.escapeIdentifier(config.database)}`);
  await admin.end();

  const db = new Client(config);
  await db.connect();
  const existing = await db.query(`SELECT to_regclass('public.patients') AS t, to_regclass('public.visits') AS v`);
  const { t, v } = existing.rows[0];
  // Never touch tables that belong to something else (for example the Lab 12 database).
  if (t && !v) {
    throw new Error(`Database "${config.database}" already has other tables. Set PGDATABASE to a new name in .env.`);
  }
  if (v && !reset) {
    console.log('Tables already exist. Run "npm run db:reset" to start over.');
  } else {
    await db.query('BEGIN');
    if (v) {
      await db.query(`
        DROP TABLE treatments, vital_signs, visits, patients, priorities, rooms, staff;
        DROP TYPE sex_type, staff_role, room_type, visit_status, treatment_kind;`);
    }
    await db.query(sql('schema.sql'));
    await db.query(sql('seed.sql'));
    await db.query('COMMIT');
    console.log(`Database "${config.database}" is ready.`);
  }
  await db.end();
}

main().catch((err) => {
  console.error('Database setup failed:', err.message);
  process.exit(1);
});
