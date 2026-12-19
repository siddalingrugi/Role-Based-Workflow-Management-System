const express = require("express");
const db = require("../db");
const {
    authenticateToken,
    authorizeRoles
} = require("../middleware/authMiddleware");
const {
    CLAIM_STATUS,
    validateTransition,
    normalizeStatusValue,
    getAllowedNextStatuses,
    getReachableStages,
    getWorkflowGraphSummary,
    sortAndSearchClaimId,
    sortRecordsWithE1
} = require("../services/daaWorkflowService");
const osEngine = require("../services/osEngineService");

const router = express.Router();

const workflowStatusSql = `COALESCE(
    NULLIF(c.workflow_status, ''),
    (SELECT CASE ah.new_value WHEN 'INVESTIGATION' THEN 'ASSESSMENT_PENDING' WHEN 'PAID' THEN 'CLOSED' ELSE ah.new_value END FROM audit_history ah
     WHERE ah.claim_id = c.claim_id AND ah.action = 'STATUS_TRANSITION'
       AND ah.new_value IS NOT NULL ORDER BY ah.audit_id DESC LIMIT 1),
    CASE c.status WHEN 'filed' THEN 'SUBMITTED' WHEN 'under_review' THEN 'UNDER_REVIEW'
         WHEN 'investigation' THEN 'ASSESSMENT_PENDING' WHEN 'denied' THEN 'REJECTED'
         WHEN 'paid' THEN 'CLOSED' WHEN 'approved' THEN 'APPROVED' ELSE 'UNKNOWN' END
)`;

function resolveCurrentWorkflow(claimRow, latestHistoryValue) {
    if (claimRow && claimRow.workflow_status) return normalizeStatusValue(claimRow.workflow_status);
    if (latestHistoryValue) return normalizeStatusValue(latestHistoryValue);
    return normalizeStatusValue(claimRow?.status) || "UNKNOWN";
}

// GET /api/staff/claims
router.get(
    "/claims",
    authenticateToken,
    authorizeRoles("CLAIMS_OFFICER"),
    async (req, res) => {
        try {
            const {
                page,
                limit,
                search = "",
                status = ""
            } = req.query;

            const paginationRequested = page !== undefined || limit !== undefined;
            const conditions = [];
            const params = [];

            if (search.trim()) {
                conditions.push(`(
                    CAST(c.claim_id AS CHAR) LIKE ?
                    OR c.claim_number LIKE ?
                    OR ph.full_name LIKE ?
                    OR p.policy_number LIKE ?
                    OR c.peril LIKE ?
                )`);
                const term = `%${search.trim()}%`;
                params.push(term, term, term, term, term);
            }

            const statuses = req.query.statuses
                ? req.query.statuses
                    .split(",")
                    .map((value) => value.trim())
                    .filter(Boolean)
                : status.trim() ? [status.trim()] : [];

            if (statuses.length > 0) {
                const allowedStatuses = Object.values(CLAIM_STATUS);
                if (statuses.some((value) => !allowedStatuses.includes(value))) {
                    return res.status(400).json({
                        success: false,
                        message: "Invalid claim status filter."
                    });
                }
                conditions.push(`${workflowStatusSql} IN (${statuses.map(() => "?").join(",")})`);
                params.push(...statuses);
            }

            const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

            const baseSql = `
                FROM claims c
                INNER JOIN policies p ON c.policy_id = p.policy_id
                INNER JOIN policyholders ph ON p.policyholder_id = ph.policyholder_id
                ${whereClause}
            `;

            const selectFromSql = `
                FROM claims c
                INNER JOIN policies p ON c.policy_id = p.policy_id
                INNER JOIN policyholders ph ON p.policyholder_id = ph.policyholder_id
                LEFT JOIN assessments a ON a.assessment_id = (
                    SELECT MAX(a2.assessment_id) FROM assessments a2 WHERE a2.claim_id = c.claim_id
                )
                LEFT JOIN staff_accounts sa ON sa.staff_id = a.surveyor_id
                ${whereClause}
            `;

            const selectSql = `
                SELECT
                    c.claim_id,
                    c.claim_number,
                    c.policy_id,
                    p.policy_number,
                    p.policyholder_id,
                    ph.full_name AS customer_name,
                    c.claim_amount AS claimed_amount,
                    c.reserve_amount,
                    c.paid_total,
                    c.reported_on AS submission_date,
                    c.loss_date,
                    c.loss_state,
                    c.peril,
                    c.status AS dataset_status,
                    a.assessment_id,
                    a.surveyor_id,
                    sa.full_name AS surveyor_name,
                    a.assessment_date,
                    a.report_reference,
                    a.estimated_repair_cost,
                    a.damage_description,
                    a.assessment_status,
                    ${workflowStatusSql} AS status
                ${selectFromSql}
                ORDER BY c.reported_on DESC, c.claim_id DESC
            `;

            if (!paginationRequested && !search && !status && !req.query.statuses) {
                const [claims] = await db.promise().query(selectSql);
                return res.status(200).json({
                    success: true,
                    count: claims.length,
                    claims
                });
            }

            const pageNumber = Math.max(1, parseInt(page, 10) || 1);
            const pageSize = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));
            const offset = (pageNumber - 1) * pageSize;

            const [[countResult]] = await db.promise().query(
                `SELECT COUNT(*) AS total ${baseSql}`,
                params
            );

            const [[summaryResult]] = await db.promise().query(
                `SELECT
                    COUNT(*) AS total,
                    SUM(x.status IN (
                        'SUBMITTED', 'UNDER_REVIEW', 'ASSESSMENT_PENDING',
                        'ASSESSED', 'REPAIR_DOCUMENTS_PENDING',
                        'ADDITIONAL_INFORMATION_REQUESTED', 'CLAIMS_OFFICER_REVIEW'
                    )) AS pending,
                    SUM(x.status IN ('ASSESSMENT_PENDING', 'ASSESSED')) AS investigation,
                    SUM(x.status IN ('CORRECTION_REQUESTED', 'ADDITIONAL_INFORMATION_REQUESTED')) AS correction,
                    SUM(x.status = 'APPROVED') AS approved,
                    SUM(x.status = 'REJECTED') AS rejected,
                    SUM(x.status = 'CLOSED') AS closed
                FROM (
                    SELECT ${workflowStatusSql} AS status
                    ${baseSql}
                ) x`,
                params
            );

            const [claims] = await db.promise().query(
                `${selectSql} LIMIT ? OFFSET ?`,
                [...params, pageSize, offset]
            );

            const sortBy = String(req.query.sortBy || "").trim();
            const sortDir = String(req.query.sortDir || "desc").trim().toLowerCase();
            const allowedSorts = {
                claim_id: (r) => Number(r.claim_id),
                claimed_amount: (r) => Number(r.claimed_amount || 0),
                loss_date: (r) => String(r.loss_date || ""),
                submission_date: (r) => String(r.submission_date || "")
            };
            const orderedClaims = allowedSorts[sortBy]
                ? sortRecordsWithE1(claims, allowedSorts[sortBy], sortDir)
                : claims;

            return res.status(200).json({
                success: true,
                count: Number(countResult.total),
                page: pageNumber,
                limit: pageSize,
                totalPages: Math.ceil(countResult.total / pageSize),
                sortedBy: allowedSorts[sortBy] ? `E1_MERGE_SORT:${sortBy}:${sortDir}` : "DB_DEFAULT",
                summary: {
                    total: Number(summaryResult.total || 0),
                    pending: Number(summaryResult.pending || 0),
                    investigation: Number(summaryResult.investigation || 0),
                    correction: Number(summaryResult.correction || 0),
                    approved: Number(summaryResult.approved || 0),
                    rejected: Number(summaryResult.rejected || 0),
                    closed: Number(summaryResult.closed || 0)
                },
                claims: orderedClaims
            });
        } catch (error) {
            console.error("Claims retrieval error:", error);
            return res.status(500).json({
                success: false,
                message: "Unable to retrieve claims."
            });
        }
    }
);

// GET /api/staff/claims/daa-lookup?claimId=123
// E1 DAA: Merge Sort + Binary Search + Workflow Graph & Complexity Metadata
router.get(
    "/claims/daa-lookup",
    authenticateToken,
    authorizeRoles("CLAIMS_OFFICER", "ADMIN"),
    async (req, res) => {
        try {
            const targetId = req.query.claimId ? Number(req.query.claimId) : null;
            const [rows] = await db.promise().query("SELECT claim_id FROM claims");
            const ids = rows.map((r) => Number(r.claim_id));
            const daaResult = sortAndSearchClaimId(ids, targetId);

            let matchedClaim = null;
            if (daaResult.found && targetId) {
                const [foundRows] = await db.promise().query(
                    `SELECT c.claim_id, c.claim_number, c.claim_amount, c.peril,
                            p.policy_number, ph.full_name AS customer_name,
                            ${workflowStatusSql} AS status
                     FROM claims c
                     INNER JOIN policies p ON p.policy_id = c.policy_id
                     INNER JOIN policyholders ph ON ph.policyholder_id = p.policyholder_id
                     WHERE c.claim_id = ?`,
                    [targetId]
                );
                matchedClaim = foundRows[0] || null;
            }

            return res.json({
                success: true,
                daa: daaResult,
                workflowGraph: getWorkflowGraphSummary(),
                claim: matchedClaim
            });
        } catch (error) {
            console.error("DAA lookup error:", error.message);
            return res.status(500).json({
                success: false,
                message: "Unable to run E1 DAA claim lookup."
            });
        }
    }
);

// GET /api/staff/audit-history
router.get(
    "/audit-history",
    authenticateToken,
    authorizeRoles("CLAIMS_OFFICER"),
    async (req, res) => {
        try {
            const page = Math.max(1, parseInt(req.query.page, 10) || 1);
            const limit = Math.min(100, Math.max(10, parseInt(req.query.limit, 10) || 25));
            const offset = (page - 1) * limit;
            const search = String(req.query.search || "").trim();

            const conditions = [];
            const params = [];
            if (search) {
                const term = `%${search}%`;
                conditions.push(`(
                    CAST(ah.claim_id AS CHAR) LIKE ?
                    OR c.claim_number LIKE ?
                    OR ah.action LIKE ?
                    OR COALESCE(ah.new_value, '') LIKE ?
                    OR COALESCE(ah.remarks, '') LIKE ?
                    OR COALESCE(sa.full_name, '') LIKE ?
                )`);
                params.push(term, term, term, term, term, term);
            }

            const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
            const joins = `
                FROM audit_history ah
                LEFT JOIN claims c ON c.claim_id = ah.claim_id
                LEFT JOIN staff_accounts sa ON sa.staff_id = ah.staff_id
            `;

            const [[countResult]] = await db.promise().query(
                `SELECT COUNT(*) AS total ${joins} ${whereClause}`,
                params
            );

            const [auditHistory] = await db.promise().query(
                `SELECT ah.audit_id, ah.claim_id, c.claim_number, ah.staff_id,
                        sa.full_name AS staff_name, sa.staff_role, ah.assessment_id,
                        ah.action, ah.old_value, ah.new_value, ah.remarks, ah.created_at
                 ${joins}
                 ${whereClause}
                 ORDER BY ah.audit_id DESC
                 LIMIT ? OFFSET ?`,
                [...params, limit, offset]
            );

            return res.json({
                success: true,
                auditHistory,
                total: Number(countResult.total),
                page,
                limit,
                totalPages: Math.ceil(Number(countResult.total) / limit)
            });
        } catch (error) {
            console.error("Claims officer audit history error:", error.message);
            return res.status(500).json({
                success: false,
                message: "Unable to load audit history."
            });
        }
    }
);

// GET /api/staff/claims/:claimId
router.get(
    "/claims/:claimId",
    authenticateToken,
    authorizeRoles("CLAIMS_OFFICER"),
    async (req, res) => {
        try {
            const claimId = Number(req.params.claimId);
            if (!Number.isSafeInteger(claimId) || claimId <= 0) {
                return res.status(400).json({ success: false, message: "Invalid claim ID." });
            }

            const [rows] = await db.promise().query(
                `SELECT
                    c.claim_id,
                    c.claim_number,
                    c.policy_id,
                    c.loss_date,
                    c.reported_on AS submission_date,
                    c.loss_state,
                    c.peril,
                    c.status AS dataset_status,
                    c.workflow_status,
                    c.claim_amount AS claimed_amount,
                    c.reserve_amount,
                    c.paid_total,
                    ${workflowStatusSql} AS status,
                    p.policy_number,
                    p.coverage,
                    p.deductible,
                    p.annual_premium,
                    p.start_date,
                    p.end_date,
                    p.status AS policy_status,
                    ph.policyholder_id,
                    ph.full_name AS customer_name,
                    ph.date_of_birth,
                    ph.state AS customer_state,
                    ph.city AS customer_city,
                    ph.zip_code AS customer_zip,
                    ph.credit_band,
                    v.vehicle_id,
                    v.vin,
                    v.make,
                    v.model,
                    v.model_year,
                    v.body_type,
                    v.market_value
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

            const claim = rows[0];
            const current = normalizeStatusValue(claim.status);

            const [assessments] = await db.promise().query(
                `SELECT a.assessment_id, a.surveyor_id, sa.full_name AS surveyor_name,
                        a.assessment_date, a.report_reference, a.estimated_repair_cost,
                        a.damage_description, a.assessment_status, a.created_at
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
                `SELECT ah.audit_id, ah.claim_id, ah.staff_id, sa.full_name AS staff_name,
                        sa.staff_role, ah.assessment_id, ah.action, ah.old_value,
                        ah.new_value, ah.remarks, ah.created_at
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
                    current,
                    allowedNext: getAllowedNextStatuses(current),
                    reachableStages: getReachableStages(current),
                    graph: getWorkflowGraphSummary()
                }
            });
        } catch (error) {
            console.error("Claim detail retrieval error:", error.message);
            return res.status(500).json({
                success: false,
                message: "Unable to retrieve claim details."
            });
        }
    }
);

// POST /api/staff/claims/:claimId/start-review
// E1: SUBMITTED -> UNDER_REVIEW
router.post(
    "/claims/:claimId/start-review",
    authenticateToken,
    authorizeRoles("CLAIMS_OFFICER"),
    async (req, res) => {
        const remarks = String(req.body.remarks || "Claims Officer began reviewing claim.").trim().slice(0, 500);
        await applyWorkflowTransition(req, res, CLAIM_STATUS.UNDER_REVIEW, remarks, "under_review");
    }
);

// POST /api/staff/claims/:claimId/start-investigation
// E1 workflow: SUBMITTED -> UNDER_REVIEW -> ASSESSMENT_PENDING, or UNDER_REVIEW -> ASSESSMENT_PENDING.
router.post(
    "/claims/:claimId/start-investigation",
    authenticateToken,
    authorizeRoles("CLAIMS_OFFICER"),
    async (req, res) => {
        const claimId = Number(req.params.claimId);
        const staffId = Number(req.user.staff_id);
        if (!Number.isSafeInteger(claimId) || claimId <= 0 || !Number.isSafeInteger(staffId) || staffId <= 0) {
            return res.status(400).json({ success: false, message: "Invalid claim or staff ID." });
        }

        try {
            const result = await osEngine.executeClaimOperation({
                name: "CLAIM_START_INVESTIGATION",
                actor: `CLAIMS_OFFICER:${req.user.username}`,
                claimId,
                lockResources: [`CLAIM:${claimId}`],
                resourceName: "CLAIM_DB",
                deviceName: "MYSQL_PRIMARY",
                memorySize: 56,
                lockAudit: true,
                metadata: { claimId, target: CLAIM_STATUS.ASSESSMENT_PENDING },
                task: async () => {
                    let connection;
                    try {
                        connection = await db.promise().getConnection();
                        await connection.beginTransaction();

                        const [claims] = await connection.execute(
                            "SELECT claim_id, status, workflow_status FROM claims WHERE claim_id = ? FOR UPDATE",
                            [claimId]
                        );
                        if (!claims.length) {
                            await connection.rollback();
                            return { statusCode: 404, body: { success: false, message: "Claim not found." } };
                        }

                        const [history] = await connection.execute(
                            `SELECT new_value FROM audit_history WHERE claim_id = ? AND action = 'STATUS_TRANSITION'
                             AND new_value IS NOT NULL ORDER BY audit_id DESC LIMIT 1`,
                            [claimId]
                        );

                        const current = resolveCurrentWorkflow(claims[0], history[0]?.new_value);

                        if (current === CLAIM_STATUS.UNDER_REVIEW) {
                            const step = validateTransition(current, CLAIM_STATUS.ASSESSMENT_PENDING);
                            if (!step.valid) {
                                await connection.rollback();
                                return { statusCode: 409, body: { success: false, message: step.message } };
                            }
                            await connection.execute(
                                "UPDATE claims SET workflow_status = ?, status = 'investigation' WHERE claim_id = ?",
                                [CLAIM_STATUS.ASSESSMENT_PENDING, claimId]
                            );
                            await connection.execute(
                                `INSERT INTO audit_history (claim_id, staff_id, action, old_value, new_value, remarks)
                                 VALUES (?, ?, 'STATUS_TRANSITION', ?, ?, ?)`,
                                [claimId, staffId, current, CLAIM_STATUS.ASSESSMENT_PENDING, "Claim forwarded to Surveyor for assessment."]
                            );
                        } else {
                            const first = validateTransition(current, CLAIM_STATUS.UNDER_REVIEW);
                            const second = validateTransition(CLAIM_STATUS.UNDER_REVIEW, CLAIM_STATUS.ASSESSMENT_PENDING);
                            if (!first.valid || !second.valid) {
                                await connection.rollback();
                                return {
                                    statusCode: 409,
                                    body: { success: false, message: first.valid ? second.message : first.message }
                                };
                            }
                            await connection.execute(
                                "UPDATE claims SET workflow_status = ?, status = 'investigation' WHERE claim_id = ?",
                                [CLAIM_STATUS.ASSESSMENT_PENDING, claimId]
                            );
                            await connection.execute(
                                `INSERT INTO audit_history (claim_id, staff_id, action, old_value, new_value, remarks)
                                 VALUES (?, ?, 'STATUS_TRANSITION', ?, ?, ?), (?, ?, 'STATUS_TRANSITION', ?, ?, ?)`,
                                [
                                    claimId, staffId, current, CLAIM_STATUS.UNDER_REVIEW, "Claims Officer started initial review.",
                                    claimId, staffId, CLAIM_STATUS.UNDER_REVIEW, CLAIM_STATUS.ASSESSMENT_PENDING, "Claim forwarded to Surveyor for assessment."
                                ]
                            );
                        }

                        await connection.commit();
                        return {
                            statusCode: 200,
                            body: {
                                success: true,
                                message: "Claim forwarded to Surveyor.",
                                claim_id: claimId,
                                status: CLAIM_STATUS.ASSESSMENT_PENDING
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
            console.error("Start investigation error:", error.message);
            const mapped = osEngine.getHttpError(error, "Unable to forward claim for assessment.");
            return res.status(mapped.statusCode).json({ success: false, message: mapped.message });
        }
    }
);

// POST /api/staff/claims/:claimId/request-correction
// E1: UNDER_REVIEW -> CORRECTION_REQUESTED (or SUBMITTED -> UNDER_REVIEW -> CORRECTION_REQUESTED)
router.post(
    "/claims/:claimId/request-correction",
    authenticateToken,
    authorizeRoles("CLAIMS_OFFICER"),
    async (req, res) => {
        const claimId = Number(req.params.claimId);
        const staffId = Number(req.user.staff_id);
        const remarks = String(req.body.remarks || "").trim().slice(0, 500);
        if (!Number.isSafeInteger(claimId) || claimId <= 0 || !remarks) {
            return res.status(400).json({ success: false, message: "Provide a valid claim ID and correction remarks." });
        }

        try {
            const result = await osEngine.executeClaimOperation({
                name: "CLAIM_REQUEST_CORRECTION",
                actor: `CLAIMS_OFFICER:${req.user.username}`,
                claimId,
                lockResources: [`CLAIM:${claimId}`],
                resourceName: "CLAIM_DB",
                deviceName: "MYSQL_PRIMARY",
                memorySize: 48,
                lockAudit: true,
                metadata: { claimId },
                task: async () => {
                    let connection;
                    try {
                        connection = await db.promise().getConnection();
                        await connection.beginTransaction();

                        const [claims] = await connection.execute(
                            "SELECT claim_id, status, workflow_status FROM claims WHERE claim_id = ? FOR UPDATE",
                            [claimId]
                        );
                        if (!claims.length) {
                            await connection.rollback();
                            return { statusCode: 404, body: { success: false, message: "Claim not found." } };
                        }

                        const [history] = await connection.execute(
                            `SELECT new_value FROM audit_history WHERE claim_id = ? AND action = 'STATUS_TRANSITION'
                             AND new_value IS NOT NULL ORDER BY audit_id DESC LIMIT 1`,
                            [claimId]
                        );

                        const current = resolveCurrentWorkflow(claims[0], history[0]?.new_value);

                        if (current === CLAIM_STATUS.SUBMITTED) {
                            const first = validateTransition(current, CLAIM_STATUS.UNDER_REVIEW);
                            const second = validateTransition(CLAIM_STATUS.UNDER_REVIEW, CLAIM_STATUS.CORRECTION_REQUESTED);
                            if (!first.valid || !second.valid) {
                                await connection.rollback();
                                return { statusCode: 409, body: { success: false, message: first.valid ? second.message : first.message } };
                            }
                            await connection.execute(
                                "UPDATE claims SET workflow_status = ? WHERE claim_id = ?",
                                [CLAIM_STATUS.CORRECTION_REQUESTED, claimId]
                            );
                            await connection.execute(
                                `INSERT INTO audit_history (claim_id, staff_id, action, old_value, new_value, remarks)
                                 VALUES (?, ?, 'STATUS_TRANSITION', ?, ?, ?), (?, ?, 'STATUS_TRANSITION', ?, ?, ?)`,
                                [
                                    claimId, staffId, current, CLAIM_STATUS.UNDER_REVIEW, "Claims Officer started review.",
                                    claimId, staffId, CLAIM_STATUS.UNDER_REVIEW, CLAIM_STATUS.CORRECTION_REQUESTED, remarks
                                ]
                            );
                        } else {
                            const step = validateTransition(current, CLAIM_STATUS.CORRECTION_REQUESTED);
                            if (!step.valid) {
                                await connection.rollback();
                                return { statusCode: 409, body: { success: false, message: step.message } };
                            }
                            await connection.execute(
                                "UPDATE claims SET workflow_status = ? WHERE claim_id = ?",
                                [CLAIM_STATUS.CORRECTION_REQUESTED, claimId]
                            );
                            await connection.execute(
                                `INSERT INTO audit_history (claim_id, staff_id, action, old_value, new_value, remarks)
                                 VALUES (?, ?, 'STATUS_TRANSITION', ?, ?, ?)`,
                                [claimId, staffId, current, CLAIM_STATUS.CORRECTION_REQUESTED, remarks]
                            );
                        }

                        await connection.commit();
                        return {
                            statusCode: 200,
                            body: {
                                success: true,
                                message: "Correction requested from policyholder.",
                                claim_id: claimId,
                                status: CLAIM_STATUS.CORRECTION_REQUESTED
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
            console.error("Request correction error:", error.message);
            const mapped = osEngine.getHttpError(error, "Unable to request correction.");
            return res.status(mapped.statusCode).json({ success: false, message: mapped.message });
        }
    }
);

// E1: UNDER_REVIEW -> REPAIR_DOCUMENTS_PENDING (when surveyor assessment is not required)
router.post("/claims/:claimId/skip-to-documents", authenticateToken, authorizeRoles("CLAIMS_OFFICER"), async (req, res) => {
    const remarks = String(req.body.remarks || "Proceeding directly to repair document review.").trim().slice(0, 500);
    await applyWorkflowTransition(req, res, CLAIM_STATUS.REPAIR_DOCUMENTS_PENDING, remarks);
});

// E1: ASSESSED -> REPAIR_DOCUMENTS_PENDING.
router.post("/claims/:claimId/advance-to-final-review", authenticateToken, authorizeRoles("CLAIMS_OFFICER"), async (req, res) => {
    const remarks = String(req.body.remarks || "Assessment reviewed; repair documentation is pending.").trim().slice(0, 500);
    await applyWorkflowTransition(req, res, CLAIM_STATUS.REPAIR_DOCUMENTS_PENDING, remarks);
});

// E1: REPAIR_DOCUMENTS_PENDING -> ADDITIONAL_INFORMATION_REQUESTED.
router.post("/claims/:claimId/request-additional-info", authenticateToken, authorizeRoles("CLAIMS_OFFICER"), async (req, res) => {
    const remarks = String(req.body.remarks || "").trim().slice(0, 500);
    if (!remarks) {
        return res.status(400).json({ success: false, message: "Remarks are required when requesting additional information." });
    }
    await applyWorkflowTransition(req, res, CLAIM_STATUS.ADDITIONAL_INFORMATION_REQUESTED, remarks);
});

// E1: REPAIR_DOCUMENTS_PENDING -> CLAIMS_OFFICER_REVIEW.
router.post("/claims/:claimId/confirm-documents", authenticateToken, authorizeRoles("CLAIMS_OFFICER"), async (req, res) => {
    const remarks = String(req.body.remarks || "Repair documentation review confirmed.").trim().slice(0, 500);
    await applyWorkflowTransition(req, res, CLAIM_STATUS.CLAIMS_OFFICER_REVIEW, remarks);
});

// E1: final decision from CLAIMS_OFFICER_REVIEW.
router.post("/claims/:claimId/decision", authenticateToken, authorizeRoles("CLAIMS_OFFICER"), async (req, res) => {
    const nextStatus = String(req.body.next_status || "").toUpperCase();
    if (![CLAIM_STATUS.APPROVED, CLAIM_STATUS.REJECTED].includes(nextStatus)) {
        return res.status(400).json({ success: false, message: "Decision must be APPROVED or REJECTED." });
    }
    const remarks = String(req.body.remarks || "Final claim decision recorded.").trim().slice(0, 500);
    if (nextStatus === CLAIM_STATUS.REJECTED && !String(req.body.remarks || "").trim()) {
        return res.status(400).json({ success: false, message: "Remarks are required when rejecting a claim." });
    }

    let reserveAmount = null;
    if (nextStatus === CLAIM_STATUS.APPROVED && req.body.reserve_amount !== undefined && req.body.reserve_amount !== null && String(req.body.reserve_amount).trim() !== "") {
        const parsed = Number(req.body.reserve_amount);
        if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 9999999999.99) {
            return res.status(400).json({ success: false, message: "Reserve amount must be a positive number." });
        }
        reserveAmount = parsed;
    }

    await applyWorkflowTransition(
        req,
        res,
        nextStatus,
        remarks,
        nextStatus === CLAIM_STATUS.APPROVED ? "under_review" : "denied",
        reserveAmount
    );
});

// E1: REJECTED -> CLOSED
router.post("/claims/:claimId/close", authenticateToken, authorizeRoles("CLAIMS_OFFICER"), async (req, res) => {
    const remarks = String(req.body.remarks || "Rejected claim closed by Claims Officer.").trim().slice(0, 500);
    await applyWorkflowTransition(req, res, CLAIM_STATUS.CLOSED, remarks);
});

async function applyWorkflowTransition(req, res, nextStatus, remarks, legacyStatus = null, reserveAmount = null) {
    const claimId = Number(req.params.claimId);
    const staffId = Number(req.user.staff_id);
    if (!Number.isSafeInteger(claimId) || claimId <= 0 || !Number.isSafeInteger(staffId) || staffId <= 0) {
        return res.status(400).json({ success: false, message: "Invalid claim or staff ID." });
    }

    try {
        const result = await osEngine.executeClaimOperation({
            name: `CLAIM_TRANSITION_${nextStatus}`,
            actor: `CLAIMS_OFFICER:${req.user.username}`,
            claimId,
            lockResources: [`CLAIM:${claimId}`],
            resourceName: "CLAIM_DB",
            deviceName: "MYSQL_PRIMARY",
            memorySize: 48,
            lockAudit: true,
            metadata: { claimId, nextStatus },
            task: async () => {
                let connection;
                try {
                    connection = await db.promise().getConnection();
                    await connection.beginTransaction();

                    const [claims] = await connection.execute(
                        "SELECT claim_id, status, workflow_status, claim_amount, reserve_amount FROM claims WHERE claim_id = ? FOR UPDATE",
                        [claimId]
                    );
                    if (!claims.length) {
                        await connection.rollback();
                        return { statusCode: 404, body: { success: false, message: "Claim not found." } };
                    }

                    const [history] = await connection.execute(
                        `SELECT new_value FROM audit_history WHERE claim_id = ? AND action = 'STATUS_TRANSITION'
                         AND new_value IS NOT NULL ORDER BY audit_id DESC LIMIT 1`,
                        [claimId]
                    );

                    const current = resolveCurrentWorkflow(claims[0], history[0]?.new_value);
                    const transition = validateTransition(current, nextStatus);
                    if (!transition.valid) {
                        await connection.rollback();
                        return { statusCode: 409, body: { success: false, message: transition.message } };
                    }

                    const effectiveReserve = reserveAmount !== null
                        ? reserveAmount
                        : (nextStatus === CLAIM_STATUS.APPROVED && Number(claims[0].reserve_amount || 0) <= 0
                            ? Number(claims[0].claim_amount || 0)
                            : null);

                    if (legacyStatus && effectiveReserve !== null) {
                        await connection.execute(
                            "UPDATE claims SET workflow_status = ?, status = ?, reserve_amount = ? WHERE claim_id = ?",
                            [nextStatus, legacyStatus, effectiveReserve, claimId]
                        );
                    } else if (legacyStatus) {
                        await connection.execute(
                            "UPDATE claims SET workflow_status = ?, status = ? WHERE claim_id = ?",
                            [nextStatus, legacyStatus, claimId]
                        );
                    } else {
                        await connection.execute(
                            "UPDATE claims SET workflow_status = ? WHERE claim_id = ?",
                            [nextStatus, claimId]
                        );
                    }

                    await connection.execute(
                        `INSERT INTO audit_history (claim_id, staff_id, action, old_value, new_value, remarks)
                         VALUES (?, ?, 'STATUS_TRANSITION', ?, ?, ?)`,
                        [claimId, staffId, current, nextStatus, remarks || null]
                    );

                    await connection.commit();
                    return {
                        statusCode: 200,
                        body: {
                            success: true,
                            message: transition.message,
                            claim_id: claimId,
                            previous_status: current,
                            status: nextStatus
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
        console.error("Claim workflow transition error:", error.message);
        const mapped = osEngine.getHttpError(error, "Unable to update claim workflow.");
        return res.status(mapped.statusCode).json({ success: false, message: mapped.message });
    }
}

module.exports = router;
