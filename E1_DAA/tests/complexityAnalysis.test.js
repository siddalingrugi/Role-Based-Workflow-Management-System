
const assert = require("node:assert/strict");

const {
    getComplexity,
    getAllComplexities
} = require("../algorithms/complexityAnalysis");

// Test 1: Binary Search complexity
assert.equal(
    getComplexity("binarySearch").timeComplexity,
    "O(log n)"
);

// Test 2: Merge Sort complexity
assert.equal(
    getComplexity("mergeSort").timeComplexity,
    "O(n log n)"
);

// Test 3: Quick Sort complexity
assert.equal(
    getComplexity("quickSort").averageCaseTime,
    "O(n log n)"
);
assert.equal(
    getComplexity("quickSort").worstCaseTime,
    "O(n^2)"
);

// Test 4: DFS complexity
assert.equal(
    getComplexity("dfs").timeComplexity,
    "O(V + E)"
);

// Test 5: Space complexity
assert.equal(
    getComplexity("mergeSort").spaceComplexity,
    "O(n)"
);

// Test 6: Retrieve all algorithm records
assert.equal(getAllComplexities().length, 5);

// Test 7: Unknown algorithm
assert.throws(
    () => getComplexity("unknown"),
    /Algorithm complexity information not found/
);

console.log("All Complexity Analysis tests passed.");
