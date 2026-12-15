
/*
 * Project: Vehicle Insurance Claim Management System
 * Engine: E1 - DAA
 * Requirement: FR-12
 * Module: Claim Status Transition Validation
 *
 * Purpose:
 * Validate whether a claim can move from its current
 * status to the requested next status.
 */

const CLAIM_STATUS = Object.freeze({
    SUBMITTED: "SUBMITTED",
    UNDER_REVIEW: "UNDER_REVIEW",
    CORRECTION_REQUESTED: "CORRECTION_REQUESTED",
    ASSESSMENT_PENDING: "ASSESSMENT_PENDING",
    ASSESSED: "ASSESSED",
    REPAIR_DOCUMENTS_PENDING: "REPAIR_DOCUMENTS_PENDING",
    ADDITIONAL_INFORMATION_REQUESTED: "ADDITIONAL_INFORMATION_REQUESTED",
    CLAIMS_OFFICER_REVIEW: "CLAIMS_OFFICER_REVIEW",
    APPROVED: "APPROVED",
    REJECTED: "REJECTED",
    REIMBURSEMENT_RECORDED: "REIMBURSEMENT_RECORDED",
    CLOSED: "CLOSED"
});

// Define all permitted status transitions
const ALLOWED_TRANSITIONS = {
    SUBMITTED: [
        "UNDER_REVIEW"
    ],

    UNDER_REVIEW: [
        "CORRECTION_REQUESTED",
        "ASSESSMENT_PENDING",
        "REPAIR_DOCUMENTS_PENDING"
    ],

    CORRECTION_REQUESTED: [
        "SUBMITTED"
    ],

    ASSESSMENT_PENDING: [
        "ASSESSED"
    ],

    ASSESSED: [
        "REPAIR_DOCUMENTS_PENDING"
    ],

    REPAIR_DOCUMENTS_PENDING: [
        "ADDITIONAL_INFORMATION_REQUESTED",
        "CLAIMS_OFFICER_REVIEW"
    ],

    ADDITIONAL_INFORMATION_REQUESTED: [
        "REPAIR_DOCUMENTS_PENDING"
    ],

    CLAIMS_OFFICER_REVIEW: [
        "APPROVED",
        "REJECTED"
    ],

    APPROVED: [
        "REIMBURSEMENT_RECORDED"
    ],

    REIMBURSEMENT_RECORDED: [
        "CLOSED"
    ],

    REJECTED: [
        "CLOSED"
    ],

    CLOSED: []
};

// Validate a requested claim status transition
function validateTransition(currentStatus, nextStatus) {
    const validStatuses = Object.values(CLAIM_STATUS);

    if (!validStatuses.includes(currentStatus)) {
        return {
            valid: false,
            message: "Invalid current claim status."
        };
    }

    if (!validStatuses.includes(nextStatus)) {
        return {
            valid: false,
            message: "Invalid requested claim status."
        };
    }

    const permittedStatuses = ALLOWED_TRANSITIONS[currentStatus];

    if (!permittedStatuses.includes(nextStatus)) {
        return {
            valid: false,
            message: `Transition from ${currentStatus} to ${nextStatus} is not permitted.`
        };
    }

    return {
        valid: true,
        message: `Transition from ${currentStatus} to ${nextStatus} is permitted.`
    };
}

function isValidStatus(status) {
    return Object.values(CLAIM_STATUS).includes(status);
}

function validateInitialStatus(initialStatus = CLAIM_STATUS.SUBMITTED) {
    if (initialStatus !== CLAIM_STATUS.SUBMITTED) {
        return {
            valid: false,
            message: `New claims must start in ${CLAIM_STATUS.SUBMITTED} status.`
        };
    }

    return {
        valid: true,
        message: `Initial status ${CLAIM_STATUS.SUBMITTED} is valid.`
    };
}

module.exports = {
    CLAIM_STATUS,
    ALLOWED_TRANSITIONS,
    validateTransition,
    isValidStatus,
    validateInitialStatus
};
