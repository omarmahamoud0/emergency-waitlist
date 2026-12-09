-- Reference data. Levels follow the five-level Canadian Triage and Acuity Scale (CTAS).
INSERT INTO priorities (level, label, description, max_wait_minutes) VALUES
  (1, 'Resuscitation', 'Immediate threat to life or limb', 0),
  (2, 'Emergent',      'Potential threat to life, limb or function', 15),
  (3, 'Urgent',        'Could progress to a serious problem', 30),
  (4, 'Less urgent',   'Would benefit from care within an hour or two', 60),
  (5, 'Non-urgent',    'Minor or chronic problem', 120);

INSERT INTO rooms (room_number, room_type) VALUES
  ('T1', 'trauma'), ('E1', 'exam'), ('E2', 'exam'), ('O1', 'observation');

INSERT INTO staff (first_name, last_name, role, email) VALUES
  ('Priya',  'Patel', 'nurse',      'ppatel@hospital.example'),
  ('Marc',   'Roy',   'nurse',      'mroy@hospital.example'),
  ('Alice',  'Smith', 'physician',  'asmith@hospital.example'),
  ('David',  'Jones', 'physician',  'djones@hospital.example'),
  ('Sara',   'Brown', 'technician', 'sbrown@hospital.example');
