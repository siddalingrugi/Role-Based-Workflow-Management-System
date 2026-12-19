/*
 * Project: Vehicle Insurance Claim Management System
 * Engine: E1 - DAA
 * Algorithm: Quick Sort
 *
 * Purpose:
 * Sort numeric Claim IDs and application records.
 *
 * Best/Average Time: O(n log n)
 * Worst Time: O(n^2)
 * Extra Space: O(n) including the copied array.
 */

// Compare values used as sorting keys.
function compareValues(a, b) {
    if (a === b) return 0;
    if (a === null || a === undefined) return -1;
    if (b === null || b === undefined) return 1;

    const numberA = typeof a === "number"
        ? a
        : (typeof a === "string" && a.trim() !== "" ? Number(a) : NaN);

    const numberB = typeof b === "number"
        ? b
        : (typeof b === "string" && b.trim() !== "" ? Number(b) : NaN);

    if (Number.isFinite(numberA) && Number.isFinite(numberB)) {
        return numberA - numberB;
    }

    const textA = String(a).toLowerCase();
    const textB = String(b).toLowerCase();

    if (textA < textB) return -1;
    if (textA > textB) return 1;

    return 0;
}

// Sort an array using iterative Quick Sort.
function quickSortItems(items, compare) {
    const result = [...items];

    if (result.length <= 1) {
        return result;
    }

    const stack = [[0, result.length - 1]];

    while (stack.length > 0) {
        const [low, high] = stack.pop();

        let left = low;
        let right = high;
        const pivot = result[Math.floor((low + high) / 2)];

        while (left <= right) {
            while (compare(result[left], pivot) < 0) {
                left++;
            }

            while (compare(result[right], pivot) > 0) {
                right--;
            }

            if (left <= right) {
                [result[left], result[right]] =
                    [result[right], result[left]];

                left++;
                right--;
            }
        }

        // Push the smaller partition first so the larger
        // partition is processed next.
        const leftSize = right - low;
        const rightSize = high - left;

        if (leftSize > rightSize) {
            if (low < right) stack.push([low, right]);
            if (left < high) stack.push([left, high]);
        } else {
            if (left < high) stack.push([left, high]);
            if (low < right) stack.push([low, right]);
        }
    }

    return result;
}

// Sort numeric Claim IDs in ascending order.
function quickSort(claimIds) {
    if (!Array.isArray(claimIds)) {
        throw new TypeError("Claim IDs must be provided as an array.");
    }

    if (!claimIds.every(Number.isFinite)) {
        throw new TypeError("All claim IDs must be finite numbers.");
    }

    return quickSortItems(claimIds, (a, b) => a - b);
}

// Sort records by a property or custom key function.
function quickSortRecords(
    records,
    keySelector = (item) => item,
    direction = "asc"
) {
    if (!Array.isArray(records)) {
        throw new TypeError("Records must be provided as an array.");
    }

    const order =
        String(direction || "asc").toLowerCase() === "desc" ? -1 : 1;

    const getKey = typeof keySelector === "function"
        ? keySelector
        : (record) => (record ? record[keySelector] : undefined);

    const compareRecords = (a, b) =>
        compareValues(getKey(a), getKey(b)) * order;

    return quickSortItems(records, compareRecords);
}

// Preserve a simple function export with a records sorting property.
quickSort.quickSortRecords = quickSortRecords;

module.exports = quickSort;