# Emergency Waitlist: Hospital Triage App

A web app that helps emergency room staff manage the waiting list and lets patients see an approximate wait time.

- **Front end:** HTML, CSS and plain JavaScript
- **Back end:** Node.js with Express
- **Database:** PostgreSQL (`pg` driver)

## Developer guide

### Requirements
- Node.js 18.11 or newer
- PostgreSQL running locally

### Setup
1. Install the packages:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` (Windows: `copy .env.example .env`, macOS/Linux: `cp .env.example .env`).
3. Edit `.env`: set `PGPASSWORD` to your PostgreSQL password and `ADMIN_PASSWORD` to the password staff will use.
4. Create the database and tables:
   ```bash
   npm run db:setup
   ```
5. Start the app:
   ```bash
   npm start
   ```
6. Open <http://localhost:3000> (patients) or <http://localhost:3000/admin> (staff).

The app uses its own database, `emergency_triage`, so it does not touch the `emergency_waitlist` database from Lab 12.

### Commands
| Command | What it does |
|---|---|
| `npm start` | Run the server |
| `npm run dev` | Run and restart on file changes |
| `npm run db:setup` | Create the database, tables and starting data |
| `npm run db:reset` | **Delete all app data** and start over |

### Project structure
```
server.js              starts Express, handles errors
lib/queue.js           queue order and wait estimates (pure functions)
lib/board.js           loads the current waiting list and rooms
lib/patient-routes.js  public API
lib/admin-routes.js    staff API
lib/auth.js            staff sign-in and attempt limiting
lib/http.js            input validation
lib/db.js              PostgreSQL connection and transactions
public/                HTML, CSS and browser JavaScript
sql/                   table definitions and starting data
scripts/               database setup
```

### API
All `/api/admin` routes except `login` need the header `Authorization: Bearer <token>`.

| Method and path | Purpose |
|---|---|
| `POST /api/patient/status` | A patient's own status (`last_name`, `code`) |
| `POST /api/admin/login`, `/logout` | Start or end a staff session |
| `GET /api/admin/board` | Waiting list, patients in treatment, rooms |
| `GET /api/admin/options` | Triage levels and staff |
| `POST /api/admin/visits` | Check in a patient |
| `GET /api/admin/visits/:id` | Patient chart |
| `PATCH /api/admin/visits/:id/priority` | Change the triage level |
| `POST /api/admin/visits/:id/start` | Assign a room and physician |
| `POST /api/admin/visits/:id/discharge` | Discharge |
| `POST /api/admin/visits/:id/left` | Left without being seen |
| `POST /api/admin/visits/:id/vitals` | Record vital signs |
| `POST /api/admin/visits/:id/treatments` | Record a treatment |

### Database
![Database schema](docs/schema.png)

One column was added to this design: `visits.access_code`, the 3-letter code used for patient sign-in. A code is unique among active visits.

## How the waiting list works

The order uses two things: **severity** and **time already waited**.

| Level | Name | Target maximum wait | Assumed time in a room |
|---|---|---|---|
| 1 | Resuscitation | 0 min | 60 min |
| 2 | Emergent | 15 min | 45 min |
| 3 | Urgent | 30 min | 30 min |
| 4 | Less urgent | 60 min | 20 min |
| 5 | Non-urgent | 120 min | 15 min |

1. Level 1 patients go first, then level 2.
2. Levels 3 to 5 are ordered by deadline (arrival time plus target wait). A minor case that has waited a long time can move ahead of a newer, more urgent one.

The **estimate** assumes each patient in line takes the next room to become free. A room that has run past its assumed time counts as 5 more minutes. The levels are modelled on the Canadian Triage and Acuity Scale; the times in a room are made-up planning values.

## User guide: patients
1. At check-in the nurse gives you a **3-letter code**.
2. Open the home page and enter your **last name** and **code**.
3. You will see your approximate wait, how many people are ahead of you and how long you have waited.
4. The page updates every 10 seconds. When it is your turn it shows your room number.
5. Your wait can go up if someone with a more urgent problem arrives. If you feel worse, tell the triage nurse.

Click **Sign out** when using a shared device.

## User guide: triage staff
1. Open `/admin` (or **Staff sign-in**) and enter the staff password.
2. **Check in a patient:** click **+ Check in patient**, fill in the details, choose the severity and your name, then give the patient the code shown.
3. **Read the list:** the next patient is at the top. A red row with ⚠ has waited longer than the target for that level.
4. **Re-assess:** change the level in the drop-down; the list reorders.
5. **Treat:** click **Treat**, then choose a free room and a physician. The button is disabled when no room is free.
6. **Chart:** view patient details and allergies, and record vital signs or treatments.
7. **Discharge:** frees the room.
8. **Left:** removes a patient who left without being seen.

The dashboard refreshes every 5 seconds. Click **Sign out** when you finish.

## Limitations
This is a course project, not a medical system.
- All staff share one password, and sessions end when the server restarts.
- It runs over plain HTTP; real patient data would need HTTPS, individual accounts and audit logs.
- Staff, rooms and triage levels are edited in `sql/seed.sql` (then `npm run db:reset`).
- Use only made-up patient information.
