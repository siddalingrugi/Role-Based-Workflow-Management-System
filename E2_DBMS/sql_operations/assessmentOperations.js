
const pool = require("../database/db");

// 1. Retrieve all assessments
async function getAllAssessments() {
    const [rows] = await pool.promise().query(
        `SELECT assessment_id, claim_id, surveyor_id,
                assessment_date, report_reference,
                estimated_repair_cost, damage_description,
                assessment_status
         FROM ASSESSMENTS
         ORDER BY assessment_id`
    );

    return rows;
}

// 2. Retrieve assessment by ID
async function getAssessmentById(assessmentId) {
    const [rows] = await pool.promise().execute(
        `SELECT assessment_id, claim_id, surveyor_id,
                assessment_date, report_reference,
                estimated_repair_cost, damage_description,
                assessment_status
         FROM ASSESSMENTS
         WHERE assessment_id = ?`,
        [assessmentId]
    );

    return rows[0] || null;
}

// 3. Retrieve assessments by claim
async function getAssessmentsByClaim(claimId) {
    const [rows] = await pool.promise().execute(
        `SELECT assessment_id, claim_id, surveyor_id,
                assessment_date, report_reference,
                estimated_repair_cost, damage_description,
                assessment_status
         FROM ASSESSMENTS
         WHERE claim_id = ?
         ORDER BY assessment_id`,
        [claimId]
    );

    return rows;
}

// 4. Create an assessment
async function createAssessment(
    assessment,
    connection = pool.promise()
) {
    const {
        claim_id,
        surveyor_id,
        assessment_date,
        report_reference,
        estimated_repair_cost,
        damage_description,
        assessment_status
    } = assessment;

    if (
        !claim_id ||
        !surveyor_id ||
        !assessment_date ||
        !report_reference ||
        estimated_repair_cost === undefined ||
        estimated_repair_cost === null ||
        !damage_description ||
        !assessment_status
    ) {
        throw new Error("All required assessment fields must be provided.");
    }

    if (Number(estimated_repair_cost) < 0) {
        throw new Error("Estimated repair cost cannot be negative.");
    }

    const [result] = await connection.execute(
        `INSERT INTO ASSESSMENTS
         (claim_id, surveyor_id, assessment_date,
          report_reference, estimated_repair_cost,
          damage_description, assessment_status)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
            claim_id,
            surveyor_id,
            assessment_date,
            report_reference,
            estimated_repair_cost,
            damage_description,
            assessment_status
        ]
    );

    return {
        assessment_id: result.insertId,
        claim_id,
        surveyor_id
    };
}

// 5. Update an assessment
async function updateAssessment(
    assessmentId,
    assessment,
    connection = pool.promise()
) {
    const {
        claim_id,
        surveyor_id,
        assessment_date,
        report_reference,
        estimated_repair_cost,
        damage_description,
        assessment_status
    } = assessment;

    if (
        !claim_id ||
        !surveyor_id ||
        !assessment_date ||
        !report_reference ||
        estimated_repair_cost === undefined ||
        estimated_repair_cost === null ||
        !damage_description ||
        !assessment_status
    ) {
        throw new Error("All required assessment fields must be provided.");
    }

    if (Number(estimated_repair_cost) < 0) {
        throw new Error("Estimated repair cost cannot be negative.");
    }

    const [result] = await connection.execute(
        `UPDATE ASSESSMENTS
         SET claim_id = ?,
             surveyor_id = ?,
             assessment_date = ?,
             report_reference = ?,
             estimated_repair_cost = ?,
             damage_description = ?,
             assessment_status = ?
         WHERE assessment_id = ?`,
        [
            claim_id,
            surveyor_id,
            assessment_date,
            report_reference,
            estimated_repair_cost,
            damage_description,
            assessment_status,
            assessmentId
        ]
    );

    return result.affectedRows;
}

// 6. Delete an assessment
async function deleteAssessment(
    assessmentId,
    connection = pool.promise()
) {
    const [result] = await connection.execute(
        `DELETE FROM ASSESSMENTS
         WHERE assessment_id = ?`,
        [assessmentId]
    );

    return result.affectedRows;
}

// Export assessment operations
module.exports = {
    getAllAssessments,
    getAssessmentById,
    getAssessmentsByClaim,
    createAssessment,
    updateAssessment,
    deleteAssessment
};
