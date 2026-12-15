
const pool = require("../database/db");

// 1. Retrieve all audit history
async function getAllAuditHistory() {
    const [rows] = await pool.promise().query(
        `SELECT audit_id, staff_id, customer_id, claim_id,
                assessment_id, action, old_value, new_value, created_at
         FROM AUDIT_HISTORY
         ORDER BY created_at DESC, audit_id DESC`
    );

    return rows;
}

// 2. Retrieve audit entry by ID
async function getAuditById(
    auditId,
    connection = pool.promise()
) {
    const [rows] = await connection.execute(
        `SELECT audit_id, staff_id, customer_id, claim_id,
                assessment_id, action, old_value, new_value, created_at
         FROM AUDIT_HISTORY
         WHERE audit_id = ?`,
        [auditId]
    );

    return rows[0] || null;
}

// 3. Retrieve audit history by claim
async function getAuditHistoryByClaim(claimId) {
    const [rows] = await pool.promise().execute(
        `SELECT audit_id, staff_id, customer_id, claim_id,
                assessment_id, action, old_value, new_value, created_at
         FROM AUDIT_HISTORY
         WHERE claim_id = ?
         ORDER BY created_at DESC, audit_id DESC`,
        [claimId]
    );

    return rows;
}

// 4. Retrieve audit history by customer
async function getAuditHistoryByCustomer(customerId) {
    const [rows] = await pool.promise().execute(
        `SELECT audit_id, staff_id, customer_id, claim_id,
                assessment_id, action, old_value, new_value, created_at
         FROM AUDIT_HISTORY
         WHERE customer_id = ?
         ORDER BY created_at DESC, audit_id DESC`,
        [customerId]
    );

    return rows;
}

// 5. Retrieve audit history by staff
async function getAuditHistoryByStaff(staffId) {
    const [rows] = await pool.promise().execute(
        `SELECT audit_id, staff_id, customer_id, claim_id,
                assessment_id, action, old_value, new_value, created_at
         FROM AUDIT_HISTORY
         WHERE staff_id = ?
         ORDER BY created_at DESC, audit_id DESC`,
        [staffId]
    );

    return rows;
}

// 6. Search audit actions
async function searchAuditActions(searchTerm) {
    const searchValue = `%${searchTerm}%`;

    const [rows] = await pool.promise().execute(
        `SELECT audit_id, staff_id, customer_id, claim_id,
                assessment_id, action, old_value, new_value, created_at
         FROM AUDIT_HISTORY
         WHERE action LIKE ?
         ORDER BY created_at DESC, audit_id DESC`,
        [searchValue]
    );

    return rows;
}

// 7. Create an audit entry
async function createAuditEntry(
    audit,
    connection = pool.promise()
) {
    const {
        staff_id,
        customer_id,
        claim_id,
        assessment_id,
        action,
        old_value,
        new_value
    } = audit;

    if (!action) {
        throw new Error("Audit action is required.");
    }

    const [result] = await connection.execute(
        `INSERT INTO AUDIT_HISTORY
         (staff_id, customer_id, claim_id, assessment_id,
          action, old_value, new_value)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
            staff_id || null,
            customer_id || null,
            claim_id || null,
            assessment_id || null,
            action,
            old_value ?? null,
            new_value ?? null
        ]
    );

    return {
        audit_id: result.insertId,
        action
    };
}

// 8. Delete an audit entry
async function deleteAuditEntry(
    auditId,
    connection = pool.promise()
) {
    const [result] = await connection.execute(
        `DELETE FROM AUDIT_HISTORY
         WHERE audit_id = ?`,
        [auditId]
    );

    return result.affectedRows;
}

// Export audit history operations
module.exports = {
    getAllAuditHistory,
    getAuditById,
    getAuditHistoryByClaim,
    getAuditHistoryByCustomer,
    getAuditHistoryByStaff,
    searchAuditActions,
    createAuditEntry,
    deleteAuditEntry
};
