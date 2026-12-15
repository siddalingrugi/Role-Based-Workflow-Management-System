
const pool = require("../database/db");
const bcrypt = require("bcryptjs");

// 1. Retrieve all staff
async function getAllStaff() {
    const [rows] = await pool.promise().query(
        `SELECT staff_id, first_name, middle_name, last_name,
                full_name, email, phone, staff_role, account_status
         FROM STAFF
         ORDER BY staff_id`
    );

    return rows;
}

// 2. Retrieve staff by ID
async function getStaffById(staffId, connection = pool.promise()) {
    const [rows] = await connection.execute(
        `SELECT staff_id, first_name, middle_name, last_name,
                full_name, email, phone, staff_role, account_status
         FROM STAFF
         WHERE staff_id = ?`,
        [staffId]
    );

    return rows[0] || null;
}

// 3. Search staff by name or email
async function searchStaff(searchTerm) {
    const searchValue = `%${searchTerm}%`;

    const [rows] = await pool.promise().execute(
        `SELECT staff_id, first_name, middle_name, last_name,
                full_name, email, phone, staff_role, account_status
         FROM STAFF
         WHERE full_name LIKE ? OR email LIKE ?
         ORDER BY staff_id`,
        [searchValue, searchValue]
    );

    return rows;
}

// 4. Create staff with hashed password
async function createStaff(staff, connection = pool.promise()) {
    const {
        first_name,
        middle_name,
        last_name,
        email,
        phone,
        password,
        staff_role,
        account_status
    } = staff;

    if (
        !first_name ||
        !last_name ||
        !email ||
        !password ||
        !staff_role ||
        !account_status
    ) {
        throw new Error("All required staff fields must be provided.");
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const full_name = [first_name, middle_name, last_name]
        .filter(Boolean)
        .join(" ");

    const [result] = await connection.execute(
        `INSERT INTO STAFF
         (first_name, middle_name, last_name, full_name,
          email, phone, password_hash, staff_role, account_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
            first_name,
            middle_name || null,
            last_name,
            full_name,
            email,
            phone || null,
            passwordHash,
            staff_role,
            account_status
        ]
    );

    return {
        staff_id: result.insertId,
        full_name,
        email,
        staff_role
    };
}

// 5. Update staff details
async function updateStaff(staffId, staff, connection = pool.promise()) {
    const {
        first_name,
        middle_name,
        last_name,
        email,
        phone,
        staff_role,
        account_status
    } = staff;

    if (
        !first_name ||
        !last_name ||
        !email ||
        !staff_role ||
        !account_status
    ) {
        throw new Error("All required staff fields must be provided.");
    }

    const full_name = [first_name, middle_name, last_name]
        .filter(Boolean)
        .join(" ");

    const [result] = await connection.execute(
        `UPDATE STAFF
         SET first_name = ?,
             middle_name = ?,
             last_name = ?,
             full_name = ?,
             email = ?,
             phone = ?,
             staff_role = ?,
             account_status = ?
         WHERE staff_id = ?`,
        [
            first_name,
            middle_name || null,
            last_name,
            full_name,
            email,
            phone || null,
            staff_role,
            account_status,
            staffId
        ]
    );

    return result.affectedRows;
}

// 6. Update staff password
async function updateStaffPassword(
    staffId,
    newPassword,
    connection = pool.promise()
) {
    if (!newPassword) {
        throw new Error("New password is required.");
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);

    const [result] = await connection.execute(
        `UPDATE STAFF
         SET password_hash = ?
         WHERE staff_id = ?`,
        [passwordHash, staffId]
    );

    return result.affectedRows;
}

// Export staff operations
module.exports = {
    getAllStaff,
    getStaffById,
    searchStaff,
    createStaff,
    updateStaff,
    updateStaffPassword
};
