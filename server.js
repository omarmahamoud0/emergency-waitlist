// Entry point: serves the web pages and the JSON API.
require('dotenv').config({ quiet: true });
const path = require('path');
const express = require('express');
const patientRoutes = require('./lib/patient-routes');
const adminRoutes = require('./lib/admin-routes');

const app = express();
const port = process.env.PORT || 3000;

app.use(express.json({ limit: '20kb' }));
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

app.use('/api/patient', patientRoutes);
app.use('/api/admin', adminRoutes);

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));

// One place to turn errors into friendly JSON responses.
app.use((err, req, res, next) => {
  if (err.constraint === 'one_active_visit_each') {
    return res.status(409).json({ error: 'This patient is already checked in.' });
  }
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid request.' });
  if (err.code === '23503') return res.status(400).json({ error: 'A selected item does not exist.' });
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 && !err.status ? 'Server error.' : err.message });
});

app.listen(port, () => console.log(`Emergency waitlist running at http://localhost:${port}`));
