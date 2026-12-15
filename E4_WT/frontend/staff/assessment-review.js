document.addEventListener("DOMContentLoaded", async () => {
    const ui = window.StaffUI;
    const app = window.ClaimsOfficerApp;

    StaffSession.bindLogout("staffLogoutButton", app.LOGIN_PAGE);
    ui.wireMobileDrawer();

    const staff = await StaffSession.requireRole("CLAIMS_OFFICER", app.LOGIN_PAGE);
    if (!staff) return;
    StaffSession.displayUser(staff);

    const tbody = ui.el("assessmentReviewBody");
    const searchInput = ui.el("assessmentReviewSearch");
    const stageFilter = ui.el("assessmentStageFilter");
    const countEl = ui.el("assessedClaimsCount");
    const resultCount = ui.el("assessmentReviewResultCount");
    const prevBtn = ui.el("prevReviewPageBtn");
    const nextBtn = ui.el("nextReviewPageBtn");
    const pageInfo = ui.el("reviewPageInfoText");

    let currentPage = 1;
    let totalPages = 1;
    let timer = null;

    async function loadAssessments() {
        ui.emptyRow(tbody, 9, "Loading assessment reports...");
        prevBtn.disabled = true;
        nextBtn.disabled = true;

        try {
            const params = new URLSearchParams({
                page: currentPage,
                limit: 25,
                search: searchInput.value.trim(),
                statuses: stageFilter.value
            });
            const res = await app.api(`/api/staff/claims?${params.toString()}`);

            totalPages = Math.max(1, res.totalPages || 1);
            currentPage = res.page || 1;
            countEl.textContent = Number(res.count || 0).toLocaleString("en-IN");

            const claims = res.claims || [];
            ui.clear(tbody);
            if (!claims.length) {
                ui.emptyRow(tbody, 9, "No assessed claims found in this queue.");
            } else {
                claims.forEach((claim) => {
                    const row = tbody.insertRow();
                    ui.addCell(row, claim.claim_number || `#${claim.claim_id}`);
                    ui.addCell(row, claim.customer_name || "Not available");
                    ui.addCell(row, claim.surveyor_name || (claim.surveyor_id ? `Surveyor #${claim.surveyor_id}` : "—"));
                    ui.addCell(row, claim.report_reference || "—");
                    ui.addCell(row, claim.estimated_repair_cost !== null && claim.estimated_repair_cost !== undefined ? ui.formatCurrency(claim.estimated_repair_cost) : "—");
                    ui.addCell(row, ui.formatCurrency(claim.claimed_amount));
                    ui.addCell(row, claim.damage_description || "No assessment description recorded");
                    ui.addCell(row, ui.statusBadge(claim.status), true);
                    ui.addCell(row, app.getWorkflowButtons(claim, loadAssessments), true);
                });
            }

            resultCount.textContent = `Showing ${claims.length} of ${Number(res.count || 0).toLocaleString("en-IN")} claims`;
            pageInfo.textContent = `Page ${currentPage} of ${totalPages}`;
            prevBtn.disabled = currentPage <= 1;
            nextBtn.disabled = currentPage >= totalPages;
        } catch (err) {
            ui.emptyRow(tbody, 9, err.message);
            resultCount.textContent = err.message;
        }
    }

    prevBtn.addEventListener("click", () => { if (currentPage > 1) { currentPage--; loadAssessments(); } });
    nextBtn.addEventListener("click", () => { if (currentPage < totalPages) { currentPage++; loadAssessments(); } });
    searchInput.addEventListener("input", () => {
        clearTimeout(timer);
        timer = setTimeout(() => { currentPage = 1; loadAssessments(); }, 300);
    });
    stageFilter.addEventListener("change", () => { currentPage = 1; loadAssessments(); });
    ui.el("resetAssessmentReviewBtn").addEventListener("click", () => {
        searchInput.value = "";
        stageFilter.value = "ASSESSED";
        currentPage = 1;
        loadAssessments();
    });

    await loadAssessments();
});
