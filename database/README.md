# Shared MR quota records

The Management Team panel stores cross-account MR quota progress in Supabase so Staffing Department members and Presidential Team members can review it.

## 1. Create the table

Open the Supabase SQL Editor for the project you intend to use and run:

`database/management_quota_records.sql`

## 2. Configure the Management Team Vercel project

Add these server-side environment variables to the Vercel project that deploys this repository:

- `SUPABASE_URL` — the Supabase project URL.
- `SUPABASE_SERVICE_ROLE_KEY` — the Supabase service-role key.

Keep the service-role key server-side. Never add it to `index.html`, public environment variables, or client-side JavaScript. Redeploy after adding or changing environment variables.

## 3. Access model

- Store Assistant through Store Director: can read and update only their own quota record.
- Staffing Department: can read all submitted MR quota records.
- Vice President, President, Vice Chairperson, and Store Chairperson: can read all submitted MR quota records.
- Other roles: denied by the API after Roblox group verification.

Records are keyed by Roblox user ID and Monday week-start date. The API obtains the user ID and role from the signed Roblox session; it does not accept a client-supplied user ID.

## Presidential audit history

The same SQL file also creates `presidential_audit_logs`. Only the verified Presidential Team roles can read or create entries through `/api/roblox/presidential-logs`. Each entry records the verified actor, role, category, optional target, details, and timestamp.

## Current scope

Shared quota records store normal and alternative MR progress. The HR dashboard calculates completion percentages from the configured quota rules. The Presidential audit log stores executive oversight entries. Alternative quota approval submissions remain a separate workflow.


## Presidential Command Center

After the original quota/audit SQL has been applied, run `presidential_command_center.sql` in the Supabase SQL Editor for the same project used by the Management Team app. This creates the shared MR request, hosted-shift, and organization activity tables. Keep `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` configured in the Management Team Vercel project; the service-role key must remain server-side and must never be placed in browser code.

The Presidential Command Center checks the live Roblox group rank threshold using the rank number assigned to the exact `President` role. Members at that rank or higher can review MR leave-of-absence and quota-exemption requests. MR members can submit their own requests and hosted-shift records. Recruitment application statuses are read from the existing shared `applications` table.
