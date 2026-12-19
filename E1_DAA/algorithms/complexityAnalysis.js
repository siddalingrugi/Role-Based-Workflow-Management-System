/*
 * Project: Vehicle Insurance Claim Management System
 * Engine: E1 - DAA
 * Module: Complexity Analysis
 *
 * Purpose:
 * Maintain and retrieve verified theoretical time and auxiliary space
 * complexities and actual application usage of E1 algorithms.
 */

const complexityData = {
    binarySearch: {
        name: "Binary Search",
        purpose: "Locate a numeric Claim ID in a sorted ascending array of Claim IDs.",
        input: "Sorted finite numeric array of Claim IDs and a numeric target Claim ID.",
        output: "Zero-based sorted index of the target Claim ID, or -1 if absent.",
        bestCaseTime: "O(1)",
        averageCaseTime: "O(log n)",
        worstCaseTime: "O(log n)",
        timeComplexity: "O(log n)",
        spaceComplexity: "O(1)",
        explanation: "Search range is halved on every comparison.",
        applicationUsage: "Customer claim tracking (/api/customer/claims/track), Claims Officer lookup (/api/staff/claims/daa-lookup), Surveyor lookup (/api/staff/surveyor/claims/daa-lookup), Finance lookup (/api/finance/claims/daa-lookup), and Admin DAA summary."
    },

    mergeSort: {
        name: "Merge Sort",
        purpose: "Stably sort Claim IDs for Binary Search and sort claim/payment/assessment records by key.",
        input: "Array of numeric Claim IDs or array of record objects with a key selector and sort direction.",
        output: "New sorted array in ascending or descending order.",
        bestCaseTime: "O(n log n)",
        averageCaseTime: "O(n log n)",
        worstCaseTime: "O(n log n)",
        timeComplexity: "O(n log n)",
        spaceComplexity: "O(n)",
        explanation: "Array is recursively divided into halves and stably merged in sorted order.",
        applicationUsage: "Prepares sorted Claim IDs prior to Binary Search and sorts claim/payment lists when sortBy is requested."
    },

    quickSort: {
        name: "Quick Sort",
        purpose: "Sort numeric Claim IDs and claim/payment/assessment records using partitioning.",
        input: "Array of numeric Claim IDs or array of record objects with a key selector and sort direction.",
        output: "New sorted array in ascending or descending order.",
        bestCaseTime: "O(n log n)",
        averageCaseTime: "O(n log n)",
        worstCaseTime: "O(n^2)",
        timeComplexity: "O(n log n) average, O(n^2) worst case",
        spaceComplexity: "O(n)",
        explanation: "Partitions the array around a pivot and sorts the resulting partitions.",
        applicationUsage: "Provides an alternative sorting algorithm for Claim IDs and claim/payment/assessment records."
    },

    dfs: {
        name: "Directed Graph - DFS",
        purpose: "Traverse reachable downstream claim workflow stages from a given workflow state.",
        input: "Directed claim workflow graph (V stages, E permitted transitions) and starting stage.",
        output: "Ordered list of reachable workflow stages visited via Depth-First Search.",
        bestCaseTime: "O(V + E)",
        averageCaseTime: "O(V + E)",
        worstCaseTime: "O(V + E)",
        timeComplexity: "O(V + E)",
        spaceComplexity: "O(V)",
        explanation: "Each workflow vertex and directed transition edge is visited at most once.",
        applicationUsage: "Exposes reachable workflow stages in Customer claim details, Claims Officer claim details, and Admin claim workflow inspection."
    },

    claimStatusValidator: {
        name: "Claim Status Transition Validator",
        purpose: "Enforce deterministic state transitions across the 12-stage claim lifecycle.",
        input: "Normalized current claim status and requested next status.",
        output: "Validation object { valid, message } permitting or rejecting the transition.",
        bestCaseTime: "O(1)",
        averageCaseTime: "O(1)",
        worstCaseTime: "O(k) where k <= 3 permitted next transitions per state",
        timeComplexity: "O(1)",
        spaceComplexity: "O(1)",
        explanation: "Looks up the fixed adjacency list of permitted transitions for the current state.",
        applicationUsage: "Enforced on customer claim submission, correction resubmission, additional-info submission, Claims Officer transitions/decisions, Surveyor assessment completion, and Finance payment transitions."
    }
};

// Retrieve complexity information for an algorithm
function getComplexity(algorithmName) {
    const result = complexityData[algorithmName];

    if (!result) {
        throw new Error("Algorithm complexity information not found.");
    }

    return { ...result };
}

// Display all registered algorithm complexities
function getAllComplexities() {
    return Object.values(complexityData).map((item) => ({ ...item }));
}

module.exports = {
    getComplexity,
    getAllComplexities
};
