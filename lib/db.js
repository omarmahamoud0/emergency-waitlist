require('dotenv').config({ quiet: true });
const { Pool, types } = require('pg');

// Return DATE columns as plain 'YYYY-MM-DD' text so time zones cannot shift a birthday.
types.setTypeParser(1082, (value) => value);

const config = {
  host: process.env.PGHOST || '127.0.0.1',
  port: Number(process.env.PGPORT || 5432),
  user: process.env.PGUSER || 'postgres',
  password: process.env.PGPASSWORD || '',
  database: process.env.PGDATABASE || 'emergency_triage',
};

const pool = new Pool(config);
pool.on('error', (err) => console.error('Idle database connection error:', err.message));

// Run several queries as one all-or-nothing transaction.
async function transaction(work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { pool, config, transaction };
