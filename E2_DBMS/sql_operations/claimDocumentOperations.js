
const pool = require("../database/db");

// 1. Retrieve all claim documents
async function getAllClaimDocuments() {
    const [rows] = await pool.promise().query(
        `SELECT document_id, claim_id, document_type,
                file_name, file_reference, upload_date,
                verification_status
         FROM CLAIM_DOCUMENTS
         ORDER BY document_id`
    );

    return rows;
}

// 2. Retrieve document by ID
async function getClaimDocumentById(documentId) {
    const [rows] = await pool.promise().execute(
        `SELECT document_id, claim_id, document_type,
                file_name, file_reference, upload_date,
                verification_status
         FROM CLAIM_DOCUMENTS
         WHERE document_id = ?`,
        [documentId]
    );

    return rows[0] || null;
}

// 3. Retrieve documents by claim
async function getClaimDocumentsByClaim(claimId) {
    const [rows] = await pool.promise().execute(
        `SELECT document_id, claim_id, document_type,
                file_name, file_reference, upload_date,
                verification_status
         FROM CLAIM_DOCUMENTS
         WHERE claim_id = ?
         ORDER BY document_id`,
        [claimId]
    );

    return rows;
}

// 4. Create a claim document
async function createClaimDocument(
    document,
    connection = pool.promise()
) {
    const {
        claim_id,
        document_type,
        file_name,
        file_reference,
        upload_date,
        verification_status
    } = document;

    if (
        !claim_id ||
        !document_type ||
        !file_name ||
        !file_reference ||
        !upload_date ||
        !verification_status
    ) {
        throw new Error("All required document fields must be provided.");
    }

    const [result] = await connection.execute(
        `INSERT INTO CLAIM_DOCUMENTS
         (claim_id, document_type, file_name,
          file_reference, upload_date, verification_status)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
            claim_id,
            document_type,
            file_name,
            file_reference,
            upload_date,
            verification_status
        ]
    );

    return {
        document_id: result.insertId,
        claim_id,
        file_name
    };
}

// 5. Update claim document details
async function updateClaimDocument(
    documentId,
    document,
    connection = pool.promise()
) {
    const {
        claim_id,
        document_type,
        file_name,
        file_reference,
        upload_date,
        verification_status
    } = document;

    if (
        !claim_id ||
        !document_type ||
        !file_name ||
        !file_reference ||
        !upload_date ||
        !verification_status
    ) {
        throw new Error("All required document fields must be provided.");
    }

    const [result] = await connection.execute(
        `UPDATE CLAIM_DOCUMENTS
         SET claim_id = ?,
             document_type = ?,
             file_name = ?,
             file_reference = ?,
             upload_date = ?,
             verification_status = ?
         WHERE document_id = ?`,
        [
            claim_id,
            document_type,
            file_name,
            file_reference,
            upload_date,
            verification_status,
            documentId
        ]
    );

    return result.affectedRows;
}

// 6. Update document verification status
async function updateDocumentVerificationStatus(
    documentId,
    verificationStatus,
    connection = pool.promise()
) {
    if (!verificationStatus) {
        throw new Error("Verification status is required.");
    }

    const [result] = await connection.execute(
        `UPDATE CLAIM_DOCUMENTS
         SET verification_status = ?
         WHERE document_id = ?`,
        [verificationStatus, documentId]
    );

    return result.affectedRows;
}

// 7. Delete a claim document
async function deleteClaimDocument(
    documentId,
    connection = pool.promise()
) {
    const [result] = await connection.execute(
        `DELETE FROM CLAIM_DOCUMENTS
         WHERE document_id = ?`,
        [documentId]
    );

    return result.affectedRows;
}

// Export claim document operations
module.exports = {
    getAllClaimDocuments,
    getClaimDocumentById,
    getClaimDocumentsByClaim,
    createClaimDocument,
    updateClaimDocument,
    updateDocumentVerificationStatus,
    deleteClaimDocument
};
