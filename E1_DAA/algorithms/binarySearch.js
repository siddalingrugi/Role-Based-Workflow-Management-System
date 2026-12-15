
/*
 * Project: Vehicle Insurance Claim Management System
 * Engine: E1 - DAA
 * Algorithm: Binary Search
 *
 * Purpose:
 * Search for a claim ID in a sorted list of claim IDs.
 *
 * Time Complexity: O(log n)
 * Space Complexity: O(1)
 */

function binarySearch(claimIds, targetId) {
    if (!Array.isArray(claimIds)) {
        throw new TypeError("Claim IDs must be provided as an array.");
    }

    let left = 0;
    let right = claimIds.length - 1;

    while (left <= right) {
        const mid = Math.floor((left + right) / 2);

        if (claimIds[mid] === targetId) {
            return mid;
        }

        if (claimIds[mid] < targetId) {
            left = mid + 1;
        } else {
            right = mid - 1;
        }
    }

    return -1;
}

module.exports = binarySearch;