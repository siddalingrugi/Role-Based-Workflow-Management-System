const express = require("express");
const bcrypt = require("bcryptjs");
const db = require("../db");
const { authenticateToken, authorizeRoles } = require("../middleware/authMiddleware");
const osEngine = require("../services/osEngineService");
const {
    getWorkflowGraphSummary,
    sortAndSearchClaimId,
    sortRecordsWithE1,
    sortRecordsWithQuickSortE1,
    normalizeStatusValue,
    getAllowedNextStatuses,
    getReachableStages
} = require("../services/daaWorkflowService");

const router = express.Router();
const query = db.promise();
const ADMIN = [authenticateToken, authorizeRoles("ADMIN")];
const STAFF_ROLES = ["CLAIMS_OFFICER", "SURVEYOR", "FINANCE_OFFICER", "ADMIN"];

const currentWorkflowSql = `COALESCE(
    NULLIF(c.workflow_status, ''),
    (SELECT CASE ah.new_value WHEN 'INVESTIGATION' THEN 'ASSESSMENT_PENDING' WHEN 'PAID' THEN 'CLOSED' ELSE ah.new_value END
     FROM audit_history ah
     WHERE ah.claim_id = c.claim_id AND ah.action = 'STATUS_TRANSITION'
       AND ah.new_value IS NOT NULL ORDER BY ah.audit_id DESC LIMIT 1),
    CASE c.status WHEN 'filed' THEN 'SUBMITTED' WHEN 'under_review' THEN 'UNDER_REVIEW'
         WHEN 'investigation' THEN 'ASSESSMENT_PENDING' WHEN 'denied' THEN 'REJECTED'
         WHEN 'paid' THEN 'CLOSED' WHEN 'approved' THEN 'APPROVED' ELSE 'UNKNOWN' END
)`;

function pagination(req) {
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(10, Number.parseInt(req.query.limit, 10) || 25));
    return { page, limit, offset: (page - 1) * limit };
}

router.get("/overview", ...ADMIN, async (req, res) => {
    try {
        const [[staffCount]] = await query.query("SELECT COUNT(*) AS total FROM staff_accounts");
        const [[activeStaffCount]] = await query.query("SELECT COUNT(*) AS total FROM staff_accounts WHERE account_status = 'active'");
        const [[customerCount]] = await query.query("SELECT COUNT(*) AS total FROM policyholders");
        const [[policyCount]] = await query.query("SELECT COUNT(*) AS total FROM policies");
        const [[vehicleCount]] = await query.query("SELECT COUNT(*) AS total FROM vehicles");
        const [[claimCount]] = await query.query("SELECT COUNT(*) AS total FROM claims");
        const [[assessmentCount]] = await query.query("SELECT COUNT(*) AS total FROM assessments");
        const [[paymentStats]] = await query.query("SELECT COUNT(*) AS total, COALESCE(SUM(amount), 0) AS amount FROM claim_payments");

        const [staff] = await query.query(
            `SELECT staff_id, full_name, username, staff_role, account_status, created_at
             FROM staff_accounts ORDER BY staff_id DESC`
        );
        const [claimStatuses] = await query.query(
            `SELECT status, COUNT(*) AS total FROM claims GROUP BY status ORDER BY total DESC`
        );
        const [workflowStatuses] = await query.query(
            `SELECT ${currentWorkflowSql} AS status, COUNT(*) AS total FROM claims c GROUP BY 1 ORDER BY total DESC`
        );
        const [[claimBreakdown]] = await query.query(
            `SELECT
                SUM(x.status IN (
                    'SUBMITTED', 'UNDER_REVIEW', 'CORRECTION_REQUESTED',
                    'ASSESSMENT_PENDING', 'ASSESSED', 'REPAIR_DOCUMENTS_PENDING',
                    'ADDITIONAL_INFORMATION_REQUESTED', 'CLAIMS_OFFICER_REVIEW'
                )) AS pending_claims,
                SUM(x.status IN ('APPROVED', 'REIMBURSEMENT_RECORDED')) AS approved_claims,
                SUM(x.status = 'REJECTED') AS rejected_claims,
                SUM(x.status = 'CLOSED') AS closed_claims
             FROM (SELECT ${currentWorkflowSql} AS status FROM claims c) x`
        );
        const [recentAudit] = await query.query(
            `SELECT ah.audit_id, ah.claim_id, c.claim_number, ah.action, ah.old_value, ah.new_value,
                    ah.remarks, ah.created_at, sa.full_name AS staff_name, sa.staff_role
             FROM audit_history ah
             LEFT JOIN claims c ON c.claim_id = ah.claim_id
             LEFT JOIN staff_accounts sa ON sa.staff_id = ah.staff_id
             ORDER BY ah.audit_id DESC
             LIMIT 10`
        );
        const [recentClaims] = await query.query(
            `SELECT c.claim_id, c.claim_number, c.reported_on, c.peril, c.claim_amount,
                    ${currentWorkflowSql} AS current_workflow, ph.full_name AS customer_name
             FROM claims c
             JOIN policies p ON p.policy_id = c.policy_id
             JOIN policyholders ph ON ph.policyholder_id = p.policyholder_id
             ORDER BY c.reported_on DESC, c.claim_id DESC
             LIMIT 8`
        );

        res.json({
            success: true,
            statistics: {
                totalStaff: Number(staffCount.total),
                activeStaff: Number(activeStaffCount.total),
                totalCustomers: Number(customerCount.total),
                totalPolicies: Number(policyCount.total),
                totalVehicles: Number(vehicleCount.total),
                totalClaims: Number(claimCount.total),
                pendingClaims: Number(claimBreakdown.pending_claims || 0),
                approvedClaims: Number(claimBreakdown.approved_claims || 0),
                rejectedClaims: Number(claimBreakdown.rejected_claims || 0),
                closedClaims: Number(claimBreakdown.closed_claims || 0),
                totalAssessments: Number(assessmentCount.total),
                totalPayments: Number(paymentStats.total),
                totalPaidAmount: Number(paymentStats.amount || 0)
            },
            staff,
            claimStatuses,
            workflowStatuses,
            recentAudit,
            recentClaims
        });
    } catch (error) {
        console.error("Admin overview error:", error.message);
        res.status(500).json({ success: false, message: "Unable to load system overview." });
    }
});

router.get("/customers", ...ADMIN, async (req, res) => {
    try {
        const { page, limit, offset } = pagination(req);
        const search = String(req.query.search || "").trim();
        const creditBand = String(req.query.creditBand || "").trim().toLowerCase();
        const conditions = [];
        const params = [];

        if (search) {
            const term = `%${search}%`;
            conditions.push(
                "(CAST(policyholder_id AS CHAR) LIKE ? OR full_name LIKE ? OR city LIKE ? OR state LIKE ? OR zip_code LIKE ?)"
            );
            params.push(term, term, term, term, term);
        }
        if (creditBand && ["poor", "fair", "good", "excellent"].includes(creditBand)) {
            conditions.push("LOWER(credit_band) = ?");
            params.push(creditBand);
        }

        const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
        const [[count]] = await query.query(`SELECT COUNT(*) AS total FROM policyholders ${where}`, params);
        const [customers] = await query.query(
            `SELECT policyholder_id, full_name, date_of_birth, state, city, zip_code, licensed_since, credit_band
             FROM policyholders ${where} ORDER BY policyholder_id DESC LIMIT ? OFFSET ?`,
            [...params, limit, offset]
        );
        res.json({
            success: true,
            customers,
            total: Number(count.total),
            page,
            limit,
            totalPages: Math.max(1, Math.ceil(Number(count.total) / limit))
        });
    } catch (error) {
        console.error("Admin customers error:", error.message);
        res.status(500).json({ success: false, message: "Unable to load policyholders." });
    }
});

router.get("/customers/:policyholderId", ...ADMIN, async (req, res) => {
    try {
        const policyholderId = Number(req.params.policyholderId);
        if (!Number.isSafeInteger(policyholderId) || policyholderId <= 0) {
            return res.status(400).json({ success: false, message: "Invalid policyholder ID." });
        }

        const [phRows] = await query.query(
            `SELECT policyholder_id, full_name, date_of_birth, state, city, zip_code, licensed_since, credit_band
             FROM policyholders WHERE policyholder_id = ?`,
            [policyholderId]
        );
        if (!phRows.length) {
            return res.status(404).json({ success: false, message: "Policyholder not found." });
        }

        const [policies] = await query.query(
            `SELECT p.policy_id, p.policy_number, p.coverage, p.deductible, p.annual_premium,
                    p.start_date, p.end_date, p.status,
                    v.vehicle_id, v.vin, v.make, v.model, v.model_year, v.body_type, v.market_value
             FROM policies p
             JOIN vehicles v ON v.vehicle_id = p.vehicle_id
             WHERE p.policyholder_id = ?
             ORDER BY p.policy_id DESC`,
            [policyholderId]
        );

        const [vehicles] = await query.query(
            `SELECT DISTINCT v.vehicle_id, v.vin, v.make, v.model, v.model_year, v.body_type, v.market_value
             FROM vehicles v
             JOIN policies p ON p.vehicle_id = v.vehicle_id
             WHERE p.policyholder_id = ?
             ORDER BY v.vehicle_id DESC`,
            [policyholderId]
        );

        const [claims] = await query.query(
            `SELECT c.claim_id, c.claim_number, c.policy_id, p.policy_number, c.loss_date, c.reported_on,
                    c.loss_state, c.peril, c.claim_amount, c.reserve_amount, c.paid_total,
                    ${currentWorkflowSql} AS current_workflow
             FROM claims c
             JOIN policies p ON p.policy_id = c.policy_id
             WHERE p.policyholder_id = ?
             ORDER BY c.reported_on DESC, c.claim_id DESC`,
            [policyholderId]
        );

        res.json({
            success: true,
            policyholder: phRows[0],
            policies,
            vehicles,
            claims
        });
    } catch (error) {
        console.error("Admin customer details error:", error.message);
        res.status(500).json({ success: false, message: "Unable to load policyholder details." });
    }
});

router.get("/policies", ...ADMIN, async (req, res) => {
    try {
        const { page, limit, offset } = pagination(req);
        const search = String(req.query.search || "").trim();
        const statusFilter = String(req.query.status || "").trim().toLowerCase();
        const coverageFilter = String(req.query.coverage || "").trim().toLowerCase();

        const conditions = [];
        const params = [];
        if (search) {
            const term = `%${search}%`;
            conditions.push(`(
                p.policy_number LIKE ?
                OR CAST(p.policy_id AS CHAR) LIKE ?
                OR ph.full_name LIKE ?
                OR v.vin LIKE ?
                OR v.make LIKE ?
                OR v.model LIKE ?
            )`);
            params.push(term, term, term, term, term, term);
        }
        if (statusFilter) {
            conditions.push("LOWER(p.status) = ?");
            params.push(statusFilter);
        }
        if (coverageFilter && ["liability", "collision", "comprehensive"].includes(coverageFilter)) {
            conditions.push("LOWER(p.coverage) = ?");
            params.push(coverageFilter);
        }

        const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
        const joins = `
            FROM policies p
            JOIN policyholders ph ON ph.policyholder_id = p.policyholder_id
            JOIN vehicles v ON v.vehicle_id = p.vehicle_id
        `;
        const [[count]] = await query.query(`SELECT COUNT(*) AS total ${joins} ${whereClause}`, params);
        const [policies] = await query.query(
            `SELECT p.policy_id, p.policy_number, p.policyholder_id, ph.full_name AS customer_name,
                    p.vehicle_id, v.make, v.model, v.model_year, v.vin,
                    p.coverage, p.deductible, p.annual_premium, p.start_date, p.end_date, p.status
             ${joins} ${whereClause}
             ORDER BY p.policy_id DESC
             LIMIT ? OFFSET ?`,
            [...params, limit, offset]
        );

        res.json({
            success: true,
            policies,
            total: Number(count.total),
            page,
            limit,
            totalPages: Math.max(1, Math.ceil(Number(count.total) / limit))
        });
    } catch (error) {
        console.error("Admin policies error:", error.message);
        res.status(500).json({ success: false, message: "Unable to load policies." });
    }
});

router.get("/vehicles", ...ADMIN, async (req, res) => {
    try {
        const { page, limit, offset } = pagination(req);
        const search = String(req.query.search || "").trim();
        const bodyType = String(req.query.bodyType || "").trim();

        const conditions = [];
        const params = [];
        if (search) {
            const term = `%${search}%`;
            conditions.push(`(
                v.vin LIKE ?
                OR CAST(v.vehicle_id AS CHAR) LIKE ?
                OR v.make LIKE ?
                OR v.model LIKE ?
                OR CAST(v.model_year AS CHAR) LIKE ?
            )`);
            params.push(term, term, term, term, term);
        }
        if (bodyType) {
            conditions.push("v.body_type = ?");
            params.push(bodyType);
        }

        const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
        const [[count]] = await query.query(`SELECT COUNT(*) AS total FROM vehicles v ${whereClause}`, params);
        const [vehicles] = await query.query(
            `SELECT v.vehicle_id, v.vin, v.make, v.model, v.model_year, v.body_type, v.market_value,
                    (SELECT COUNT(*) FROM policies p WHERE p.vehicle_id = v.vehicle_id) AS policy_count
             FROM vehicles v ${whereClause}
             ORDER BY v.vehicle_id DESC
             LIMIT ? OFFSET ?`,
            [...params, limit, offset]
        );

        res.json({
            success: true,
            vehicles,
            total: Number(count.total),
            page,
            limit,
            totalPages: Math.max(1, Math.ceil(Number(count.total) / limit))
        });
    } catch (error) {
        console.error("Admin vehicles error:", error.message);
        res.status(500).json({ success: false, message: "Unable to load vehicles." });
    }
});

router.get("/claims", ...ADMIN, async (req, res) => {
    try {
        const { page, limit, offset } = pagination(req);
        const search = String(req.query.search || "").trim();
        const statusFilter = String(req.query.status || "").trim().toUpperCase();

        const conditions = [];
        const params = [];
        if (search) {
            const term = `%${search}%`;
            conditions.push(`(
                CAST(c.claim_id AS CHAR) LIKE ?
                OR c.claim_number LIKE ?
                OR ph.full_name LIKE ?
                OR p.policy_number LIKE ?
                OR c.status LIKE ?
                OR COALESCE(c.workflow_status, '') LIKE ?
                OR c.peril LIKE ?
            )`);
            params.push(term, term, term, term, term, term, term);
        }
        if (statusFilter) {
            conditions.push(`${currentWorkflowSql} = ?`);
            params.push(statusFilter);
        }

        const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
        const joins = `FROM claims c JOIN policies p ON p.policy_id = c.policy_id JOIN policyholders ph ON ph.policyholder_id = p.policyholder_id`;
        const [[count]] = await query.query(`SELECT COUNT(*) AS total ${joins} ${where}`, params);
        const [claims] = await query.query(
            `SELECT c.claim_id, c.claim_number, c.policy_id, p.policy_number, p.policyholder_id,
                    ph.full_name AS customer_name, c.loss_date, c.reported_on, c.loss_state,
                    c.peril, c.status, c.workflow_status,
                    ${currentWorkflowSql} AS current_workflow,
                    c.claim_amount, c.reserve_amount, c.paid_total
             ${joins} ${where} ORDER BY c.reported_on DESC, c.claim_id DESC LIMIT ? OFFSET ?`,
            [...params, limit, offset]
        );
        const sortBy = String(req.query.sortBy || "").trim();
        const sortDir = String(req.query.sortDir || "desc").trim().toLowerCase();
        const sortAlgorithm = String(req.query.sortAlgorithm || "merge")
            .trim()
            .toLowerCase();

        if (!["merge", "quick"].includes(sortAlgorithm)) {
            return res.status(400).json({
                success: false,
                message: "Invalid sorting algorithm."
            });
        }

        const allowedSorts = {
            claim_id: (r) => Number(r.claim_id),
            claim_amount: (r) => Number(r.claim_amount || 0),
            paid_total: (r) => Number(r.paid_total || 0),
            reported_on: (r) => String(r.reported_on || "")
        };

        const sortFunction = sortAlgorithm === "quick"
            ? sortRecordsWithQuickSortE1
            : sortRecordsWithE1;

        const orderedClaims = allowedSorts[sortBy]
            ? sortFunction(claims, allowedSorts[sortBy], sortDir)
            : claims;

        res.json({
            success: true,
            claims: orderedClaims,
            sortedBy: allowedSorts[sortBy]
                ? `E1_${sortAlgorithm.toUpperCase()}_SORT:${sortBy}:${sortDir}`
                : "DB_DEFAULT",
            total: Number(count.total),
            page,
            limit,
            totalPages: Math.max(1, Math.ceil(Number(count.total) / limit))
        });
    } catch (error) {
        console.error("Admin claims error:", error.message);
        res.status(500).json({ success: false, message: "Unable to load claims." });
    }
});

router.get("/claims/:claimId", ...ADMIN, async (req, res) => {
    try {
        const claimId = Number(req.params.claimId);
        if (!Number.isSafeInteger(claimId) || claimId <= 0) {
            return res.status(400).json({ success: false, message: "Invalid claim ID." });
        }

        const [rows] = await query.query(
            `SELECT c.*, ${currentWorkflowSql} AS current_workflow,
                    p.policy_number, p.coverage, p.deductible, p.annual_premium, p.start_date, p.end_date, p.status AS policy_status,
                    ph.policyholder_id, ph.full_name AS customer_name, ph.city, ph.state, ph.zip_code,
                    v.vehicle_id, v.vin, v.make, v.model, v.model_year, v.body_type, v.market_value
             FROM claims c
             JOIN policies p ON p.policy_id = c.policy_id
             JOIN policyholders ph ON ph.policyholder_id = p.policyholder_id
             JOIN vehicles v ON v.vehicle_id = p.vehicle_id
             WHERE c.claim_id = ?`,
            [claimId]
        );
        if (!rows.length) {
            return res.status(404).json({ success: false, message: "Claim not found." });
        }

        const claim = rows[0];
        const current = normalizeStatusValue(claim.current_workflow);

        const [assessments] = await query.query(
            `SELECT a.*, sa.full_name AS surveyor_name
             FROM assessments a
             LEFT JOIN staff_accounts sa ON sa.staff_id = a.surveyor_id
             WHERE a.claim_id = ?`,
            [claimId]
        );
        const [payments] = await query.query(
            `SELECT * FROM claim_payments WHERE claim_id = ? ORDER BY paid_on DESC, payment_id DESC`,
            [claimId]
        );
        const [auditHistory] = await query.query(
            `SELECT ah.*, sa.full_name AS staff_name, sa.staff_role
             FROM audit_history ah
             LEFT JOIN staff_accounts sa ON sa.staff_id = ah.staff_id
             WHERE ah.claim_id = ? ORDER BY ah.audit_id ASC`,
            [claimId]
        );

        res.json({
            success: true,
            claim,
            assessment: assessments[0] || null,
            payments,
            auditHistory,
            workflow: {
                current,
                allowedNext: getAllowedNextStatuses(current),
                reachableStages: getReachableStages(current)
            }
        });
    } catch (error) {
        console.error("Admin claim details error:", error.message);
        res.status(500).json({ success: false, message: "Unable to load claim workflow details." });
    }
});

router.get("/assessments", ...ADMIN, async (req, res) => {
    try {
        const { page, limit, offset } = pagination(req);
        const search = String(req.query.search || "").trim();
        const conditions = [];
        const params = [];

        if (search) {
            const term = `%${search}%`;
            conditions.push(`(
                c.claim_number LIKE ?
                OR CAST(a.assessment_id AS CHAR) LIKE ?
                OR COALESCE(a.report_reference, '') LIKE ?
                OR COALESCE(sa.full_name, '') LIKE ?
                OR a.damage_description LIKE ?
            )`);
            params.push(term, term, term, term, term);
        }

        const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
        const joins = `
            FROM assessments a
            JOIN claims c ON c.claim_id = a.claim_id
            LEFT JOIN staff_accounts sa ON sa.staff_id = a.surveyor_id
            JOIN policies p ON p.policy_id = c.policy_id
            JOIN policyholders ph ON ph.policyholder_id = p.policyholder_id
        `;

        const [[count]] = await query.query(`SELECT COUNT(*) AS total ${joins} ${whereClause}`, params);
        const [assessments] = await query.query(
            `SELECT a.assessment_id, a.claim_id, c.claim_number, ph.full_name AS customer_name,
                    a.surveyor_id, sa.full_name AS surveyor_name, a.assessment_date,
                    a.report_reference, a.estimated_repair_cost, a.damage_description,
                    a.assessment_status, a.created_at
             ${joins} ${whereClause}
             ORDER BY a.assessment_id DESC
             LIMIT ? OFFSET ?`,
            [...params, limit, offset]
        );

        res.json({
            success: true,
            assessments,
            total: Number(count.total),
            page,
            limit,
            totalPages: Math.max(1, Math.ceil(Number(count.total) / limit))
        });
    } catch (error) {
        console.error("Admin assessments error:", error.message);
        res.status(500).json({ success: false, message: "Unable to load assessments." });
    }
});

router.get("/payments", ...ADMIN, async (req, res) => {
    try {
        const { page, limit, offset } = pagination(req);
        const search = String(req.query.search || "").trim();
        const method = String(req.query.method || "").trim().toLowerCase();

        const conditions = [];
        const params = [];
        if (search) {
            const term = `%${search}%`;
            conditions.push(`(
                c.claim_number LIKE ?
                OR CAST(cp.payment_id AS CHAR) LIKE ?
                OR cp.payee LIKE ?
                OR ph.full_name LIKE ?
            )`);
            params.push(term, term, term, term);
        }
        if (method) {
            conditions.push("cp.method = ?");
            params.push(method);
        }

        const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
        const joins = `
            FROM claim_payments cp
            JOIN claims c ON c.claim_id = cp.claim_id
            JOIN policies p ON p.policy_id = c.policy_id
            JOIN policyholders ph ON ph.policyholder_id = p.policyholder_id
        `;

        const [[count]] = await query.query(`SELECT COUNT(*) AS total ${joins} ${whereClause}`, params);
        const [payments] = await query.query(
            `SELECT cp.payment_id, cp.claim_id, c.claim_number, ph.full_name AS customer_name,
                    cp.paid_on, cp.amount, cp.payee, cp.method
             ${joins} ${whereClause}
             ORDER BY cp.paid_on DESC, cp.payment_id DESC
             LIMIT ? OFFSET ?`,
            [...params, limit, offset]
        );

        res.json({
            success: true,
            payments,
            total: Number(count.total),
            page,
            limit,
            totalPages: Math.max(1, Math.ceil(Number(count.total) / limit))
        });
    } catch (error) {
        console.error("Admin payments error:", error.message);
        res.status(500).json({ success: false, message: "Unable to load payment history." });
    }
});

router.get("/audit-history", ...ADMIN, async (req, res) => {
    try {
        const { page, limit, offset } = pagination(req);
        const search = String(req.query.search || "").trim();
        const actionFilter = String(req.query.action || "").trim();

        const conditions = [];
        const params = [];
        if (search) {
            const term = `%${search}%`;
            conditions.push(`(
                CAST(ah.claim_id AS CHAR) LIKE ?
                OR COALESCE(sa.full_name, '') LIKE ?
                OR ah.action LIKE ?
                OR COALESCE(ah.old_value, '') LIKE ?
                OR COALESCE(ah.new_value, '') LIKE ?
                OR COALESCE(ah.remarks, '') LIKE ?
            )`);
            params.push(term, term, term, term, term, term);
        }
        if (actionFilter) {
            conditions.push("ah.action = ?");
            params.push(actionFilter);
        }

        const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
        const joins = `
            FROM audit_history ah
            LEFT JOIN staff_accounts sa ON sa.staff_id = ah.staff_id
        `;

        const [auditHistory] = await query.query(
            `SELECT ah.audit_id, ah.claim_id, ah.staff_id, sa.full_name AS staff_name,
                    ah.assessment_id, ah.action, ah.old_value, ah.new_value, ah.remarks, ah.created_at
             ${joins} ${whereClause}
             ORDER BY ah.audit_id DESC LIMIT ? OFFSET ?`,
            [...params, limit, offset]
        );
        const [[count]] = await query.query(`SELECT COUNT(*) AS total ${joins} ${whereClause}`, params);
        res.json({
            success: true,
            auditHistory,
            total: Number(count.total),
            page,
            limit,
            totalPages: Math.max(1, Math.ceil(Number(count.total) / limit))
        });
    } catch (error) {
        console.error("Admin audit history error:", error.message);
        res.status(500).json({ success: false, message: "Unable to load audit history." });
    }
});

router.get("/os-monitor", ...ADMIN, (req, res) => {
    try {
        res.json({
            success: true,
            engine: "E3_OS",
            monitor: osEngine.getMonitorSnapshot()
        });
    } catch (error) {
        console.error("Admin OS monitor error:", error.message);
        res.status(500).json({ success: false, message: "Unable to read OS engine monitor." });
    }
});

router.get("/daa-summary", ...ADMIN, async (req, res) => {
    try {
        const targetId = req.query.claimId ? Number(req.query.claimId) : null;
        const [rows] = await query.query("SELECT claim_id FROM claims");
        const ids = rows.map((r) => Number(r.claim_id));
        res.json({
            success: true,
            engine: "E1_DAA",
            daa: sortAndSearchClaimId(ids, targetId),
            workflowGraph: getWorkflowGraphSummary()
        });
    } catch (error) {
        console.error("Admin DAA summary error:", error.message);
        res.status(500).json({ success: false, message: "Unable to load E1 DAA summary." });
    }
});

router.post("/staff", ...ADMIN, async (req, res) => {
    try {
        const fullName = String(req.body.full_name || "").trim();
        const username = String(req.body.username || "").trim();
        const password = req.body.password;
        const staffRole = String(req.body.staff_role || "").trim().toUpperCase();
        if (
            !fullName ||
            fullName.length > 150 ||
            !/^[A-Za-z0-9._-]{3,60}$/.test(username) ||
            typeof password !== "string" ||
            password.length < 8 ||
            !STAFF_ROLES.includes(staffRole)
        ) {
            return res.status(400).json({
                success: false,
                message: "Enter a name, valid username (3–60 characters), password (8+ characters) and valid staff role."
            });
        }
        const passwordHash = await bcrypt.hash(password, 12);
        const [result] = await query.execute(
            `INSERT INTO staff_accounts (full_name, username, password_hash, staff_role, account_status)
             VALUES (?, ?, ?, ?, 'active')`,
            [fullName, username, passwordHash, staffRole]
        );
        res.status(201).json({
            success: true,
            message: "Staff account created successfully.",
            staff: {
                staff_id: result.insertId,
                full_name: fullName,
                username,
                staff_role: staffRole,
                account_status: "active"
            }
        });
    } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({ success: false, message: "That username is already in use." });
        }
        console.error("Admin create staff error:", error.message);
        res.status(500).json({ success: false, message: "Unable to create staff account." });
    }
});

router.patch("/staff/:staffId/status", ...ADMIN, async (req, res) => {
    try {
        const staffId = Number(req.params.staffId);
        const accountStatus = String(req.body.account_status || "").toLowerCase();
        const currentStaffId = Number(req.user.staff_id);
        if (!Number.isSafeInteger(staffId) || staffId <= 0 || !["active", "inactive"].includes(accountStatus)) {
            return res.status(400).json({
                success: false,
                message: "Provide a valid staff ID and active/inactive status."
            });
        }
        if (staffId === currentStaffId && accountStatus === "inactive") {
            return res.status(400).json({ success: false, message: "You cannot deactivate your own account." });
        }
        // Serialize status changes so two admins cannot deactivate each other concurrently.
        const connection = await query.getConnection();
        try {
            await connection.beginTransaction();
            const [admins] = await connection.query(
                "SELECT staff_id FROM staff_accounts WHERE staff_role = 'ADMIN' AND account_status = 'active' ORDER BY staff_id FOR UPDATE"
            );
            const [rows] = await connection.execute(
                "SELECT staff_id FROM staff_accounts WHERE staff_id = ? FOR UPDATE", [staffId]
            );
            if (!rows.length) {
                await connection.rollback();
                return res.status(404).json({ success: false, message: "Staff account not found." });
            }
            const active = admins.map(a => Number(a.staff_id));
            if (!active.includes(currentStaffId) || (accountStatus === "inactive" && active.length === 1 && active.includes(staffId))) {
                await connection.rollback();
                return res.status(409).json({ success: false, message: "Administrator access changed. Refresh and try again." });
            }
            await connection.execute("UPDATE staff_accounts SET account_status = ? WHERE staff_id = ?", [accountStatus, staffId]);
            await connection.commit();
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
        res.json({ success: true, message: "Staff account status updated." });
    } catch (error) {
        console.error("Admin staff status error:", error.message);
        res.status(500).json({ success: false, message: "Unable to update staff status." });
    }
});

module.exports = router;
