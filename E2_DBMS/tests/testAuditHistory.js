
const auditOps = require("../sql_operations/auditHistoryOperations");
const pool = require("../database/db");

async function runTests() {
    const connection = await pool.promise().getConnection();

    try {
        await connection.beginTransaction();

        console.log("TEST 1: Retrieve all audit history");
        const allAudits = await auditOps.getAllAuditHistory();
        console.log("Total audit entries:", allAudits.length);

        console.log("\nTEST 2: Retrieve audit entry by ID");
        const existingAudit = await auditOps.getAuditById(1);
        console.log("Audit ID 1 found:", existingAudit !== null);

        if (!existingAudit) {
            throw new Error("Audit ID 1 does not exist.");
        }

        console.log("\nTEST 3: Filter audit history");

        const claimAudits = existingAudit.claim_id
            ? await auditOps.getAuditHistoryByClaim(existingAudit.claim_id)
            : [];

        const customerAudits = existingAudit.customer_id
            ? await auditOps.getAuditHistoryByCustomer(existingAudit.customer_id)
            : [];

        const staffAudits = existingAudit.staff_id
            ? await auditOps.getAuditHistoryByStaff(existingAudit.staff_id)
            : [];

        console.log("Claim filter:", claimAudits.length);
        console.log("Customer filter:", customerAudits.length);
        console.log("Staff filter:", staffAudits.length);

        console.log("\nTEST 4: Search audit actions");

        const searchResults = await auditOps.searchAuditActions(
            existingAudit.action.substring(0, 3)
        );

        console.log("Search results:", searchResults.length);

        console.log("\nTEST 5: Create audit entry");

        const created = await auditOps.createAuditEntry(
            {
                staff_id: existingAudit.staff_id,
                customer_id: existingAudit.customer_id,
                claim_id: existingAudit.claim_id,
                assessment_id: existingAudit.assessment_id,
                action: "TEST_AUDIT_ENTRY",
                old_value: "TEST_OLD_VALUE",
                new_value: "TEST_NEW_VALUE"
            },
            connection
        );

        console.log("Created audit ID:", created.audit_id);

        const insertedAudit = await auditOps.getAuditById(
            created.audit_id,
            connection
        );

        const insertVerified =
            insertedAudit !== null &&
            insertedAudit.action === "TEST_AUDIT_ENTRY";

        console.log("Inserted audit found:", insertVerified);

        if (!insertVerified) {
            throw new Error("Inserted audit entry could not be verified.");
        }

        await connection.rollback();

        console.log("\nTEST 6: Verify rollback");

        const afterRollback = await auditOps.getAuditById(
            created.audit_id
        );

        const rollbackVerified = afterRollback === null;

        console.log("Test entry removed by rollback:", rollbackVerified);

        if (!rollbackVerified) {
            throw new Error("Rollback verification failed.");
        }

        console.log("\nALL AUDIT HISTORY TESTS PASSED.");

    } catch (error) {
        await connection.rollback();
        console.error("\nTEST FAILED:", error.message);

    } finally {
        connection.release();
        await pool.promise().end();
    }
}

runTests();
