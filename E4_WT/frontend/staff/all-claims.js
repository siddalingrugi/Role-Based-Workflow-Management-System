document.addEventListener("DOMContentLoaded", async () => {
    const ui = window.StaffUI;
    const app = window.ClaimsOfficerApp;

    StaffSession.bindLogout("staffLogoutButton", app.LOGIN_PAGE);
    ui.wireMobileDrawer();

    const staff = await StaffSession.requireRole("CLAIMS_OFFICER", app.LOGIN_PAGE);
    if (!staff) return;
    StaffSession.displayUser(staff);

    const tbody = ui.el("claimsTableBody");
    const searchInput = ui.el("claimSearch");
    const statusFilter = ui.el("statusFilter");
    const sortFilter = ui.el("claimSortFilter");
    const resultCount = ui.el("claimsResultCount");
    const prevBtn = ui.el("previousClaimsPage");
    const nextBtn = ui.el("nextClaimsPage");
    const pageInfo = ui.el("claimsPageInfo");

    const PAGE_SIZE = 25;
    let currentPage = 1;
    let totalPages = 1;
    let timer = null;

    async function loadClaims() {
        ui.emptyRow(tbody, 7, "Loading claims...");
        prevBtn.disabled = true;
        nextBtn.disabled = true;

        try {
            const sortVal = sortFilter ? sortFilter.value : "";
            const [sortBy, sortDir] = sortVal ? sortVal.split(":") : ["", ""];
            const params = new URLSearchParams({
                page: currentPage,
                limit: PAGE_SIZE,
                search: searchInput.value.trim(),
                status: statusFilter.value,
                ...(sortBy ? { sortBy, sortDir } : {})
            });
            const result = await app.api(`/api/staff/claims?${params.toString()}`);

            totalPages = Math.max(1, result.totalPages || 1);
            currentPage = result.page || 1;

            const s = result.summary || {};
            ui.el("totalClaimsCount").textContent = Number(s.total || 0).toLocaleString("en-IN");
            ui.el("pendingClaimsCount").textContent = Number(s.pending || 0).toLocaleString("en-IN");
            ui.el("approvedClaimsCount").textContent = Number(s.approved || 0).toLocaleString("en-IN");
            ui.el("rejectedClaimsCount").textContent = Number(s.rejected || 0).toLocaleString("en-IN");

            app.renderClaimsTable(tbody, result.claims || [], loadClaims, 7);

            resultCount.textContent = `Showing ${(result.claims || []).length} of ${Number(result.count || 0).toLocaleString("en-IN")} matching claims`;
            pageInfo.textContent = `Page ${currentPage} of ${totalPages}`;
            prevBtn.disabled = currentPage <= 1;
            nextBtn.disabled = currentPage >= totalPages;
        } catch (err) {
            ui.emptyRow(tbody, 7, err.message);
            resultCount.textContent = err.message;
        }
    }

    prevBtn.addEventListener("click", () => { if (currentPage > 1) { currentPage--; loadClaims(); } });
    nextBtn.addEventListener("click", () => { if (currentPage < totalPages) { currentPage++; loadClaims(); } });
    searchInput.addEventListener("input", () => {
        clearTimeout(timer);
        timer = setTimeout(() => { currentPage = 1; loadClaims(); }, 300);
    });
    statusFilter.addEventListener("change", () => { currentPage = 1; loadClaims(); });
    if (sortFilter) sortFilter.addEventListener("change", () => { currentPage = 1; loadClaims(); });
    ui.el("resetFiltersButton").addEventListener("click", () => {
        searchInput.value = "";
        statusFilter.value = "";
        if (sortFilter) sortFilter.value = "";
        currentPage = 1;
        loadClaims();
    });

    await loadClaims();
});
