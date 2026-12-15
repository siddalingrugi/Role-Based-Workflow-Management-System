
const assert = require("node:assert/strict");

const {
    CLAIM_STATUS,
    validateTransition
} = require("../status_validation/claimStatusValidator");

const S = CLAIM_STATUS;

// Test 1: Initial claim submission
assert.equal(
    validateTransition(S.SUBMITTED, S.UNDER_REVIEW).valid,
    true
);

// Test 2: Request correction
assert.equal(
    validateTransition(S.UNDER_REVIEW, S.CORRECTION_REQUESTED).valid,
    true
);

// Test 3: Correction and resubmission
assert.equal(
    validateTransition(S.CORRECTION_REQUESTED, S.SUBMITTED).valid,
    true
);

// Test 4: Assessment required
assert.equal(
    validateTransition(S.UNDER_REVIEW, S.ASSESSMENT_PENDING).valid,
    true
);

// Test 5: Assessment completed
assert.equal(
    validateTransition(S.ASSESSMENT_PENDING, S.ASSESSED).valid,
    true
);

// Test 6: Assessment not required
assert.equal(
    validateTransition(S.UNDER_REVIEW, S.REPAIR_DOCUMENTS_PENDING).valid,
    true
);

// Test 7: Request additional repair information
assert.equal(
    validateTransition(
        S.REPAIR_DOCUMENTS_PENDING,
        S.ADDITIONAL_INFORMATION_REQUESTED
    ).valid,
    true
);

// Test 8: Resubmit repair documents
assert.equal(
    validateTransition(
        S.ADDITIONAL_INFORMATION_REQUESTED,
        S.REPAIR_DOCUMENTS_PENDING
    ).valid,
    true
);

// Test 9: Claim approval
assert.equal(
    validateTransition(S.CLAIMS_OFFICER_REVIEW, S.APPROVED).valid,
    true
);

// Test 10: Claim rejection
assert.equal(
    validateTransition(S.CLAIMS_OFFICER_REVIEW, S.REJECTED).valid,
    true
);

// Test 11: Reimbursement and closure
assert.equal(
    validateTransition(S.APPROVED, S.REIMBURSEMENT_RECORDED).valid,
    true
);

assert.equal(
    validateTransition(S.REIMBURSEMENT_RECORDED, S.CLOSED).valid,
    true
);

// Test 12: Rejected claim closure
assert.equal(
    validateTransition(S.REJECTED, S.CLOSED).valid,
    true
);

// Test 13: Reject an invalid transition
assert.equal(
    validateTransition(S.SUBMITTED, S.CLOSED).valid,
    false
);

// Test 14: Reject an invalid status
assert.equal(
    validateTransition("UNKNOWN", S.CLOSED).valid,
    false
);

// Test 15: Closed claim cannot move again
assert.equal(
    validateTransition(S.CLOSED, S.SUBMITTED).valid,
    false
);

console.log("All Claim Status Transition Validation tests passed.");
