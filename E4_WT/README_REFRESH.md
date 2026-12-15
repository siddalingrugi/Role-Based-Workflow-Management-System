# Vehicle Insurance Claim Management System — Updated Implementation

## Active database configuration

The active application is configured for the existing `kaggle_auto_insurance_db` database. It uses these existing tables: `policyholders`, `staff_accounts`, `policies`, `vehicles`, `claims`, `assessments`, `claim_payments`, and `audit_history`.

Do not run the legacy `E2_DBMS/database/schema.sql`, `E2_DBMS/database/seed.sql`, or `database/demo_identity_refresh.sql` against this database. Those scripts target the separate E2 schema and may not match the active database. No database schema or seed script is automatically executed by the application.

## Run the website

1. Copy `../E2_DBMS/.env.example` to `../E2_DBMS/.env` and set the local MySQL connection values.
2. Keep `DB_NAME=kaggle_auto_insurance_db` and set a strong `JWT_SECRET`.
3. Open a terminal in `E4_WT` and run `npm install`.
4. If the database has no Admin account, run `node scripts/bootstrap-admin.js` once. The script creates one `ADMIN` account only after an explicit interactive prompt.
5. Run `npm start` and open `http://localhost:3000/`.

## Main features

- Role-based portals for Policyholder, Claims Officer, Surveyor, Finance Officer and Admin.
- Username-based staff authentication using the existing `staff_accounts` columns.
- Admin management of staff access, policyholder records, claims, audit history and Kaggle dataset analytics.
- Finance payment recording against approved claims using `claim_payments` and the E1 workflow validator.
- Claims Officer and Surveyor workflow actions connected to the E1 status validator and actual Kaggle-style database tables.
- Read-only browsing of all Kaggle CSV records; `KAG-` values are dataset references, not actual customer or claim IDs.

## Safety and verification

- No database schema or seed SQL file was changed in this implementation.
- Existing staff/customer records are not rewritten automatically.
- `.env`, `node_modules`, and Git metadata are excluded from the ZIP.
- JavaScript syntax, E1 unit tests, dataset service, and local HTML asset references were checked. Full live integration testing still requires the user's local MySQL server and environment configuration.
