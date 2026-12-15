# Vehicle Insurance Claim Management System — Implementation Handover

## Verified application database

The configured database is `kaggle_auto_insurance_db`. The verified tables are:

- `policyholders`
- `staff_accounts`
- `policies`
- `vehicles`
- `claims`
- `assessments`
- `claim_payments`
- `audit_history`

The implementation in this package targets those tables and their verified columns. It does not run or require the separate E2 `vehicle_insurance_db` schema. Existing SQL schema, seed files and records are preserved.

## Staff authentication

Staff authentication uses `staff_accounts.username`, `password_hash`, `staff_role`, and `account_status`. Supported roles are `CLAIMS_OFFICER`, `SURVEYOR`, `FINANCE_OFFICER`, and `ADMIN`. Existing Claims Officer and Surveyor accounts remain unchanged.

The database inspected for this implementation had no ADMIN or FINANCE_OFFICER accounts. Create the first Admin account once, from the `E4_WT` directory, after installing dependencies and configuring `E2_DBMS/.env`:

```bash
node scripts/bootstrap-admin.js
```

The script checks that `DB_NAME` is exactly `kaggle_auto_insurance_db`, refuses to create a duplicate Admin, hashes the password, and inserts one `ADMIN` row into `staff_accounts`. It does not alter existing accounts or schema. After logging in as Admin, use Staff Management to create the Finance Officer account and any additional staff accounts.

## Start the application

1. Copy `E2_DBMS/.env.example` to `E2_DBMS/.env` and fill in the local MySQL connection values and a strong JWT secret.
2. Confirm `DB_NAME=kaggle_auto_insurance_db`.
3. Open a terminal in `E4_WT` and run `npm install`.
4. Run `node scripts/bootstrap-admin.js` once if no Admin account exists.
5. Start the application with `node backend/server.js`.
6. Open `http://localhost:3000/` and choose Staff Portal or Customer Portal.

## Implemented areas

- Unified responsive staff portal theme using navy, blue and teal accents.
- Staff login for all four staff roles using the actual username-based schema.
- Admin overview, staff creation/status control, policyholder listing, claims listing, audit history and read-only Kaggle dataset analytics.
- Finance overview, approved-claim listing, payment recording and payment history using `claim_payments`.
- Payment recording is transactional, uses the E1 validator for APPROVED → REIMBURSEMENT_RECORDED → CLOSED, supports multiple payment entries against the outstanding reserve, updates cumulative paid totals, and closes the claim only when the target amount is fully paid.
- Kaggle CSV remains a read-only source; its generated `KAG-` references are dataset row references, not real customer or claim identifiers.

## Database safety and known limitations

- No database schema changes are included.
- No SQL schema/seed scripts are run automatically.
- The initial Admin bootstrap is an explicit one-time command, not an automatic server startup action.
- `audit_history.claim_id` is required by the verified schema. Therefore staff account create/activation actions are not written to claim audit history because there is no valid claim ID to associate with them.
- `claim_payments` stores completed payment records. Finance can record one or more completed payment entries against an approved claim; the workflow remains `REIMBURSEMENT_RECORDED` while a balance remains and moves to `CLOSED` when fully paid. It does not model a separate pending bank-transfer settlement process.
- The verified database currently has no `APPROVED` workflow claims, so the Finance approved-claims list may initially be empty until the Claims Officer workflow advances a claim to `APPROVED`.
- Full live integration testing against the user's local MySQL server must be run on that machine; this packaging environment does not have access to the user's local database credentials/server.

For complete module-by-module architecture, E1/E2/E3/E4 integration details, and API documentation, see [ARCHITECTURE_AND_IMPLEMENTATION.md](./ARCHITECTURE_AND_IMPLEMENTATION.md).

## Student readability review checkpoint — 2026-12-15

- Reviewed the uploaded source for E1, E2, E3 and E4.
- E1 Merge Sort now uses one shared recursive split-and-merge implementation for both numeric claim IDs and record sorting. The existing exported `mergeSort` function and its `mergeSortRecords` property are preserved for E4 compatibility.
- Expanded E1 Merge Sort tests to cover record sorting by property, custom key selector, descending order, stable equal-key ordering, numeric-looking strings, and preservation of the original array.
- Simplified the E3 memory usage calculation to a basic loop for easier reading.
- Simplified E4 legacy status normalization while preserving its lookup order and exported service interface.
- Added `STUDENT_CODE_GUIDE.md` with a simple explanation of the four engines and their main code paths.
- E2 SQL operation files were reviewed and left unchanged because their parameterized queries and optional transaction connections are already direct and changing them without a live test database would add risk.
- Long E4 route and frontend files were reviewed but not broadly rewritten because they contain many connected request/response and UI behaviours. Their routes, API contracts and authorization checks must remain stable.
- Verification: all 5 E1 test files passed; all 35 E3 tests passed; E4 DAA service sorting and legacy status-normalization checks passed; all JavaScript files in E1, E2, E3 and E4 passed `node --check`. Database-dependent E2 and full E4 runtime workflows still require testing against a separate safe test database and the user's local environment.
