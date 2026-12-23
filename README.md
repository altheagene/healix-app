# Healix 

Healix is a web-based School Clinic Management System designed to streamline the management of student health services. It allows school staff to efficiently track medical records, appointments, and clinic inventory while providing better care to students.

Features

- Student Medical Profiles: Keep detailed records of student health history and current conditions.
- Appointments & Queue Management: Schedule and manage student visits efficiently.
- Inventory Management: Track medicines, supplies, and equipment in the clinic.
- Staff Roles & Access Control: Assign different roles to staff members for better organization.
- Reports & Analytics: Generate reports to monitor student health trends and clinic activities.

## How it fits together

- `app/` is the frontend: React Router 7, React 19 and Tailwind, built with Vite.
- `backend/` is the API: Flask on SQLite. Routes live in `controllers/`, SQL in `models/`.
- The browser logs in with `POST /validateuser` and sends the returned token as
  `Authorization: Bearer <token>` on every other request.

## Running it locally

You need Python 3.12+ and Node 20+.

### Backend

```bash
cd backend
python -m venv venv
venv\Scripts\activate          # macOS/Linux: source venv/bin/activate
pip install -r requirements-dev.txt
python setup_db.py             # first time only: creates db/clinic.db and an admin account
```

Then start it, with a secret of your own:

```bash
# PowerShell
$env:HEALIX_SECRET = python -c "import secrets; print(secrets.token_urlsafe(48))"
python app.py
```

The API listens on http://127.0.0.1:5000.

### Frontend

```bash
npm install
npm run dev
```

Open http://localhost:5173 and log in with the admin account from `setup_db.py`.

## Configuration

| Variable | Where | What it does |
| --- | --- | --- |
| `HEALIX_SECRET` | backend, **required** | Signs login tokens. The server will not start without it. Keep it secret and keep it the same across restarts, or everyone is logged out. |
| `HEALIX_ALLOWED_ORIGINS` | backend | Comma-separated frontend URLs allowed to call the API. Defaults to the local dev servers. Set it to your real frontend URL in production. |
| `HEALIX_TRUST_PROXY` | backend | Set to `1` only behind a reverse proxy (Railway, nginx), so the real client IP is used for login throttling and the audit log. |
| `HEALIX_UTC_OFFSET` | backend | The clinic's time zone, as an offset. Defaults to `+08:00` (Philippines). "Today" and every saved time follow it, whatever zone the server runs in. |
| `HEALIX_DB` | backend | Path to the clinic database. Defaults to `backend/db/clinic.db`. |
| `HEALIX_STUDENT_DB` | backend | Path to the student registry database. Defaults to `backend/db/students.db`. |
| `VITE_API_URL` | frontend, at build time | The API's address. Defaults to `http://127.0.0.1:5000`. |

## Installing it as an app

Healix can have its own icon and window. Open the live site, then:

- **Chrome or Edge on a computer:** click the install icon in the address bar, or use the
  browser menu's install option.
- **Android:** browser menu > **Install app** or **Add to Home screen**.
- **iPhone or iPad:** Share > **Add to Home Screen**.

It is the same website, so it updates by itself and still needs internet. No records are kept
for offline use. The name, colours and icons are in `public/manifest.webmanifest`.

## The demo

`/demo` lets anyone look around with no account: they pick a role and get a clinic of made-up
students that is theirs alone, erased when they leave or after 20 minutes without use.

It is a separate server (`backend/demo_app.py`) that never has the clinic database's settings,
so nothing done in the demo can reach real records. On Render it starts by itself. Locally:

```bash
cd backend
waitress-serve --host=127.0.0.1 --port=5001 demo_app:app
```

The made-up records are in `backend/demo_data.py`.

## Roles

| Role | Can do |
| --- | --- |
| Staff | Everything except saving visit records and medications, adding staff, and reading the audit log |
| Nurse, Doctor | Everything Staff can, plus saving visit records and medications |
| Admin | Everything, including adding staff and reading the audit log |

Every API route must be listed in `ROUTE_ROLES` in `backend/roles.py`. A route that is not
listed is refused for every role, and the server prints a warning at startup naming it.

## Data and privacy

The databases hold student health records and staff passwords. They are listed in
`.gitignore` and must never be committed. To share the table structure, update
`backend/db/schema.sql` instead.

## Tests and checks

```bash
cd backend
python -m pytest          # tests
python -m ruff check .    # lint
```

The tests build a throwaway database from `db/schema.sql` with made-up data. They never
touch `db/clinic.db`.

For the frontend:

```bash
npm run typecheck
npm run lint
```

CI runs all of these, plus a production build, on every push.

## Backups

```bash
cd backend
python backup_db.py
```

This copies the database to `backend/backups/` while the server keeps running, and keeps
the 14 newest copies (`HEALIX_BACKUPS_TO_KEEP` changes that; `HEALIX_BACKUP_DIR` changes
where they go). Run it daily with Windows Task Scheduler or cron, and copy the backups
somewhere other than the server itself. Backups contain patient data: store them as
carefully as the database.

## Deploying

Healix runs on **[Render](https://render.com)** with a **[TiDB Cloud](https://tidbcloud.com)**
database. `render.yaml` sets up one web service that holds both the website and the API; only
the website can be reached from outside. Both have free plans, which change, so check them first.

1. **Database.** Create a cluster in TiDB Cloud, in the same region as the app (Singapore in
   `render.yaml`). Click **Connect** and create a password. Note the host, user and password.
   Healix creates its own `healix` database and tables.
2. **App.** In Render choose **New > Blueprint** and pick this repository. It asks for:

   | Variable | Value |
   |---|---|
   | `HEALIX_SCHOOL` | A short name for the school, like `st-mary`. It locks the database to that school. |
   | `MYSQL_HOST`, `MYSQL_USER`, `MYSQL_PASSWORD` | From TiDB's Connect window. The user looks like `xxxx.root`. |
   | `HEALIX_ADMIN_USERNAME`, `HEALIX_ADMIN_PASSWORD` | The first admin's sign-in. Used once, while there are no accounts. |

   Everything else is set for you. The first build takes a few minutes.
3. **Sign in** at the address Render gives you. You choose a new password and set up two-step
   sign-in. Then delete `HEALIX_ADMIN_PASSWORD` in Render's settings.

### Another school

Each school gets a separate Healix: its own address, database and accounts. Never put two
schools in one. For each new school, repeat the steps above with:

- a **new TiDB cluster**, so its login cannot reach any other school's records
- a **new Blueprint** in Render, from this same repository, with that school's `HEALIX_SCHOOL`

Healix writes the school's name into its database at the first start. A copy set up for
another school then refuses to start on that database, and so does one whose login can open
another school's records. The departments in `backend/school.py` and `app/school.ts` are
still the same for every school.

**A Healix that was running before `HEALIX_SCHOOL` existed** keeps working and warns in its
log. Lock it before adding a second school: in Render's Environment page delete
`HEALIX_ADMIN_PASSWORD`, add `HEALIX_SCHOOL`, and save. Everyone signs in once more.

Good to know:

- On Render's free plan the app sleeps when nobody uses it, and the next visit takes about a minute.
- The database starts empty. Records on your own computer are not copied to it.
- `backup_db.py` and the other database scripts are for SQLite files. On TiDB, check which
  backups your plan includes before you keep real records there.

| Variable | What it does |
|---|---|
| `HEALIX_SCHOOL` | The school this copy is for. A new TiDB or MySQL database needs it. |
| `MYSQL_HOST` | Turns MySQL/TiDB on. Without it the API uses the SQLite file. |
| `MYSQL_PORT`, `MYSQL_DATABASE` | Default to `3306` and `healix`. TiDB uses port `4000`. |
| `MYSQL_SSL` | `1` encrypts the connection. Required unless the database is on the same machine. |
| `HEALIX_CLIENT_IP_HEADER` | The header with the visitor's real address: `cf-connecting-ip` on Render. |

To try the same container on your computer, with Docker:

```
docker build -f deploy/render.Dockerfile -t healix .
```
