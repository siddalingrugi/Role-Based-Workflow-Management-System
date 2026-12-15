const express = require("express");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const db = require("../db");
const { authenticateToken, authorizeRoles } = require("../middleware/authMiddleware");

const router = express.Router();
const VALID_ROLES = ["CLAIMS_OFFICER", "SURVEYOR", "FINANCE_OFFICER", "ADMIN"];

router.post("/login", async (req, res) => {
    try {
        const username = typeof req.body.username === "string" ? req.body.username.trim() : "";
        const password = req.body.password;
        const role = String(req.body.role || "").trim().toUpperCase();
        if (!username || typeof password !== "string" || !password || !VALID_ROLES.includes(role)) {
            return res.status(400).json({ success: false, message: "Enter a valid username, password and staff role." });
        }
        if (!process.env.JWT_SECRET) return res.status(500).json({ success: false, message: "Authentication configuration error." });
        const [rows] = await db.promise().execute(
            `SELECT staff_id, full_name, username, password_hash, staff_role, account_status
             FROM staff_accounts WHERE username = ? LIMIT 1`, [username]
        );
        if (!rows.length) return res.status(401).json({ success: false, message: "Invalid username, password or role." });
        const staff = rows[0];
        const normalizedStatus = String(staff.account_status || "").trim().toLowerCase();
        const normalizedRole = String(staff.staff_role || "").trim().toUpperCase();
        if (normalizedStatus !== "active" || normalizedRole !== role) {
            return res.status(401).json({ success: false, message: "Invalid username, password or role." });
        }
        const matches = await bcrypt.compare(password, staff.password_hash);
        if (!matches) return res.status(401).json({ success: false, message: "Invalid username, password or role." });
        const user = { staff_id: staff.staff_id, full_name: staff.full_name, username: staff.username, role: normalizedRole };
        const token = jwt.sign(user, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || "2h" });
        res.json({ success: true, message: "Staff login successful.", token, user });
    } catch (error) {
        console.error("Staff login error:", error.message);
        res.status(500).json({ success: false, message: "Unable to process staff login." });
    }
});

router.get("/me", authenticateToken, authorizeRoles(...VALID_ROLES), (req, res) => {
    res.json({ success: true, user: req.user });
});

module.exports = router;
