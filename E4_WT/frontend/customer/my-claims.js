const app = window.CustomerApp;
const container = document.getElementById("claimsContainer");
const message = document.getElementById("claimsMessage");
const searchInput = document.getElementById("claimSearch");
const statusFilter = document.getElementById("claimStatusFilter");
const sortFilter = document.getElementById("claimSortFilter");
const paginationEl = document.getElementById("claimsPagination");
const prevBtn = document.getElementById("prevClaimsPage");
const nextBtn = document.getElementById("nextClaimsPage");
const pageInfo = document.getElementById("claimsPageInfo");

const PAGE_SIZE = 10;
let allClaims = [];
let filteredClaims = [];
let currentPage = 1;

app.wireLogout();

function renderPage() {
    container.replaceChildren();
    if (!filteredClaims.length) {
        paginationEl.hidden = true;
        app.setEmpty(
            container,
            "No matching claims found",
            "Try clearing your search or status filter, or submit a new claim."
        );
        app.message(message, "");
        return;
    }

    const totalPages = Math.max(1, Math.ceil(filteredClaims.length / PAGE_SIZE));
    currentPage = Math.min(currentPage, totalPages);
    const start = (currentPage - 1) * PAGE_SIZE;
    const pageItems = filteredClaims.slice(start, start + PAGE_SIZE);

    pageItems.forEach((claim) => {
        const card = document.createElement("article");
        card.className = "customer-claim-card";

        const heading = document.createElement("div");
        heading.className = "customer-claim-heading";
        const title = document.createElement("h2");
        title.textContent = `${claim.claim_number} · #${claim.claim_id}`;
        heading.append(app.icon("file-text"), title, app.statusBadge(claim.status));

        const grid = document.createElement("div");
        grid.className = "customer-claim-details";
        app.field(grid, "Policy Number", claim.policy_number);
        app.field(grid, "Loss Date", app.date(claim.loss_date));
        app.field(grid, "Reported On", app.date(claim.reported_on));
        app.field(grid, "Peril", claim.peril);
        app.field(grid, "Loss State", claim.loss_state);
        app.field(grid, "Claim Amount", app.amount(claim.claim_amount));
        app.field(grid, "Reserve Amount", app.amount(claim.reserve_amount));
        app.field(grid, "Paid Total", app.amount(claim.paid_total));

        const actions = document.createElement("div");
        actions.className = "customer-card-actions";

        const detailLink = document.createElement("a");
        detailLink.className = "customer-btn";
        detailLink.href = `/customer/claims/${encodeURIComponent(claim.claim_id)}`;
        detailLink.textContent = ["CORRECTION_REQUESTED", "ADDITIONAL_INFORMATION_REQUESTED"].includes(String(claim.status).toUpperCase())
            ? "Respond to request"
            : "View details";

        const trackLink = document.createElement("a");
        trackLink.className = "customer-btn customer-btn-secondary";
        trackLink.href = `/customer/track?claimId=${encodeURIComponent(claim.claim_id)}`;
        trackLink.textContent = "Track claim";

        actions.append(detailLink, trackLink);
        card.append(heading, grid, actions);
        container.appendChild(card);
    });

    paginationEl.hidden = totalPages <= 1;
    pageInfo.textContent = `Page ${currentPage} of ${totalPages} · ${filteredClaims.length} claims`;
    prevBtn.disabled = currentPage <= 1;
    nextBtn.disabled = currentPage >= totalPages;

    app.message(message, `${filteredClaims.length} ${filteredClaims.length === 1 ? "claim" : "claims"}`);
}

function applyFilters() {
    const q = searchInput.value.trim().toLowerCase();
    const st = statusFilter.value.trim().toUpperCase();
    filteredClaims = allClaims.filter((c) => {
        const matchStatus = !st || String(c.status || "").toUpperCase() === st;
        const matchSearch =
            !q ||
            [c.claim_number, c.claim_id, c.policy_number, c.peril, c.loss_state, c.status]
                .some((v) => String(v || "").toLowerCase().includes(q));
        return matchStatus && matchSearch;
    });
    currentPage = 1;
    renderPage();
}

async function loadClaims(serverQuery = "") {
    const searchButton = document.querySelector("#claimSearchForm [type=submit]");
    searchButton.disabled = true;
    sortFilter.disabled = true;
    app.message(message, "Finding claims…");
    try {
        await app.init();
        const sortVal = sortFilter ? sortFilter.value : "";
        const [sortBy, sortDir] = sortVal ? sortVal.split(":") : ["", ""];
        const query = new URLSearchParams();
        if (sortBy) {
            query.set("sortBy", sortBy);
            query.set("sortDir", sortDir);
        }
        const path = serverQuery
            ? `/api/customer/claims/search?q=${encodeURIComponent(serverQuery)}${query.toString() ? "&" + query.toString() : ""}`
            : `/api/customer/claims${query.toString() ? `?${query.toString()}` : ""}`;
        const data = await app.api(path);
        allClaims = data.claims || [];
        applyFilters();
    } catch (error) {
        paginationEl.hidden = true;
        app.message(message, error.message, "error");
        app.setEmpty(container, "Unable to load claims", error.message);
    } finally {
        searchButton.disabled = false;
        sortFilter.disabled = false;
    }
}

document.getElementById("claimSearchForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const q = searchInput.value.trim();
    if (!q) {
        loadClaims();
        return;
    }
    loadClaims(q);
});

statusFilter.addEventListener("change", applyFilters);
if (sortFilter) sortFilter.addEventListener("change", () => loadClaims(searchInput.value.trim()));

document.getElementById("clearSearch").addEventListener("click", () => {
    searchInput.value = "";
    statusFilter.value = "";
    if (sortFilter) sortFilter.value = "";
    loadClaims();
});

prevBtn.addEventListener("click", () => {
    if (currentPage > 1) {
        currentPage -= 1;
        renderPage();
        container.scrollIntoView({ block: "start" });
    }
});

nextBtn.addEventListener("click", () => {
    currentPage += 1;
    renderPage();
    container.scrollIntoView({ block: "start" });
});

loadClaims();
