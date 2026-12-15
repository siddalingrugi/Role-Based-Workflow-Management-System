
const pool = require("../database/db");

// 1. Retrieve all reimbursements
async function getAllReimbursements() {
    const [rows] = await pool.promise().query(
        `SELECT reimbursement_id, claim_id, reimbursement_amount,
                payment_method, payment_status, payment_date,
                transaction_reference
         FROM REIMBURSEMENTS
         ORDER BY reimbursement_id`
    );

    return rows;
}

// 2. Retrieve reimbursement by ID
async function getReimbursementById(reimbursementId) {
    const [rows] = await pool.promise().execute(
        `SELECT reimbursement_id, claim_id, reimbursement_amount,
                payment_method, payment_status, payment_date,
                transaction_reference
         FROM REIMBURSEMENTS
         WHERE reimbursement_id = ?`,
        [reimbursementId]
    );

    return rows[0] || null;
}

// 3. Retrieve reimbursements by claim
async function getReimbursementsByClaim(claimId) {
    const [rows] = await pool.promise().execute(
        `SELECT reimbursement_id, claim_id, reimbursement_amount,
                payment_method, payment_status, payment_date,
                transaction_reference
         FROM REIMBURSEMENTS
         WHERE claim_id = ?
         ORDER BY reimbursement_id`,
        [claimId]
    );

    return rows;
}

// 4. Create a reimbursement
async function createReimbursement(
    reimbursement,
    connection = pool.promise()
) {
    const {
        claim_id,
        reimbursement_amount,
        payment_method,
        payment_status,
        payment_date,
        transaction_reference
    } = reimbursement;

    if (
        !claim_id ||
        reimbursement_amount === undefined ||
        reimbursement_amount === null ||
        !payment_status ||
        (!payment_method && payment_status !== "PENDING")
    ) {
        throw new Error("Required reimbursement fields are missing.");
    }

    if (Number(reimbursement_amount) < 0) {
        throw new Error("Reimbursement amount cannot be negative.");
    }

    const [result] = await connection.execute(
        `INSERT INTO REIMBURSEMENTS
         (claim_id, reimbursement_amount, payment_method,
          payment_status, payment_date, transaction_reference)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
            claim_id,
            reimbursement_amount,
            payment_method,
            payment_status,
            payment_date || null,
            transaction_reference || null
        ]
    );

    return {
        reimbursement_id: result.insertId,
        claim_id,
        reimbursement_amount
    };
}

// 5. Update reimbursement details
async function updateReimbursement(
    reimbursementId,
    reimbursement,
    connection = pool.promise()
) {
    const {
        claim_id,
        reimbursement_amount,
        payment_method,
        payment_status,
        payment_date,
        transaction_reference
    } = reimbursement;

    if (
        !claim_id ||
        reimbursement_amount === undefined ||
        reimbursement_amount === null ||
        !payment_method ||
        !payment_status
    ) {
        throw new Error("Required reimbursement fields are missing.");
    }

    if (Number(reimbursement_amount) < 0) {
        throw new Error("Reimbursement amount cannot be negative.");
    }

    const [result] = await connection.execute(
        `UPDATE REIMBURSEMENTS
         SET claim_id = ?,
             reimbursement_amount = ?,
             payment_method = ?,
             payment_status = ?,
             payment_date = ?,
             transaction_reference = ?
         WHERE reimbursement_id = ?`,
        [
            claim_id,
            reimbursement_amount,
            payment_method,
            payment_status,
            payment_date || null,
            transaction_reference || null,
            reimbursementId
        ]
    );

    return result.affectedRows;
}

// 6. Update payment status
async function updatePaymentStatus(
    reimbursementId,
    paymentStatus,
    connection = pool.promise()
) {
    if (!paymentStatus) {
        throw new Error("Payment status is required.");
    }

    const [result] = await connection.execute(
        `UPDATE REIMBURSEMENTS
         SET payment_status = ?
         WHERE reimbursement_id = ?`,
        [paymentStatus, reimbursementId]
    );

    return result.affectedRows;
}

// 7. Delete a reimbursement
async function deleteReimbursement(
    reimbursementId,
    connection = pool.promise()
) {
    const [result] = await connection.execute(
        `DELETE FROM REIMBURSEMENTS
         WHERE reimbursement_id = ?`,
        [reimbursementId]
    );

    return result.affectedRows;
}

// Export reimbursement operations
module.exports = {
    getAllReimbursements,
    getReimbursementById,
    getReimbursementsByClaim,
    createReimbursement,
    updateReimbursement,
    updatePaymentStatus,
    deleteReimbursement
};
