const fs = require("fs");
const path = require("path");

const DATASET_PATH = path.resolve(__dirname, "../../data/kaggle/VehicleInsuranceData.csv");
let cachedRows = null;

function parseCsvLine(line) {
    const values = [];
    let value = "";
    let quoted = false;
    for (let i = 0; i < line.length; i += 1) {
        const char = line[i];
        if (char === '"') {
            if (quoted && line[i + 1] === '"') {
                value += '"';
                i += 1;
            } else {
                quoted = !quoted;
            }
        } else if (char === "," && !quoted) {
            values.push(value);
            value = "";
        } else {
            value += char;
        }
    }
    values.push(value);
    return values;
}

function loadRows() {
    if (cachedRows) return cachedRows;
    if (!fs.existsSync(DATASET_PATH)) {
        throw new Error(`Kaggle dataset not found: ${DATASET_PATH}`);
    }
    const lines = fs
        .readFileSync(DATASET_PATH, "utf8")
        .replace(/^\uFEFF/, "")
        .split(/\r?\n/)
        .filter(Boolean);
    const headers = parseCsvLine(lines.shift());
    cachedRows = lines.map((line, index) => {
        const values = parseCsvLine(line);
        const row = {};
        headers.forEach((header, column) => {
            row[header] = values[column] ?? "";
        });
        // Dataset row reference is derived from source order; it is not a customer or claim ID.
        row.dataset_reference = `KAG-${String(index + 1).padStart(5, "0")}`;
        return row;
    });
    return cachedRows;
}

function numeric(value) {
    const result = Number(value);
    return Number.isFinite(result) ? result : 0;
}

function countBy(rows, field) {
    const counts = {};
    rows.forEach((row) => {
        const key = row[field] || "Not specified";
        counts[key] = (counts[key] || 0) + 1;
    });
    return Object.entries(counts)
        .map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count);
}

function buildClaimAmountDistribution(rows) {
    const buckets = [
        { label: "$0 – $250", min: 0, max: 250, count: 0 },
        { label: "$250 – $500", min: 250, max: 500, count: 0 },
        { label: "$500 – $750", min: 500, max: 750, count: 0 },
        { label: "$750 – $1,000", min: 750, max: 1000, count: 0 },
        { label: "$1,000+", min: 1000, max: Infinity, count: 0 }
    ];

    rows.forEach((row) => {
        const val = numeric(row["Total.Claim.Amount"]);
        for (const bucket of buckets) {
            if (val >= bucket.min && val < bucket.max) {
                bucket.count += 1;
                break;
            }
        }
    });

    return buckets.map(({ label, count }) => ({ label, count }));
}

function getSummary() {
    const rows = loadRows();
    const sum = (field) => rows.reduce((total, row) => total + numeric(row[field]), 0);
    return {
        totalRecords: rows.length,
        columns: Object.keys(rows[0] || {}).filter((key) => key !== "dataset_reference"),
        missingValues: Object.keys(rows[0] || {}).reduce(
            (total, key) => total + rows.filter((row) => row[key] === "").length,
            0
        ),
        averageCustomerLifetimeValue: rows.length ? sum("clv") / rows.length : 0,
        averageMonthlyPremium: rows.length ? sum("Monthly.Premium.Auto") / rows.length : 0,
        totalClaimAmount: sum("Total.Claim.Amount"),
        averageClaimAmount: rows.length ? sum("Total.Claim.Amount") / rows.length : 0,
        claimAmountDistribution: buildClaimAmountDistribution(rows),
        response: countBy(rows, "Response"),
        policyTypes: countBy(rows, "Policy.Type"),
        coverage: countBy(rows, "Coverage"),
        vehicleClasses: countBy(rows, "Vehicle.Class"),
        salesChannels: countBy(rows, "Sales.Channel")
    };
}

function getRecords({
    page = 1,
    pageSize = 25,
    search = "",
    policyType = "",
    coverage = "",
    vehicleClass = "",
    salesChannel = ""
} = {}) {
    const rows = loadRows();
    const normalizedSearch = String(search).trim().toLowerCase();
    let filtered = rows;
    if (policyType) filtered = filtered.filter((row) => row["Policy.Type"] === policyType);
    if (coverage) filtered = filtered.filter((row) => row.Coverage === coverage);
    if (vehicleClass) filtered = filtered.filter((row) => row["Vehicle.Class"] === vehicleClass);
    if (salesChannel) filtered = filtered.filter((row) => row["Sales.Channel"] === salesChannel);
    if (normalizedSearch) {
        filtered = filtered.filter((row) =>
            Object.values(row).some((value) => String(value).toLowerCase().includes(normalizedSearch))
        );
    }
    const safePageSize = Math.min(100, Math.max(1, Number(pageSize) || 25));
    const safePage = Math.max(1, Number(page) || 1);
    const start = (safePage - 1) * safePageSize;
    return {
        total: filtered.length,
        page: safePage,
        pageSize: safePageSize,
        totalPages: Math.ceil(filtered.length / safePageSize),
        records: filtered.slice(start, start + safePageSize)
    };
}

module.exports = { loadRows, getSummary, getRecords };
