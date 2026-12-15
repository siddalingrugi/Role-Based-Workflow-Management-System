const assert = require("node:assert/strict");
const mergeSort = require("../algorithms/mergeSort");
const { mergeSortRecords } = mergeSort;

// Numeric claim ID sorting
assert.deepEqual(mergeSort([105, 102, 104, 101, 103]), [101, 102, 103, 104, 105]);
assert.deepEqual(mergeSort([101, 102, 103]), [101, 102, 103]);
assert.deepEqual(mergeSort([105, 104, 103, 102, 101]), [101, 102, 103, 104, 105]);
assert.deepEqual(mergeSort([103, 101, 103, 102]), [101, 102, 103, 103]);
assert.deepEqual(mergeSort([]), []);
assert.deepEqual(mergeSort([101]), [101]);

// Sorting must not change the original array.
const originalIds = [103, 101, 102];
mergeSort(originalIds);
assert.deepEqual(originalIds, [103, 101, 102]);

// Record sorting by a property, in both directions.
const claims = [
    { claim_id: 3, amount: 300 },
    { claim_id: 1, amount: 100 },
    { claim_id: 2, amount: 200 }
];
assert.deepEqual(
    mergeSortRecords(claims, "claim_id").map((claim) => claim.claim_id),
    [1, 2, 3]
);
assert.deepEqual(
    mergeSortRecords(claims, "amount", "desc").map((claim) => claim.amount),
    [300, 200, 100]
);

// A custom key function is also supported.
assert.deepEqual(
    mergeSortRecords(claims, (claim) => claim.amount).map((claim) => claim.claim_id),
    [1, 2, 3]
);

// Equal keys keep their original order (stable sorting).
const sameAmount = [
    { claim_id: 1, amount: 500 },
    { claim_id: 2, amount: 500 },
    { claim_id: 3, amount: 500 }
];
assert.deepEqual(
    mergeSortRecords(sameAmount, "amount").map((claim) => claim.claim_id),
    [1, 2, 3]
);

// Numeric-looking strings are compared as numbers.
assert.deepEqual(
    mergeSortRecords([{ id: "10" }, { id: "2" }, { id: "1" }], "id")
        .map((item) => item.id),
    ["1", "2", "10"]
);

// Record sorting also returns a new array.
const sortedRecords = mergeSortRecords(claims, "claim_id");
assert.notStrictEqual(sortedRecords, claims);
assert.deepEqual(claims.map((claim) => claim.claim_id), [3, 1, 2]);

console.log("All Merge Sort tests passed.");
