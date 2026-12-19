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

- Assigned Claims and Pending Assessments use the shared inspection queue. Completed reports are scoped to the submitting surveyor. Use existing case references for team allocation. No individual assignment or editing of completed reports was added.
- Persistent uploads are disabled. The existing schema lacks a document table. Keep files in an approved restricted document system and use the existing report reference for linkage. Do not put files under the public web folder.
- Claim audit rows require a claim and a staff member. Use a separate restricted operations log for account or customer events that do not satisfy those requirements. No artificial claim IDs were introduced.
- E3 FIFO ordering is local to a single Node process. Use one instance when strict FIFO is required. MySQL transactions, row locks and named locks protect their existing write paths. Global ordering across processes has not been proven.
- E1 sorting, lookup and workflow logic remain in place. Some lists sort only the returned page. Verify the displayed scope before using results as a global ranking.
- Finance records completed disbursements. It does not initiate transfers through a bank.
