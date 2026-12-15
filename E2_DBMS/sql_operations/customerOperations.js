
const pool = require("../database/db");
const bcrypt = require("bcryptjs");

// 1. Retrieve all customers
async function getAllCustomers() {
    const [rows] = await pool.promise().query(
        `SELECT customer_id, first_name, middle_name, last_name,
                full_name, email, phone
         FROM CUSTOMERS
         ORDER BY customer_id`
    );

    return rows;
}

// 2. Retrieve customer by ID
async function getCustomerById(customerId) {
    const [rows] = await pool.promise().execute(
        `SELECT customer_id, first_name, middle_name, last_name,
                full_name, email, phone
         FROM CUSTOMERS
         WHERE customer_id = ?`,
        [customerId]
    );

    return rows[0] || null;
}

// 3. Search customers by name or email
async function searchCustomers(searchTerm) {
    const searchValue = `%${searchTerm}%`;

    const [rows] = await pool.promise().execute(
        `SELECT customer_id, first_name, middle_name, last_name,
                full_name, email, phone
         FROM CUSTOMERS
         WHERE full_name LIKE ? OR email LIKE ?
         ORDER BY customer_id`,
        [searchValue, searchValue]
    );

    return rows;
}

// 4. Create customer with hashed password
// Accepts an optional connection for transaction testing.
async function createCustomer(customer, connection = pool.promise()) {
    const {
        first_name,
        middle_name,
        last_name,
        email,
        phone,
        password
    } = customer;

    if (!first_name || !last_name || !email || !password) {
        throw new Error(
            "First name, last name, email and password are required."
        );
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const full_name = [first_name, middle_name, last_name]
        .filter(Boolean)
        .join(" ");

    const [result] = await connection.execute(
        `INSERT INTO CUSTOMERS
        (first_name, middle_name, last_name, full_name,
         email, phone, password_hash)
        VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
            first_name,
            middle_name || null,
            last_name,
            full_name,
            email,
            phone || null,
            passwordHash
        ]
    );

    return {
        customer_id: result.insertId,
        full_name,
        email
    };
}
// 5. Update customer details
// Accepts an optional connection for transaction testing.
async function updateCustomer(customerId, customer, connection = pool.promise()) {
    const {
        first_name,
        middle_name,
        last_name,
        email,
        phone
    } = customer;

    if (!first_name || !last_name || !email) {
        throw new Error(
            "First name, last name and email are required."
        );
    }

    const full_name = [first_name, middle_name, last_name]
        .filter(Boolean)
        .join(" ");

    const [result] = await connection.execute(
        `UPDATE CUSTOMERS
         SET first_name = ?,
             middle_name = ?,
             last_name = ?,
             full_name = ?,
             email = ?,
             phone = ?
         WHERE customer_id = ?`,
        [
            first_name,
            middle_name || null,
            last_name,
            full_name,
            email,
            phone || null,
            customerId
        ]
    );

    return result.affectedRows;
}

// Export all customer operations
module.exports = {
    getAllCustomers,
    getCustomerById,
    searchCustomers,
    createCustomer,
    updateCustomer
};