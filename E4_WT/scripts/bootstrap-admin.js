const path = require("path");
const readline = require("node:readline/promises");
const dotenv = require("dotenv");
const bcrypt = require("bcryptjs");
const mysql = require("mysql2/promise");

dotenv.config({ path: path.resolve(__dirname, "../../E2_DBMS/.env") });
const rl = process.stdin.isTTY ? null : readline.createInterface({ input: process.stdin, output: process.stdout });

function ask(question, hidden = false) {
    if (!process.stdin.isTTY) return rl.question(question);
    return new Promise(resolve => {
        process.stdout.write(question);
        let value = "";
        const onData = buffer => {
            for (const char of buffer.toString()) {
                if (char === "\u0003") { process.stdout.write("\n"); process.exit(130); }
                if (char === "\r" || char === "\n") {
                    process.stdin.off("data", onData);
                    process.stdin.setRawMode(false);
                    process.stdout.write("\n");
                    resolve(value);
                    return;
                }
                if (char === "\u007f" || char === "\b") {
                    value = value.slice(0, -1);
                    if (!hidden) process.stdout.write("\b \b");
                } else if (char >= " ") {
                    value += char;
                    process.stdout.write(hidden ? "*" : char);
                }
            }
        };
        process.stdin.setRawMode(true);
        process.stdin.resume();
        process.stdin.on("data", onData);
    });
}

(async () => {
    let connection;
    try {
        const required = ["DB_HOST", "DB_USER", "DB_NAME"];
        const missing = required.filter(key => !process.env[key]);
        if (missing.length) throw new Error(`Missing .env settings: ${missing.join(", ")}`);
        if (process.env.DB_NAME !== "kaggle_auto_insurance_db") {
            throw new Error(`Safety check stopped: expected DB_NAME=kaggle_auto_insurance_db, found ${process.env.DB_NAME}.`);
        }
        connection = await mysql.createConnection({
            host: process.env.DB_HOST,
            port: Number(process.env.DB_PORT || 3306),
            user: process.env.DB_USER,
            password: process.env.DB_PASSWORD || "",
            database: process.env.DB_NAME
        });
        const [existing] = await connection.execute("SELECT staff_id FROM staff_accounts WHERE staff_role = 'ADMIN' LIMIT 1");
        if (existing.length) throw new Error("An ADMIN account already exists. No changes were made.");
        const fullName = (await ask("Administrator full name: ")).trim();
        const username = (await ask("Administrator username (3-60 letters/numbers/._-): ")).trim();
        if (!fullName || fullName.length > 150 || !/^[A-Za-z0-9._-]{3,60}$/.test(username)) throw new Error("Invalid full name or username.");
        const password = await ask("Administrator password (minimum 8 characters): ", true);
        if (password.length < 8) throw new Error("Password must contain at least 8 characters.");
        const confirm = await ask("Confirm password: ", true);
        if (password !== confirm) throw new Error("Passwords do not match.");
        const passwordHash = await bcrypt.hash(password, 12);
        const [result] = await connection.execute(
            `INSERT INTO staff_accounts (full_name, username, password_hash, staff_role, account_status)
             VALUES (?, ?, ?, 'ADMIN', 'active')`, [fullName, username, passwordHash]
        );
        process.stdout.write(`\nInitial administrator created. Staff ID: ${result.insertId}.\n`);
    } catch (error) {
        process.stderr.write(`\nBootstrap failed: ${error.message}\n`);
        process.exitCode = 1;
    } finally {
        if (connection) await connection.end();
        if (rl) rl.close();
    }
})();
