
# Vehicle Insurance Claim Management System (VICMS)
Repository: Role-Based-Workflow-Management-System

A four-engine academic mini project integrating:

- **E1 – DAA:** Claim workflow validation, searching, sorting, and complexity analysis.
- **E2 – DBMS:** Database access, transactions, and audit operations.
- **E3 – OS:** Process management, scheduling, synchronization, locking, and resource management.
- **E4 – WT:** Node.js/Express backend and role-based web portals.

## Repository structure

- `E1_DAA/` – Algorithms, workflow validation, and algorithm tests.
- `E2_DBMS/` – Database connection, SQL operations, and DBMS tests.
- `E3_OS/` – Operating-system engine modules and tests.
- `E4_WT/` – Web application backend, frontend, scripts, and dataset integration.
- `ARCHITECTURE_AND_IMPLEMENTATION.md` – Architecture and implementation details.
- `PROJECT_HANDOVER.md` – Project handover notes.

## Prerequisites

- Windows, macOS, or Linux
- Node.js and npm
- MySQL Server
- Git

## Configuration

1. Open `E2_DBMS/` and copy `.env.example` to `.env`.
2. Fill in the database connection values locally.
3. Never commit `.env` or publish database passwords, JWT secrets, or private credentials.
4. Configure the existing database separately. Do not run schema, seed, backup, or refresh SQL scripts against an existing database without reviewing them and obtaining approval.

## Install and run the web application

```bash
cd E4_WT
npm install
npm start
```

The server is configured to start on port `3000` by default. Open `http://localhost:3000`.

## Important repository safety notes

- `node_modules/` is excluded. Install dependencies using `npm install`.
- Local `.env` files and secrets are excluded.
- Local backup archives and archived implementation folders are excluded.
- Private claim-document uploads are not included in this public source package.
- Database seed, backup, and identity-refresh SQL files were intentionally omitted from this GitHub-ready copy to reduce the risk of accidental database modification. The original uploaded archive remains unchanged.

## Verification status

The supplied source archive was checked for JavaScript syntax using `node --check`. Static syntax checks passed for the 84 active JavaScript files inspected. This does not constitute runtime, database, security, or end-to-end testing.
=======
# Role-Based-Workflow-Management-System

