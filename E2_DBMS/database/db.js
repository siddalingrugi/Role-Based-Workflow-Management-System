
// Load required packages
const mysql = require("mysql2");
const dotenv = require("dotenv");
const path = require("path");

// Load environment variables from E2_DBMS/.env
dotenv.config({
    path: path.resolve(__dirname, "../.env")
});

// Check required database configuration
const requiredVariables = [
    "DB_HOST",
    "DB_PORT",
    "DB_USER",
    "DB_PASSWORD",
    "DB_NAME"
];

for (const variable of requiredVariables) {
    if (!process.env[variable]) {
        throw new Error(`Missing environment variable: ${variable}`);
    }
}

// Create MySQL connection pool
const pool = mysql.createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

// Export the connection pool
module.exports = pool;
