# ItemTracker-Website

A lost-and-found application built with Node.js, Express, and PostgreSQL.

## Deploy on Render

1. In Render, create a Blueprint from this repository and select `render.yaml`.
2. The Blueprint creates a free web service and a Render PostgreSQL resource. `DATABASE_URL` is intentionally managed manually so the service can use another PostgreSQL provider. The server initializes the schema from `PostgreSQL.session.sql` at startup.
3. In the web service's Environment settings, set `DATABASE_URL` to the Supabase Session Pooler connection string (port `5432`). For node-postgres, use `sslmode=require&uselibpqcompat=true` to require encrypted connections while using libpq-compatible SSL behavior. Keep the connection string in Render's environment settings, not in source control.
4. Set an account as an administrator with `npm run make-admin -- <ID number>` while `DATABASE_URL` points to the active database.

The unused Render PostgreSQL resource expires after 30 days. The free web service spins down after 15 minutes without traffic and has no persistent disk, so uploaded images may disappear after spin-downs, restarts, or deploys; sessions are also cleared when the service restarts. Use paid resources and persistent storage for production data.

## Run locally

Install dependencies with `npm ci`, set `DATABASE_URL` to a PostgreSQL connection string, then run `npm start`. The database must be reachable before the server starts.
