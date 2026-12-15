const express = require("express");
const db = require("../db");
const {
    authenticateToken,
    authorizeRoles
} = require("../middleware/authMiddleware");
const {
    CLAIM_STATUS,
    validateTransition,
    sortAndSearchClaimId,
    sortRecordsWithE1
} = require("../services/daaWorkflowService");
const osEngine = require("../services/osEngineService");

const router = express.Router();

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;

const workflowStatusSql = `COALESCE(
    NULLIF(c.workflow_status, ''),
    (SELECT CASE ah.new_value WHEN 'INVESTIGATION' THEN 'ASSESSMENT_PENDING' WHEN 'PAID' THEN 'CLOSED' ELSE ah.new_value END FROM audit_history ah
     WHERE ah.claim_id = c.claim_id AND ah.action = 'STATUS_TRANSITION'
       AND ah.new_value IS NOT NULL ORDER BY ah.audit_id DESC LIMIT 1),
    CASE c.status WHEN 'filed' THEN 'SUBMITTED' WHEN 'under_review' THEN 'UNDER_REVIEW'
         WHEN 'investigation' THEN 'ASSESSMENT_PENDING' WHEN 'denied' THEN 'REJECTED'
         WHEN 'paid' THEN 'CLOSED' WHEN 'approved' THEN 'APPROVED' ELSE 'UNKNOWN' END
)`;

// GET /api/staff/surveyor/overview
router.get(
    "/surveyor/overview",
    authenticateToken,
    authorizeRoles("SURVEYOR"),
    async (req, res) => {
        try {
            const surveyorId = req.user.staff_id;
            const [[pendingRow]] = await db.promise().query(
                `SELECT COUNT(*) AS total
                 FROM claims c
                 WHERE ${workflowStatusSql} = 'ASSESSMENT_PENDING'
                   AND NOT EXISTS (SELECT 1 FROM assessments a WHERE a.claim_id = c.claim_id)`
            );
            const [[completedRow]] = await db.promise().query(
                `SELECT COUNT(*) AS total, COALESCE(SUM(estimated_repair_cost), 0) AS total_repair_estimate
                 FROM assessments
                 WHERE surveyor_id = ?`,
                [surveyorId]
            );
            const [[allAssignedRow]] = await db.promise().query(
                `SELECT COUNT(*) AS total
                 FROM claims c
                 WHERE ${workflowStatusSql} IN ('ASSESSMENT_PENDING', 'ASSESSED')`
            );

            return res.json({
                success: true,
                statistics: {
                    investigationClaims: Number(allAssignedRow.total || 0),
                    pendingAssessments: Number(pendingRow.total || 0),
                    completedAssessments: Number(completedRow.total || 0),
                    totalRepairEstimate: Number(completedRow.total_repair_estimate || 0)
                }
            });
        } catch (error) {
            console.error("Surveyor overview error:", error.message);
            return res.status(500).json({
                success: false,
                message: "Unable to load surveyor overview."
            });
        }
    }
);

// GET /api/staff/surveyor/claims
router.get(
    "/surveyor/claims",
    authenticateToken,
    authorizeRoles("SURVEYOR"),
    async (req, res) => {
        try {
            const page = Math.max(1, parseInt(req.query.page, 10) || 1);
            const limit = Math.min(MAX_LIMIT, Math.max(1, parseInt(req.query.limit, 10) || DEFAULT_LIMIT));
            const search = String(req.query.search || "").trim();
            const offset = (page - 1) * limit;

            const conditions = [
                `${workflowStatusSql} = 'ASSESSMENT_PENDING'`,
                `NOT EXISTS (
                    SELECT 1
                    FROM assessments a
                    WHERE a.claim_id = c.claim_id
                )`
            ];

            const params = [];

            if (search) {
                conditions.push(`(
                    c.claim_number LIKE ?
                    OR CAST(c.claim_id AS CHAR) LIKE ?
                    OR ph.full_name LIKE ?
                    OR p.policy_number LIKE ?
                    OR v.make LIKE ?
                    OR v.model LIKE ?
                    OR v.vin LIKE ?
                )`);
                const term = `%${search}%`;
                params.push(term, term, term, term, term, term, term);
            }

            const whereClause = `WHERE ${conditions.join(" AND ")}`;

            const joins = `
                FROM claims c
                INNER JOIN policies p ON c.policy_id = p.policy_id
                INNER JOIN policyholders ph ON p.policyholder_id = ph.policyholder_id
                INNER JOIN vehicles v ON p.vehicle_id = v.vehicle_id
            `;

            const [[countResult]] = await db.promise().query(
                `SELECT COUNT(*) AS total ${joins} ${whereClause}`,
                params
            );

            const [claims] = await db.promise().query(
                `SELECT
                    c.claim_id,
                    c.claim_number,
                    c.policy_id,
                    p.policy_number,
                    p.policyholder_id,
                    ph.full_name AS customer_name,
                    ph.city AS customer_city,
                    ph.state AS customer_state,
                    c.loss_date,
                    c.reported_on,
                    c.loss_state,
                    c.peril,
                    c.claim_amount,
                    p.coverage,
                    p.deductible,
                    v.vehicle_id,
                    v.vin,
                    v.make,
                    v.model,
                    v.model_year,
                    v.body_type,
                    v.market_value,
                    ${workflowStatusSql} AS workflow_status
                ${joins}
                ${whereClause}
                ORDER BY c.reported_on ASC, c.claim_id ASC
                LIMIT ? OFFSET ?`,
                [...params, limit, offset]
            );

            const sortBy = String(req.query.sortBy || "").trim();
            const sortDir = String(req.query.sortDir || "asc").trim().toLowerCase();
            const allowedSorts = {
                claim_id: (r) => Number(r.claim_id),
                claim_amount: (r) => Number(r.claim_amount || 0),
                loss_date: (r) => String(r.loss_date || "")
            };
            const orderedClaims = allowedSorts[sortBy]
                ? sortRecordsWithE1(claims, allowedSorts[sortBy], sortDir)
                : claims;

            return res.status(200).json({
                success: true,
                count: Number(countResult.total),
                page,
                limit,
                totalPages: Math.ceil(countResult.total / limit),
                sortedBy: allowedSorts[sortBy] ? `E1_MERGE_SORT:${sortBy}:${sortDir}` : "DB_DEFAULT",
                claims: orderedClaims
            });
        } catch (error) {
            console.error("Surveyor claims retrieval error:", error);
            return res.status(500).json({
                success: false,
                message: "Unable to retrieve investigation claims."
            });
        }
    }
);

// GET /api/staff/surveyor/claims/daa-lookup?claimId=123
router.get(
    "/surveyor/claims/daa-lookup",
    authenticateToken,
    authorizeRoles("SURVEYOR"),
    async (req, res) => {
        try {
            const targetId = req.query.claimId ? Number(req.query.claimId) : null;
            if (!targetId || !Number.isSafeInteger(targetId) || targetId <= 0) {
                return res.status(400).json({ success: false, message: "Enter a valid numeric Claim ID." });
            }

            const [rows] = await db.promise().query(
                `SELECT c.claim_id
                 FROM claims c
                 WHERE ${workflowStatusSql} IN ('ASSESSMENT_PENDING', 'ASSESSED')`
            );
            const ids = rows.map((r) => Number(r.claim_id));
            const daa = sortAndSearchClaimId(ids, targetId);

            let claim = null;
            if (daa.found) {
                const [foundRows] = await db.promise().query(
                    `SELECT c.claim_id, c.claim_number, c.peril, c.claim_amount, c.loss_date,
                            ${workflowStatusSql} AS workflow_status,
                            p.policy_number, ph.full_name AS customer_name,
                            v.make, v.model, v.model_year
                     FROM claims c
                     INNER JOIN policies p ON p.policy_id = c.policy_id
                     INNER JOIN policyholders ph ON ph.policyholder_id = p.policyholder_id
                     INNER JOIN vehicles v ON v.vehicle_id = p.vehicle_id
                     WHERE c.claim_id = ?`,
                    [targetId]
                );
                claim = foundRows[0] || null;
            }

            return res.json({ success: true, daa, claim });
        } catch (error) {
            console.error("Surveyor DAA lookup error:", error.message);
            return res.status(500).json({ success: false, message: "Unable to run E1 Surveyor claim lookup." });
        }
    }
);

// GET /api/staff/surveyor/claims/:claimId
router.get(
    "/surveyor/claims/:claimId",
    authenticateToken,
    authorizeRoles("SURVEYOR"),
    async (req, res) => {
        try {
            const claimId = Number(req.params.claimId);
            if (!Number.isSafeInteger(claimId) || claimId <= 0) {
                return res.status(400).json({ success: false, message: "Invalid claim ID." });
            }

            const [rows] = await db.promise().query(
                `SELECT
                    c.claim_id, c.claim_number, c.policy_id, c.loss_date, c.reported_on,
                    c.loss_state, c.peril, c.claim_amount, c.reserve_amount,
                    ${workflowStatusSql} AS workflow_status,
                    p.policy_number, p.coverage, p.deductible, p.annual_premium, p.start_date, p.end_date, p.status AS policy_status,
                    ph.policyholder_id, ph.full_name AS customer_name, ph.city, ph.state, ph.zip_code,
                    v.vehicle_id, v.vin, v.make, v.model, v.model_year, v.body_type, v.market_value
                 FROM claims c
                 INNER JOIN policies p ON p.policy_id = c.policy_id
                 INNER JOIN policyholders ph ON ph.policyholder_id = p.policyholder_id
                 INNER JOIN vehicles v ON v.vehicle_id = p.vehicle_id
                 WHERE c.claim_id = ?`,
                [claimId]
            );

            if (!rows.length) {
                return res.status(404).json({ success: false, message: "Claim not found." });
            }

            const [assessments] = await db.promise().query(
                `SELECT a.*, sa.full_name AS surveyor_name
                 FROM assessments a
                 LEFT JOIN staff_accounts sa ON sa.staff_id = a.surveyor_id
                 WHERE a.claim_id = ?
                 ORDER BY a.assessment_id DESC`,
                [claimId]
            );

            return res.json({
                success: true,
                claim: rows[0],
                assessment: assessments[0] || null
            });
        } catch (error) {
            console.error("Surveyor claim detail error:", error.message);
            return res.status(500).json({
                success: false,
                message: "Unable to retrieve claim details."
            });
        }
    }
);

// GET /api/staff/surveyor/assessments
router.get(
    "/surveyor/assessments",
    authenticateToken,
    authorizeRoles("SURVEYOR"),
    async (req, res) => {
        try {
            const page = Math.max(1, parseInt(req.query.page, 10) || 1);
            const limit = Math.min(MAX_LIMIT, Math.max(1, parseInt(req.query.limit, 10) || DEFAULT_LIMIT));
            const offset = (page - 1) * limit;
            const search = String(req.query.search || "").trim();
            const surveyorId = req.user.staff_id;

            const conditions = ["a.surveyor_id = ?"];
            const params = [surveyorId];
            if (search) {
                const term = `%${search}%`;
                conditions.push(`(
                    c.claim_number LIKE ?
                    OR CAST(a.assessment_id AS CHAR) LIKE ?
                    OR COALESCE(a.report_reference, '') LIKE ?
                    OR a.damage_description LIKE ?
                    OR ph.full_name LIKE ?
                )`);
                params.push(term, term, term, term, term);
            }

            const whereClause = `WHERE ${conditions.join(" AND ")}`;
            const joins = `
                FROM assessments a
                INNER JOIN claims c ON a.claim_id = c.claim_id
                INNER JOIN policies p ON p.policy_id = c.policy_id
                INNER JOIN policyholders ph ON ph.policyholder_id = p.policyholder_id
                INNER JOIN vehicles v ON v.vehicle_id = p.vehicle_id
            `;

            const [[countResult]] = await db.promise().query(
                `SELECT COUNT(*) AS total ${joins} ${whereClause}`,
                params
            );

            const [assessments] = await db.promise().query(
                `SELECT
                    a.assessment_id,
                    a.claim_id,
                    c.claim_number,
                    c.peril,
                    c.claim_amount,
                    c.loss_date,
                    ph.full_name AS customer_name,
                    p.policy_number,
                    v.make,
                    v.model,
                    v.model_year,
                    v.vin,
                    v.market_value,
                    a.assessment_date,
                    a.report_reference,
                    a.estimated_repair_cost,
                    a.damage_description,
                    a.assessment_status,
                    a.created_at
                ${joins}
                ${whereClause}
                ORDER BY a.created_at DESC, a.assessment_id DESC
                LIMIT ? OFFSET ?`,
                [...params, limit, offset]
            );

            return res.status(200).json({
                success: true,
                count: Number(countResult.total),
                page,
                limit,
                totalPages: Math.ceil(countResult.total / limit),
                assessments
            });
        } catch (error) {
            console.error("Surveyor assessment history error:", error);
            return res.status(500).json({
                success: false,
                message: "Unable to retrieve assessment history."
            });
        }
    }
);

// POST /api/staff/surveyor/claims/:claimId/assessment
router.post(
    "/surveyor/claims/:claimId/assessment",
    authenticateToken,
    authorizeRoles("SURVEYOR"),
    async (req, res) => {
        const claimId = Number(req.params.claimId);
        const surveyorId = req.user.staff_id;

        const {
            assessment_date,
            report_reference,
            estimated_repair_cost,
            damage_description
        } = req.body;

        if (!Number.isSafeInteger(claimId) || claimId <= 0) {
            return res.status(400).json({ success: false, message: "Invalid claim ID." });
        }

        const repairCost = Number(estimated_repair_cost);
        if (
            estimated_repair_cost === undefined ||
            estimated_repair_cost === null ||
            String(estimated_repair_cost).trim() === "" ||
            !Number.isFinite(repairCost) ||
            repairCost < 0 ||
            repairCost > 9999999999.99
        ) {
            return res.status(400).json({
                success: false,
                message: "Enter a valid non-negative estimated repair cost."
            });
        }

        if (typeof damage_description !== "string" || !damage_description.trim()) {
            return res.status(400).json({
                success: false,
                message: "Damage description is required."
            });
        }

        const assessmentDate = assessment_date || new Date().toISOString().slice(0, 10);
        if (
            typeof assessmentDate !== "string" ||
            !/^\d{4}-\d{2}-\d{2}$/.test(assessmentDate) ||
            Number.isNaN(Date.parse(`${assessmentDate}T00:00:00Z`)) ||
            new Date(`${assessmentDate}T00:00:00Z`).toISOString().slice(0, 10) !== assessmentDate
        ) {
            return res.status(400).json({
                success: false,
                message: "Assessment date must be a valid YYYY-MM-DD date."
            });
        }

        const reportReference = report_reference == null ? null : String(report_reference).trim();
        if (reportReference && reportReference.length > 100) {
            return res.status(400).json({
                success: false,
                message: "Report reference cannot exceed 100 characters."
            });
        }

        try {
            const result = await osEngine.executeClaimOperation({
                name: "SURVEYOR_ASSESSMENT_SUBMIT",
                actor: `SURVEYOR:${req.user.username}`,
                claimId,
                lockResources: [`CLAIM:${claimId}`],
                resourceName: "ASSESSMENT_DB",
                deviceName: "MYSQL_PRIMARY",
                memorySize: 64,
                lockAudit: true,
                metadata: { claimId, repairCost },
                task: async () => {
                    let connection;
                    try {
                        connection = await db.promise().getConnection();
                        await connection.beginTransaction();

                        const [surveyorRows] = await connection.execute(
                            `SELECT staff_id FROM staff_accounts
                             WHERE staff_id = ? AND staff_role = 'SURVEYOR' AND account_status = 'active'
                             LIMIT 1`,
                            [surveyorId]
                        );
                        if (!surveyorRows.length) {
                            await connection.rollback();
                            return { statusCode: 403, body: { success: false, message: "Active Surveyor identity could not be verified." } };
                        }

                        const [claimRows] = await connection.query(
                            `SELECT c.claim_id, ${workflowStatusSql} AS workflow_status
                             FROM claims c
                             WHERE c.claim_id = ?
                             FOR UPDATE`,
                            [claimId]
                        );

                        if (claimRows.length === 0) {
                            await connection.rollback();
                            return { statusCode: 404, body: { success: false, message: "Claim not found." } };
                        }

                        if (claimRows[0].workflow_status !== "ASSESSMENT_PENDING") {
                            await connection.rollback();
                            return {
                                statusCode: 409,
                                body: { success: false, message: "Only claims awaiting assessment can be assessed." }
                            };
                        }

                        const [existing] = await connection.query(
                            `SELECT assessment_id FROM assessments WHERE claim_id = ? LIMIT 1`,
                            [claimId]
                        );

                        if (existing.length > 0) {
                            await connection.rollback();
                            return {
                                statusCode: 409,
                                body: { success: false, message: "An assessment already exists for this claim." }
                            };
                        }

                        const [insertResult] = await connection.query(
                            `INSERT INTO assessments (
                                claim_id, surveyor_id, assessment_date, report_reference,
                                estimated_repair_cost, damage_description, assessment_status
                            ) VALUES (?, ?, ?, ?, ?, ?, 'COMPLETED')`,
                            [
                                claimId,
                                surveyorId,
                                assessmentDate,
                                reportReference || null,
                                repairCost,
                                damage_description.trim()
                            ]
                        );

                        const transition = validateTransition(
                            CLAIM_STATUS.ASSESSMENT_PENDING,
                            CLAIM_STATUS.ASSESSED
                        );
                        if (!transition.valid) throw new Error(transition.message);

                        await connection.execute(
                            "UPDATE claims SET workflow_status = ? WHERE claim_id = ?",
                            [CLAIM_STATUS.ASSESSED, claimId]
                        );
                        await connection.execute(
                            `INSERT INTO audit_history (claim_id, staff_id, assessment_id, action, old_value, new_value, remarks)
                             VALUES (?, ?, ?, 'STATUS_TRANSITION', ?, ?, ?)`,
                            [
                                claimId,
                                surveyorId,
                                insertResult.insertId,
                                CLAIM_STATUS.ASSESSMENT_PENDING,
                                CLAIM_STATUS.ASSESSED,
                                "Surveyor assessment completed."
                            ]
                        );

                        await connection.commit();

                        return {
                            statusCode: 201,
                            body: {
                                success: true,
                                message: "Assessment submitted successfully.",
                                assessment: {
                                    assessment_id: insertResult.insertId,
                                    claim_id: claimId,
                                    surveyor_id: surveyorId,
                                    assessment_date: assessmentDate,
                                    report_reference: reportReference || null,
                                    estimated_repair_cost: repairCost,
                                    damage_description: damage_description.trim(),
                                    assessment_status: "COMPLETED"
                                }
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
            console.error("Surveyor assessment submission error:", error);
            const mapped = osEngine.getHttpError(error, "Unable to submit assessment.");
            return res.status(mapped.statusCode).json({
                success: false,
                message: mapped.message
            });
        }
    }
);

module.exports = router;
