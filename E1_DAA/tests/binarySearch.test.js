
const assert = require("node:assert/strict");
const binarySearch = require("../algorithms/binarySearch");

// Test 1: Claim ID exists
assert.equal(binarySearch([101, 102, 103, 104, 105], 103), 2);

// Test 2: First claim ID
assert.equal(binarySearch([101, 102, 103, 104, 105], 101), 0);

// Test 3: Last claim ID
assert.equal(binarySearch([101, 102, 103, 104, 105], 105), 4);

// Test 4: Claim ID does not exist
assert.equal(binarySearch([101, 102, 103, 104, 105], 999), -1);

// Test 5: Empty array
assert.equal(binarySearch([], 101), -1);

console.log("All Binary Search tests passed.");
