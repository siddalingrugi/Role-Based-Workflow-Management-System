document.addEventListener("DOMContentLoaded", async () => {
    const ui = window.StaffUI;
    const loginUrl = "/staff/finance/login";

    StaffSession.bindLogout("staffLogoutButton", loginUrl);
    ui.wireMobileDrawer();

    const user = await StaffSession.requireRole("FINANCE_OFFICER", loginUrl);
    if (!user) return;
    StaffSession.displayUser(user);

    const token = StaffSession.getToken();
    const api = async (url, options = {}) => {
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
            window.location.replace(loginUrl);
            throw new Error("Session expired.");
        }
        if (!response.ok || !data.success) {
            throw new Error(data.message || `Request failed (${response.status})`);
        }
        return data;
    };

    // Populate profile
    ui.el("financeProfileName").textContent = user.full_name || "Finance Officer";
    ui.el("financeProfileUsername").textContent = user.username || "—";
    ui.el("financeProfileId").textContent = user.staff_id || "—";
    ui.el("financePaidOn").value = new Date().toISOString().slice(0, 10);

    // Section Navigation
    const sectionTitles = {
        "finance-overview": "Finance Overview",
        "approved-claims": "Approved Claims",
        "record-payment": "Claim Payment Processing",
        "payment-history": "Payment History",
        "claim-payment-details": "Claim Payment Details",
        "finance-profile": "Finance Profile"
    };

    function activateSection(sectionId) {
        const target = sectionTitles[sectionId] ? sectionId : "finance-overview";
        document.querySelectorAll(".staff-section-view").forEach((sec) => {
            sec.hidden = sec.id !== target;
        });
        document.querySelectorAll("#financeNavigation a").forEach((link) => {
            link.classList.toggle("active", link.dataset.section === target);
        });
        ui.el("financePageTitle").textContent = sectionTitles[target];
        ui.el("financeBreadcrumb").textContent = `Staff Portal / Finance Officer / ${sectionTitles[target]}`;
    }

    document.querySelectorAll("#financeNavigation a[data-section]").forEach((link) => {
        link.addEventListener("click", (e) => {
            e.preventDefault();
            const sec = link.dataset.section;
            history.replaceState(null, "", `#${sec}`);
            activateSection(sec);
        });
    });

    let approvedClaims = [];
    let historyPage = 1;
    let historyTotalPages = 1;

    function updateSelectedBalancePreview() {
        const selectedId = ui.el("financeClaimSelect").value;
        const card = ui.el("selectedBalanceCard");
        const claim = approvedClaims.find((c) => String(c.claim_id) === String(selectedId));
        if (!claim) {
            card.hidden = true;
            ui.clear(card);
            return;
        }
        card.hidden = false;
        ui.clear(card);
        const grid = ui.createDetailGrid([
            ["Selected Claim", `${claim.claim_number} (#${claim.claim_id})`],
            ["Policyholder", claim.customer_name],
            ["Claim Amount", ui.formatCurrency(claim.claim_amount)],
            ["Reserve Target", ui.formatCurrency(claim.target_amount || claim.reserve_amount || claim.claim_amount)],
            ["Previously Paid", ui.formatCurrency(claim.paid_total)],
            ["Remaining Balance", ui.formatCurrency(claim.outstanding_amount)]
        ]);
        card.appendChild(grid);
        ui.el("financePayAmount").max = String(Number(claim.outstanding_amount || 0).toFixed(2));
    }

    function renderApprovedClaims() {
        const body = ui.el("financeClaimsTable");
        const select = ui.el("financeClaimSelect");
        ui.clear(body);
        ui.clear(select);

        const defaultOpt = document.createElement("option");
        defaultOpt.value = "";
        defaultOpt.textContent = "Select an eligible approved claim";
        select.appendChild(defaultOpt);

        const search = ui.el("financeClaimSearch").value.trim().toLowerCase();
        const statusFilter = ui.el("financeClaimStatusFilter").value;

        const filtered = approvedClaims.filter((c) => {
            const matchStatus = !statusFilter || String(c.workflow_status) === statusFilter;
            const matchSearch =
                !search ||
                [c.claim_number, c.claim_id, c.policy_number, c.customer_name]
                    .some((v) => String(v || "").toLowerCase().includes(search));
            return matchStatus && matchSearch;
        });

        approvedClaims.forEach((claim) => {
            const option = document.createElement("option");
            option.value = claim.claim_id;
            option.textContent = `${claim.claim_number || `Claim #${claim.claim_id}`} · ${claim.customer_name} (Bal: ${ui.formatCurrency(claim.outstanding_amount)})`;
            select.appendChild(option);
        });

        if (!filtered.length) {
            ui.emptyRow(body, 9, "No approved claims with an outstanding balance match your filter.");
            ui.el("financeClaimsMessage").textContent = "Claims appear here once a Claims Officer transitions them to APPROVED.";
            return;
        }

        ui.el("financeClaimsMessage").textContent = `${filtered.length} eligible claim(s) ready for payment.`;
        filtered.forEach((claim) => {
            const row = body.insertRow();
            ui.addCell(row, claim.claim_number || `#${claim.claim_id}`);
            ui.addCell(row, claim.policy_number);
            ui.addCell(row, claim.customer_name);
            ui.addCell(row, ui.formatCurrency(claim.claim_amount));
            ui.addCell(row, ui.formatCurrency(claim.reserve_amount));
            ui.addCell(row, ui.formatCurrency(claim.paid_total));
            ui.addCell(row, ui.formatCurrency(claim.outstanding_amount));
            ui.addCell(row, ui.statusBadge(claim.workflow_status), true);

            const actCell = row.insertCell();
            const actions = document.createElement("div");
            actions.className = "staff-inline-actions";

            const payBtn = document.createElement("button");
            payBtn.type = "button";
            payBtn.className = "table-action-button is-primary";
            payBtn.textContent = "Pay";
            payBtn.addEventListener("click", () => {
                activateSection("record-payment");
                history.replaceState(null, "", "#record-payment");
                select.value = String(claim.claim_id);
                ui.el("financePayAmount").value = Number(claim.outstanding_amount || 0).toFixed(2);
                ui.el("financePayee").value = "policyholder";
                updateSelectedBalancePreview();
            });

            const detBtn = document.createElement("button");
            detBtn.type = "button";
            detBtn.className = "table-action-button";
            detBtn.textContent = "Details";
            detBtn.addEventListener("click", () => loadClaimPaymentDetails(claim.claim_id));

            actions.append(payBtn, detBtn);
            actCell.appendChild(actions);
        });
    }

    async function loadPaymentHistory() {
        const params = new URLSearchParams({
            page: historyPage,
            limit: 25,
            search: ui.el("financePaymentSearch").value.trim(),
            method: ui.el("financeMethodFilter").value
        });
        const data = await api(`/api/finance/reimbursements?${params.toString()}`);
        const body = ui.el("financePaymentsTable");
        ui.clear(body);

        const records = data.reimbursements || [];
        if (!records.length) {
            ui.emptyRow(body, 8, "No matching payment records found.");
        } else {
            records.forEach((item) => {
                const row = body.insertRow();
                ui.addCell(row, item.payment_id);
                ui.addCell(row, item.claim_number || item.claim_id);
                ui.addCell(row, item.customer_name);
                ui.addCell(row, ui.formatDate(item.paid_on));
                ui.addCell(row, ui.formatCurrency(item.amount));
                ui.addCell(row, item.payee);
                ui.addCell(row, String(item.method || "").replaceAll("_", " "));
                const actCell = row.insertCell();
                const btn = document.createElement("button");
                btn.type = "button";
                btn.className = "table-action-button";
                btn.textContent = "Claim Ledger";
                btn.addEventListener("click", () => loadClaimPaymentDetails(item.claim_id));
                actCell.appendChild(btn);
            });
        }

        historyTotalPages = Math.max(1, data.totalPages || 1);
        ui.el("financeHistoryPageInfo").textContent = `Page ${data.page} of ${historyTotalPages} · ${Number(data.total || 0).toLocaleString("en-IN")} records`;
        ui.el("financeHistoryPrev").disabled = data.page <= 1;
        ui.el("financeHistoryNext").disabled = data.page >= historyTotalPages;
    }

    async function loadClaimPaymentDetails(claimId) {
        activateSection("claim-payment-details");
        history.replaceState(null, "", "#claim-payment-details");
        ui.el("financeDetailClaimId").value = claimId;

        const host = ui.el("financeDetailContainer");
        host.innerHTML = '<div class="vicms-loading-box">Loading claim payment details...</div>';

        try {
            const data = await api(`/api/finance/claims/${encodeURIComponent(claimId)}`);
            const { claim, payments, assessment } = data;
            ui.clear(host);

            const target = Number(claim.target_amount || claim.reserve_amount || claim.claim_amount || 0);
            const paid = Number(claim.paid_total || 0);
            const pct = target > 0 ? Math.min(100, Math.round((paid / target) * 100)) : 0;

            const meterCard = document.createElement("div");
            meterCard.className = "staff-os-card";
            meterCard.style.marginBottom = "18px";
            const mTitle = document.createElement("h3");
            mTitle.textContent = `${claim.claim_number} Settlement Progress (${pct}% Paid)`;
            const meter = document.createElement("div");
            meter.className = "vicms-meter";
            const fill = document.createElement("div");
            fill.className = "vicms-meter-fill";
            fill.style.width = `${pct}%`;
            meter.appendChild(fill);
            const mNote = document.createElement("p");
            mNote.style.margin = "6px 0 0";
            mNote.style.fontSize = "13px";
            mNote.textContent = `Paid ${ui.formatCurrency(paid)} of ${ui.formatCurrency(target)} target · Remaining Balance: ${ui.formatCurrency(claim.outstanding_amount)}`;
            meterCard.append(mTitle, meter, mNote);
            host.appendChild(meterCard);

            host.appendChild(
                ui.createDetailGrid([
                    ["Claim Number", claim.claim_number],
                    ["Policyholder", claim.customer_name],
                    ["Policy Number", claim.policy_number],
                    ["Vehicle", `${claim.make} ${claim.model} (${claim.model_year})`],
                    ["Workflow Status", claim.current_workflow],
                    ["Claimed Amount", ui.formatCurrency(claim.claim_amount)],
                    ["Reserve Amount", ui.formatCurrency(claim.reserve_amount)],
                    ["Cumulative Paid", ui.formatCurrency(claim.paid_total)],
                    ["Remaining Balance", ui.formatCurrency(claim.outstanding_amount)],
                    ["Surveyor Repair Estimate", assessment ? ui.formatCurrency(assessment.estimated_repair_cost) : "No assessment"]
                ])
            );

            const payTitle = document.createElement("h3");
            payTitle.textContent = `Recorded Payments (${(payments || []).length})`;
            host.appendChild(payTitle);

            if (!payments || !payments.length) {
                const empty = document.createElement("div");
                empty.className = "vicms-empty-box";
                empty.innerHTML = "<strong>No payments recorded yet</strong>";
                host.appendChild(empty);
            } else {
                const wrap = document.createElement("div");
                wrap.className = "admin-table-container";
                const table = document.createElement("table");
                table.className = "admin-data-table";
                table.innerHTML = "<thead><tr><th>Payment ID</th><th>Paid On</th><th>Amount</th><th>Payee</th><th>Method</th></tr></thead>";
                const tbody = table.createTBody();
                payments.forEach((p) => {
                    const row = tbody.insertRow();
                    [p.payment_id, ui.formatDate(p.paid_on), ui.formatCurrency(p.amount), p.payee, String(p.method || "").replaceAll("_", " ")].forEach((v) =>
                        ui.addCell(row, v)
                    );
                });
                wrap.appendChild(table);
                host.appendChild(wrap);
            }
        } catch (err) {
            host.innerHTML = `<div class="vicms-alert is-error">${err.message}</div>`;
        }
    }

    async function loadAllData() {
        ui.el("financeDataMessage").textContent = "";
        const [overview, claims] = await Promise.all([
            api("/api/finance/overview"),
            api("/api/finance/approved-claims")
        ]);

        const s = overview.statistics;
        ui.el("financeApprovedCount").textContent = s.approvedClaims.toLocaleString("en-IN");
        ui.el("financeTotalOutstanding").textContent = ui.formatCurrency(s.totalOutstanding);
        ui.el("financePaymentCount").textContent = s.paymentRecords.toLocaleString("en-IN");
        ui.el("financePaidClaims").textContent = `Across ${s.claimsWithPayments.toLocaleString("en-IN")} claims`;
        ui.el("financeTotalPaid").textContent = ui.formatCurrency(s.totalPaid);

        const pill = ui.el("financeNotifPill");
        pill.textContent = `Pending payouts: ${s.approvedClaims}`;
        pill.className = `staff-notif-pill ${s.approvedClaims > 0 ? "is-warn" : ""}`;

        ui.renderBarChart(
            ui.el("financeMethodChart"),
            (overview.byMethod || []).map((m) => ({
                label: String(m.method || "unknown").replaceAll("_", " "),
                value: Number(m.total_amount || 0)
            })),
            (v) => ui.formatCurrency(v)
        );

        approvedClaims = claims.claims || [];
        renderApprovedClaims();
        updateSelectedBalancePreview();
        await loadPaymentHistory();
    }

    ui.el("financeClaimSelect").addEventListener("change", updateSelectedBalancePreview);
    ui.el("financeClaimSearch").addEventListener("input", renderApprovedClaims);
    ui.el("financeClaimStatusFilter").addEventListener("change", renderApprovedClaims);
    ui.el("financeRefreshButton").addEventListener("click", () => loadAllData().catch(showError));

    let histTimer;
    ui.el("financePaymentSearch").addEventListener("input", () => {
        clearTimeout(histTimer);
        historyPage = 1;
        histTimer = setTimeout(() => loadPaymentHistory().catch(showError), 250);
    });
    ui.el("financeMethodFilter").addEventListener("change", () => {
        historyPage = 1;
        loadPaymentHistory().catch(showError);
    });
    ui.el("financeHistoryPrev").addEventListener("click", () => {
        if (historyPage > 1) {
            historyPage -= 1;
            loadPaymentHistory().catch(showError);
        }
    });
    ui.el("financeHistoryNext").addEventListener("click", () => {
        if (historyPage < historyTotalPages) {
            historyPage += 1;
            loadPaymentHistory().catch(showError);
        }
    });

    ui.el("financeLoadDetailBtn").addEventListener("click", () => {
        const id = ui.el("financeDetailClaimId").value.trim();
        if (id) loadClaimPaymentDetails(id);
    });

    ui.el("financeDaaLookupBtn").addEventListener("click", async () => {
        const id = ui.el("financeDetailClaimId").value.trim();
        const msg = ui.el("financeDaaMsg");
        if (!id) return;
        msg.textContent = "Running E1 Merge Sort + Binary Search across finance-eligible claims...";
        msg.className = "form-message";
        try {
            const res = await api(`/api/finance/claims/daa-lookup?claimId=${encodeURIComponent(id)}`);
            if (res.daa.found && res.claim) {
                msg.textContent = `Claim ${res.claim.claim_number} (${res.claim.workflow_status}) verified at sorted index ${res.daa.sortedIndex} across ${res.daa.totalCount} finance claims. Outstanding: ${ui.formatCurrency(res.claim.outstanding_amount)}.`;
                msg.classList.add("success");
                loadClaimPaymentDetails(id);
            } else {
                msg.textContent = `Claim ID ${id} is not in APPROVED / REIMBURSEMENT_RECORDED / CLOSED finance records (${res.daa.totalCount} sorted IDs checked).`;
                msg.classList.add("error");
            }
        } catch (err) {
            msg.textContent = err.message;
            msg.classList.add("error");
        }
    });

    ui.el("financePaymentForm").addEventListener("submit", async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const button = form.querySelector("button[type=submit]");
        const message = ui.el("financePaymentMessage");
        const confirmBox = ui.el("financeConfirmationBox");
        confirmBox.hidden = true;

        const values = Object.fromEntries(new FormData(form).entries());
        const claimId = values.claim_id;
        delete values.claim_id;

        if (!claimId) {
            message.textContent = "Please select an approved claim.";
            message.className = "form-message error";
            return;
        }

        button.disabled = true;
        message.textContent = "Processing payment transaction...";
        message.className = "form-message";

        try {
            const result = await api(`/api/finance/${encodeURIComponent(claimId)}/reimbursements`, {
                method: "POST",
                body: JSON.stringify(values)
            });
            message.textContent = result.message;
            message.classList.add("success");

            confirmBox.hidden = false;
            confirmBox.className = "vicms-alert is-success";
            confirmBox.textContent = `Payment #${result.payment_id} confirmed · Paid ${ui.formatCurrency(result.amount)} via ${String(result.method).replaceAll("_", " ")} · Cumulative Paid: ${ui.formatCurrency(result.paid_total)} · Remaining Balance: ${ui.formatCurrency(result.outstanding_amount)} · Status: ${result.workflow_status}`;

            form.reset();
            ui.el("financePaidOn").value = new Date().toISOString().slice(0, 10);
            await loadAllData();
        } catch (error) {
            message.textContent = error.message;
            message.classList.add("error");
        } finally {
            button.disabled = false;
        }
    });

    function showError(error) {
        console.error(error);
        ui.el("financeDataMessage").textContent = error.message;
    }

    const hashSection = location.hash ? location.hash.slice(1) : "finance-overview";
    activateSection(hashSection);
    try {
        await loadAllData();
    } catch (error) {
        showError(error);
    }
});
