const express = require("express");
const jwt = require("jsonwebtoken");
const db = require("../db");
const { authenticateToken } = require("../middleware/authMiddleware");
const {
    CLAIM_STATUS,
    validateTransition,
    validateInitialStatus,
    getAllowedNextStatuses,
    getReachableStages,
    normalizeStatusValue,
    sortAndSearchClaimId,
    sortRecordsWithE1
} = require("../services/daaWorkflowService");
const osEngine = require("../services/osEngineService");

const router = express.Router();

const customerWorkflowSql = `COALESCE(
    NULLIF(c.workflow_status, ''),
    (SELECT CASE ah.new_value WHEN 'INVESTIGATION' THEN 'ASSESSMENT_PENDING' WHEN 'PAID' THEN 'CLOSED' ELSE ah.new_value END FROM audit_history ah
     WHERE ah.claim_id = c.claim_id AND ah.action = 'STATUS_TRANSITION'
       AND ah.new_value IS NOT NULL ORDER BY ah.audit_id DESC LIMIT 1),
    CASE c.status WHEN 'filed' THEN 'SUBMITTED' WHEN 'under_review' THEN 'UNDER_REVIEW'
         WHEN 'investigation' THEN 'ASSESSMENT_PENDING' WHEN 'denied' THEN 'REJECTED'
         WHEN 'paid' THEN 'CLOSED' WHEN 'approved' THEN 'APPROVED' ELSE c.status END
)`;

const VALID_PERILS = [
    "animal",
    "collision",
    "fire",
    "flood",
    "glass",
    "hail",
    "theft",
    "vandalism"
];

function isValidDate(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return false;
    }

    const date = new Date(`${value}T00:00:00.000Z`);

    return !Number.isNaN(date.getTime()) &&
        date.toISOString().slice(0, 10) === value;
}

function requirePolicyholder(req, res, next) {
    if (
        req.user.role !== "Policyholder" ||
        !Number.isInteger(Number(req.user.policyholder_id))
    ) {
        return res.status(403).json({
            success: false,
            message: "Policyholder access is required."
        });
    }

    next();
}

const customerAuth = [authenticateToken, requirePolicyholder];

// --------------------------------------------------
// 1. POLICYHOLDER VERIFICATION
// POST /api/customer/verify
// --------------------------------------------------
router.post("/verify", async (req, res) => {
    const initialCheck = validateInitialStatus(CLAIM_STATUS.SUBMITTED);
    if (!initialCheck.valid) {
        return res.status(400).json({ success: false, message: initialCheck.message });
    }

    try {
        const { policyholder_id, date_of_birth } = req.body;

        if (
            !policyholder_id ||
            !Number.isInteger(Number(policyholder_id)) ||
            Number(policyholder_id) <= 0 ||
            !isValidDate(date_of_birth)
        ) {
            return res.status(400).json({
                success: false,
                message: "Enter a valid Policyholder ID and Date of Birth."
            });
        }

        const [rows] = await db.promise().query(
            `SELECT policyholder_id, full_name
             FROM policyholders
             WHERE policyholder_id = ?
             AND date_of_birth = ?`,
            [Number(policyholder_id), date_of_birth]
        );

        if (rows.length === 0) {
            return res.status(401).json({
                success: false,
                message: "Policyholder ID or Date of Birth is incorrect."
            });
        }

        if (!process.env.JWT_SECRET) {
            return res.status(500).json({
                success: false,
                message: "Authentication configuration error."
            });
        }

        const policyholder = rows[0];

        const token = jwt.sign(
            {
                policyholder_id: policyholder.policyholder_id,
                role: "Policyholder"
            },
            process.env.JWT_SECRET,
            { expiresIn: process.env.JWT_EXPIRES_IN || "2h" }
        );

        return res.status(200).json({
            success: true,
            message: "Policyholder verification successful.",
            token,
            policyholder
        });
    } catch (error) {
        console.error("Verification error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Unable to verify policyholder."
        });
    }
});

// --------------------------------------------------
// 2. CUSTOMER PROFILE
// GET /api/customer/me
// --------------------------------------------------
router.get("/me", customerAuth, async (req, res) => {
    const initialCheck = validateInitialStatus(CLAIM_STATUS.SUBMITTED);
    if (!initialCheck.valid) {
        return res.status(400).json({ success: false, message: initialCheck.message });
    }

    try {
        const [rows] = await db.promise().query(
            `SELECT policyholder_id, full_name, date_of_birth,
                    state, city, zip_code, licensed_since, credit_band
             FROM policyholders
             WHERE policyholder_id = ?`,
            [req.user.policyholder_id]
        );

        if (rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: "Policyholder record not found."
            });
        }

        return res.json({
            success: true,
            policyholder: rows[0]
        });
    } catch (error) {
        console.error("Profile error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Unable to retrieve profile."
        });
    }
});

// --------------------------------------------------
// 3. CUSTOMER VEHICLES
// GET /api/customer/vehicles
// --------------------------------------------------
router.get("/vehicles", customerAuth, async (req, res) => {
    const initialCheck = validateInitialStatus(CLAIM_STATUS.SUBMITTED);
    if (!initialCheck.valid) {
        return res.status(400).json({ success: false, message: initialCheck.message });
    }

    try {
        const [rows] = await db.promise().query(
            `SELECT DISTINCT
                    v.vehicle_id,
                    v.vin,
                    v.make,
                    v.model,
                    v.model_year,
                    v.body_type,
                    v.market_value
             FROM vehicles v
             INNER JOIN policies p ON p.vehicle_id = v.vehicle_id
             WHERE p.policyholder_id = ?
             ORDER BY v.vehicle_id`,
            [req.user.policyholder_id]
        );

        return res.json({
            success: true,
            total: rows.length,
            vehicles: rows
        });
    } catch (error) {
        console.error("Vehicles error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Unable to retrieve vehicles."
        });
    }
});

// --------------------------------------------------
// 4. CUSTOMER POLICIES
// GET /api/customer/policies
// --------------------------------------------------
router.get("/policies", customerAuth, async (req, res) => {
    const initialCheck = validateInitialStatus(CLAIM_STATUS.SUBMITTED);
    if (!initialCheck.valid) {
        return res.status(400).json({ success: false, message: initialCheck.message });
    }

    try {
        const [rows] = await db.promise().query(
            `SELECT
                p.policy_id,
                p.policy_number,
                p.coverage,
                p.deductible,
                p.annual_premium,
                p.start_date,
                p.end_date,
                p.status,
                v.vehicle_id,
                v.make,
                v.model,
                v.model_year,
                v.body_type,
                v.market_value,
                v.vin
             FROM policies p
             INNER JOIN vehicles v ON v.vehicle_id = p.vehicle_id
             WHERE p.policyholder_id = ?
             ORDER BY p.policy_id`,
            [req.user.policyholder_id]
        );

        return res.json({
            success: true,
            total: rows.length,
            policies: rows
        });
    } catch (error) {
        console.error("Policies error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Unable to retrieve policies."
        });
    }
});

// --------------------------------------------------
// 5. SUBMIT CUSTOMER CLAIM (Integrated with E3 OS Engine)
// POST /api/customer/claims
// --------------------------------------------------
router.post("/claims", customerAuth, async (req, res) => {
    const {
        policy_id,
        loss_date,
        loss_state,
        peril,
        claim_amount
    } = req.body;

    if (
        !Number.isInteger(Number(policy_id)) ||
        Number(policy_id) <= 0 ||
        !isValidDate(loss_date) ||
        typeof loss_state !== "string" ||
        loss_state.trim().length === 0 ||
        loss_state.trim().length > 10 ||
        !VALID_PERILS.includes(peril) ||
        (typeof claim_amount !== "string" && typeof claim_amount !== "number") ||
        !/^(0|[1-9]\d{0,9})(\.\d{1,2})?$/.test(String(claim_amount)) ||
        Number(claim_amount) <= 0
    ) {
        return res.status(400).json({
            success: false,
            message: "Invalid claim details. Check all submitted fields."
        });
    }

    const initialCheck = validateInitialStatus(CLAIM_STATUS.SUBMITTED);
    if (!initialCheck.valid) {
        return res.status(400).json({ success: false, message: initialCheck.message });
    }

    try {
        const result = await osEngine.executeClaimOperation({
            name: "CUSTOMER_CLAIM_SUBMISSION",
            actor: `POLICYHOLDER:${req.user.policyholder_id}`,
            lockResources: [`POLICY:${Number(policy_id)}`, "CLAIM_CREATION"],
            resourceName: "CLAIM_DB",
            deviceName: "MYSQL_PRIMARY",
            memorySize: 64,
            metadata: { policy_id: Number(policy_id), peril },
            task: async () => {
                let connection;
                let lockAcquired = false;
                let transactionStarted = false;
                const lockName = "vehicle_insurance_claim_creation";

                const initialCheck = validateInitialStatus(CLAIM_STATUS.SUBMITTED);
    if (!initialCheck.valid) {
        return res.status(400).json({ success: false, message: initialCheck.message });
    }

    try {
                    connection = await db.promise().getConnection();

                    const [lockRows] = await connection.query(
                        "SELECT GET_LOCK(?, 10) AS acquired",
                        [lockName]
                    );

                    if (lockRows[0].acquired !== 1) {
                        return {
                            statusCode: 503,
                            body: {
                                success: false,
                                message: "Claim submission is busy. Please try again."
                            }
                        };
                    }

                    lockAcquired = true;
                    await connection.beginTransaction();
                    transactionStarted = true;

                    const [policies] = await connection.query(
                        `SELECT policy_id
                         FROM policies
                         WHERE policy_id = ?
                         AND policyholder_id = ?
                         AND status = 'active'
                         AND CURDATE() BETWEEN start_date AND end_date
                         AND ? BETWEEN start_date AND end_date
                         AND ? <= CURDATE()
                         FOR UPDATE`,
                        [
                            Number(policy_id),
                            req.user.policyholder_id,
                            loss_date,
                            loss_date
                        ]
                    );

                    if (policies.length === 0) {
                        await connection.rollback();
                        transactionStarted = false;

                        return {
                            statusCode: 400,
                            body: {
                                success: false,
                                message: "The selected policy is not eligible for this claim or the loss date is outside the active coverage period."
                            }
                        };
                    }

                    const [maxRows] = await connection.query(
                        "SELECT COALESCE(MAX(claim_id), 0) AS highest_id FROM claims"
                    );

                    const nextId = Number(maxRows[0].highest_id) + 1;
                    const claimNumber = `CLM-${String(nextId).padStart(7, "0")}`;

                    await connection.query(
                        `INSERT INTO claims (
                            claim_id,
                            claim_number,
                            policy_id,
                            loss_date,
                            reported_on,
                            loss_state,
                            peril,
                            status,
                            workflow_status,
                            claim_amount,
                            reserve_amount,
                            paid_total
                        ) VALUES (?, ?, ?, ?, CURDATE(), ?, ?, 'filed', 'SUBMITTED', ?, 0.00, 0.00)`,
                        [
                            nextId,
                            claimNumber,
                            Number(policy_id),
                            loss_date,
                            loss_state.trim().toUpperCase(),
                            peril,
                            String(claim_amount)
                        ]
                    );

                    await connection.commit();
                    transactionStarted = false;

                    return {
                        statusCode: 201,
                        body: {
                            success: true,
                            message: "Claim submitted successfully.",
                            claim: {
                                claim_id: nextId,
                                claim_number: claimNumber,
                                policy_id: Number(policy_id),
                                loss_date,
                                loss_state: loss_state.trim().toUpperCase(),
                                peril,
                                status: CLAIM_STATUS.SUBMITTED,
                                workflow_status: CLAIM_STATUS.SUBMITTED,
                                claim_amount: String(claim_amount),
                                reserve_amount: "0.00",
                                paid_total: "0.00"
                            }
                        }
                    };
                } catch (error) {
                    if (connection && transactionStarted) {
                        await connection.rollback();
                    }
                    throw error;
                } finally {
                    if (connection) {
                        if (lockAcquired) {
                            const initialCheck = validateInitialStatus(CLAIM_STATUS.SUBMITTED);
    if (!initialCheck.valid) {
        return res.status(400).json({ success: false, message: initialCheck.message });
    }

    try {
                                await connection.query("SELECT RELEASE_LOCK(?)", [lockName]);
                            } catch (err) {
                                console.error("Lock release error:", err.message);
                            }
                        }
                        connection.release();
                    }
                }
            }
        });

        return res.status(result.statusCode).json(result.body);
    } catch (error) {
        console.error("Claim submission error:", error.message);
        const mapped = osEngine.getHttpError(error, "Unable to submit claim.");
        return res.status(mapped.statusCode).json({
            success: false,
            message: mapped.message
        });
    }
});

// --------------------------------------------------
// 6. CUSTOMER CLAIM LIST
// GET /api/customer/claims
// --------------------------------------------------
router.get("/claims", customerAuth, async (req, res) => {
    const initialCheck = validateInitialStatus(CLAIM_STATUS.SUBMITTED);
    if (!initialCheck.valid) {
        return res.status(400).json({ success: false, message: initialCheck.message });
    }

    try {
        const [rows] = await db.promise().query(
            `SELECT
                c.claim_id,
                c.claim_number,
                c.policy_id,
                p.policy_number,
                c.loss_date,
                c.reported_on,
                c.loss_state,
                c.peril,
                c.status AS dataset_status,
                ${customerWorkflowSql} AS status,
                c.workflow_status,
                c.claim_amount,
                c.reserve_amount,
                c.paid_total
             FROM claims c
             INNER JOIN policies p ON p.policy_id = c.policy_id
             WHERE p.policyholder_id = ?
             ORDER BY c.claim_id DESC`,
            [req.user.policyholder_id]
        );

        const sortBy = String(req.query.sortBy || "").trim();
        const sortDir = String(req.query.sortDir || "desc").trim().toLowerCase();
        const allowedSorts = {
            claim_id: (r) => Number(r.claim_id),
            claim_amount: (r) => Number(r.claim_amount || 0),
            loss_date: (r) => String(r.loss_date || ""),
            reported_on: (r) => String(r.reported_on || "")
        };
        const sortedClaims = allowedSorts[sortBy]
            ? sortRecordsWithE1(rows, allowedSorts[sortBy], sortDir)
            : rows;

        return res.json({
            success: true,
            total: sortedClaims.length,
            sortedBy: allowedSorts[sortBy] ? `E1_MERGE_SORT:${sortBy}:${sortDir}` : "DB_DEFAULT",
            claims: sortedClaims
        });
    } catch (error) {
        console.error("Claims list error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Unable to retrieve claims."
        });
    }
});

// --------------------------------------------------
// 7. SEARCH CUSTOMER CLAIMS
// GET /api/customer/claims/search?q=...
// --------------------------------------------------
router.get("/claims/search", customerAuth, async (req, res) => {
    const initialCheck = validateInitialStatus(CLAIM_STATUS.SUBMITTED);
    if (!initialCheck.valid) {
        return res.status(400).json({ success: false, message: initialCheck.message });
    }

    try {
        const search = String(req.query.q || "").trim();

        if (!search) {
            return res.status(400).json({
                success: false,
                message: "Enter a claim number or status to search."
            });
        }

        const searchValue = `%${search}%`;

        const [rows] = await db.promise().query(
            `SELECT
                c.claim_id,
                c.claim_number,
                c.policy_id,
                p.policy_number,
                c.loss_date,
                c.reported_on,
                c.loss_state,
                c.peril,
                c.status AS dataset_status,
                ${customerWorkflowSql} AS status,
                c.workflow_status,
                c.claim_amount,
                c.reserve_amount,
                c.paid_total
             FROM claims c
             INNER JOIN policies p ON p.policy_id = c.policy_id
             WHERE p.policyholder_id = ?
             AND (
                c.claim_number LIKE ?
                OR CAST(c.claim_id AS CHAR) LIKE ?
                OR c.status LIKE ?
                OR c.workflow_status LIKE ?
                OR ${customerWorkflowSql} LIKE ?
                OR c.peril LIKE ?
             )
             ORDER BY c.claim_id DESC`,
            [
                req.user.policyholder_id,
                searchValue,
                searchValue,
                searchValue,
                searchValue,
                searchValue,
                searchValue
            ]
        );

        const sortBy = String(req.query.sortBy || "").trim();
        const sortDir = String(req.query.sortDir || "desc").trim().toLowerCase();
        const allowedSorts = {
            claim_id: (r) => Number(r.claim_id),
            claim_amount: (r) => Number(r.claim_amount || 0),
            loss_date: (r) => String(r.loss_date || ""),
            reported_on: (r) => String(r.reported_on || "")
        };
        const sortedClaims = allowedSorts[sortBy]
            ? sortRecordsWithE1(rows, allowedSorts[sortBy], sortDir)
            : rows;

        return res.json({
            success: true,
            total: sortedClaims.length,
            sortedBy: allowedSorts[sortBy] ? `E1_MERGE_SORT:${sortBy}:${sortDir}` : "DB_DEFAULT",
            claims: sortedClaims
        });
    } catch (error) {
        console.error("Claim search error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Unable to search claims."
        });
    }
});

// --------------------------------------------------
// 7B. TRACK SINGLE CLAIM USING E1 MERGE SORT + BINARY SEARCH
// GET /api/customer/claims/track?q=...
// --------------------------------------------------
router.get("/claims/track", customerAuth, async (req, res) => {
    const initialCheck = validateInitialStatus(CLAIM_STATUS.SUBMITTED);
    if (!initialCheck.valid) {
        return res.status(400).json({ success: false, message: initialCheck.message });
    }

    try {
        const q = String(req.query.q || "").trim();
        if (!q) {
            return res.status(400).json({
                success: false,
                message: "Enter a Claim ID or Claim Number to track."
            });
        }

        const isNumericId = /^\d+$/.test(q);
        let daa = null;
        let matchedClaimId = null;

        if (isNumericId) {
            const targetId = Number(q);
            const [idRows] = await db.promise().query(
                `SELECT c.claim_id
                 FROM claims c
                 INNER JOIN policies p ON p.policy_id = c.policy_id
                 WHERE p.policyholder_id = ?`,
                [req.user.policyholder_id]
            );
            const ids = idRows.map((r) => Number(r.claim_id));
            daa = sortAndSearchClaimId(ids, targetId);
            if (daa.found) matchedClaimId = targetId;
        } else {
            const [rows] = await db.promise().query(
                `SELECT c.claim_id
                 FROM claims c
                 INNER JOIN policies p ON p.policy_id = c.policy_id
                 WHERE p.policyholder_id = ? AND UPPER(c.claim_number) = UPPER(?)
                 LIMIT 1`,
                [req.user.policyholder_id, q]
            );
            if (rows.length) {
                matchedClaimId = Number(rows[0].claim_id);
            }
        }

        if (!matchedClaimId) {
            return res.status(404).json({
                success: false,
                message: "No matching claim was found in your account.",
                daa
            });
        }

        const [claims] = await db.promise().query(
            `SELECT
                c.claim_id,
                c.claim_number,
                c.policy_id,
                p.policy_number,
                c.loss_date,
                c.reported_on,
                c.loss_state,
                c.peril,
                c.status AS dataset_status,
                ${customerWorkflowSql} AS status,
                c.workflow_status,
                c.claim_amount,
                c.reserve_amount,
                c.paid_total
             FROM claims c
             INNER JOIN policies p ON p.policy_id = c.policy_id
             WHERE c.claim_id = ? AND p.policyholder_id = ?`,
            [matchedClaimId, req.user.policyholder_id]
        );

        return res.json({
            success: true,
            claim: claims[0],
            daa
        });
    } catch (error) {
        console.error("Track claim error:", error.message);
        return res.status(500).json({
            success: false,
            message: "Unable to track claim."
        });
    }
});

// --------------------------------------------------
// 8. SINGLE CUSTOMER CLAIM DETAILS
// GET /api/customer/claims/:claimId
// --------------------------------------------------
router.get("/claims/:claimId", customerAuth, async (req, res) => {
    const initialCheck = validateInitialStatus(CLAIM_STATUS.SUBMITTED);
    if (!initialCheck.valid) {
        return res.status(400).json({ success: false, message: initialCheck.message });
    }

    try {
        const claimId = Number(req.params.claimId);
        if (!Number.isSafeInteger(claimId) || claimId <= 0) {
            return res.status(400).json({ success: false, message: "Invalid claim ID." });
        }

        const [claims] = await db.promise().query(
            `SELECT
                c.claim_id,
                c.claim_number,
                c.policy_id,
                c.loss_date,
                c.reported_on,
                c.loss_state,
                c.peril,
                c.status AS dataset_status,
                ${customerWorkflowSql} AS status,
                c.workflow_status,
                c.claim_amount,
                c.reserve_amount,
                c.paid_total,
                p.policy_number,
                p.coverage,
                p.deductible,
                p.annual_premium,
                p.start_date,
                p.end_date,
                p.status AS policy_status,
                v.vehicle_id,
                v.vin,
                v.make,
                v.model,
                v.model_year,
                v.body_type,
                v.market_value
             FROM claims c
             INNER JOIN policies p ON p.policy_id = c.policy_id
             INNER JOIN vehicles v ON v.vehicle_id = p.vehicle_id
             WHERE c.claim_id = ? AND p.policyholder_id = ?`,
            [claimId, req.user.policyholder_id]
        );

        if (!claims.length) {
            return res.status(404).json({ success: false, message: "Claim not found." });
        }

        const claim = claims[0];
        const normalized = normalizeStatusValue(claim.status);

        const [assessments] = await db.promise().query(
            `SELECT a.assessment_id, a.assessment_date, a.report_reference,
                    a.estimated_repair_cost, a.damage_description, a.assessment_status,
                    a.created_at, sa.full_name AS surveyor_name
             FROM assessments a
             LEFT JOIN staff_accounts sa ON sa.staff_id = a.surveyor_id
             WHERE a.claim_id = ?
             ORDER BY a.assessment_id DESC`,
            [claimId]
        );

        const [payments] = await db.promise().query(
            `SELECT payment_id, paid_on, amount, payee, method
             FROM claim_payments
             WHERE claim_id = ?
             ORDER BY paid_on DESC, payment_id DESC`,
            [claimId]
        );

        const [auditHistory] = await db.promise().query(
            `SELECT ah.audit_id, ah.action, ah.old_value, ah.new_value, ah.remarks, ah.created_at,
                    sa.full_name AS staff_name, sa.staff_role
             FROM audit_history ah
             LEFT JOIN staff_accounts sa ON sa.staff_id = ah.staff_id
             WHERE ah.claim_id = ?
             ORDER BY ah.audit_id ASC`,
            [claimId]
        );

        return res.json({
            success: true,
            claim,
            assessment: assessments[0] || null,
            payments,
            auditHistory,
            workflow: {
                current: normalized,
                allowedNext: getAllowedNextStatuses(normalized),
                reachableStages: getReachableStages(normalized)
            }
        });
    } catch (error) {
        console.error("Customer claim detail error:", error.message);
        return res.status(500).json({ success: false, message: "Unable to retrieve claim details." });
    }
});

// --------------------------------------------------
// 9. RESUBMIT CORRECTION (CORRECTION_REQUESTED -> SUBMITTED)
// POST /api/customer/claims/:claimId/resubmit
// --------------------------------------------------
router.post("/claims/:claimId/resubmit", customerAuth, async (req, res) => {
    const claimId = Number(req.params.claimId);
    const { loss_date, loss_state, peril, claim_amount, remarks } = req.body;

    if (
        !Number.isSafeInteger(claimId) ||
        claimId <= 0 ||
        !isValidDate(loss_date) ||
        typeof loss_state !== "string" ||
        !loss_state.trim() ||
        loss_state.trim().length > 10 ||
        !VALID_PERILS.includes(peril) ||
        !/^(0|[1-9]\d{0,9})(\.\d{1,2})?$/.test(String(claim_amount)) ||
        Number(claim_amount) <= 0
    ) {
        return res.status(400).json({
            success: false,
            message: "Provide valid corrected claim details."
        });
    }

    const initialCheck = validateInitialStatus(CLAIM_STATUS.SUBMITTED);
    if (!initialCheck.valid) {
        return res.status(400).json({ success: false, message: initialCheck.message });
    }

    try {
        const result = await osEngine.executeClaimOperation({
            name: "CUSTOMER_CLAIM_RESUBMIT",
            actor: `POLICYHOLDER:${req.user.policyholder_id}`,
            claimId,
            lockResources: [`CLAIM:${claimId}`],
            resourceName: "CLAIM_DB",
            deviceName: "MYSQL_PRIMARY",
            memorySize: 48,
            lockAudit: true,
            metadata: { claimId },
            task: async () => {
                let connection;
                const initialCheck = validateInitialStatus(CLAIM_STATUS.SUBMITTED);
    if (!initialCheck.valid) {
        return res.status(400).json({ success: false, message: initialCheck.message });
    }

    try {
                    connection = await db.promise().getConnection();
                    await connection.beginTransaction();

                    const [rows] = await connection.query(
                        `SELECT c.claim_id, c.status, c.workflow_status, p.start_date, p.end_date,
                                ${customerWorkflowSql} AS current_workflow
                         FROM claims c
                         INNER JOIN policies p ON p.policy_id = c.policy_id
                         WHERE c.claim_id = ? AND p.policyholder_id = ?
                         FOR UPDATE`,
                        [claimId, req.user.policyholder_id]
                    );

                    if (!rows.length) {
                        await connection.rollback();
                        return { statusCode: 404, body: { success: false, message: "Claim not found." } };
                    }

                    const startStr = String(rows[0].start_date).slice(0, 10);
                    const endStr = String(rows[0].end_date).slice(0, 10);
                    const todayStr = new Date().toISOString().slice(0, 10);
                    if (loss_date < startStr || loss_date > endStr || loss_date > todayStr) {
                        await connection.rollback();
                        return {
                            statusCode: 400,
                            body: {
                                success: false,
                                message: "Loss date must fall within the policy coverage period and cannot be in the future."
                            }
                        };
                    }

                    const current = normalizeStatusValue(rows[0].current_workflow);
                    const transition = validateTransition(current, CLAIM_STATUS.SUBMITTED);
                    if (!transition.valid) {
                        await connection.rollback();
                        return { statusCode: 409, body: { success: false, message: transition.message } };
                    }

                    await connection.execute(
                        `UPDATE claims
                         SET loss_date = ?, loss_state = ?, peril = ?, claim_amount = ?, workflow_status = ?, status = 'filed'
                         WHERE claim_id = ?`,
                        [
                            loss_date,
                            loss_state.trim().toUpperCase(),
                            peril,
                            String(claim_amount),
                            CLAIM_STATUS.SUBMITTED,
                            claimId
                        ]
                    );

                    await connection.commit();
                    return {
                        statusCode: 200,
                        body: {
                            success: true,
                            message: "Corrected claim resubmitted successfully.",
                            claim_id: claimId,
                            status: CLAIM_STATUS.SUBMITTED,
                            remarks_note: String(remarks || "").trim() || null
                        }
                    };
                } catch (err) {
                    if (connection) await connection.rollback().catch(() => {});
                    throw err;
                } finally {
                    if (connection) connection.release();
                }
            }
        });

        return res.status(result.statusCode).json(result.body);
    } catch (error) {
        console.error("Claim resubmit error:", error.message);
        const mapped = osEngine.getHttpError(error, "Unable to resubmit claim.");
        return res.status(mapped.statusCode).json({ success: false, message: mapped.message });
    }
});

// --------------------------------------------------
// 10. PROVIDE ADDITIONAL INFO (ADDITIONAL_INFORMATION_REQUESTED -> REPAIR_DOCUMENTS_PENDING)
// POST /api/customer/claims/:claimId/provide-info
// --------------------------------------------------
router.post("/claims/:claimId/provide-info", customerAuth, async (req, res) => {
    const claimId = Number(req.params.claimId);
    const remarks = String(req.body.remarks || "").trim().slice(0, 500);

    if (!Number.isSafeInteger(claimId) || claimId <= 0 || !remarks) {
        return res.status(400).json({
            success: false,
            message: "Provide valid claim ID and additional information remarks."
        });
    }

    const initialCheck = validateInitialStatus(CLAIM_STATUS.SUBMITTED);
    if (!initialCheck.valid) {
        return res.status(400).json({ success: false, message: initialCheck.message });
    }

    try {
        const result = await osEngine.executeClaimOperation({
            name: "CUSTOMER_PROVIDE_INFO",
            actor: `POLICYHOLDER:${req.user.policyholder_id}`,
            claimId,
            lockResources: [`CLAIM:${claimId}`],
            resourceName: "CLAIM_DB",
            deviceName: "MYSQL_PRIMARY",
            memorySize: 40,
            lockAudit: true,
            metadata: { claimId },
            task: async () => {
                let connection;
                const initialCheck = validateInitialStatus(CLAIM_STATUS.SUBMITTED);
    if (!initialCheck.valid) {
        return res.status(400).json({ success: false, message: initialCheck.message });
    }

    try {
                    connection = await db.promise().getConnection();
                    await connection.beginTransaction();

                    const [rows] = await connection.query(
                        `SELECT c.claim_id, ${customerWorkflowSql} AS current_workflow
                         FROM claims c
                         INNER JOIN policies p ON p.policy_id = c.policy_id
                         WHERE c.claim_id = ? AND p.policyholder_id = ?
                         FOR UPDATE`,
                        [claimId, req.user.policyholder_id]
                    );

                    if (!rows.length) {
                        await connection.rollback();
                        return { statusCode: 404, body: { success: false, message: "Claim not found." } };
                    }

                    const current = normalizeStatusValue(rows[0].current_workflow);
                    const transition = validateTransition(current, CLAIM_STATUS.REPAIR_DOCUMENTS_PENDING);
                    if (!transition.valid) {
                        await connection.rollback();
                        return { statusCode: 409, body: { success: false, message: transition.message } };
                    }

                    await connection.execute(
                        "UPDATE claims SET workflow_status = ?, status = 'under_review' WHERE claim_id = ?",
                        [CLAIM_STATUS.REPAIR_DOCUMENTS_PENDING, claimId]
                    );

                    await connection.commit();
                    return {
                        statusCode: 200,
                        body: {
                            success: true,
                            message: "Additional information acknowledged and claim returned to document review.",
                            claim_id: claimId,
                            status: CLAIM_STATUS.REPAIR_DOCUMENTS_PENDING,
                            remarks_note: remarks
                        }
                    };
                } catch (err) {
                    if (connection) await connection.rollback().catch(() => {});
                    throw err;
                } finally {
                    if (connection) connection.release();
                }
            }
        });

        return res.status(result.statusCode).json(result.body);
    } catch (error) {
        console.error("Provide info error:", error.message);
        const mapped = osEngine.getHttpError(error, "Unable to submit additional information.");
        return res.status(mapped.statusCode).json({ success: false, message: mapped.message });
    }
});

// --------------------------------------------------
// 11. CUSTOMER PAYMENT HISTORY
// GET /api/customer/payments
// --------------------------------------------------
router.get("/payments", customerAuth, async (req, res) => {
    const initialCheck = validateInitialStatus(CLAIM_STATUS.SUBMITTED);
    if (!initialCheck.valid) {
        return res.status(400).json({ success: false, message: initialCheck.message });
    }

    try {
        const [rows] = await db.promise().query(
            `SELECT
                cp.payment_id,
                cp.claim_id,
                c.claim_number,
                p.policy_number,
                cp.paid_on,
                cp.amount,
                cp.payee,
                cp.method
             FROM claim_payments cp
             INNER JOIN claims c ON c.claim_id = cp.claim_id
             INNER JOIN policies p ON p.policy_id = c.policy_id
             WHERE p.policyholder_id = ?
             ORDER BY cp.paid_on DESC, cp.payment_id DESC`,
            [req.user.policyholder_id]
        );

        return res.json({
            success: true,
            total: rows.length,
            payments: rows
        });
    } catch (error) {
        console.error("Payment history error:", error.message);

        return res.status(500).json({
            success: false,
            message: "Unable to retrieve payment history."
        });
    }
});

module.exports = router;
