-- Hospital Triage Database (PostgreSQL), based on the Lab 11 ERD (docs/schema.png).
-- One addition: visits.access_code, the 3-letter code patients use to sign in.

CREATE TYPE sex_type       AS ENUM ('F', 'M', 'X');
CREATE TYPE staff_role     AS ENUM ('nurse', 'physician', 'technician');
CREATE TYPE room_type      AS ENUM ('trauma', 'exam', 'observation');
CREATE TYPE visit_status   AS ENUM ('waiting', 'in_treatment', 'discharged', 'left');
CREATE TYPE treatment_kind AS ENUM ('assessment', 'medication', 'procedure', 'imaging', 'lab_test');

CREATE TABLE patients (
  patient_id          SERIAL PRIMARY KEY,
  first_name          VARCHAR(50) NOT NULL,
  last_name           VARCHAR(50) NOT NULL,
  date_of_birth       DATE        NOT NULL,
  sex                 sex_type    NOT NULL,
  health_card_number  VARCHAR(20) NOT NULL UNIQUE,
  phone               VARCHAR(20),
  emergency_contact   VARCHAR(100),
  allergies           TEXT
);

CREATE TABLE priorities (
  priority_id      SERIAL PRIMARY KEY,
  level            SMALLINT     NOT NULL UNIQUE CHECK (level BETWEEN 1 AND 5),
  label            VARCHAR(30)  NOT NULL,
  description      VARCHAR(255) NOT NULL,
  max_wait_minutes INT          NOT NULL CHECK (max_wait_minutes >= 0)
);

CREATE TABLE rooms (
  room_id      SERIAL PRIMARY KEY,
  room_number  VARCHAR(10) NOT NULL UNIQUE,
  room_type    room_type   NOT NULL,
  is_available BOOLEAN     NOT NULL DEFAULT TRUE
);

CREATE TABLE staff (
  staff_id    SERIAL PRIMARY KEY,
  first_name  VARCHAR(50)  NOT NULL,
  last_name   VARCHAR(50)  NOT NULL,
  role        staff_role   NOT NULL,
  email       VARCHAR(100) NOT NULL UNIQUE,
  phone       VARCHAR(20)
);

CREATE TABLE visits (
  visit_id             SERIAL PRIMARY KEY,
  patient_id           INT NOT NULL REFERENCES patients,
  priority_id          INT NOT NULL REFERENCES priorities,
  room_id              INT REFERENCES rooms,
  triage_nurse_id      INT NOT NULL REFERENCES staff (staff_id),
  physician_id         INT REFERENCES staff (staff_id),
  access_code          CHAR(3) NOT NULL CHECK (access_code ~ '^[A-Z]{3}$'),
  chief_complaint      VARCHAR(255) NOT NULL,
  arrival_time         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  treatment_start_time TIMESTAMPTZ,
  discharge_time       TIMESTAMPTZ,
  status               visit_status NOT NULL DEFAULT 'waiting'
);

-- The database itself enforces these rules, even if two staff click at once.
CREATE UNIQUE INDEX one_active_code_each     ON visits (access_code) WHERE status IN ('waiting', 'in_treatment');
CREATE UNIQUE INDEX one_active_visit_each    ON visits (patient_id)  WHERE status IN ('waiting', 'in_treatment');
CREATE UNIQUE INDEX one_patient_per_room     ON visits (room_id)     WHERE status = 'in_treatment';

CREATE TABLE vital_signs (
  vital_id          SERIAL PRIMARY KEY,
  visit_id          INT NOT NULL REFERENCES visits ON DELETE CASCADE,
  recorded_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  temperature_c     DECIMAL(4,1) CHECK (temperature_c BETWEEN 25 AND 45),
  heart_rate        INT CHECK (heart_rate BETWEEN 0 AND 300),
  systolic_bp       INT CHECK (systolic_bp BETWEEN 0 AND 300),
  diastolic_bp      INT CHECK (diastolic_bp BETWEEN 0 AND 200),
  respiratory_rate  INT CHECK (respiratory_rate BETWEEN 0 AND 100),
  oxygen_saturation INT CHECK (oxygen_saturation BETWEEN 0 AND 100)
);

CREATE TABLE treatments (
  treatment_id   SERIAL PRIMARY KEY,
  visit_id       INT NOT NULL REFERENCES visits ON DELETE CASCADE,
  staff_id       INT NOT NULL REFERENCES staff,
  treatment_type treatment_kind NOT NULL,
  description    VARCHAR(255)   NOT NULL,
  performed_at   TIMESTAMPTZ    NOT NULL DEFAULT now()
);
