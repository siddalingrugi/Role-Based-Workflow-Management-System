
const pool = require("../database/db");

// 1. Retrieve all vehicles
async function getAllVehicles() {
    const [rows] = await pool.promise().query(
        `SELECT vehicle_id, policy_id, vehicle_number, vehicle_model
         FROM VEHICLES
         ORDER BY vehicle_id`
    );

    return rows;
}

// 2. Retrieve vehicle by ID
async function getVehicleById(vehicleId) {
    const [rows] = await pool.promise().execute(
        `SELECT vehicle_id, policy_id, vehicle_number, vehicle_model
         FROM VEHICLES
         WHERE vehicle_id = ?`,
        [vehicleId]
    );

    return rows[0] || null;
}

// 3. Search vehicles by number or model
async function searchVehicles(searchTerm) {
    const searchValue = `%${searchTerm}%`;

    const [rows] = await pool.promise().execute(
        `SELECT vehicle_id, policy_id, vehicle_number, vehicle_model
         FROM VEHICLES
         WHERE vehicle_number LIKE ?
            OR vehicle_model LIKE ?
         ORDER BY vehicle_id`,
        [searchValue, searchValue]
    );

    return rows;
}

// 4. Create a vehicle
async function createVehicle(vehicle, connection = pool.promise()) {
    const {
        policy_id,
        vehicle_number,
        vehicle_model
    } = vehicle;

    if (!policy_id || !vehicle_number || !vehicle_model) {
        throw new Error("All vehicle fields are required.");
    }

    const [result] = await connection.execute(
        `INSERT INTO VEHICLES
         (policy_id, vehicle_number, vehicle_model)
         VALUES (?, ?, ?)`,
        [policy_id, vehicle_number, vehicle_model]
    );

    return {
        vehicle_id: result.insertId,
        policy_id,
        vehicle_number
    };
}

// 5. Update a vehicle
async function updateVehicle(vehicleId, vehicle, connection = pool.promise()) {
    const {
        policy_id,
        vehicle_number,
        vehicle_model
    } = vehicle;

    if (!policy_id || !vehicle_number || !vehicle_model) {
        throw new Error("All vehicle fields are required.");
    }

    const [result] = await connection.execute(
        `UPDATE VEHICLES
         SET policy_id = ?,
             vehicle_number = ?,
             vehicle_model = ?
         WHERE vehicle_id = ?`,
        [policy_id, vehicle_number, vehicle_model, vehicleId]
    );

    return result.affectedRows;
}

// 6. Delete a vehicle
async function deleteVehicle(vehicleId, connection = pool.promise()) {
    const [result] = await connection.execute(
        `DELETE FROM VEHICLES
         WHERE vehicle_id = ?`,
        [vehicleId]
    );

    return result.affectedRows;
}

// Export vehicle operations
module.exports = {
    getAllVehicles,
    getVehicleById,
    searchVehicles,
    createVehicle,
    updateVehicle,
    deleteVehicle
};
