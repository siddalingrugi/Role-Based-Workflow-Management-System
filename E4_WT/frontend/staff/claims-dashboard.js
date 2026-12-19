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

    await loadDashboard();
});
