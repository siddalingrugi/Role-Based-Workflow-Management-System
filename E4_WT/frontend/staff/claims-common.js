(() => {
    const ui = window.StaffUI;
    const LOGIN_PAGE = "/staff/claims-officer/login";

    async function api(url, options = {}) {
        const token = StaffSession.getToken();
        const response = await fetch(url, {
            ...options,
            headers: {
                Authorization: `Bearer ${token}`,
                ...(options.body ? { "Content-Type": "application/json" } : {}),
                ...(options.headers || {})
            },
            cache: "no-store"
        });
        const data = await response.json().catch(() => ({}));
        if (response.status === 401 || response.status === 403) {
            StaffSession.clearSession();
            window.location.replace(LOGIN_PAGE);
            throw new Error("Session expired.");
        }
        if (!response.ok || !data.success) {
            throw new Error(data.message || `Request failed (${response.status})`);
        }
        return data;
    }

    async function runTransition(claimId, endpoint, body = null) {
        return api(`/api/staff/claims/${encodeURIComponent(claimId)}/${endpoint}`, {
            method: "POST",
            body: body ? JSON.stringify(body) : undefined
        });
    }

    function getWorkflowButtons(claim, onUpdated) {
        const status = String(claim.status || "").toUpperCase();
        const container = document.createElement("div");
        container.className = "staff-inline-actions";

        const detailsLink = document.createElement("a");
        detailsLink.className = "table-action-button";
        detailsLink.style.textDecoration = "none";
        detailsLink.href = `/staff/claim-details.html?claimId=${encodeURIComponent(claim.claim_id)}`;
        detailsLink.textContent = "Details";
        container.appendChild(detailsLink);

        const addBtn = (label, variant, handler) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = `table-action-button ${variant}`.trim();
            btn.textContent = label;
            btn.addEventListener("click", async () => {
                btn.disabled = true;
                try {
                    await handler();
                } catch (err) {
                    window.alert(err.message);
                    btn.disabled = false;
                }
            });
            container.appendChild(btn);
        };

        if (status === "SUBMITTED") {
            addBtn("Start Review", "", async () => {
                await runTransition(claim.claim_id, "start-review", { remarks: "Initial review started." });
                await onUpdated();
            });
            addBtn("Send to Surveyor", "is-primary", async () => {
                if (!window.confirm(`Forward claim #${claim.claim_id} to Surveyor for assessment?`)) return;
                await runTransition(claim.claim_id, "start-investigation");
                await onUpdated();
            });
            addBtn("Request Correction", "is-warn", async () => {
                const remarks = window.prompt("Enter correction remarks for the policyholder:");
                if (!remarks || !remarks.trim()) return;
                await runTransition(claim.claim_id, "request-correction", { remarks: remarks.trim() });
                await onUpdated();
            });
        } else if (status === "UNDER_REVIEW") {
            addBtn("Send to Surveyor", "is-primary", async () => {
                if (!window.confirm(`Forward claim #${claim.claim_id} to Surveyor?`)) return;
                await runTransition(claim.claim_id, "start-investigation");
                await onUpdated();
            });
            addBtn("Request Correction", "is-warn", async () => {
                const remarks = window.prompt("Enter correction remarks for the policyholder:");
                if (!remarks || !remarks.trim()) return;
                await runTransition(claim.claim_id, "request-correction", { remarks: remarks.trim() });
                await onUpdated();
            });
            addBtn("To Doc Review", "", async () => {
                await runTransition(claim.claim_id, "skip-to-documents", { remarks: "Proceeding to repair document review." });
                await onUpdated();
            });
        } else if (status === "ASSESSED") {
            addBtn("Advance to Doc Review", "is-primary", async () => {
                await runTransition(claim.claim_id, "advance-to-final-review");
                await onUpdated();
            });
        } else if (status === "REPAIR_DOCUMENTS_PENDING") {
            addBtn("Confirm Documents", "is-primary", async () => {
                await runTransition(claim.claim_id, "confirm-documents", { remarks: "Document review confirmed for final decision." });
                await onUpdated();
            });
            addBtn("Request Info", "is-warn", async () => {
                const remarks = window.prompt("Specify additional information required:");
                if (!remarks || !remarks.trim()) return;
                await runTransition(claim.claim_id, "request-additional-info", { remarks: remarks.trim() });
                await onUpdated();
            });
        } else if (status === "CLAIMS_OFFICER_REVIEW") {
            addBtn("Approve", "is-primary", async () => {
                const defaultReserve = claim.estimated_repair_cost || claim.claimed_amount || "";
                const reserveInput = window.prompt(
                    `Approve claim #${claim.claim_id}. Optional Reserve Amount (leave blank for ${defaultReserve}):`,
                    defaultReserve ? String(defaultReserve) : ""
                );
                if (reserveInput === null) return;
                const payload = {
                    next_status: "APPROVED",
                    remarks: "Claim approved after Claims Officer final review."
                };
                if (reserveInput.trim()) payload.reserve_amount = Number(reserveInput.trim());
                await runTransition(claim.claim_id, "decision", payload);
                await onUpdated();
            });
            addBtn("Reject", "is-danger", async () => {
                const remarks = window.prompt("Enter mandatory rejection remarks:");
                if (!remarks || !remarks.trim()) return;
                await runTransition(claim.claim_id, "decision", {
                    next_status: "REJECTED",
                    remarks: remarks.trim()
                });
                await onUpdated();
            });
        } else if (status === "REJECTED") {
            addBtn("Close Claim", "is-danger", async () => {
                if (!window.confirm(`Close rejected claim #${claim.claim_id}?`)) return;
                await runTransition(claim.claim_id, "close", { remarks: "Rejected claim closed." });
                await onUpdated();
            });
        }

        return container;
    }

    function renderClaimsTable(tbody, claims, onUpdated, colspan = 7) {
        ui.clear(tbody);
        if (!claims.length) {
            ui.emptyRow(tbody, colspan, "No matching claims found.");
            return;
        }
        claims.forEach((claim) => {
            const row = tbody.insertRow();
            ui.addCell(row, claim.claim_number || `#${claim.claim_id}`);
            ui.addCell(row, claim.customer_name || "Not available");
            ui.addCell(row, claim.policy_number || "Not available");
            ui.addCell(row, ui.formatDate(claim.loss_date));
            ui.addCell(row, ui.formatCurrency(claim.claimed_amount));
            ui.addCell(row, ui.statusBadge(claim.status), true);
            ui.addCell(row, getWorkflowButtons(claim, onUpdated), true);
        });
    }

    async function initQueuePage({ statuses, countElId, pageSize = 25 }) {
        StaffSession.bindLogout("staffLogoutButton", LOGIN_PAGE);
        ui.wireMobileDrawer();

        const staff = await StaffSession.requireRole("CLAIMS_OFFICER", LOGIN_PAGE);
        if (!staff) return;
        StaffSession.displayUser(staff);

        const tbody = ui.el("claimsTableBody");
        const searchInput = ui.el("claimSearch");
        const resultCount = ui.el("claimsResultCount");
        const prevBtn = ui.el("previousPageBtn");
        const nextBtn = ui.el("nextPageBtn");
        const pageInfo = ui.el("pageInfoText");

        let currentPage = 1;
        let totalPages = 1;
        let timer = null;

        async function loadQueue() {
            ui.emptyRow(tbody, 7, "Loading claims...");
            if (prevBtn) prevBtn.disabled = true;
            if (nextBtn) nextBtn.disabled = true;

            try {
                const params = new URLSearchParams({
                    page: currentPage,
                    limit: pageSize,
                    search: searchInput ? searchInput.value.trim() : "",
                    statuses: statuses.join(",")
                });
                const res = await api(`/api/staff/claims?${params.toString()}`);

                totalPages = Math.max(1, res.totalPages || 1);
                currentPage = res.page || 1;
                if (countElId && ui.el(countElId)) {
                    ui.el(countElId).textContent = Number(res.count || 0).toLocaleString("en-IN");
                }

                renderClaimsTable(tbody, res.claims || [], loadQueue, 7);

                if (resultCount) {
                    resultCount.textContent = `Showing ${(res.claims || []).length} of ${Number(res.count || 0).toLocaleString("en-IN")} matching claims`;
                }
                if (pageInfo) pageInfo.textContent = `Page ${currentPage} of ${totalPages}`;
                if (prevBtn) prevBtn.disabled = currentPage <= 1;
                if (nextBtn) nextBtn.disabled = currentPage >= totalPages;
            } catch (err) {
                ui.emptyRow(tbody, 7, err.message);
                if (resultCount) resultCount.textContent = err.message;
            }
        }

        if (prevBtn) prevBtn.addEventListener("click", () => { if (currentPage > 1) { currentPage--; loadQueue(); } });
        if (nextBtn) nextBtn.addEventListener("click", () => { if (currentPage < totalPages) { currentPage++; loadQueue(); } });
        if (searchInput) {
            searchInput.addEventListener("input", () => {
                clearTimeout(timer);
                timer = setTimeout(() => { currentPage = 1; loadQueue(); }, 300);
            });
        }
        const resetBtn = ui.el("resetFiltersButton");
        if (resetBtn) {
            resetBtn.addEventListener("click", () => {
                if (searchInput) searchInput.value = "";
                currentPage = 1;
                loadQueue();
            });
        }

        await loadQueue();
    }

    window.ClaimsOfficerApp = {
        LOGIN_PAGE,
        api,
        runTransition,
        getWorkflowButtons,
        renderClaimsTable,
        initQueuePage
    };
})();
