const app = window.CustomerApp;
const container = document.getElementById("policiesContainer");
const message = document.getElementById("infoMessage");
const searchInput = document.getElementById("policySearch");
const statusFilter = document.getElementById("policyStatusFilter");
let allPolicies = [];

app.wireLogout();

function renderPolicies(items) {
    container.replaceChildren();
    if (!items.length) {
        app.setEmpty(
            container,
            "No matching policies found",
            "Adjust your search term or status filter."
        );
        app.message(message, "0 policy record(s) matched.");
        return;
    }

    items.forEach((p) => {
        const card = document.createElement("article");
        card.className = "customer-claim-card";

        const heading = document.createElement("div");
        heading.className = "customer-claim-heading";
        const title = document.createElement("h3");
        title.textContent = p.policy_number;
        heading.append(title, app.statusBadge(p.status));

        const grid = document.createElement("div");
        grid.className = "customer-claim-details";
        app.field(grid, "Policy ID", p.policy_id);
        app.field(grid, "Coverage", p.coverage);
        app.field(grid, "Deductible", app.amount(p.deductible));
        app.field(grid, "Annual Premium", app.amount(p.annual_premium));
        app.field(grid, "Start Date", app.date(p.start_date));
        app.field(grid, "End Date", app.date(p.end_date));
        app.field(grid, "Vehicle", `${p.make} ${p.model} (${p.model_year})`);
        app.field(grid, "VIN", p.vin);

        const actions = document.createElement("div");
        actions.className = "customer-card-actions";
        if (String(p.status || "").toLowerCase() === "active") {
            const fileLink = document.createElement("a");
            fileLink.className = "customer-btn";
            fileLink.href = `/customer/claims/new?policyId=${encodeURIComponent(p.policy_id)}`;
            fileLink.textContent = "File Claim on This Policy";
            actions.appendChild(fileLink);
        }

        card.append(heading, grid);
        if (actions.children.length) card.appendChild(actions);
        container.appendChild(card);
    });

    app.message(message, `${items.length} policy record(s) found.`, "success");
}

function applyFilters() {
    const q = searchInput.value.trim().toLowerCase();
    const status = statusFilter.value.trim().toLowerCase();
    const filtered = allPolicies.filter((p) => {
        const matchesStatus = !status || String(p.status || "").toLowerCase() === status;
        const matchesQuery =
            !q ||
            [p.policy_number, p.coverage, p.make, p.model, p.vin, p.policy_id]
                .some((v) => String(v || "").toLowerCase().includes(q));
        return matchesStatus && matchesQuery;
    });
    renderPolicies(filtered);
}

searchInput.addEventListener("input", applyFilters);
statusFilter.addEventListener("change", applyFilters);

(async () => {
    try {
        await app.init();
        const data = await app.api("/api/customer/policies");
        allPolicies = data.policies || [];
        renderPolicies(allPolicies);
    } catch (error) {
        app.message(message, error.message, "error");
        app.setEmpty(container, "Unable to load policies", error.message);
    }
})();
