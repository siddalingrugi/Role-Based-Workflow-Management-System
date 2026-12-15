
const pool = require("../database/db");

// 1. Retrieve all claims
async function getAllClaims() {
    const [rows] = await pool.promise().query(
        `SELECT claim_id, policy_id, claims_officer_id,
                incident_date, submission_date, status,
                incident_location, incident_description,
                claimed_amount, approved_amount
         FROM CLAIMS
         ORDER BY claim_id`
    );

    return rows;
}

// 2. Retrieve claim by ID
async function getClaimById(claimId) {
    const [rows] = await pool.promise().execute(
        `SELECT claim_id, policy_id, claims_officer_id,
                incident_date, submission_date, status,
                incident_location, incident_description,
                claimed_amount, approved_amount
         FROM CLAIMS
         WHERE claim_id = ?`,
        [claimId]
    );

    return rows[0] || null;
}

// 3. Retrieve claims by policy
async function getClaimsByPolicy(policyId) {
    const [rows] = await pool.promise().execute(
        `SELECT claim_id, policy_id, claims_officer_id,
                incident_date, submission_date, status,
                claimed_amount, approved_amount
         FROM CLAIMS
         WHERE policy_id = ?
         ORDER BY claim_id`,
        [policyId]
    );

    return rows;
}

// 4. Search claims by status or incident location
async function searchClaims(searchTerm) {
    const searchValue = `%${searchTerm}%`;

    const [rows] = await pool.promise().execute(
        `SELECT claim_id, policy_id, claims_officer_id,
                incident_date, submission_date, status,
                incident_location, claimed_amount, approved_amount
         FROM CLAIMS
         WHERE status LIKE ?
            OR incident_location LIKE ?
         ORDER BY claim_id`,
        [searchValue, searchValue]
    );

    return rows;
}

// 5. Create a claim
async function createClaim(claim, connection = pool.promise()) {
    const {
        policy_id,
        claims_officer_id,
        incident_date,
        submission_date,
        status,
        incident_location,
        incident_description,
        claimed_amount,
        approved_amount
    } = claim;

    if (
        !policy_id ||
        !incident_date ||
        !submission_date ||
        !status ||
        !incident_location ||
        !incident_description ||
        claimed_amount === undefined ||
        claimed_amount === null
    ) {
        throw new Error("Required claim fields are missing.");
    }

    if (Number(claimed_amount) < 0) {
        throw new Error("Claimed amount cannot be negative.");
    }

    const [result] = await connection.execute(
        `INSERT INTO CLAIMS
         (policy_id, claims_officer_id, incident_date,
          submission_date, status, incident_location,
          incident_description, claimed_amount, approved_amount)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            policy_id,
            claims_officer_id || null,
            incident_date,
            submission_date,
            status,
            incident_location,
            incident_description,
            claimed_amount,
            approved_amount ?? null
        ]
    );

    return {
        claim_id: result.insertId,
        policy_id,
        status
    };
}

// 6. Update claim details
async function updateClaim(claimId, claim, connection = pool.promise()) {
    const {
        policy_id,
        claims_officer_id,
        incident_date,
        submission_date,
        incident_location,
        incident_description,
        claimed_amount,
        approved_amount
    } = claim;

    if (
        !policy_id ||
        !incident_date ||
        !submission_date ||
        !incident_location ||
        !incident_description ||
        claimed_amount === undefined ||
        claimed_amount === null
    ) {
        throw new Error("Required claim fields are missing.");
    }

    if (Number(claimed_amount) < 0) {
        throw new Error("Claimed amount cannot be negative.");
    }

    const [result] = await connection.execute(
        `UPDATE CLAIMS
         SET policy_id = ?,
             claims_officer_id = ?,
             incident_date = ?,
             submission_date = ?,
             incident_location = ?,
             incident_description = ?,
             claimed_amount = ?,
             approved_amount = ?
         WHERE claim_id = ?`,
        [
            policy_id,
            claims_officer_id || null,
            incident_date,
            submission_date,
            incident_location,
            incident_description,
            claimed_amount,
            approved_amount ?? null,
            claimId
        ]
    );

    return result.affectedRows;
}

// 7. Update claim status
async function updateClaimStatus(claimId, status, connection = pool.promise()) {
    if (!status) {
        throw new Error("Claim status is required.");
    }

    const [result] = await connection.execute(
        `UPDATE CLAIMS
         SET status = ?
         WHERE claim_id = ?`,
        [status, claimId]
    );

    return result.affectedRows;
}

// 8. Delete a claim
async function deleteClaim(claimId, connection = pool.promise()) {
    const [result] = await connection.execute(
        `DELETE FROM CLAIMS
         WHERE claim_id = ?`,
        [claimId]
    );

    return result.affectedRows;
}

// 9. Assign claim to a Claims Officer
async function assignClaimsOfficer(
    claimId,
    staffId,
    connection = pool.promise()
) {
    if (!Number.isInteger(Number(claimId)) || Number(claimId) <= 0) {
        throw new Error("Valid claim ID is required.");
    }

    if (!Number.isInteger(Number(staffId)) || Number(staffId) <= 0) {
        throw new Error("Valid Claims Officer ID is required.");
    }

    const [result] = await connection.execute(
        `UPDATE CLAIMS
         SET claims_officer_id = ?
         WHERE claim_id = ?`,
        [staffId, claimId]
    );

    return result.affectedRows;
}

// Export claim operations
module.exports = {
    getAllClaims,
    getClaimById,
    getClaimsByPolicy,
    searchClaims,
    createClaim,
    updateClaim,
    updateClaimStatus,
    assignClaimsOfficer,
    deleteClaim
};
