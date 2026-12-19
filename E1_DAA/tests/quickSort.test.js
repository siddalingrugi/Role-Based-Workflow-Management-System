const assert = require("node:assert/strict");

const quickSort = require("../algorithms/quickSort");
const { quickSortRecords } = quickSort;

// Test 1: Numeric Claim ID sorting
assert.deepEqual(
    quickSort([105, 102, 104, 101, 103]),
    [101, 102, 103, 104, 105]
);

// Test 2: Already sorted array
assert.deepEqual(
    quickSort([101, 102, 103, 104]),
    [101, 102, 103, 104]
);

// Test 3: Reverse sorted array
assert.deepEqual(
    quickSort([105, 104, 103, 102, 101]),
    [101, 102, 103, 104, 105]
);

// Test 4: Duplicate values
assert.deepEqual(
    quickSort([103, 101, 103, 102, 101]),
    [101, 101, 102, 103, 103]
);

// Test 5: Negative numbers
assert.deepEqual(
    quickSort([5, -3, 0, -10, 8]),
    [-10, -3, 0, 5, 8]
);

// Test 6: Empty and single-item arrays
assert.deepEqual(quickSort([]), []);
assert.deepEqual(quickSort([101]), [101]);

// Test 7: Original array must remain unchanged
const originalIds = [103, 101, 102];
const sortedIds = quickSort(originalIds);

assert.deepEqual(sortedIds, [101, 102, 103]);
assert.deepEqual(originalIds, [103, 101, 102]);
assert.notStrictEqual(sortedIds, originalIds);

// Test 8: Record sorting by property
const claims = [
    { claim_id: 3, amount: 300 },
    { claim_id: 1, amount: 100 },
    { claim_id: 2, amount: 200 }
];

assert.deepEqual(
    quickSortRecords(claims, "claim_id").map((claim) => claim.claim_id),
    [1, 2, 3]
);

// Test 9: Descending record sorting
assert.deepEqual(
    quickSortRecords(claims, "amount", "desc")
        .map((claim) => claim.amount),
    [300, 200, 100]
);

// Test 10: Custom key selector
assert.deepEqual(
    quickSortRecords(claims, (claim) => claim.amount)
        .map((claim) => claim.claim_id),
    [1, 2, 3]
);

// Test 11: Numeric-looking strings
assert.deepEqual(
    quickSortRecords(
        [{ id: "10" }, { id: "2" }, { id: "1" }],
        "id"
    ).map((item) => item.id),
    ["1", "2", "10"]
);

// Test 12: Record sorting must not modify original array
const sortedClaims = quickSortRecords(claims, "claim_id");

assert.notStrictEqual(sortedClaims, claims);
assert.deepEqual(
    claims.map((claim) => claim.claim_id),
    [3, 1, 2]
);

// Test 13: Invalid input
assert.throws(
    () => quickSort("not an array"),
    /Claim IDs must be provided as an array/
);

assert.throws(
    () => quickSort([101, NaN, 103]),
    /All claim IDs must be finite numbers/
);

assert.throws(
    () => quickSortRecords("not an array"),
    /Records must be provided as an array/
);

console.log("All Quick Sort tests passed.");