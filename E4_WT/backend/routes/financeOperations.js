const express = require("express");
const db = require("../db");
const { authenticateToken, authorizeRoles } = require("../middleware/authMiddleware");
const { validateTransition, CLAIM_STATUS, sortAndSearchClaimId, sortRecordsWithE1 } = require("../services/daaWorkflowService");
const osEngine = require("../services/osEngineService");

const router = express.Router();
const query = db.promise();
const FINANCE = [authenticateToken, authorizeRoles("FINANCE_OFFICER")];

const currentWorkflowSql = `COALESCE(
    NULLIF(c.workflow_status, ''),
    (SELECT CASE ah.new_value WHEN 'INVESTIGATION' THEN 'ASSESSMENT_PENDING' WHEN 'PAID' THEN 'CLOSED' ELSE ah.new_value END FROM audit_history ah
     WHERE ah.claim_id = c.claim_id AND ah.action = 'STATUS_TRANSITION'
       AND ah.new_value IS NOT NULL ORDER BY ah.audit_id DESC LIMIT 1),
    CASE c.status WHEN 'filed' THEN 'SUBMITTED' WHEN 'under_review' THEN 'UNDER_REVIEW'
         WHEN 'investigation' THEN 'ASSESSMENT_PENDING' WHEN 'denied' THEN 'REJECTED'
         WHEN 'paid' THEN 'CLOSED' WHEN 'approved' THEN 'APPROVED' ELSE 'UNKNOWN' END
)`;

router.get("/overview", ...FINANCE, async (req, res) => {
    try {
        const [[approved]] = await query.query(
            `SELECT COUNT(*) AS total,
                    COALESCE(SUM(GREATEST(COALESCE(NULLIF(c.reserve_amount, 0), c.claim_amount) - COALESCE(c.paid_total, 0), 0)), 0) AS total_outstanding
             FROM claims c
             WHERE ${currentWorkflowSql} IN ('APPROVED','REIMBURSEMENT_RECORDED')
               AND COALESCE(c.paid_total, 0) < COALESCE(NULLIF(c.reserve_amount, 0), c.claim_amount)`
        );
        const [[payments]] = await query.query(
            "SELECT COUNT(*) AS total, COALESCE(SUM(amount), 0) AS amount FROM claim_payments"
        );
        const [[paidClaims]] = await query.query(
            "SELECT COUNT(DISTINCT claim_id) AS total FROM claim_payments"
        );
        const [byMethod] = await query.query(
            `SELECT method, COUNT(*) AS count, COALESCE(SUM(amount), 0) AS total_amount
             FROM claim_payments
             GROUP BY method
             ORDER BY total_amount DESC`
        );

        res.json({
            success: true,
            statistics: {
                approvedClaims: Number(approved.total),
                totalOutstanding: Number(approved.total_outstanding || 0),
                paymentRecords: Number(payments.total),
                totalPaid: Number(payments.amount),
                claimsWithPayments: Number(paidClaims.total)
            },
            byMethod
        });
    } catch (error) {
        console.error("Finance overview error:", error.message);
        res.status(500).json({ success: false, message: "Unable to load finance overview." });
    }
});

router.get("/approved-claims", ...FINANCE, async (req, res) => {
    try {
        const search = String(req.query.search || "").trim();
        const statusFilter = String(req.query.status || "").trim().toUpperCase();

        const conditions = [
            `${currentWorkflowSql} IN ('APPROVED','REIMBURSEMENT_RECORDED')`,
            `COALESCE(c.paid_total, 0) < COALESCE(NULLIF(c.reserve_amount, 0), c.claim_amount)`
        ];
        const params = [];

        if (statusFilter && ["APPROVED", "REIMBURSEMENT_RECORDED"].includes(statusFilter)) {
            conditions.push(`${currentWorkflowSql} = ?`);
            params.push(statusFilter);
        }

        if (search) {
            const term = `%${search}%`;
            conditions.push(`(
                c.claim_number LIKE ?
                OR CAST(c.claim_id AS CHAR) LIKE ?
                OR p.policy_number LIKE ?
                OR ph.full_name LIKE ?
            )`);
            params.push(term, term, term, term);
        }

        const [claims] = await query.query(
            `SELECT c.claim_id, c.claim_number, c.policy_id, p.policy_number,
                    p.policyholder_id, ph.full_name AS customer_name,
                    c.loss_date, c.reported_on, c.peril,
                    c.claim_amount, c.reserve_amount, c.paid_total,
                    COALESCE(NULLIF(c.reserve_amount, 0), c.claim_amount) AS target_amount,
                    GREATEST(COALESCE(NULLIF(c.reserve_amount, 0), c.claim_amount) - COALESCE(c.paid_total, 0), 0) AS outstanding_amount,
                    ${currentWorkflowSql} AS workflow_status
             FROM claims c
             JOIN policies p ON p.policy_id = c.policy_id
             JOIN policyholders ph ON ph.policyholder_id = p.policyholder_id
             WHERE ${conditions.join(" AND ")}
             ORDER BY c.reported_on ASC, c.claim_id ASC`,
            params
        );
        const sortBy = String(req.query.sortBy || "").trim();
        const sortDir = String(req.query.sortDir || "desc").trim().toLowerCase();
        const allowedSorts = {
            claim_id: (r) => Number(r.claim_id),
            outstanding_amount: (r) => Number(r.outstanding_amount || 0),
            claim_amount: (r) => Number(r.claim_amount || 0),
            reported_on: (r) => String(r.reported_on || "")
        };
        const sortedClaims = allowedSorts[sortBy]
            ? sortRecordsWithE1(claims, allowedSorts[sortBy], sortDir)
            : claims;

        res.json({
            success: true,
            total: sortedClaims.length,
            sortedBy: allowedSorts[sortBy] ? `E1_MERGE_SORT:${sortBy}:${sortDir}` : "DB_DEFAULT",
            claims: sortedClaims
        });
    } catch (error) {
        console.error("Finance approved claims error:", error.message);
        res.status(500).json({ success: false, message: "Unable to retrieve approved claims." });
    }
});

router.get("/claims/daa-lookup", ...FINANCE, async (req, res) => {
    try {
        const targetId = req.query.claimId ? Number(req.query.claimId) : null;
        if (!targetId || !Number.isSafeInteger(targetId) || targetId <= 0) {
            return res.status(400).json({ success: false, message: "Enter a valid numeric Claim ID." });
        }

        const [rows] = await query.query(
            `SELECT c.claim_id FROM claims c
             WHERE ${currentWorkflowSql} IN ('APPROVED', 'REIMBURSEMENT_RECORDED', 'CLOSED')`
        );
        const ids = rows.map((r) => Number(r.claim_id));
        const daa = sortAndSearchClaimId(ids, targetId);

        let claim = null;
        if (daa.found) {
            const [claimRows] = await query.query(
                `SELECT c.claim_id, c.claim_number, c.claim_amount, c.reserve_amount, c.paid_total,
                        COALESCE(NULLIF(c.reserve_amount, 0), c.claim_amount) AS target_amount,
                        GREATEST(COALESCE(NULLIF(c.reserve_amount, 0), c.claim_amount) - COALESCE(c.paid_total, 0), 0) AS outstanding_amount,
                        ${currentWorkflowSql} AS workflow_status,
                        ph.full_name AS customer_name
                 FROM claims c
                 JOIN policies p ON p.policy_id = c.policy_id
                 JOIN policyholders ph ON ph.policyholder_id = p.policyholder_id
                 WHERE c.claim_id = ?`,
                [targetId]
            );
            claim = claimRows[0] || null;
        }

        return res.json({ success: true, daa, claim });
    } catch (error) {
        console.error("Finance DAA lookup error:", error.message);
        return res.status(500).json({ success: false, message: "Unable to run E1 Finance claim lookup." });
    }
});

router.get("/claims/:claimId", ...FINANCE, async (req, res) => {
    try {
        const claimId = Number(req.params.claimId);
        if (!Number.isSafeInteger(claimId) || claimId <= 0) {
            return res.status(400).json({ success: false, message: "Invalid claim ID." });
        }

        const [rows] = await query.query(
            `SELECT c.claim_id, c.claim_number, c.policy_id, c.loss_date, c.reported_on,
                    c.loss_state, c.peril, c.status, c.workflow_status,
                    c.claim_amount, c.reserve_amount, c.paid_total,
                    COALESCE(NULLIF(c.reserve_amount, 0), c.claim_amount) AS target_amount,
                    GREATEST(COALESCE(NULLIF(c.reserve_amount, 0), c.claim_amount) - COALESCE(c.paid_total, 0), 0) AS outstanding_amount,
                    ${currentWorkflowSql} AS current_workflow,
                    p.policy_number, p.coverage, p.deductible,
                    ph.policyholder_id, ph.full_name AS customer_name, ph.city, ph.state,
                    v.make, v.model, v.model_year, v.vin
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

        const [payments] = await query.query(
            `SELECT payment_id, claim_id, paid_on, amount, payee, method
             FROM claim_payments
             WHERE claim_id = ?
             ORDER BY paid_on DESC, payment_id DESC`,
            [claimId]
        );

        const [assessments] = await query.query(
            `SELECT a.assessment_id, a.assessment_date, a.report_reference,
                    a.estimated_repair_cost, a.damage_description, sa.full_name AS surveyor_name
             FROM assessments a
             LEFT JOIN staff_accounts sa ON sa.staff_id = a.surveyor_id
             WHERE a.claim_id = ?
             ORDER BY a.assessment_id DESC LIMIT 1`,
            [claimId]
        );

        res.json({
            success: true,
            claim: rows[0],
            payments,
            assessment: assessments[0] || null
        });
    } catch (error) {
        console.error("Finance claim payment details error:", error.message);
        res.status(500).json({ success: false, message: "Unable to retrieve claim payment details." });
    }
});

router.get("/reimbursements", ...FINANCE, async (req, res) => {
    try {
        const search = String(req.query.search || "").trim();
        const method = String(req.query.method || "").trim().toLowerCase();
        const page = req.query.page !== undefined ? Math.max(1, parseInt(req.query.page, 10) || 1) : null;
        const limit = req.query.limit !== undefined ? Math.min(100, Math.max(10, parseInt(req.query.limit, 10) || 25)) : 500;

        const conditions = [];
        const params = [];

        if (method && ["bank_transfer", "check", "card"].includes(method)) {
            conditions.push("cp.method = ?");
            params.push(method);
        }
        if (search) {
            const term = `%${search}%`;
            conditions.push(`(
                c.claim_number LIKE ?
                OR CAST(cp.payment_id AS CHAR) LIKE ?
                OR CAST(cp.claim_id AS CHAR) LIKE ?
                OR ph.full_name LIKE ?
                OR cp.payee LIKE ?
                OR cp.method LIKE ?
            )`);
            params.push(term, term, term, term, term, term);
        }

        const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
        const joins = `
            FROM claim_payments cp
            JOIN claims c ON c.claim_id = cp.claim_id
            JOIN policies p ON p.policy_id = c.policy_id
            JOIN policyholders ph ON ph.policyholder_id = p.policyholder_id
        `;

        const [[countRow]] = await query.query(`SELECT COUNT(*) AS total ${joins} ${whereClause}`, params);
        const offset = page ? (page - 1) * limit : 0;

        const [reimbursements] = await query.query(
            `SELECT cp.payment_id, cp.claim_id, c.claim_number, ph.full_name AS customer_name,
                    p.policy_number, cp.paid_on, cp.amount, cp.payee, cp.method,
                    c.claim_amount, c.reserve_amount, c.paid_total
             ${joins}
             ${whereClause}
             ORDER BY cp.paid_on DESC, cp.payment_id DESC
             LIMIT ? OFFSET ?`,
            [...params, limit, offset]
        );

        res.json({
            success: true,
            total: Number(countRow.total || reimbursements.length),
            page: page || 1,
            limit,
            totalPages: Math.max(1, Math.ceil(Number(countRow.total || 0) / limit)),
            reimbursements
        });
    } catch (error) {
        console.error("Finance payment history error:", error.message);
        res.status(500).json({ success: false, message: "Unable to retrieve payment history." });
    }
});

router.post("/:claimId/reimbursements", ...FINANCE, async (req, res) => {
    const claimId = Number(req.params.claimId);
    const amount = Number(req.body.amount);
    const payee = String(req.body.payee || "").trim().toLowerCase();
    const method = String(req.body.method || "").trim().toLowerCase();
    const paidOn = String(req.body.paid_on || new Date().toISOString().slice(0, 10));
    const allowedPayees = ["policyholder", "repair_shop", "third_party", "medical_provider"];
    const allowedMethods = ["bank_transfer", "check", "card"];
    const parsedDate = new Date(`${paidOn}T00:00:00.000Z`);
    const validDate =
        /^\d{4}-\d{2}-\d{2}$/.test(paidOn) &&
        !Number.isNaN(parsedDate.getTime()) &&
        parsedDate.toISOString().slice(0, 10) === paidOn;

    if (
        !Number.isSafeInteger(claimId) ||
        claimId <= 0 ||
        !["string", "number"].includes(typeof req.body.amount) ||
        !/^\d+(?:\.\d{1,2})?$/.test(String(req.body.amount)) ||
        !Number.isFinite(amount) ||
        amount <= 0 ||
        amount > 9999999999.99 ||
        !allowedPayees.includes(payee) ||
        !allowedMethods.includes(method) ||
        !validDate
    ) {
        return res.status(400).json({
            success: false,
            message: "Enter a valid claim, amount, payee category (policyholder, repair_shop, third_party, medical_provider), payment method and date."
        });
    }

    try {
        const result = await osEngine.executeClaimOperation({
            name: "FINANCE_RECORD_PAYMENT",
            actor: `FINANCE_OFFICER:${req.user.username}`,
            claimId,
            lockResources: [`CLAIM:${claimId}`],
            resourceName: "PAYMENT_DB",
            deviceName: "MYSQL_PRIMARY",
            memorySize: 64,
            lockAudit: true,
            metadata: { claimId, amount, method },
            task: async () => {
                let connection;
                let lockAcquired = false;
                const lockName = "vehicle_insurance_payment_creation";
                try {
                    connection = await db.promise().getConnection();
                    const [lockRows] = await connection.query("SELECT GET_LOCK(?, 10) AS acquired", [lockName]);
                    if (lockRows[0].acquired !== 1) {
                        return { statusCode: 503, body: { success: false, message: "Payment processing is busy. Please try again." } };
                    }
                    lockAcquired = true;
                    await connection.beginTransaction();

                    const [rows] = await connection.execute(
                        `SELECT c.claim_id, c.status, c.workflow_status, c.claim_amount, c.reserve_amount, c.paid_total,
                                ${currentWorkflowSql} AS current_workflow
                         FROM claims c WHERE c.claim_id = ? FOR UPDATE`,
                        [claimId]
                    );

                    if (!rows.length) {
                        await connection.rollback();
                        return { statusCode: 404, body: { success: false, message: "Claim not found." } };
                    }

                    const claim = rows[0];
                    if (![CLAIM_STATUS.APPROVED, CLAIM_STATUS.REIMBURSEMENT_RECORDED].includes(claim.current_workflow)) {
                        await connection.rollback();
                        return {
                            statusCode: 409,
                            body: { success: false, message: "Only approved claims with an outstanding balance can be paid." }
                        };
                    }

                    const reserveVal = Number(claim.reserve_amount || 0);
                    const targetAmount = reserveVal > 0 ? reserveVal : Number(claim.claim_amount || 0);
                    const alreadyPaid = Number(claim.paid_total || 0);
                    const outstanding = Math.max(Number((targetAmount - alreadyPaid).toFixed(2)), 0);

                    if (targetAmount <= 0 || outstanding <= 0 || amount > outstanding) {
                        await connection.rollback();
                        return {
                            statusCode: 409,
                            body: {
                                success: false,
                                message: `Payment cannot exceed the outstanding balance of ${outstanding.toFixed(2)}.`
                            }
                        };
                    }

                    const startsReimbursement = claim.current_workflow === CLAIM_STATUS.APPROVED;
                    if (startsReimbursement) {
                        const first = validateTransition(CLAIM_STATUS.APPROVED, CLAIM_STATUS.REIMBURSEMENT_RECORDED);
                        if (!first.valid) {
                            await connection.rollback();
                            return { statusCode: 409, body: { success: false, message: first.message } };
                        }
                    }

                    const newPaidTotal = Number((alreadyPaid + amount).toFixed(2));
                    const isFullyPaid = newPaidTotal >= targetAmount;
                    if (isFullyPaid) {
                        const closeTransition = validateTransition(CLAIM_STATUS.REIMBURSEMENT_RECORDED, CLAIM_STATUS.CLOSED);
                        if (!closeTransition.valid) {
                            await connection.rollback();
                            return { statusCode: 409, body: { success: false, message: closeTransition.message } };
                        }
                    }

                    const [[maxPaymentRow]] = await connection.query("SELECT COALESCE(MAX(payment_id), 0) AS highest_id FROM claim_payments");
                    const nextPaymentId = Number(maxPaymentRow.highest_id) + 1;

                    await connection.execute(
                        "INSERT INTO claim_payments (payment_id, claim_id, paid_on, amount, payee, method) VALUES (?, ?, ?, ?, ?, ?)",
                        [nextPaymentId, claimId, paidOn, amount, payee, method]
                    );

                    const finalWorkflow = isFullyPaid ? CLAIM_STATUS.CLOSED : CLAIM_STATUS.REIMBURSEMENT_RECORDED;
                    const finalLegacyStatus = isFullyPaid ? "paid" : "under_review";
                    await connection.execute(
                        "UPDATE claims SET status = ?, workflow_status = ?, paid_total = ? WHERE claim_id = ?",
                        [finalLegacyStatus, finalWorkflow, newPaidTotal, claimId]
                    );

                    const staffId = Number(req.user.staff_id);
                    if (startsReimbursement) {
                        await connection.execute(
                            `INSERT INTO audit_history (claim_id, staff_id, action, old_value, new_value, remarks)
                             VALUES (?, ?, 'STATUS_TRANSITION', ?, ?, ?)`,
                            [
                                claimId,
                                staffId,
                                CLAIM_STATUS.APPROVED,
                                CLAIM_STATUS.REIMBURSEMENT_RECORDED,
                                "First payment recorded; reimbursement process started."
                            ]
                        );
                    } else {
                        await connection.execute(
                            `INSERT INTO audit_history (claim_id, staff_id, action, old_value, new_value, remarks)
                             VALUES (?, ?, 'PAYMENT_RECORDED', ?, ?, ?)`,
                            [
                                claimId,
                                staffId,
                                String(alreadyPaid.toFixed(2)),
                                String(newPaidTotal.toFixed(2)),
                                "Additional payment recorded against outstanding claim balance."
                            ]
                        );
                    }

                    if (isFullyPaid) {
                        await connection.execute(
                            `INSERT INTO audit_history (claim_id, staff_id, action, old_value, new_value, remarks)
                             VALUES (?, ?, 'STATUS_TRANSITION', ?, ?, ?)`,
                            [
                                claimId,
                                staffId,
                                CLAIM_STATUS.REIMBURSEMENT_RECORDED,
                                CLAIM_STATUS.CLOSED,
                                "Claim closed after full payment."
                            ]
                        );
                    }

                    await connection.commit();
                    return {
                        statusCode: 201,
                        body: {
                            success: true,
                            message: isFullyPaid
                                ? "Payment recorded. Claim is fully paid and closed."
                                : "Payment recorded. The claim still has an outstanding balance.",
                            payment_id: nextPaymentId,
                            claim_id: claimId,
                            amount,
                            paid_on: paidOn,
                            payee,
                            method,
                            paid_total: newPaidTotal,
                            outstanding_amount: Math.max(Number((targetAmount - newPaidTotal).toFixed(2)), 0),
                            workflow_status: finalWorkflow
                        }
                    };
                } catch (err) {
                    if (connection) await connection.rollback().catch(() => {});
                    throw err;
                } finally {
                    if (connection) {
                        if (lockAcquired) {
                            await connection.query("SELECT RELEASE_LOCK(?)", [lockName]).catch(() => {});
                        }
                        connection.release();
                    }
                }
            }
        });

        return res.status(result.statusCode).json(result.body);
    } catch (error) {
        console.error("Finance payment recording error:", error.message);
        const mapped = osEngine.getHttpError(error, "Unable to record payment.");
        return res.status(mapped.statusCode).json({ success: false, message: mapped.message });
    }
});

module.exports = router;
