# VICMS Student Code Guide

This guide explains the main code paths in simple terms. Read the relevant source file while following each section.

## E1 - Design and Analysis of Algorithms

### 1. Binary Search
- File: `E1_DAA/algorithms/binarySearch.js`
- It searches for a claim ID in an already sorted array.
- It checks the middle value. If the target is smaller, it searches the left half; otherwise, it searches the right half.
- It returns the array index when found and `-1` when the ID is absent.
- The input must be sorted in ascending order.
- Time complexity: `O(log n)`.

### 2. Merge Sort
- File: `E1_DAA/algorithms/mergeSort.js`
- It divides the array into two halves until each part has one item.
- It then merges the smaller sorted parts into a larger sorted array.
- The same merge logic is used for numeric claim IDs and records. This avoids maintaining two separate recursive implementations.
- Record sorting accepts a property name or a key-selection function. It also supports ascending and descending order.
- It returns a new array and keeps equal-key records in their original order (stable sorting).
- Time complexity: `O(n log n)`; extra space: `O(n)`.

### 3. Quick Sort
- File: `E1_DAA/algorithms/quickSort.js`
- It selects a pivot element and partitions the array around that pivot.
- Elements smaller than the pivot are moved to the left, and larger elements are moved to the right.
- It uses an iterative approach to process partitions.
- It supports numeric Claim IDs and records sorted by a property or custom key.
- It supports ascending and descending order.
- It returns a new array without modifying the original array.
- Quick Sort is not a stable sorting algorithm.
- Best/Average time: `O(n log n)`; worst-case time: `O(n^2)`.

### 4. Directed Graph and DFS
- File: `E1_DAA/algorithms/claimWorkflowGraph.js`
- The graph stores each claim status as a vertex and each allowed status change as a directed edge.
- Depth-First Search (DFS) starts at one status and visits every reachable status.
- A `Set` prevents the same vertex from being visited more than once.
- Time complexity: `O(V + E)`, where `V` is the number of statuses and `E` is the number of transitions.

### 5. Claim Status Validation
- File: `E1_DAA/status_validation/claimStatusValidator.js`
- `CLAIM_STATUS` contains the workflow status names.
- `ALLOWED_TRANSITIONS` lists which next status is permitted from each current status.
- `validateTransition` checks whether a requested change is allowed.
- `validateInitialStatus` checks the status used when a claim is first created.

### 6. E1 and E4 connection
- File: `E4_WT/backend/services/daaWorkflowService.js`
- This service connects E1 algorithms to the website routes.
- It normalizes older status names, builds the workflow graph, sorts and searches claim IDs, and returns complexity information.
- Keep its exported function names and return formats compatible with the route files.

## E2 - Database Management System

### 1. Database connection
- File: `E2_DBMS/database/db.js`
- It loads database settings from `E2_DBMS/.env` and creates a MySQL connection pool.
- The real `.env` file is local and must not be committed or shared. Use `.env.example` only as a template.

### 2. SQL operation files
- Folder: `E2_DBMS/sql_operations/`
- Each file groups database operations for one area, such as claims, policies, vehicles, assessments or staff.
- `SELECT` reads records. `INSERT` adds a record. `UPDATE` changes a record. `DELETE` removes a record.
- Values are passed separately to `execute()` using `?` placeholders. This is parameterized SQL and helps prevent SQL injection.
- Some functions accept a connection argument so they can run inside a transaction started by another operation.

### 3. Transactions and row locking
- A transaction groups related database statements into one unit.
- `commit()` saves the complete operation. `rollback()` cancels the transaction if an error occurs.
- `SELECT ... FOR UPDATE` locks selected rows while a transaction is working with them.
- Do not run database tests or scripts that insert, update or delete records against the protected project database without explicit approval.

### 4. Important schema limitation
- The current code contains audit-history operations that refer to `customer_id` and optional claim/staff values.
- The verified Kaggle database schema has required audit-history fields that do not match every one of those assumptions.
- Do not change the database schema to make the code fit. Treat audit-history integration as a known limitation until it is resolved using the actual schema and explicit approval.

## E3 - Operating System Concepts

### 1. Kernel
- File: `E3_OS/kernel/kernel.js`
- The kernel connects the process manager, scheduler, memory manager, I/O manager, file system and system-call interface.

### 2. Process Manager and CPU Scheduler
- Files: `E3_OS/process_manager/processManager.js` and `E3_OS/cpu_scheduler/cpuScheduler.js`
- The process manager creates processes and tracks their states, such as READY, RUNNING, WAITING, TERMINATED and FAILED.
- The scheduler uses First-Come, First-Served (FCFS): the process that enters the ready queue first is selected first.
- When a process finishes or fails, the process manager releases resources allocated to it.

### 3. Synchronization and deadlock support
- Files: `E3_OS/synchronization/` and `E3_OS/concurrency/resourceManager.js`
- A mutex allows one task at a time to enter a protected section.
- The lock manager coordinates access to shared claim or policy resources and maintains waiting queues.
- The resource manager tracks available resources and process allocations.
- The wait-for graph is used to detect circular waiting conditions. A detected cycle indicates a possible deadlock.
- The in-memory queues coordinate processes inside one Node.js process; they are not a distributed lock service across multiple server instances.

### 4. Memory, files and I/O
- Files: `E3_OS/memory_manager/`, `E3_OS/file_system/`, `E3_OS/io_manager/` and `E3_OS/device_drivers/`
- These are simulations used to demonstrate OS concepts. They do not replace the computer's real memory manager or physical device drivers.

### 5. System calls and threads
- Files: `E3_OS/system_call_interface/systemCallInterface.js` and `E3_OS/thread_manager/threadManager.js`
- The system-call interface exposes selected kernel operations through named calls.
- The thread manager tracks worker tasks associated with a process.

## E4 - Web Technology

### 1. Server and database connection
- Files: `E4_WT/backend/server.js` and `E4_WT/backend/db.js`
- Express starts the web server, registers middleware and route modules, and serves frontend pages.
- The backend database module loads the same local E2 environment file.

### 2. Authentication and role checks
- File: `E4_WT/backend/middleware/authMiddleware.js`
- The authentication middleware verifies the JWT token.
- For staff accounts, it checks the current account status and role in the database.
- Role authorization middleware restricts routes to the permitted staff roles.

### 3. Backend routes
- Folder: `E4_WT/backend/routes/`
- Route files receive HTTP requests, validate input, call database operations or engine services, and send JSON responses.
- Customer routes handle policyholder actions. Staff routes handle Admin, Finance, Claims Officer and Surveyor operations.
- Keep route paths, request fields, response fields and authorization checks unchanged during a readability refactor unless the requirement explicitly changes.

### 4. Frontend
- Folder: `E4_WT/frontend/`
- HTML defines the page structure, CSS controls its appearance, and JavaScript loads data from backend APIs and handles user actions.
- Customer and staff pages are separated into their own folders and use their own session and UI helpers.

## Safe verification commands

Run these from the project root:

```cmd
for %f in (E1_DAA\tests\*.test.js) do @node "%f"
node E3_OS\tests\testE3.js
```

JavaScript syntax can be checked without connecting to MySQL:

```cmd
for /r E1_DAA %f in (*.js) do @node --check "%f"
for /r E2_DBMS %f in (*.js) do @node --check "%f"
for /r E3_OS %f in (*.js) do @node --check "%f"
for /r E4_WT %f in (*.js) do @node --check "%f"
```

Syntax checks do not prove that database queries or complete website workflows work. Those require the correct local environment and a safe test database.
