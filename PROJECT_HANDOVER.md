# VICMS handover · 17 December 2026

## Existing staff accounts

The owner reported the following active accounts. The read-only local checker compares these details with MySQL. No passwords are included. Do not bootstrap, recreate or reset these accounts during setup.

| ID | Username | Role | Status |
|---|---|---|---|
| 1 | claims.officer | CLAIMS_OFFICER | Active |
| 2 | surveyor | SURVEYOR | Active |
| 3 | finance.officer | FINANCE_OFFICER | Active |
| 4 | admin | ADMIN | Active |

## Live acceptance steps

Follow README.md first. Use the live installation for authorized read-only checks. Perform all changes below on an authorized disposable test copy with separate configuration. Keep browser headers, tokens and policyholder details private.

1. Run the local check. Sign in to each department with its existing credentials. Check the name and ID on Profile, then refresh, use Back and Forward and sign out. Opening a protected page after logout must return to login. Confirm another role cannot read protected data.
2. Use the browser Network tab. Compare the displayed values with the JSON responses for /api/staff/claims, /api/staff/surveyor/overview, /api/finance/overview and /api/admin/overview. Check an empty search and a populated search, filters and the last page. Compare totals to MySQL using a read-only connection with the same filters.
3. In Administrator, inspect a policyholder, policy, vehicle and claim. Confirm assessments, payments and audit rows refer to the selected case. On the test copy only, create a disposable employee and disable it. Verify sign-in is denied, self-deactivation is disabled and simultaneous administrator changes preserve an active administrator.
4. Sign in to Customer with a test policyholder ID and date of birth. Check profile, vehicles and coverage dates. Submit a claim for an eligible policy, keep the returned number and track it. Check that the claim is visible only to the correct customer.
5. In Claims Officer, start review. Use one case for correction and customer resubmission. Send another for inspection. Sign in to Surveyor, locate it in the team queue, submit an assessment and refresh. Confirm it appears once in personal history and cannot be submitted again.
6. Advance through document and final review. Approve one eligible case and reject another with a reason. Confirm only approved outstanding cases appear in Finance.
7. Record part of the balance, refresh the ledger, then settle the rest. Confirm the final balance is zero, the case closes, and customer payments and audit rows match. On a separate case try concurrent payments from two sessions. The total must stay within the approved amount. Check rollback under a controlled test failure.
8. Repeat on a phone and laptop. Check tables with long information, menus, confirmation dialogs, errors and expired sessions. Record any failed URL, role and result without including private data.

## Scope and safe alternatives



## Scope and safe alternatives

- Assigned Claims and Pending Assessments use the shared inspection queue. Completed reports are scoped to the submitting surveyor. No individual assignment or editing of completed reports was added.
- Persistent claim document uploads are unavailable because the existing database has no `CLAIM_DOCUMENTS` table. Do not place uploaded files under the public web folder.
- `audit_history.claim_id` and `audit_history.staff_id` are required foreign-key fields. Staff actions associated with valid claims can be logged. Customer-initiated actions and staff account actions without a valid claim association cannot be represented correctly in this table.
- E3 FIFO ordering is local to a single Node.js process. MySQL transactions, row locks and named locks protect existing write paths, but global FIFO ordering across multiple processes has not been proven.
- E1 sorting, lookup and workflow logic remain in place. Some lists sort only the returned page, not the complete database result.
- Finance records completed payment entries. It does not initiate bank transfers.
- No database schema, SQL scripts or existing records are changed by this implementation.

## Start the application

1. Configure the local environment using `E2_DBMS/.env.example` as a reference.
2. Confirm that `DB_NAME=kaggle_auto_insurance_db`.
3. Open a terminal in `E4_WT`.
4. Install dependencies if required using `npm install`.
5. Start the application using `npm start`.
6. Open `http://localhost:3000/`.

**Existing staff accounts:** The four verified staff accounts are already present. Do not run the Admin bootstrap script or recreate/reset these accounts.

## Implemented areas

- Responsive staff portal with navy, blue and teal styling.
- Customer and staff authentication with role-based access.
- Admin overview, staff management, policyholder listing, claims listing and audit history.
- Finance overview, approved-claim listing, payment recording and payment history.
- Transactional payment recording with claim workflow validation and outstanding-balance handling.
- E1 sorting, searching, binary search, Merge Sort and Quick Sort integration.
- E3 process management, scheduling, memory management and FIFO lock coordination.
- Kaggle CSV analytics using read-only access.

## Database safety and known limitations

- No database schema changes are included.
- No SQL schema or seed scripts are run automatically.
- Existing database records must be preserved.
- `claim_payments` stores completed payment records. Multiple payment entries can be recorded against an approved claim. The workflow moves to `CLOSED` when the applicable payment balance is settled.
- The verified database currently has no claims with `APPROVED` workflow status. The Finance approved-claims list can therefore be empty until a claim reaches that status.
- Persistent claim document uploads are not implemented because the database has no document table.
- Customer audit logging is constrained by the required claim and staff foreign keys in `audit_history`.
- Strict FIFO locking across multiple Node.js processes has not been verified.

## Verification checkpoint — 19 December 2026

- E1: JavaScript syntax checks passed; six standalone tests passed, including Quick Sort.
- E2: JavaScript syntax checks passed. Read-only local MySQL verification confirmed the database connection, eight required tables and four existing staff accounts. Write-based database tests were not executed.
- E3: JavaScript syntax checks passed; all 35 tests passed, including eight LockManager tests.
- E4: JavaScript syntax checks passed; portal regression tests and isolated audit tests passed, including 64 HTTP checks.
- Read-only MySQL connectivity and table checks passed.
- The user manually verified the customer and staff portals.
- Admin Quick Sort API was verified using an authenticated GET request and returned 25 records in descending claim-amount order.
- No database writes were made during these verification steps.

For detailed module architecture, engine integration and API documentation, see [ARCHITECTURE_AND_IMPLEMENTATION.md](./ARCHITECTURE_AND_IMPLEMENTATION.md).

## Student readability review checkpoint

- E1 algorithms and tests were reviewed and updated, including Merge Sort and Quick Sort.
- E3 memory calculation and related code were simplified for readability.
- E4 legacy status normalization was simplified while preserving its service interface.
- `STUDENT_CODE_GUIDE.md` documents the four engines and their main code paths.
- E2 SQL operations were preserved to avoid unnecessary database-related changes.
- Existing routes, API contracts and authorization checks were preserved.