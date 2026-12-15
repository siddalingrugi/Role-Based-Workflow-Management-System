document.addEventListener("DOMContentLoaded", async () => {
    const ui = window.StaffUI;
    const app = window.ClaimsOfficerApp;

    StaffSession.bindLogout("staffLogoutButton", app.LOGIN_PAGE);
    ui.wireMobileDrawer();

    const staff = await StaffSession.requireRole("CLAIMS_OFFICER", app.LOGIN_PAGE);
    if (!staff) return;
    StaffSession.displayUser(staff);

    async function loadDashboard() {
        const tbody = ui.el("recentClaimsBody");
        try {
            const result = await app.api("/api/staff/claims?page=1&limit=10");
            const s = result.summary || {};

            ui.el("totalClaims").textContent = Number(s.total || 0).toLocaleString("en-IN");
            ui.el("pendingClaims").textContent = Number(s.pending || 0).toLocaleString("en-IN");
            ui.el("investigationClaims").textContent = Number(s.investigation || 0).toLocaleString("en-IN");
            ui.el("correctionClaims").textContent = Number(s.correction || 0).toLocaleString("en-IN");
            ui.el("approvedClaims").textContent = Number(s.approved || 0).toLocaleString("en-IN");
            ui.el("rejectedClaims").textContent = Number(s.rejected || 0).toLocaleString("en-IN");

            const pill = ui.el("claimsNotifPill");
            pill.textContent = `Active pipeline: ${Number(s.pending || 0)}`;
            pill.className = `staff-notif-pill ${Number(s.pending || 0) > 0 ? "is-warn" : ""}`;

            app.renderClaimsTable(tbody, result.claims || [], loadDashboard, 7);
        } catch (err) {
            ui.emptyRow(tbody, 7, err.message);
        }
    }

    ui.el("daaLookupBtn").addEventListener("click", async () => {
        const val = ui.el("daaLookupInput").value.trim();
        const msg = ui.el("daaLookupMessage");
        if (!val) return;
        msg.textContent = "Running E1 MergeSort + BinarySearch...";
        msg.className = "form-message";
        try {
            const res = await app.api(`/api/staff/claims/daa-lookup?claimId=${encodeURIComponent(val)}`);
            if (res.daa.found && res.claim) {
                msg.textContent = `Found ${res.claim.claim_number} (${res.claim.customer_name} · ${res.claim.status}) at sorted index ${res.daa.sortedIndex} in O(log n).`;
                msg.classList.add("success");
            } else {
                msg.textContent = `Claim ID ${val} not found across ${res.daa.totalCount} sorted claim IDs.`;
                msg.classList.add("error");
            }
        } catch (err) {
            msg.textContent = err.message;
            msg.classList.add("error");
        }
    });

    await loadDashboard();
});
