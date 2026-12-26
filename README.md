# Meinvest — Mutual Fund & Policy Tracker

Mobile-friendly web application for tracking mutual fund and insurance client visits, admin approvals, and monthly worker commissions.

## Setup

### 1. Supabase Database
1. Open your Supabase project SQL Editor.
2. Run [supabase/schema.sql](supabase/schema.sql) to create `users`, `commission_rates`, and `client_submissions`.

### 2. Backend (`server/`)
1. Copy `server/.env.example` to `server/.env` and fill in `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `JWT_SECRET`.
2. Start the backend:
   ```bash
   cd server
   npm run dev
   ```
   The server runs on `http://localhost:4000` and automatically seeds the default Admin account (`ADMIN_USER_ID` / `ADMIN_PASSWORD` from `.env`) if none exists.

### 3. Frontend (`client/`)
1. Start the React app:
   ```bash
   cd client
   npm run dev
   ```
2. Open:
   - Admin Portal: `http://localhost:5173/admin`
   - Worker Portal: `http://localhost:5173/worker`
