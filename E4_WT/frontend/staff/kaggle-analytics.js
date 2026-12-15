document.addEventListener("DOMContentLoaded", () => {
    const token = sessionStorage.getItem("staffToken");
    let storedUser = null;
    try {
        storedUser = JSON.parse(sessionStorage.getItem("staffUser") || "null");
    } catch {
        storedUser = null;
    }
    if (!token || !storedUser || String(storedUser.role || "").toUpperCase() !== "ADMIN") return;

    const ui = window.StaffUI;
    const state = {
        page: 1,
        pageSize: 20,
        search: "",
        policyType: "",
        coverage: "",
        vehicleClass: "",
        salesChannel: "",
        totalPages: 1
    };
    const message = document.getElementById("kaggleDatasetMessage");
    const usd = (value) =>
        `$${Number(value || 0).toLocaleString("en-US", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        })}`;

    async function api(path) {
        const response = await fetch(path, {
            headers: { Authorization: `Bearer ${token}` },
            cache: "no-store"
        });
        const payload = await response.json();
        if (!response.ok || !payload.success) {
            throw new Error(payload.message || `Request failed (${response.status})`);
        }
        return payload;
    }

    async function loadSummary() {
        const result = await api("/api/dataset/summary");
        const data = result.data;
        document.getElementById("kaggleTotalRecords").textContent = Number(data.totalRecords).toLocaleString("en-IN");
        document.getElementById("kaggleMissingInfo").textContent = `${data.columns.length} columns · ${data.missingValues} missing values`;
        document.getElementById("kaggleAverageClv").textContent = usd(data.averageCustomerLifetimeValue);
        document.getElementById("kaggleAveragePremium").textContent = usd(data.averageMonthlyPremium);
        document.getElementById("kaggleTotalClaimAmount").textContent = usd(data.totalClaimAmount);
        document.getElementById("kaggleAvgClaimAmount").textContent = `Avg ${usd(data.averageClaimAmount)}`;

        ui.renderBarChart(document.getElementById("kaggleClaimDistChart"), data.claimAmountDistribution || []);
        ui.renderBarChart(document.getElementById("kagglePolicyChart"), data.policyTypes || []);
        ui.renderBarChart(document.getElementById("kaggleCoverageChart"), data.coverage || []);
        ui.renderBarChart(document.getElementById("kaggleVehicleChart"), data.vehicleClasses || []);
        ui.renderBarChart(document.getElementById("kaggleChannelChart"), data.salesChannels || []);
        ui.renderBarChart(document.getElementById("kaggleResponseChart"), data.response || []);
    }

    function addCell(row, value) {
        const cell = document.createElement("td");
        cell.textContent = value === null || value === undefined || value === "" ? "—" : String(value);
        row.append(cell);
    }

    async function loadRecords() {
        const query = new URLSearchParams({
            page: state.page,
            pageSize: state.pageSize,
            search: state.search,
            policyType: state.policyType,
            coverage: state.coverage,
            vehicleClass: state.vehicleClass,
            salesChannel: state.salesChannel
        });
        const result = await api(`/api/dataset/records?${query.toString()}`);
        const head = document.getElementById("kaggleTableHead");
        const body = document.getElementById("kaggleTableBody");
        head.replaceChildren();
        body.replaceChildren();

        const columns = [
            "dataset_reference",
            "clv",
            "Response",
            "Coverage",
            "Policy.Type",
            "Policy",
            "Monthly.Premium.Auto",
            "Total.Claim.Amount",
            "Vehicle.Class",
            "Sales.Channel"
        ];

        const headerRow = document.createElement("tr");
        columns.forEach((column) => {
            const th = document.createElement("th");
            th.textContent = column === "dataset_reference" ? "Dataset Reference" : column.replaceAll(".", " ");
            headerRow.append(th);
        });
        head.append(headerRow);

        if (!result.records.length) {
            const row = document.createElement("tr");
            const cell = document.createElement("td");
            cell.colSpan = columns.length;
            cell.textContent = "No matching dataset records.";
            row.append(cell);
            body.append(row);
        } else {
            result.records.forEach((record) => {
                const row = document.createElement("tr");
                columns.forEach((column) => addCell(row, record[column]));
                body.append(row);
            });
        }

        state.totalPages = Math.max(1, result.totalPages);
        document.getElementById("kagglePageInfo").textContent = `Page ${result.page} of ${state.totalPages} · ${Number(result.total).toLocaleString("en-IN")} matching records`;
        document.getElementById("kagglePrevPage").disabled = state.page <= 1;
        document.getElementById("kaggleNextPage").disabled = state.page >= state.totalPages;
    }

    let debounce;
    document.getElementById("kaggleSearch").addEventListener("input", (event) => {
        clearTimeout(debounce);
        state.search = event.target.value;
        state.page = 1;
        debounce = setTimeout(() => loadRecords().catch(showError), 250);
    });
    document.getElementById("kagglePolicyFilter").addEventListener("change", (event) => {
        state.policyType = event.target.value;
        state.page = 1;
        loadRecords().catch(showError);
    });
    document.getElementById("kaggleCoverageFilter").addEventListener("change", (event) => {
        state.coverage = event.target.value;
        state.page = 1;
        loadRecords().catch(showError);
    });
    document.getElementById("kaggleVehicleFilter").addEventListener("change", (event) => {
        state.vehicleClass = event.target.value;
        state.page = 1;
        loadRecords().catch(showError);
    });
    document.getElementById("kaggleChannelFilter").addEventListener("change", (event) => {
        state.salesChannel = event.target.value;
        state.page = 1;
        loadRecords().catch(showError);
    });
    document.getElementById("kagglePrevPage").addEventListener("click", () => {
        if (state.page > 1) {
            state.page -= 1;
            loadRecords().catch(showError);
        }
    });
    document.getElementById("kaggleNextPage").addEventListener("click", () => {
        if (state.page < state.totalPages) {
            state.page += 1;
            loadRecords().catch(showError);
        }
    });

    function showError(error) {
        message.textContent = error.message;
        message.className = "form-message error";
    }

    Promise.all([loadSummary(), loadRecords()])
        .then(() => {
            message.textContent = "Kaggle CSV loaded in READ-ONLY mode (8,630 records · 22 columns · 0 missing values).";
            message.className = "form-message success";
        })
        .catch(showError);
});
