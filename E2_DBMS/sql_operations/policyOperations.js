
const pool = require("../database/db");

// 1. Retrieve all policies
async function getAllPolicies() {
    const [rows] = await pool.promise().query(
        `SELECT policy_id, customer_id, policy_type,
                policy_number, start_date, end_date
         FROM POLICIES
         ORDER BY policy_id`
    );

    return rows;
}

// 2. Retrieve policy by ID
async function getPolicyById(policyId) {
    const [rows] = await pool.promise().execute(
        `SELECT policy_id, customer_id, policy_type,
                policy_number, start_date, end_date
         FROM POLICIES
         WHERE policy_id = ?`,
        [policyId]
    );

    return rows[0] || null;
}

// 3. Search policies by policy number or type
async function searchPolicies(searchTerm) {
    const searchValue = `%${searchTerm}%`;

    const [rows] = await pool.promise().execute(
        `SELECT policy_id, customer_id, policy_type,
                policy_number, start_date, end_date
         FROM POLICIES
         WHERE policy_number LIKE ?
            OR policy_type LIKE ?
         ORDER BY policy_id`,
        [searchValue, searchValue]
    );

    return rows;
}

// 4. Create a policy
async function createPolicy(policy, connection = pool.promise()) {
    const {
        customer_id,
        policy_type,
        policy_number,
        start_date,
        end_date
    } = policy;

    if (
        !customer_id ||
        !policy_type ||
        !policy_number ||
        !start_date ||
        !end_date
    ) {
        throw new Error("All policy fields are required.");
    }

    if (new Date(end_date) <= new Date(start_date)) {
        throw new Error("Policy end date must be after start date.");
    }

    const [result] = await connection.execute(
        `INSERT INTO POLICIES
         (customer_id, policy_type, policy_number, start_date, end_date)
         VALUES (?, ?, ?, ?, ?)`,
        [customer_id, policy_type, policy_number, start_date, end_date]
    );

    return {
        policy_id: result.insertId,
        customer_id,
        policy_number
    };
}

// 5. Update a policy
async function updatePolicy(policyId, policy, connection = pool.promise()) {
    const {
        customer_id,
        policy_type,
        policy_number,
        start_date,
        end_date
    } = policy;

    if (
        !customer_id ||
        !policy_type ||
        !policy_number ||
        !start_date ||
        !end_date
    ) {
        throw new Error("All policy fields are required.");
    }

    if (new Date(end_date) <= new Date(start_date)) {
        throw new Error("Policy end date must be after start date.");
    }

    const [result] = await connection.execute(
        `UPDATE POLICIES
         SET customer_id = ?,
             policy_type = ?,
             policy_number = ?,
             start_date = ?,
             end_date = ?
         WHERE policy_id = ?`,
        [
            customer_id,
            policy_type,
            policy_number,
            start_date,
            end_date,
            policyId
        ]
    );

    return result.affectedRows;
}

// 6. Delete a policy
async function deletePolicy(policyId, connection = pool.promise()) {
    const [result] = await connection.execute(
        `DELETE FROM POLICIES WHERE policy_id = ?`,
        [policyId]
    );

    return result.affectedRows;
}

// Export policy operations
module.exports = {
    getAllPolicies,
    getPolicyById,
    searchPolicies,
    createPolicy,
    updatePolicy,
    deletePolicy
};
