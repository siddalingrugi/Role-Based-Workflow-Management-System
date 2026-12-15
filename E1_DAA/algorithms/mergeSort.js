/*
 * Project: Vehicle Insurance Claim Management System
 * Engine: E1 - DAA
 * Algorithm: Merge Sort
 *
 * Purpose:
 * Sort claim IDs and application records stably using divide-and-conquer Merge Sort.
 *
 * Time Complexity: Best O(n log n), Average O(n log n), Worst O(n log n)
 * Space Complexity: O(n)
 */

function mergeSort(claimIds) {
    if (!Array.isArray(claimIds)) {
        throw new TypeError("Claim IDs must be provided as an array.");
    }

    if (!claimIds.every((id) => Number.isFinite(id))) {
        throw new TypeError("All claim IDs must be finite numbers.");
    }

    if (claimIds.length <= 1) {
        return [...claimIds];
    }

    const mid = Math.floor(claimIds.length / 2);
    const left = mergeSort(claimIds.slice(0, mid));
    const right = mergeSort(claimIds.slice(mid));

    return mergeNumbers(left, right);
}

function mergeNumbers(left, right) {
    const result = [];
    let i = 0;
    let j = 0;

    while (i < left.length && j < right.length) {
        if (left[i] <= right[j]) {
            result.push(left[i]);
            i++;
        } else {
            result.push(right[j]);
            j++;
        }
    }

    return result.concat(left.slice(i), right.slice(j));
}

function defaultCompareValues(a, b) {
    if (a === b) return 0;
    if (a === null || a === undefined) return -1;
    if (b === null || b === undefined) return 1;

    const numA = typeof a === "number" ? a : (typeof a === "string" && a.trim() !== "" && Number.isFinite(Number(a)) ? Number(a) : NaN);
    const numB = typeof b === "number" ? b : (typeof b === "string" && b.trim() !== "" && Number.isFinite(Number(b)) ? Number(b) : NaN);

    if (Number.isFinite(numA) && Number.isFinite(numB)) {
        return numA < numB ? -1 : (numA > numB ? 1 : 0);
    }

    const strA = String(a).toLowerCase();
    const strB = String(b).toLowerCase();
    return strA < strB ? -1 : (strA > strB ? 1 : 0);
}

function mergeSortRecords(records, keySelector = (item) => item, direction = "asc") {
    if (!Array.isArray(records)) {
        throw new TypeError("Records must be provided as an array.");
    }

    if (records.length <= 1) {
        return [...records];
    }

    const dir = String(direction || "asc").toLowerCase() === "desc" ? -1 : 1;
    const selector = typeof keySelector === "function"
        ? keySelector
        : (item) => (item ? item[keySelector] : undefined);

    const compare = (leftItem, rightItem) =>
        defaultCompareValues(selector(leftItem), selector(rightItem)) * dir;

    const sortSlice = (arr) => {
        if (arr.length <= 1) return [...arr];
        const mid = Math.floor(arr.length / 2);
        const left = sortSlice(arr.slice(0, mid));
        const right = sortSlice(arr.slice(mid));
        const merged = [];
        let i = 0;
        let j = 0;

        while (i < left.length && j < right.length) {
            if (compare(left[i], right[j]) <= 0) {
                merged.push(left[i]);
                i++;
            } else {
                merged.push(right[j]);
                j++;
            }
        }
        return merged.concat(left.slice(i), right.slice(j));
    };

    return sortSlice(records);
}

mergeSort.mergeSortRecords = mergeSortRecords;
module.exports = mergeSort;
