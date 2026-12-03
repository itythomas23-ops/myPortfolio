# Supabase database setup

Supabase is optional for local use. Without `DATABASE_URL`, the public portfolio
serves its built-in default profile and content, but admin editing is unavailable
and content changes are not persisted. Start it with `npm start` and open
`http://localhost:3000`.

When `DATABASE_URL` is configured, the portfolio server connects to Supabase
PostgreSQL with `pg`. The browser continues to call the existing Express API; it
must never receive the database connection string or a Supabase service-role
key. The database tables have Row Level Security enabled without public
policies. The server connection must use the database owner/server role from
Supabase's connection details, and its connection string must remain private.

## 1. Create a Supabase project

Create a project in a region near the Render service. Set a strong database
password and save it securely. In the Supabase dashboard, open **Connect** and
copy a PostgreSQL connection string suitable for a Node server hosted outside
Supabase. Prefer the session pooler if a direct connection is unavailable from
Render. Use the SSL settings supplied by Supabase.

## 2. Configure local environment

Copy `.env.example` to `.env`, then replace the placeholders:

```text
DATABASE_URL=postgresql://postgres:...@...:5432/postgres?sslmode=verify-full
ADMIN_INITIAL_PASSWORD=...
UPLOAD_DIR=./data/uploads
```

Keep `.env` private; it is ignored by Git. `ADMIN_INITIAL_PASSWORD` is only
needed if the destination database does not yet have an admin record. Choose a
unique password of at least 12 characters. It is hashed before storage.
Use `sslmode=verify-full` in the URL (and percent-encode special characters in
the database password). If the dashboard's copied URL says `sslmode=require`,
change that parameter to `sslmode=verify-full`.

## 3. Apply the schema

Install dependencies and run the versioned migrations:

```sh
npm ci
npm run db:migrate
```

This creates `schema_migrations` and applies SQL files from `migrations/`.
Migrations are explicit and are not run automatically by the web server.

## 4. Import existing SQLite data

Stop any process still writing to the SQLite database, or use a consistent
backup copy. The import command defaults to a dry run and reads
`data/portfolio.sqlite` without writing to it:

```sh
npm run db:import-sqlite
```

Review the source counts. Before applying, verify `DATABASE_URL` points to the
intended Supabase project, and then import:

```sh
npm run db:import-sqlite -- --apply
```

The import refuses to proceed if the destination already has portfolio data.
Only if you intentionally want to replace the destination's profile, content,
admin credentials, and sessions, run:

```sh
npm run db:import-sqlite -- --apply --replace
```

That replacement is transactional and limited to those portfolio tables. The
SQLite source is opened read-only and is never deleted or changed. The import
copies the existing salted password hash and password-change flag, not a
plaintext password; it does not copy active sessions. Profile image files are
not stored in SQLite, so keep or copy the existing files into the configured
uploads directory.

For a SQLite file at another path, set `SQLITE_PATH` when running the import
command. Do not use a production database URL until you have backed up the
destination and reviewed the dry-run output.

## 5. Configure Render

The Blueprint in `render.yaml` declares `DATABASE_URL` as a secret. In the
Render dashboard, set it to the Supabase connection string. Keep
`UPLOAD_DIR=/var/data/uploads` and the persistent disk: this migration leaves
photo uploads on that disk. Keep `ADMIN_INITIAL_PASSWORD` set if the imported
database has no admin row; otherwise it is not used to replace the imported
credential.

Run the schema migration and SQLite import before directing the deployed app at
the new database. Do not remove the Render disk until you have confirmed the
portfolio photo works and have separately backed up any needed upload files.

## 6. Deploy and verify

After setting environment variables, deploy and check:

- `GET /healthz` returns `{"status":"ok"}` after successfully reaching Postgres.
- `GET /api/content` returns the profile, skills, projects, and contact values.
- The home page displays the migrated content and profile photo.
- `/adminpanel` accepts the expected admin password; password change, content
  saves, logout, and photo upload/removal work.

The web server expects migrations to have been applied before startup. Database
connection errors are reported as server errors; they are not replaced with
default data. Do not put database credentials in frontend files or expose
tables to the Supabase `anon` or `authenticated` API roles.
