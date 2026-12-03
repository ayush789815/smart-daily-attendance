# Smart School Attendance System — Project Status

**Last checked:** December 1, 2026

## Summary

The React/Vite dashboard now reads its school, student, class, attendance, report, and account data from Flask APIs backed by the existing MySQL database. Admin and Teacher authentication uses hashed passwords and signed, HTTP-only session cookies. Backend permissions limit teachers to their assigned classes.

The application code and database routes have been exercised. The first Admin account has been created; the school still needs to add classes, students, teachers, and attendance records before the dashboard has school data to display.

## Database

The existing database is `smart_school_attendance`. The original `classes`, `students`, `users`, and `attendance` tables and their records were preserved. The migration added:

- `is_active` to `students` and `users` for archival/deactivation without removing history.
- `teacher_classes` to associate teacher accounts with permitted classes.
- `school_settings` for database-backed school configuration.

Current row counts after the integration checks and cleanup:

| Table | Rows |
|---|---:|
| `classes` | 0 |
| `students` | 0 |
| `users` | 1 |
| `attendance` | 0 |
| `teacher_classes` | 0 |
| `school_settings` | 0 |

Students are records only. The API does not create student accounts or allow student login. Student records are archived instead of physically deleted, preserving attendance history. Account deactivation is also reversible.

## Authentication and permissions

- Admin and Teacher accounts are stored in `users`; passwords are hashed with Werkzeug's password-hashing utilities and are never returned by API responses.
- A signed session cookie is HTTP-only and uses `SameSite=Lax`; mutating requests require a CSRF token.
- The backend reads the authenticated user and role from MySQL on protected requests. It does not trust a role supplied by the frontend.
- Teachers can read and mark attendance only for assigned classes. Admin-only operations include managing classes, student records, accounts, and school settings.
- The first administrator has been provisioned; no default username or password is included in source code.

## API routes

| Method and path | Access | Purpose |
|---|---|---|
| `GET /` | Public | Backend health response |
| `GET /api/auth/csrf` | Public | Obtain a CSRF token |
| `POST /api/auth/login` | Public | Authenticate an Admin or Teacher |
| `GET /api/auth/me` | Signed in | Return the current user, without password data |
| `POST /api/auth/logout` | Signed in | End the session |
| `GET /api/profile` | Signed in | Profile and assigned classes |
| `GET /api/dashboard?date=YYYY-MM-DD` | Signed in | Scoped statistics, weekly attendance, class summaries, recent records, and school name |
| `GET /api/settings` | Signed in | Read school settings |
| `PUT /api/settings` | Admin | Update the school name |
| `GET /api/classes` and `GET /api/classes/<id>` | Signed in | List accessible classes and view class details |
| `POST /api/classes`, `PATCH /api/classes/<id>`, `DELETE /api/classes/<id>` | Admin | Manage classes; deletion is blocked if the class is in use |
| `GET /api/students` and `GET /api/students/<id>` | Signed in | Search/list accessible students and view details |
| `POST /api/students`, `PATCH /api/students/<id>`, `DELETE /api/students/<id>` | Admin | Create, update, archive, or restore student records |
| `GET /api/users` | Admin | List accounts without password hashes |
| `POST /api/users`, `PATCH /api/users/<id>`, `DELETE /api/users/<id>` | Admin | Create, update, or deactivate Admin/Teacher accounts |
| `GET /api/users/<id>/classes`, `PUT /api/users/<id>/classes` | Admin | Read or replace a Teacher's class assignments |
| `GET /api/attendance` | Signed in | Filter attendance by date, range, class, status, or student |
| `POST /api/attendance/bulk` | Admin or assigned Teacher | Mark or update attendance for a class |
| `PATCH /api/attendance/<id>` | Admin or assigned Teacher | Change an attendance status |
| `DELETE /api/attendance/<id>` | Admin | Delete an attendance entry |
| `GET /api/reports/attendance` | Signed in | Date-range reports grouped by day or month |

The backend validates request data, returns appropriate HTTP errors, prevents teachers from accessing unassigned classes, and avoids exposing database exception details to clients.

## Frontend

- The existing dashboard layout is retained and uses Tailwind CSS.
- Dashboard cards, charts, class summaries, and recent activity load from the dashboard API.
- Dashboard attendance percentages use active enrollment as the denominator; report percentages are based on saved attendance records, so unmarked students are not included in report rates.
- Student and class pages use database-backed lists, search, details, and Admin forms.
- Attendance can be marked, filtered, reviewed, and updated. Reports support date ranges and daily/monthly grouping.
- Admin and Teacher sidebars show different routes. Frontend route checks improve navigation UX; backend authorization remains authoritative.
- Data pages include loading, error, and empty states. Successful changes trigger refreshes and notifications.
- The central API client includes session cookies and obtains CSRF tokens for writes.

## Setup and run

The local `backend/.env` contains the MySQL connection settings and a generated Flask session secret. Keep it private; it is excluded by the root `.gitignore`. A safe template is in `backend/.env.example`.

If configuring a new environment, generate a signing key with:

```bash
python -c "import secrets; print(secrets.token_hex(32))"
```

Set the output as `FLASK_SECRET_KEY` in `backend/.env`, along with the MySQL settings. Do not put credentials in source files or commit `.env`.

Run the additive, re-runnable migration and create the first Admin interactively:

```bash
cd backend
source venv/bin/activate
python migrate.py
python seed_admin.py
python app.py
```

`seed_admin.py` prompts for the Admin's name, username, and password. It does not use a built-in account or password.

In a second terminal, start the frontend:

```bash
cd frontend
npm install
npm run dev
```

The Flask API defaults to port `5001` to avoid macOS AirPlay Receiver conflicts on port `5000`; the frontend API base defaults to `http://localhost:5001/api`. Set `PORT` and `VITE_API_BASE_URL` together if you choose another port. The backend's allowed frontend origins can be set with `FRONTEND_ORIGINS`.

## Verification performed

- `python -m unittest discover -s tests -v`: 6 backend unit tests passed.
- `python -m py_compile ...`: backend files compile.
- `npm run lint`: passed.
- `npm run build`: passed.
- Live MySQL integration exercised Admin/Teacher login, class/student/account creation, class-scoped teacher access, attendance marking and editing, dashboard/report reads, password-hash non-disclosure, and student archival. Temporary test records were removed; all six database tables have zero rows.

## Remaining work and deployment notes

- Sign in with the provisioned Admin account, then add real school records. Until then, empty states and zero-valued statistics are expected.
- The settings page currently supports the school name; additional school settings can be added when requirements are defined.
- Use HTTPS and set `SESSION_COOKIE_SECURE=true` in production. Restrict `FRONTEND_ORIGINS` to the deployed frontend and keep `FLASK_DEBUG=false`.
