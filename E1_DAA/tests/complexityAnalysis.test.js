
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

// Test 3: DFS complexity
assert.equal(
    getComplexity("dfs").timeComplexity,
    "O(V + E)"
);

// Test 4: Space complexity
assert.equal(
    getComplexity("mergeSort").spaceComplexity,
    "O(n)"
);

// Test 5: Retrieve all algorithm records
assert.equal(getAllComplexities().length, 4);

// Test 6: Unknown algorithm
assert.throws(
    () => getComplexity("unknown"),
    /Algorithm complexity information not found/
);

console.log("All Complexity Analysis tests passed.");
