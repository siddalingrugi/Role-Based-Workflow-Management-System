
const pool = require("../database/db");

// 1. Retrieve all repair records
async function getAllRepairRecords() {
    const [rows] = await pool.promise().query(
        `SELECT repair_id, claim_id, record_type,
                repair_description, repair_amount,
                file_reference, record_date
         FROM REPAIR_RECORDS
         ORDER BY repair_id`
    );

    return rows;
}

// 2. Retrieve repair record by ID
async function getRepairRecordById(repairId) {
    const [rows] = await pool.promise().execute(
        `SELECT repair_id, claim_id, record_type,
                repair_description, repair_amount,
                file_reference, record_date
         FROM REPAIR_RECORDS
         WHERE repair_id = ?`,
        [repairId]
    );

    return rows[0] || null;
}

// 3. Retrieve repair records by claim
async function getRepairRecordsByClaim(claimId) {
    const [rows] = await pool.promise().execute(
        `SELECT repair_id, claim_id, record_type,
                repair_description, repair_amount,
                file_reference, record_date
         FROM REPAIR_RECORDS
         WHERE claim_id = ?
         ORDER BY repair_id`,
        [claimId]
    );

    return rows;
}

// 4. Create a repair record
async function createRepairRecord(
    record,
    connection = pool.promise()
) {
    const {
        claim_id,
        record_type,
        repair_description,
        repair_amount,
        file_reference,
        record_date
    } = record;

    if (
        !claim_id ||
        !record_type ||
        !repair_description ||
        repair_amount === undefined ||
        repair_amount === null ||
        !record_date
    ) {
        throw new Error("Required repair record fields are missing.");
    }

    if (Number(repair_amount) < 0) {
        throw new Error("Repair amount cannot be negative.");
    }

    const [result] = await connection.execute(
        `INSERT INTO REPAIR_RECORDS
         (claim_id, record_type, repair_description,
          repair_amount, file_reference, record_date)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
            claim_id,
            record_type,
            repair_description,
            repair_amount,
            file_reference || null,
            record_date
        ]
    );

    return {
        repair_id: result.insertId,
        claim_id
    };
}

// 5. Update a repair record
async function updateRepairRecord(
    repairId,
    record,
    connection = pool.promise()
) {
    const {
        claim_id,
        record_type,
        repair_description,
        repair_amount,
        file_reference,
        record_date
    } = record;

    if (
        !claim_id ||
        !record_type ||
        !repair_description ||
        repair_amount === undefined ||
        repair_amount === null ||
        !record_date
    ) {
        throw new Error("Required repair record fields are missing.");
    }

    if (Number(repair_amount) < 0) {
        throw new Error("Repair amount cannot be negative.");
    }

    const [result] = await connection.execute(
        `UPDATE REPAIR_RECORDS
         SET claim_id = ?,
             record_type = ?,
             repair_description = ?,
             repair_amount = ?,
             file_reference = ?,
             record_date = ?
         WHERE repair_id = ?`,
        [
            claim_id,
            record_type,
            repair_description,
            repair_amount,
            file_reference || null,
            record_date,
            repairId
        ]
    );

    return result.affectedRows;
}

// 6. Delete a repair record
async function deleteRepairRecord(
    repairId,
    connection = pool.promise()
) {
    const [result] = await connection.execute(
        `DELETE FROM REPAIR_RECORDS
         WHERE repair_id = ?`,
        [repairId]
    );

    return result.affectedRows;
}

// Export repair record operations
module.exports = {
    getAllRepairRecords,
    getRepairRecordById,
    getRepairRecordsByClaim,
    createRepairRecord,
    updateRepairRecord,
    deleteRepairRecord
};
