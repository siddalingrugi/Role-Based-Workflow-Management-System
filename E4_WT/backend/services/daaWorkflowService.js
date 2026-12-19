const {
    CLAIM_STATUS,
    ALLOWED_TRANSITIONS,
    validateTransition,
    isValidStatus,
    validateInitialStatus
} = require("../../../E1_DAA/status_validation/claimStatusValidator");
const DirectedGraph = require("../../../E1_DAA/algorithms/claimWorkflowGraph");
const binarySearch = require("../../../E1_DAA/algorithms/binarySearch");
const mergeSort = require("../../../E1_DAA/algorithms/mergeSort");
const { mergeSortRecords } = mergeSort;
const {
    getComplexity,
    getAllComplexities
} = require("../../../E1_DAA/algorithms/complexityAnalysis");
const quickSort = require("../../../E1_DAA/algorithms/quickSort");
const { quickSortRecords } = quickSort;

const workflowGraph = new DirectedGraph();
Object.values(CLAIM_STATUS).forEach((status) => workflowGraph.addVertex(status));
Object.entries(ALLOWED_TRANSITIONS).forEach(([source, targets]) => {
    targets.forEach((target) => workflowGraph.addEdge(source, target));
});

const LEGACY_STATUS_MAP = Object.freeze({
    filed: CLAIM_STATUS.SUBMITTED,
    under_review: CLAIM_STATUS.UNDER_REVIEW,
    investigation: CLAIM_STATUS.ASSESSMENT_PENDING,
    denied: CLAIM_STATUS.REJECTED,
    paid: CLAIM_STATUS.CLOSED,
    approved: CLAIM_STATUS.APPROVED,
    reimbursement_recorded: CLAIM_STATUS.REIMBURSEMENT_RECORDED,
    INVESTIGATION: CLAIM_STATUS.ASSESSMENT_PENDING,
    PAID: CLAIM_STATUS.CLOSED
});

function normalizeStatusValue(value) {
    if (!value) return null;

    const raw = String(value).trim();
    const upper = raw.toUpperCase();
    const lower = raw.toLowerCase();

    return CLAIM_STATUS[raw] ||
        LEGACY_STATUS_MAP[raw] ||
        LEGACY_STATUS_MAP[lower] ||
        CLAIM_STATUS[upper] ||
        raw;
}

function resolveClaimWorkflowStatus(claimRow, latestAuditValue = null) {
    if (claimRow && claimRow.workflow_status) {
        return normalizeStatusValue(claimRow.workflow_status);
    }
    if (latestAuditValue) {
        return normalizeStatusValue(latestAuditValue);
    }
    if (claimRow && claimRow.status) {
        return normalizeStatusValue(claimRow.status) || "UNKNOWN";
    }
    return "UNKNOWN";
}

function getAllowedNextStatuses(currentStatus) {
    const normalized = normalizeStatusValue(currentStatus);
    if (!normalized || !ALLOWED_TRANSITIONS[normalized]) {
        return [];
    }
    return [...ALLOWED_TRANSITIONS[normalized]];
}

function getReachableStages(currentStatus) {
    const normalized = normalizeStatusValue(currentStatus);
    if (!normalized || !workflowGraph.adjacencyList.has(normalized)) {
        return [];
    }
    return workflowGraph.dfs(normalized);
}

function getWorkflowGraphSummary() {
    const nodes = [...workflowGraph.adjacencyList.keys()];
    const edges = [];
    for (const [source, targets] of workflowGraph.adjacencyList.entries()) {
        targets.forEach((target) => {
            edges.push({ source, target });
        });
    }
    return {
        nodes,
        edges,
        transitions: ALLOWED_TRANSITIONS,
        complexities: getAllComplexities()
    };
}

function sortAndSearchClaimId(claimIds, targetId) {
    const numericIds = (claimIds || [])
        .map((id) => Number(id))
        .filter((id) => Number.isFinite(id));

    const sortedIds = mergeSort(numericIds);
    const target = Number(targetId);
    const index = Number.isFinite(target) ? binarySearch(sortedIds, target) : -1;

    return {
        totalCount: sortedIds.length,
        targetId: Number.isFinite(target) ? target : null,
        found: index !== -1,
        sortedIndex: index,
        sampleSortedIds: sortedIds.slice(0, 15),
        complexity: {
            mergeSort: getComplexity("mergeSort"),
            binarySearch: getComplexity("binarySearch"),
            dfs: getComplexity("dfs")
        }
    };
}

function sortRecordsWithE1(records, keySelector, direction = "asc") {
    return mergeSortRecords(records, keySelector, direction);
}

function sortRecordsWithQuickSortE1(records, keySelector, direction = "asc") {
    return quickSortRecords(records, keySelector, direction);
}

module.exports = {
    CLAIM_STATUS,
    ALLOWED_TRANSITIONS,
    validateTransition,
    isValidStatus,
    validateInitialStatus,
    normalizeStatusValue,
    resolveClaimWorkflowStatus,
    getAllowedNextStatuses,
    getReachableStages,
    getWorkflowGraphSummary,
    sortAndSearchClaimId,
    sortRecordsWithE1,
    sortRecordsWithQuickSortE1
};
