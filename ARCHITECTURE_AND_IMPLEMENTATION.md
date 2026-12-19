 # Vehicle Insurance Claim Management System (VICMS) — Architecture & Implementation Reference

## 1. Final Project Architecture

VICMS is a modular four-engine Node.js + Express + MySQL web application built around strict role separation and cross-engine integration:

- **E1 – Design and Analysis of Algorithms (`E1_DAA/`)**: Deterministic 12-stage claim workflow transition validation, directed workflow graph DFS reachability, divide-and-conquer Merge Sort and Quick Sort (numeric IDs and record arrays), Binary Search for Claim ID lookups, and algorithm complexity metadata.
- **E2 – Database Management System (`E2_DBMS/` & `E4_WT/backend/db.js`)**: Parameterized MySQL connection pool targeting `kaggle_auto_insurance_db`, row-level locking (`SELECT ... FOR UPDATE`), atomic multi-step transactions (`beginTransaction` / `commit` / `rollback`), and claim `audit_history` logging.
- **E3 – Operating System Engine (`E3_OS/` & `osEngineService.js`)**: In-process OS Kernel coordinating Process Manager (`NEW -> READY -> RUNNING <-> WAITING -> TERMINATED / FAILED`), FCFS CPU Scheduler, FIFO Lock Manager with mutual exclusion, canonical lock ordering, wait-for graph cycle detection, bounded lock timeouts, Memory Manager (simulated process memory), I/O Manager + Device Driver abstraction, simulated in-memory File System Manager, and System Call Interface.
- **E4 – Web Technology (`E4_WT/`)**: Express HTTP server (`backend/server.js`), JWT + role-based authentication (`backend/middleware/authMiddleware.js`), role-scoped REST routes, read-only Kaggle dataset analytics (`VehicleInsuranceData.csv`), and responsive Customer & Staff portals (`frontend/`).

---

## 2. Folder Structure

```text
Vehicle-Insurance-Claim-Management-System/
├── README.md
├── PROJECT_HANDOVER.md
├── ARCHITECTURE_AND_IMPLEMENTATION.md
├── E1_DAA/
│   ├── algorithms/
│   │   ├── binarySearch.js
│   │   ├── claimWorkflowGraph.js
│   │   ├── complexityAnalysis.js
│   │   ├── mergeSort.js
│   │   └── quickSort.js
│   ├── status_validation/
│   │   └── claimStatusValidator.js
│   └── tests/
├── E2_DBMS/
│   ├── .env (local configuration, untracked)
│   ├── .env.example
│   ├── database/db.js (legacy E2 pool)
│   └── sql_operations/ (reference E2 operations)
├── E3_OS/
│   ├── concurrency/resourceManager.js
│   ├── cpu_scheduler/cpuScheduler.js
│   ├── device_drivers/deviceDriver.js
│   ├── file_system/fileSystemManager.js
│   ├── io_manager/ioManager.js
│   ├── kernel/kernel.js
│   ├── memory_manager/memoryManager.js
│   ├── process_manager/processManager.js
│   ├── synchronization/
│   │   ├── lockManager.js
│   │   └── mutex.js
│   ├── system_call_interface/systemCallInterface.js
│   ├── thread_manager/threadManager.js
│   └── tests/
└── E4_WT/
    ├── backend/
    │   ├── db.js
    │   ├── server.js
    │   ├── middleware/authMiddleware.js
    │   ├── routes/
    │   │   ├── adminOperations.js
    │   │   ├── financeOperations.js
    │   │   ├── kaggleCustomer.js
    │   │   ├── kaggleDataset.js
    │   │   ├── kaggleStaffAuth.js
    │   │   ├── kaggleStaffClaims.js
    │   │   └── kaggleSurveyorAssessments.js
    │   └── services/
    │       ├── daaWorkflowService.js
    │       ├── kaggleDatasetService.js
    │       └── osEngineService.js
    ├── data/kaggle/VehicleInsuranceData.csv
    ├── frontend/
    │   ├── index.html, style.css, css/vicms-theme.css
    │   ├── customer/ (Customer Portal HTML/CSS/JS)
    │   └── staff/ (Staff Portal & role dashboards HTML/CSS/JS)
    ├── package.json and package-lock.json
    ├── tests/ (isolated tests)
    └── scripts/ (read-only setup check and optional bootstrap)
```

---

## 3. E1 – Algorithms & Application Usage

Managed centrally via `E4_WT/backend/services/daaWorkflowService.js`:

1. **Claim Status Validator (`E1_DAA/status_validation/claimStatusValidator.js`)**:
   - `validateInitialStatus(CLAIM_STATUS.SUBMITTED)`: Called on customer claim submission (`POST /api/customer/claims`).
   - `validateTransition(current, next)`: Enforced before every status update across Customer resubmission (`CORRECTION_REQUESTED -> SUBMITTED`), Customer additional info (`ADDITIONAL_INFORMATION_REQUESTED -> REPAIR_DOCUMENTS_PENDING`), Claims Officer workflow transitions & final decision, Surveyor assessment submission (`ASSESSMENT_PENDING -> ASSESSED`), and Finance payment recording (`APPROVED -> REIMBURSEMENT_RECORDED -> CLOSED`).
   - Safe legacy mapping (`normalizeStatusValue`) reconciles `filed`, `under_review`, `investigation`, `denied`, `paid` with `workflow_status`.
2. **Directed Graph & DFS (`E1_DAA/algorithms/claimWorkflowGraph.js`)**:
   - Models the 12 workflow stages and directed edges; `getReachableStages(currentStatus)` returns downstream stages via `dfs()`, surfaced in Customer, Claims Officer, and Admin claim details.
3. **Merge Sort (`E1_DAA/algorithms/mergeSort.js`)**:
   - `mergeSort(claimIds)`: Sorts numeric Claim IDs (`O(n log n)` time, `O(n)` space) before Binary Search.
   - `mergeSortRecords(records, keySelector, direction)`: Used when `sortBy` is selected on Customer (`/api/customer/claims`), Claims Officer (`/api/staff/claims`), Surveyor (`/api/staff/surveyor/claims`), Finance (`/api/finance/approved-claims`), and Admin (`/api/admin/claims`).
4. **Quick Sort (`E1_DAA/algorithms/quickSort.js`)**:
   - `quickSort(claimIds)`: Sorts numeric Claim IDs using iterative partitioning.
   - `quickSortRecords(records, keySelector, direction)`: Sorts records by a property or custom key in ascending or descending order.
   - Best/Average time: `O(n log n)`; worst-case time: `O(n^2)`.
   - Returns a new array and does not guarantee stable ordering.
   - Exposed to E4 through `sortRecordsWithQuickSortE1`.
5. **Binary Search (`E1_DAA/algorithms/binarySearch.js`)**:
   - `binarySearch(sortedIds, targetId)` (`O(log n)` time, `O(1)` space): Integrated via `sortAndSearchClaimId` in:
     - Customer claim tracking (`GET /api/customer/claims/track?q=...`)
     - Claims Officer lookup (`GET /api/staff/claims/daa-lookup?claimId=...`)
     - Surveyor lookup (`GET /api/staff/surveyor/claims/daa-lookup?claimId=...`)
     - Finance lookup (`GET /api/finance/claims/daa-lookup?claimId=...`)
     - Admin DAA summary (`GET /api/admin/daa-summary?claimId=...`)
6. **Complexity Analysis (`E1_DAA/algorithms/complexityAnalysis.js`)**:
   - Stores verified `purpose`, `input`, `output`, `bestCaseTime`, `averageCaseTime`, `worstCaseTime`, `spaceComplexity`, and `applicationUsage` for `binarySearch`, `mergeSort`, `dfs`, and `claimStatusValidator`.

---

## 4. E2 – Database Tables & Transaction Workflows

Active database: `kaggle_auto_insurance_db` (read-only schema; no DDL/seed scripts run).

- **Eight expected tables**: `policyholders`, `staff_accounts`, `policies`, `vehicles`, `claims`, `assessments`, `claim_payments`, `audit_history`.
- **Transactions & Row-Level Locks**:
  - Multi-step writes (`POST /api/customer/claims`, `/resubmit`, `/provide-info`, Claims Officer transitions, Surveyor assessment submission, Finance payment recording) acquire a MySQL connection (`db.promise().getConnection()`), run `beginTransaction()`, lock target rows with `SELECT ... FOR UPDATE`, verify current workflow state and ownership/balance invariants, execute updates/inserts, write `audit_history` (for staff operations where `staff_id` is available), and `commit()` or `rollback()` in `try/catch/finally`.
  - `POST /api/customer/claims` and `POST /api/finance/:claimId/reimbursements` also use `GET_LOCK` / `RELEASE_LOCK` around non-auto-increment `MAX(claim_id) + 1` and `MAX(payment_id) + 1` ID generation.

---

## 5. E3 – Operating System Engine (`E3_OS` & `osEngineService.js`)

### 5.1 Kernel & Process Lifecycle (`kernel.js`, `processManager.js`)
- Every protected workflow executes via `osEngine.executeClaimOperation(...)`, creating a tracked process with `pid`, `processType`, `actor`, `claimId`, `createdAt`, `startedAt`, `completedAt`, and `lockState`.
- Lifecycle transitions: `NEW -> READY -> RUNNING <-> WAITING -> TERMINATED` (or `FAILED` on exception, triggering resource cleanup).

### 5.2 FCFS Scheduling (`cpuScheduler.js`)
- `CPUScheduler` maintains a strict FIFO `readyQueue`, assigns `arrivalSeq` and `enqueuedAt` on `add(pid)`, and dispatches via `next()` while logging `dispatchedAt` and `waitTimeMs` in `recentDispatches`.

### 5.3 FIFO Locking & Mutual Exclusion (`lockManager.js`)
- `LockManager` provides mutual exclusion on dynamic per-claim (`CLAIM:<claimId>`), policy (`POLICY:<policyId>`), and creation (`CLAIM_CREATION`) resources.
- Maintains `ownerPid`, `ownerActor`, `acquiredAt`, FIFO `waitingQueue`, `timeoutMs` (default `10000ms`), `lastReleasedAt`, `lastReleaseReason`, `acquisitionCount`, and `timeoutCount`.
- Only the lock owner can call `release(resourceId, pid)`. Waiting processes are woken strictly in FIFO arrival order (`shift()`).
- Locks are acquired **before** MySQL `beginTransaction()` and always released in `finally` blocks so DB transactions are never held open while waiting in an application lock queue.

### 5.4 Deadlock Prevention & Detection (`lockManager.js`, `resourceManager.js`)
- **Prevention**: `acquireMany(resourceIds, pid)` sorts resource IDs canonically before acquisition to eliminate circular wait across multi-resource locks. `ResourceManager` enforces ascending registration order for subsystem slots (`CLAIM_DB`, `ASSESSMENT_DB`, `PAYMENT_DB`, `AUDIT_LOG`). Bounded timeouts prevent indefinite blocking.
- **Detection**: `LockManager` maintains a live `waitFor` map (`waitingPid -> ownerPid`) and runs DFS cycle detection (`_wouldCauseDeadlock`) before enqueueing a waiter; cycles are rejected immediately with `Deadlock prevented` (`409 Conflict`) and logged as `LOCK_FAILURE`.

### 5.5 Memory Manager (`memoryManager.js`)
- Tracks **simulated** process memory allocation in KB (`totalMemory = 1024`) per `pid`, enforces capacity limits, and releases memory on process termination/failure.
- `osEngineService.getMonitorSnapshot()` reports simulated allocations separately from actual Node.js `process.memoryUsage()` (`rssMB`, `heapUsedMB`, `heapTotalMB`).

### 5.6 I/O Manager & Device Drivers (`ioManager.js`, `deviceDriver.js`)
- `IOManager.execute(operation, meta)` tracks `activeRequests` and records `recentOperations` (`IN_PROGRESS` -> `COMPLETED` / `FAILED`) only marking `COMPLETED` after `await operation()` resolves.
- Registered virtual devices: `MYSQL_PRIMARY`, `AUDIT_STORAGE`, and `KAGGLE_CSV_READER`.

### 5.7 File System Manager (`fileSystemManager.js`)
- Simulated in-memory virtual trace file table (`Map<filename, content>`) used for temporary per-process trace files (`proc_<pid>.log`) during operation execution and deleted in `finally`. Does not write physical OS files.

### 5.8 System Call Interface (`systemCallInterface.js`)
- Exposes `createFile`, `readFile`, `deleteFile`, `allocateMemory`, and `releaseMemory` invoked by `osEngineService` during process setup and teardown.

---

## 6. E4 – Role-Based Workflows & API Summary

### Portals & Routes (`server.js`)
- **Public**: `/`
- **Customer Portal** (isolated customer navigation): `/customer`, `/customer/login`, `/customer/dashboard`, `/customer/profile`, `/customer/policies`, `/customer/vehicles`, `/customer/claims`, `/customer/claims/new`, `/customer/claims/:claimId`, `/customer/track`, `/customer/payments`
- **Staff Portal** (isolated staff navigation): `/staff`, `/staff/admin/login`, `/staff/admin/dashboard`, `/staff/finance/login`, `/staff/finance/dashboard`, `/staff/claims-officer/login`, `/staff/claims-officer/dashboard`, `/staff/surveyor/login`, `/staff/surveyor/dashboard` (+ Claims Officer pages in `/staff/*.html`).

### API Endpoints
- **Customer (`/api/customer`)**: `POST /verify`, `GET /me`, `GET /vehicles`, `GET /policies`, `POST /claims`, `GET /claims`, `GET /claims/search`, `GET /claims/track`, `GET /claims/:claimId`, `POST /claims/:claimId/resubmit`, `POST /claims/:claimId/provide-info`, `GET /payments`.
- **Staff Auth (`/api/staff`)**: `POST /login`, `GET /me`.
- **Claims Officer (`/api/staff`)**: `GET /claims`, `GET /claims/daa-lookup`, `GET /audit-history`, `GET /claims/:claimId`, `POST /claims/:claimId/start-review`, `POST /claims/:claimId/start-investigation`, `POST /claims/:claimId/request-correction`, `POST /claims/:claimId/skip-to-documents`, `POST /claims/:claimId/advance-to-final-review`, `POST /claims/:claimId/request-additional-info`, `POST /claims/:claimId/confirm-documents`, `POST /claims/:claimId/decision`, `POST /claims/:claimId/close`.
- **Surveyor (`/api/staff/surveyor`)**: `GET /overview`, `GET /claims`, `GET /claims/daa-lookup`, `GET /claims/:claimId`, `GET /assessments`, `POST /claims/:claimId/assessment`.
- **Finance Officer (`/api/finance`)**: `GET /overview`, `GET /approved-claims`, `GET /claims/daa-lookup`, `GET /claims/:claimId`, `GET /reimbursements`, `POST /:claimId/reimbursements`.
- **Admin (`/api/admin`)**: `GET /overview`, `GET /customers`, `GET /customers/:policyholderId`, `GET /policies`, `GET /vehicles`, `GET /claims`, `GET /claims/:claimId`, `GET /assessments`, `GET /payments`, `GET /audit-history`, `GET /os-monitor`, `GET /daa-summary`, `POST /staff`, `PATCH /staff/:staffId/status`.
- **Kaggle Analytics (`/api/dataset`)**: `GET /summary`, `GET /records` (read-only over `VehicleInsuranceData.csv`).

---

## 7. Cross-Engine Integration Paths

| Operation | Flow |
|---|---|
| Customer claim submission | `kaggleCustomer` (E4 auth & input checks) → `validateInitialStatus` (E1) → `osEngine.executeClaimOperation` (`POLICY:<id>`, `CLAIM_CREATION` E3 FIFO lock + FCFS process + memory + I/O) → MySQL `GET_LOCK` + transaction + `FOR UPDATE` + insert (E2) |
| Customer tracking | `kaggleCustomer` (E4 ownership) → `sortAndSearchClaimId` (E1 Merge Sort + Binary Search) → MySQL `claims` query (E2) |
| Claims Officer status update | `kaggleStaffClaims` (E4 `CLAIMS_OFFICER`) → `osEngine` (`CLAIM:<claimId>` E3 FIFO lock) → MySQL transaction + `FOR UPDATE` → `validateTransition` (E1) → `claims` update + `audit_history` insert (E2) |
| Surveyor assessment | `kaggleSurveyorAssessments` (E4 `SURVEYOR`) → `osEngine` (`CLAIM:<claimId>` E3 FIFO lock) → active surveyor DB verify + `assessments` insert + `validateTransition(ASSESSMENT_PENDING -> ASSESSED)` + `claims` & `audit_history` update (E2/E1) |
| Finance payment | `financeOperations` (E4 `FINANCE_OFFICER`) → `osEngine` (`CLAIM:<claimId>` E3 FIFO lock) → MySQL `GET_LOCK` + transaction + `FOR UPDATE` + `validateTransition` (E1) + `claim_payments` insert + `claims.paid_total`/`workflow_status` update + `audit_history` insert (E2) |
| Admin OS monitoring | `adminOperations` (E4 `ADMIN`) → `osEngine.getMonitorSnapshot()` (E3 live kernel, FCFS, lockManager, wait-for graph, memory, I/O) |

---

## 8. Routing, installation and limits

StaffSession checks the role through GET /api/staff/me. The server checks the active staff account on each protected request. Logout removes the browser session. A previously issued token can remain valid until expiry. The session check offers Retry if the server is unavailable.

Surveyor, Administrator and Finance use hash routing through staff-ui.js. The current section controls visibility, the active link and its accessibility state. Surveyor and Finance detail links include a claim ID. Claims Officer and customer pages use separate URLs. Shared staff assets and workspace.css are scoped to staff pages.

Administrators now lock active administrator rows in order inside the same transaction as status changes. The handler rechecks the acting administrator, rejects self-deactivation and protects the final active administrator. Account changes do not generate claim audit rows.

The four existing accounts are listed in PROJECT_HANDOVER.md. Installation uses npm ci in E2_DBMS and E4_WT. See README.md before starting. No account bootstrap is needed. Live table access is unverified here. The E2 audit exercise references a legacy customer_id field. It is kept separate from E4 production queries.

Only a single server process guarantees the E3 FIFO queue order. Database locks protect selected transactions across cooperating processes. No global ordering is claimed. The existing model supports assessment submission, shared inspection queues and recorded payments. It does not provide a separate pending bank transfer, a persistent upload store, or personal assignment before inspection.
