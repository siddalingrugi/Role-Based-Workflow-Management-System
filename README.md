# Vehicle Insurance Claim Management System

This package runs the existing customer and staff portals against your existing MySQL 8.4 database. **Use a new extraction folder and keep your original project and local configuration intact.** There is no database backup in the ZIP. The analytics CSV does not contain the application database.

## Windows setup

1. Install Node.js 24 with npm, and start the existing MySQL 8.4 service in Windows Services. Open PowerShell in the extracted folder containing E1_DAA, E2_DBMS, E3_OS and E4_WT.
2. Install both sets of dependencies. These commands use the included lockfiles.

```powershell
node --version
npm.cmd --version
npm.cmd ci --prefix .\E2_DBMS
npm.cmd ci --prefix .\E4_WT
```

3. Copy your working private configuration into the new E2_DBMS folder as .env. Keep the original file where it is. If you have no working configuration, create one locally from the blank template.

```powershell
if (!(Test-Path .\E2_DBMS\.env)) {
    Copy-Item .\E2_DBMS\.env.example .\E2_DBMS\.env
}
notepad .\E2_DBMS\.env
```

Use your local MySQL host, port (usually 3306), user and password. Set DB_NAME to `kaggle_auto_insurance_db`. Keep the existing private JWT signing key or generate a private random key with a password manager for a new installation. Use 2h for JWT_EXPIRES_IN and 3000 for PORT unless your existing setup specifies other values. Keep this file private. Do not run schema, seed, refresh or bootstrap commands. All four staff accounts already exist according to the owner.

4. Run the read-only check. It checks configuration, the database connection, eight table names, InnoDB and read access, and the expected account identity, role and active status. It never reads a password hash. If a check fails, correct your connection or review the existing installation before starting. Do not recreate accounts.

```powershell
npm.cmd run check:local --prefix .\E4_WT
```

5. Start the site and keep PowerShell open.

```powershell
npm.cmd start --prefix .\E4_WT
```

Open [Staff](http://localhost:3000/staff) or [Customer](http://localhost:3000/customer). Substitute your configured web port if different. [Health](http://localhost:3000/api/health) checks only the web server. Use Ctrl+C to stop it.

## Repeat the isolated checks

Run from the project root after installation. These tests do not require your MySQL credentials.

```powershell
$tests = (Get-ChildItem .\E1_DAA\tests\*.test.js).FullName
node --test $tests
node .\E3_OS\tests\tests.js
npm.cmd test --prefix .\E4_WT
```

The E4 test command uses isolated database adapters. It also runs the existing E2 audit exercise in memory. Avoid running E2_DBMS/tests/testAuditHistory.js directly on your live database. It attempts an insert and assumes a legacy column layout.

See PROJECT_HANDOVER.md for accounts and live acceptance steps. See VICMS-Report.md for the test results, release limits and file changes.
