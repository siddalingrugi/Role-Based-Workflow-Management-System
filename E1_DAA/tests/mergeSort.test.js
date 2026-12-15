
const assert = require("node:assert/strict");
const mergeSort = require("../algorithms/mergeSort");

// Test 1: Unsorted claim IDs
assert.deepEqual(
    mergeSort([105, 102, 104, 101, 103]),
    [101, 102, 103, 104, 105]
);

// Test 2: Already sorted IDs
assert.deepEqual(
    mergeSort([101, 102, 103]),
    [101, 102, 103]
);

// Test 3: Reverse order
assert.deepEqual(
    mergeSort([105, 104, 103, 102, 101]),
    [101, 102, 103, 104, 105]
);

// Test 4: Duplicate IDs
assert.deepEqual(
    mergeSort([103, 101, 103, 102]),
    [101, 102, 103, 103]
);

// Test 5: Empty array
assert.deepEqual(mergeSort([]), []);

// Test 6: Single element
assert.deepEqual(mergeSort([101]), [101]);

// Test 7: Original array remains unchanged
const original = [103, 101, 102];
mergeSort(original);
assert.deepEqual(original, [103, 101, 102]);

console.log("All Merge Sort tests passed.");