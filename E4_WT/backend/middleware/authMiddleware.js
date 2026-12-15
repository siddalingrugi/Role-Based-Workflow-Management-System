const jwt = require("jsonwebtoken");
const db = require("../db");

// Verify the JWT access token and check live staff account status when applicable
async function authenticateToken(req, res, next) {
    const authHeader = req.headers.authorization;

    const token =
        authHeader && authHeader.startsWith("Bearer ")
            ? authHeader.slice(7)
            : null;

    if (!token) {
        return res.status(401).json({
            success: false,
            message: "Access token is required."
        });
    }

    if (!process.env.JWT_SECRET) {
        return res.status(500).json({
            success: false,
            message: "Authentication configuration error."
        });
    }

    let decoded;
    try {
        decoded = jwt.verify(token, process.env.JWT_SECRET);
    } catch (error) {
        return res.status(401).json({
            success: false,
            message: "Invalid or expired access token."
        });
    }

    if (decoded && decoded.staff_id && decoded.role !== "Policyholder") {
        try {
            const [rows] = await db.promise().execute(
                `SELECT staff_id, full_name, username, staff_role, account_status
                 FROM staff_accounts
                 WHERE staff_id = ?
                 LIMIT 1`,
                [Number(decoded.staff_id)]
            );
            if (!rows.length) {
                return res.status(401).json({
                    success: false,
                    message: "Staff account not found."
                });
            }
            const staff = rows[0];
            if (String(staff.account_status || "").trim().toLowerCase() !== "active") {
                return res.status(403).json({
                    success: false,
                    message: "This staff account is inactive."
                });
            }
            decoded = {
                ...decoded,
                staff_id: staff.staff_id,
                full_name: staff.full_name,
                username: staff.username,
                role: String(staff.staff_role || "").trim().toUpperCase()
            };
        } catch (dbErr) {
            console.error("Staff session check error:", dbErr.message);
            return res.status(500).json({
                success: false,
                message: "Unable to verify authentication session."
            });
        }
    }

    req.user = decoded;
    return next();
}

// Check whether the logged-in user has the required role
function authorizeRoles(...allowedRoles) {
    const normalizedAllowed = allowedRoles.map((r) => String(r).trim().toUpperCase());
    return (req, res, next) => {
        const userRole = req.user && req.user.role ? String(req.user.role).trim().toUpperCase() : "";
        if (!req.user || !normalizedAllowed.includes(userRole)) {
            return res.status(403).json({
                success: false,
                message: "You do not have permission to access this resource."
            });
        }

        next();
    };
}

module.exports = {
    authenticateToken,
    authorizeRoles
};
