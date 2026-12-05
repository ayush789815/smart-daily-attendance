# Railway deployment

This project runs as three Railway services: the React frontend, the Flask API,
and a MySQL database. The frontend and backend Dockerfiles are in their
respective directories.

## 1. Create the Railway services

1. Push this project to a private GitHub repository and create a Railway project
   from it.
2. Add a MySQL database service to that project.
3. Add a backend service from the repository and set its **Root Directory** to
   `/backend`. Railway will build `backend/Dockerfile`.
4. Add a frontend service from the same repository and set its **Root
   Directory** to `/frontend`. Railway will build `frontend/Dockerfile`.
5. Enable public domains for the frontend and backend. The frontend container
   listens on port `8080`.

Do not upload `backend/.env`, database dumps, or credentials to GitHub.

## 2. Configure backend variables

In the backend service's Railway **Variables**, add the following variables.
Use Railway's reference picker to select the corresponding values from the
MySQL service; the reference format is shown here as an example:

```text
DB_HOST=${{MySQL.MYSQLHOST}}
DB_PORT=${{MySQL.MYSQLPORT}}
DB_USER=${{MySQL.MYSQLUSER}}
DB_PASSWORD=${{MySQL.MYSQLPASSWORD}}
DB_NAME=${{MySQL.MYSQLDATABASE}}
```

Replace `MySQL` with the exact database service name if it differs. Also set:

```text
FLASK_SECRET_KEY=<generate a unique random secret>
FLASK_DEBUG=false
SESSION_COOKIE_SECURE=true
SESSION_COOKIE_SAMESITE=None
FRONTEND_ORIGINS=https://<your-frontend-domain>
```

`SESSION_COOKIE_SAMESITE=None` and `SESSION_COOKIE_SECURE=true` are required
when the frontend and API use different Railway domains so browsers send the
session cookie with credentialed API requests.

Generate the secret locally with:

```bash
python -c "import secrets; print(secrets.token_hex(32))"
```

Paste the result directly into Railway's variable editor. Do not send it in
chat or commit it to source control. `PORT` is supplied by Railway.

## 3. Copy the existing database

The current local database contains the original table definitions and records;
the repository's `migrate.py` only adds newer tables/columns. Export the
existing `smart_school_attendance` database, then import it into the Railway
MySQL database before running the migration.

Use the local MySQL connection settings from `backend/.env` and the Railway
MySQL **public TCP proxy** connection details. Keep the dump in a private
location: it contains account hashes and school records. The `-p` option prompts
for the password without putting it in the command line.

```bash
mysqldump --single-transaction --routines --triggers \
  -h <local-db-host> -P <local-db-port> -u <local-db-user> -p \
  smart_school_attendance > smart-school-attendance.sql

mysql -h <railway-public-host> -P <railway-public-port> \
  -u <railway-db-user> -p <railway-db-name> \
  < smart-school-attendance.sql
```

Once the import is complete and verified, remove the temporary dump and disable
the public TCP proxy if it is no longer needed. Do not overwrite an existing
production database without taking a separate backup first.

## 4. Run the migration and create public URLs

Install the Railway CLI, link the local project to Railway, and select the
backend service. From the `backend` directory, run:

```bash
railway run python migrate.py
```

This applies the additive migration to the imported database. The copied
database already includes the current administrator account.

Set the frontend service variable `API_BASE_URL` to the backend's public URL
with `/api` appended, for example:

```text
API_BASE_URL=https://<your-backend-domain>/api
```

Use the backend service's public HTTPS domain, not the MySQL hostname or a
Railway variable placeholder such as `${API_BASE_URL}`. The frontend ignores
unresolved placeholders and reports a configuration error instead of sending
requests to a malformed URL.

The frontend reads this variable when its container starts, so it does not
require a rebuild when the backend domain changes. Confirm that
`FRONTEND_ORIGINS` is the frontend's exact HTTPS origin (without a trailing
slash), then redeploy both services.

## 5. Verify

- Open `https://<your-backend-domain>/`; it should return the API health
  response.
- Open the frontend domain and sign in using the administrator credentials
  already present in the copied database.
- Verify that the browser can load dashboard data and that login persists after
  a page refresh.

If sign-in or API requests fail, check Railway backend logs and confirm that the
frontend URL, `FRONTEND_ORIGINS`, and database variable references are correct.
