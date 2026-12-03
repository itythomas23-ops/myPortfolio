# Thomas Itohowo Benson Portfolio

A personal portfolio website built with HTML, CSS, and JavaScript, with an
Express server for public content, admin editing, and profile photo uploads.
The server can use Supabase PostgreSQL for persistent content storage.

## Requirements

- Node.js 22.13.1 or later
- npm

## Run locally

Install dependencies and start the server:

```sh
npm ci
npm start
```

Open [http://localhost:3000](http://localhost:3000) for the portfolio. The
admin panel is at [http://localhost:3000/adminpanel](http://localhost:3000/adminpanel).

Without `DATABASE_URL`, the server serves its built-in public portfolio content;
admin editing and persistent content changes are unavailable.

## Configure the database

Supabase is optional. To enable persistent content and admin editing, configure
the environment variables in `.env.example` in a private `.env` file, then
apply the database migrations:

```sh
cp .env.example .env
npm run db:migrate
```

Set `DATABASE_URL` to your PostgreSQL connection string and choose a strong
`ADMIN_INITIAL_PASSWORD` if the database does not already have an admin
account. Keep `.env` private; it is excluded from Git. See
[SUPABASE.md](SUPABASE.md) for database setup, importing existing SQLite data,
and deployment details.

## Tests

```sh
npm test
```

## Deployment

The project includes a Render Blueprint in `render.yaml`. Configure its secret
environment variables and follow the migration and deployment guidance in
[SUPABASE.md](SUPABASE.md).
