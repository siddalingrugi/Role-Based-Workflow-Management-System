/*
 * Merge Sort is used to sort claim IDs and application records.
 * It creates a new array, so the original data is not changed.
 * Time: O(n log n)    Extra space: O(n)
 */

// This is the main Merge Sort logic used by both sorting functions.
function mergeSortItems(items, compare) {
    if (items.length <= 1) {
        return [...items];
    }

    const middle = Math.floor(items.length / 2);
    const left = mergeSortItems(items.slice(0, middle), compare);
    const right = mergeSortItems(items.slice(middle), compare);

    return merge(left, right, compare);
}

// Combine two already sorted arrays into one sorted array.
function merge(left, right, compare) {
    const result = [];
    let i = 0;
    let j = 0;

    while (i < left.length && j < right.length) {
        // Taking from the left first keeps the sort stable.
        if (compare(left[i], right[j]) <= 0) {
            result.push(left[i]);
            i++;
        } else {
            result.push(right[j]);
            j++;
        }
    }

    return result.concat(left.slice(i), right.slice(j));
}

// Sort numeric claim IDs in ascending order.
function mergeSort(claimIds) {
    if (!Array.isArray(claimIds)) {
        throw new TypeError("Claim IDs must be provided as an array.");
    }

    if (!claimIds.every(Number.isFinite)) {
        throw new TypeError("All claim IDs must be finite numbers.");
    }

    return mergeSortItems(claimIds, (a, b) => a - b);
}

// Compare values used as keys in application records.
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

// Sort records by a property name or by a custom key function.
function mergeSortRecords(records, keySelector = (item) => item, direction = "asc") {
    if (!Array.isArray(records)) {
        throw new TypeError("Records must be provided as an array.");
    }

    const order = String(direction || "asc").toLowerCase() === "desc" ? -1 : 1;
    const getKey = typeof keySelector === "function"
        ? keySelector
        : (record) => (record ? record[keySelector] : undefined);

    const compareRecords = (a, b) =>
        compareValues(getKey(a), getKey(b)) * order;

    return mergeSortItems(records, compareRecords);
}

// Keep the existing export format because E4 imports this property.
mergeSort.mergeSortRecords = mergeSortRecords;
module.exports = mergeSort;
