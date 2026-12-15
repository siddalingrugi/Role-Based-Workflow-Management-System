document.addEventListener("DOMContentLoaded", async () => {
    const ui = window.StaffUI;
    const app = window.ClaimsOfficerApp;

    StaffSession.bindLogout("staffLogoutButton", app.LOGIN_PAGE);
    ui.wireMobileDrawer();

    const staff = await StaffSession.requireRole("CLAIMS_OFFICER", app.LOGIN_PAGE);
    if (!staff) return;
    StaffSession.displayUser(staff);

    const tbody = ui.el("auditTableBody");
    const searchInput = ui.el("auditSearch");
    const prevBtn = ui.el("auditPrevBtn");
    const nextBtn = ui.el("auditNextBtn");
    const pageInfo = ui.el("auditPageInfo");

    let page = 1;
    let totalPages = 1;
    let timer = null;

    async function loadAudit() {
        ui.emptyRow(tbody, 9, "Loading audit history...");
        try {
            const params = new URLSearchParams({
                page,
                limit: 25,
                search: searchInput.value.trim()
            });
            const data = await app.api(`/api/staff/audit-history?${params.toString()}`);
            ui.clear(tbody);
            const items = data.auditHistory || [];
            if (!items.length) {
                ui.emptyRow(tbody, 9, "No matching audit records found.");
            } else {
                items.forEach((a) => {
                    const row = tbody.insertRow();
                    ui.addCell(row, a.audit_id);
                    ui.addCell(row, a.claim_number || `#${a.claim_id}`);
                    ui.addCell(row, a.staff_name || "Policyholder / System");
                    ui.addCell(row, a.action);
                    ui.addCell(row, a.old_value);
                    ui.addCell(row, a.new_value);
                    ui.addCell(row, a.remarks);
                    ui.addCell(row, ui.formatDateTime(a.created_at));
                    const act = row.insertCell();
                    const link = document.createElement("a");
                    link.className = "table-action-button";
                    link.style.textDecoration = "none";
                    link.href = `/staff/claim-details.html?claimId=${encodeURIComponent(a.claim_id)}`;
                    link.textContent = "Claim";
                    act.appendChild(link);
                });
            }
            totalPages = Math.max(1, data.totalPages || 1);
            pageInfo.textContent = `Page ${data.page} of ${totalPages} · ${Number(data.total || 0).toLocaleString("en-IN")} records`;
            prevBtn.disabled = data.page <= 1;
            nextBtn.disabled = data.page >= totalPages;
        } catch (err) {
            ui.emptyRow(tbody, 9, err.message);
        }
    }

    prevBtn.addEventListener("click", () => { if (page > 1) { page--; loadAudit(); } });
    nextBtn.addEventListener("click", () => { if (page < totalPages) { page++; loadAudit(); } });
    searchInput.addEventListener("input", () => {
        clearTimeout(timer);
        timer = setTimeout(() => { page = 1; loadAudit(); }, 300);
    });

    await loadAudit();
});
