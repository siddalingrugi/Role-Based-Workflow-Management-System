document.addEventListener("DOMContentLoaded", async () => {
    const ui = window.StaffUI;
    const loginUrl = "/staff/admin/login";

    StaffSession.bindLogout("adminLogoutButton", loginUrl);
    ui.wireMobileDrawer();

    const user = await StaffSession.requireRole("ADMIN", loginUrl);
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
    ui.el("profileName").textContent = user.full_name || "Administrator";
    ui.el("profileUsername").textContent = user.username || "—";
    ui.el("profileStaffId").textContent = user.staff_id || "—";
    ui.el("profileRole").textContent = user.role;
    ui.el("adminApiStatus").textContent = "Connected";

    // Section navigation
    const sectionTitles = {
        overview: "Administrator Overview",
        "staff-management": "Staff Management",
        "customer-management": "Policyholder Management",
        "policy-management": "Policy Management",
        "vehicle-management": "Vehicle Management",
        "claim-management": "Claim Management",
        "assessment-overview": "Assessment Overview",
        "payment-overview": "Payment Overview",
        "audit-history": "Audit History",
        "kaggle-dataset": "Kaggle Dataset Analytics",
        "os-monitor": "OS Engine Monitor",
        "admin-profile": "Administrator Profile"
    };

    const loadedFlags = {};

    function activateSection(sectionId) {
        const target = sectionTitles[sectionId] ? sectionId : "overview";
        document.querySelectorAll(".staff-section-view").forEach((sec) => {
            sec.hidden = sec.id !== target;
        });
        document.querySelectorAll("#adminNavigation a").forEach((link) => {
            link.classList.toggle("active", link.dataset.section === target);
        });
        ui.el("adminPageTitle").textContent = sectionTitles[target];
        ui.el("adminBreadcrumb").textContent = `Staff Portal / Admin / ${sectionTitles[target]}`;

        if (target === "customer-management" && !loadedFlags.customers) loadCustomers().catch(handleSectionErr);
        if (target === "policy-management" && !loadedFlags.policies) loadPolicies().catch(handleSectionErr);
        if (target === "vehicle-management" && !loadedFlags.vehicles) loadVehicles().catch(handleSectionErr);
        if (target === "claim-management" && !loadedFlags.claims) loadClaims().catch(handleSectionErr);
        if (target === "assessment-overview" && !loadedFlags.assessments) loadAssessments().catch(handleSectionErr);
        if (target === "payment-overview" && !loadedFlags.payments) loadPayments().catch(handleSectionErr);
        if (target === "audit-history" && !loadedFlags.audit) loadAudit().catch(handleSectionErr);
        if (target === "os-monitor") loadOsMonitor().catch(handleSectionErr);
        if (target === "admin-profile" && !loadedFlags.daa) loadDaaSummary().catch(handleSectionErr);
    }

    document.querySelectorAll("#adminNavigation a[data-section]").forEach((link) => {
        link.addEventListener("click", (e) => {
            e.preventDefault();
            const sec = link.dataset.section;
            history.replaceState(null, "", `#${sec}`);
            activateSection(sec);
        });
    });

    function handleSectionErr(err) {
        console.error(err);
        ui.el("adminOverviewError").textContent = err.message;
    }

    // 1. OVERVIEW & STAFF
    let allStaff = [];
    async function loadOverview() {
        const data = await api("/api/admin/overview");
        const s = data.statistics;
        ui.el("adminTotalStaff").textContent = s.totalStaff.toLocaleString("en-IN");
        ui.el("adminActiveStaff").textContent = `${s.activeStaff.toLocaleString("en-IN")} active accounts`;
        ui.el("adminTotalCustomers").textContent = s.totalCustomers.toLocaleString("en-IN");
        ui.el("adminTotalPolicies").textContent = s.totalPolicies.toLocaleString("en-IN");
        ui.el("adminTotalVehicles").textContent = s.totalVehicles.toLocaleString("en-IN");
        ui.el("adminTotalClaims").textContent = s.totalClaims.toLocaleString("en-IN");
        ui.el("adminPendingClaims").textContent = Number(s.pendingClaims || 0).toLocaleString("en-IN");
        ui.el("adminApprovedClaims").textContent = Number(s.approvedClaims || 0).toLocaleString("en-IN");
        ui.el("adminRejectedClaims").textContent = Number(s.rejectedClaims || 0).toLocaleString("en-IN");
        ui.el("adminTotalAssessments").textContent = s.totalAssessments.toLocaleString("en-IN");
        ui.el("adminTotalPayments").textContent = s.totalPayments.toLocaleString("en-IN");
        ui.el("adminTotalPaidAmount").textContent = `Total ${ui.formatCurrency(s.totalPaidAmount)}`;

        const auditHost = ui.el("adminRecentAuditList");
        ui.clear(auditHost);
        const recentAudit = data.recentAudit || [];
        if (!recentAudit.length) {
            auditHost.textContent = "No audit events recorded yet.";
        } else {
            recentAudit.forEach((ah) => {
                const row = document.createElement("div");
                row.className = "vicms-alert is-info";
                row.style.margin = "8px 0";
                row.textContent = `${ah.claim_number || `#${ah.claim_id}`} · ${ah.action} (${ah.old_value || "—"} → ${ah.new_value || "—"}) · ${ah.staff_name || "System"} · ${ui.formatDateTime(ah.created_at)}`;
                auditHost.appendChild(row);
            });
        }

        const recentClaimsHost = ui.el("adminRecentClaimsList");
        ui.clear(recentClaimsHost);
        const recentClaims = data.recentClaims || [];
        if (!recentClaims.length) {
            recentClaimsHost.textContent = "No recent claims.";
        } else {
            recentClaims.forEach((c) => {
                const row = document.createElement("div");
                row.className = "vicms-alert is-info";
                row.style.margin = "8px 0";
                row.textContent = `${c.claim_number} · ${c.customer_name} · ${c.peril} · ${ui.formatCurrency(c.claim_amount)} · ${c.current_workflow}`;
                recentClaimsHost.appendChild(row);
            });
        }

        ui.renderBarChart(
            ui.el("adminWorkflowChart"),
            (data.workflowStatuses || []).map((item) => ({
                label: String(item.status || "UNKNOWN").replaceAll("_", " "),
                count: Number(item.total)
            }))
        );

        ui.renderBarChart(
            ui.el("adminLegacyChart"),
            (data.claimStatuses || []).map((item) => ({
                label: String(item.status || "unknown"),
                count: Number(item.total)
            }))
        );

        allStaff = data.staff || [];
        renderStaffTable();
    }

    function renderStaffTable() {
        const tbody = ui.el("adminStaffTable");
        ui.clear(tbody);
        const search = ui.el("staffSearch").value.trim().toLowerCase();
        const roleFilter = ui.el("staffRoleFilter").value;
        const statusFilter = ui.el("staffStatusFilter").value;

        const filtered = allStaff.filter((st) => {
            const matchSearch =
                !search ||
                [st.staff_id, st.full_name, st.username, st.staff_role]
                    .some((v) => String(v || "").toLowerCase().includes(search));
            const matchRole = !roleFilter || String(st.staff_role).toUpperCase() === roleFilter;
            const matchStatus = !statusFilter || String(st.account_status).toLowerCase() === statusFilter;
            return matchSearch && matchRole && matchStatus;
        });

        if (!filtered.length) return ui.emptyRow(tbody, 7, "No matching staff accounts found.");

        filtered.forEach((staff) => {
            const row = tbody.insertRow();
            ui.addCell(row, staff.staff_id);
            ui.addCell(row, staff.full_name);
            ui.addCell(row, staff.username);
            ui.addCell(row, staff.staff_role);
            ui.addCell(row, ui.statusBadge(staff.account_status), true);
            ui.addCell(row, ui.formatDate(staff.created_at));

            const actionCell = row.insertCell();
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = `table-action-button ${staff.account_status === "active" ? "is-danger" : "is-primary"}`;
            btn.textContent = staff.account_status === "active" ? "Deactivate" : "Activate";
            btn.disabled = Number(staff.staff_id) === Number(user.staff_id) && staff.account_status === "active";
            btn.addEventListener("click", async () => {
                const next = staff.account_status === "active" ? "inactive" : "active";
                if (!window.confirm(`${next === "inactive" ? "Deactivate" : "Activate"} ${staff.username}?`)) return;
                btn.disabled = true;
                try {
                    await api(`/api/admin/staff/${staff.staff_id}/status`, {
                        method: "PATCH",
                        body: JSON.stringify({ account_status: next })
                    });
                    await loadOverview();
                } catch (err) {
                    window.alert(err.message);
                    btn.disabled = false;
                }
            });
            actionCell.appendChild(btn);
        });
    }

    ui.el("staffSearch").addEventListener("input", renderStaffTable);
    ui.el("staffRoleFilter").addEventListener("change", renderStaffTable);
    ui.el("staffStatusFilter").addEventListener("change", renderStaffTable);

    ui.el("adminCreateStaffForm").addEventListener("submit", async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const btn = form.querySelector("button[type=submit]");
        const msg = ui.el("adminCreateStaffMessage");
        btn.disabled = true;
        msg.textContent = "Creating account...";
        msg.className = "form-message";
        const values = Object.fromEntries(new FormData(form).entries());
        try {
            const res = await api("/api/admin/staff", {
                method: "POST",
                body: JSON.stringify(values)
            });
            msg.textContent = `${res.staff.full_name} created (${res.staff.staff_role}).`;
            msg.classList.add("success");
            form.reset();
            await loadOverview();
        } catch (err) {
            msg.textContent = err.message;
            msg.classList.add("error");
        } finally {
            btn.disabled = false;
        }
    });

    // 3. POLICYHOLDERS
    let customerPage = 1;
    async function loadCustomers() {
        loadedFlags.customers = true;
        const params = new URLSearchParams({
            page: customerPage,
            limit: 25,
            search: ui.el("customerSearch").value.trim(),
            creditBand: ui.el("customerCreditFilter").value
        });
        const data = await api(`/api/admin/customers?${params.toString()}`);
        const tbody = ui.el("adminCustomerTable");
        ui.clear(tbody);
        if (!data.customers.length) ui.emptyRow(tbody, 9, "No policyholders match this search.");
        data.customers.forEach((c) => {
            const row = tbody.insertRow();
            [
                c.policyholder_id,
                c.full_name,
                ui.formatDate(c.date_of_birth),
                c.city,
                c.state,
                c.zip_code,
                ui.formatDate(c.licensed_since),
                c.credit_band
            ].forEach((val) => ui.addCell(row, val));

            const actCell = row.insertCell();
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "table-action-button";
            btn.textContent = "Inspect";
            btn.addEventListener("click", () => openCustomerModal(c.policyholder_id));
            actCell.appendChild(btn);
        });
        ui.el("customerPageInfo").textContent = `Page ${data.page} of ${data.totalPages} · ${data.total.toLocaleString("en-IN")} records`;
        ui.el("customerPrev").disabled = data.page <= 1;
        ui.el("customerNext").disabled = data.page >= data.totalPages;
    }

    async function openCustomerModal(policyholderId) {
        const modal = ui.el("adminClaimModal");
        const body = ui.el("adminModalBody");
        ui.el("adminModalTitle").textContent = `Policyholder #${policyholderId} Linked Records`;
        body.innerHTML = '<div class="vicms-loading-box">Loading policyholder policies, vehicles, and claims...</div>';
        modal.hidden = false;

        try {
            const data = await api(`/api/admin/customers/${encodeURIComponent(policyholderId)}`);
            const { policyholder, policies, vehicles, claims } = data;
            ui.clear(body);

            body.appendChild(
                ui.createDetailGrid([
                    ["Policyholder ID", policyholder.policyholder_id],
                    ["Full Name", policyholder.full_name],
                    ["Date of Birth", ui.formatDate(policyholder.date_of_birth)],
                    ["Location", `${policyholder.city}, ${policyholder.state} ${policyholder.zip_code}`],
                    ["Licensed Since", ui.formatDate(policyholder.licensed_since)],
                    ["Credit Band", policyholder.credit_band]
                ])
            );

            const pTitle = document.createElement("h3");
            pTitle.textContent = `Linked Policies (${(policies || []).length})`;
            body.appendChild(pTitle);
            if (!policies || !policies.length) {
                const p = document.createElement("p");
                p.textContent = "No linked policies.";
                body.appendChild(p);
            } else {
                policies.forEach((p) => {
                    body.appendChild(
                        ui.createDetailGrid([
                            ["Policy #", p.policy_number],
                            ["Status", p.status],
                            ["Coverage", p.coverage],
                            ["Deductible", ui.formatCurrency(p.deductible)],
                            ["Premium", ui.formatCurrency(p.annual_premium)],
                            ["Period", `${ui.formatDate(p.start_date)} – ${ui.formatDate(p.end_date)}`],
                            ["Vehicle", `${p.make} ${p.model} (${p.model_year})`]
                        ])
                    );
                });
            }

            const vTitle = document.createElement("h3");
            vTitle.textContent = `Linked Vehicles (${(vehicles || []).length})`;
            body.appendChild(vTitle);
            if (!vehicles || !vehicles.length) {
                const p = document.createElement("p");
                p.textContent = "No linked vehicles.";
                body.appendChild(p);
            } else {
                vehicles.forEach((v) => {
                    body.appendChild(
                        ui.createDetailGrid([
                            ["Vehicle ID", v.vehicle_id],
                            ["VIN", v.vin],
                            ["Make / Model", `${v.make} ${v.model} (${v.model_year})`],
                            ["Body Type", v.body_type],
                            ["Market Value", ui.formatCurrency(v.market_value)]
                        ])
                    );
                });
            }

            const cTitle = document.createElement("h3");
            cTitle.textContent = `Claim History (${(claims || []).length})`;
            body.appendChild(cTitle);
            if (!claims || !claims.length) {
                const p = document.createElement("p");
                p.textContent = "No claims filed by this policyholder.";
                body.appendChild(p);
            } else {
                claims.forEach((c) => {
                    body.appendChild(
                        ui.createDetailGrid([
                            ["Claim #", c.claim_number],
                            ["Policy #", c.policy_number],
                            ["Workflow Status", c.current_workflow],
                            ["Peril", c.peril],
                            ["Loss Date", ui.formatDate(c.loss_date)],
                            ["Claimed", ui.formatCurrency(c.claim_amount)],
                            ["Paid", ui.formatCurrency(c.paid_total)]
                        ])
                    );
                });
            }
        } catch (err) {
            body.innerHTML = `<div class="vicms-alert is-error">${err.message}</div>`;
        }
    }

    // 4. POLICIES
    let policyPage = 1;
    async function loadPolicies() {
        loadedFlags.policies = true;
        const params = new URLSearchParams({
            page: policyPage,
            limit: 25,
            search: ui.el("policySearch").value.trim(),
            status: ui.el("policyStatusFilter").value,
            coverage: ui.el("policyCoverageFilter").value
        });
        const data = await api(`/api/admin/policies?${params.toString()}`);
        const tbody = ui.el("adminPolicyTable");
        ui.clear(tbody);
        if (!data.policies.length) ui.emptyRow(tbody, 9, "No policies match this filter.");
        data.policies.forEach((p) => {
            const row = tbody.insertRow();
            ui.addCell(row, p.policy_number);
            ui.addCell(row, p.customer_name);
            ui.addCell(row, `${p.make} ${p.model} (${p.model_year})`);
            ui.addCell(row, p.vin);
            ui.addCell(row, p.coverage);
            ui.addCell(row, ui.formatCurrency(p.deductible));
            ui.addCell(row, ui.formatCurrency(p.annual_premium));
            ui.addCell(row, `${ui.formatDate(p.start_date)} – ${ui.formatDate(p.end_date)}`);
            ui.addCell(row, ui.statusBadge(p.status), true);
        });
        ui.el("policyPageInfo").textContent = `Page ${data.page} of ${data.totalPages} · ${data.total.toLocaleString("en-IN")} records`;
        ui.el("policyPrev").disabled = data.page <= 1;
        ui.el("policyNext").disabled = data.page >= data.totalPages;
    }

    // 5. VEHICLES
    let vehiclePage = 1;
    async function loadVehicles() {
        loadedFlags.vehicles = true;
        const params = new URLSearchParams({
            page: vehiclePage,
            limit: 25,
            search: ui.el("vehicleSearch").value.trim(),
            bodyType: ui.el("vehicleBodyFilter").value
        });
        const data = await api(`/api/admin/vehicles?${params.toString()}`);
        const tbody = ui.el("adminVehicleTable");
        ui.clear(tbody);
        if (!data.vehicles.length) ui.emptyRow(tbody, 8, "No vehicles match this search.");
        data.vehicles.forEach((v) => {
            const row = tbody.insertRow();
            [
                v.vehicle_id,
                v.vin,
                v.make,
                v.model,
                v.model_year,
                v.body_type,
                ui.formatCurrency(v.market_value),
                v.policy_count
            ].forEach((val) => ui.addCell(row, val));
        });
        ui.el("vehiclePageInfo").textContent = `Page ${data.page} of ${data.totalPages} · ${data.total.toLocaleString("en-IN")} records`;
        ui.el("vehiclePrev").disabled = data.page <= 1;
        ui.el("vehicleNext").disabled = data.page >= data.totalPages;
    }

    // 6. CLAIMS + WORKFLOW MODAL
    let claimPage = 1;
    async function loadClaims() {
        loadedFlags.claims = true;
        const sortVal = ui.el("claimSortFilter").value;
        const [sortBy, sortDir] = sortVal ? sortVal.split(":") : ["", ""];
        const params = new URLSearchParams({
            page: claimPage,
            limit: 25,
            search: ui.el("claimSearch").value.trim(),
            status: ui.el("claimStatusFilter").value,
            ...(sortBy ? { sortBy, sortDir } : {})
        });
        const data = await api(`/api/admin/claims?${params.toString()}`);
        const tbody = ui.el("adminClaimTable");
        ui.clear(tbody);
        if (!data.claims.length) ui.emptyRow(tbody, 9, "No claims match this search.");
        data.claims.forEach((c) => {
            const row = tbody.insertRow();
            ui.addCell(row, c.claim_number || `#${c.claim_id}`);
            ui.addCell(row, c.policy_number);
            ui.addCell(row, c.customer_name);
            ui.addCell(row, ui.formatDate(c.reported_on));
            ui.addCell(row, c.peril);
            ui.addCell(row, ui.formatCurrency(c.claim_amount));
            ui.addCell(row, ui.formatCurrency(c.paid_total));
            ui.addCell(row, ui.statusBadge(c.current_workflow || c.workflow_status), true);

            const actCell = row.insertCell();
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "table-action-button";
            btn.textContent = "Inspect";
            btn.addEventListener("click", () => openClaimModal(c.claim_id));
            actCell.appendChild(btn);
        });
        ui.el("claimPageInfo").textContent = `Page ${data.page} of ${data.totalPages} · ${data.total.toLocaleString("en-IN")} records`;
        ui.el("claimPrev").disabled = data.page <= 1;
        ui.el("claimNext").disabled = data.page >= data.totalPages;
    }

    async function openClaimModal(claimId) {
        const modal = ui.el("adminClaimModal");
        const body = ui.el("adminModalBody");
        ui.el("adminModalTitle").textContent = `Claim #${claimId} Workflow Details`;
        body.innerHTML = '<div class="vicms-loading-box">Loading claim details...</div>';
        modal.hidden = false;

        try {
            const data = await api(`/api/admin/claims/${encodeURIComponent(claimId)}`);
            const { claim, assessment, payments, auditHistory, workflow } = data;
            ui.clear(body);

            const stepper = document.createElement("div");
            ui.renderWorkflowStepper(stepper, workflow.current);
            body.appendChild(stepper);

            body.appendChild(
                ui.createDetailGrid([
                    ["Claim Number", claim.claim_number],
                    ["Policyholder", `${claim.customer_name} (ID ${claim.policyholder_id})`],
                    ["Policy Number", claim.policy_number],
                    ["Vehicle", `${claim.make} ${claim.model} (${claim.model_year})`],
                    ["VIN", claim.vin],
                    ["Peril & State", `${claim.peril} · ${claim.loss_state}`],
                    ["Loss Date", ui.formatDate(claim.loss_date)],
                    ["Claimed Amount", ui.formatCurrency(claim.claim_amount)],
                    ["Reserve Amount", ui.formatCurrency(claim.reserve_amount)],
                    ["Paid Total", ui.formatCurrency(claim.paid_total)],
                    ["Current Workflow", workflow.current],
                    ["Allowed Next Transitions", (workflow.allowedNext || []).join(", ") || "Terminal"]
                ])
            );

            const assessTitle = document.createElement("h3");
            assessTitle.textContent = "Surveyor Assessment";
            body.appendChild(assessTitle);
            if (!assessment) {
                const p = document.createElement("p");
                p.textContent = "No assessment recorded.";
                body.appendChild(p);
            } else {
                body.appendChild(
                    ui.createDetailGrid([
                        ["Surveyor", assessment.surveyor_name || assessment.surveyor_id],
                        ["Date", ui.formatDate(assessment.assessment_date)],
                        ["Reference", assessment.report_reference],
                        ["Repair Estimate", ui.formatCurrency(assessment.estimated_repair_cost)],
                        ["Damage", assessment.damage_description]
                    ])
                );
            }

            const payTitle = document.createElement("h3");
            payTitle.textContent = `Payments (${(payments || []).length})`;
            body.appendChild(payTitle);
            if (!payments || !payments.length) {
                const p = document.createElement("p");
                p.textContent = "No payments recorded.";
                body.appendChild(p);
            } else {
                payments.forEach((pm) => {
                    body.appendChild(
                        ui.createDetailGrid([
                            ["Payment ID", pm.payment_id],
                            ["Paid On", ui.formatDate(pm.paid_on)],
                            ["Amount", ui.formatCurrency(pm.amount)],
                            ["Payee", pm.payee],
                            ["Method", pm.method]
                        ])
                    );
                });
            }

            const auditTitle = document.createElement("h3");
            auditTitle.textContent = `Audit History (${(auditHistory || []).length})`;
            body.appendChild(auditTitle);
            if (!auditHistory || !auditHistory.length) {
                const p = document.createElement("p");
                p.textContent = "No audit entries recorded.";
                body.appendChild(p);
            } else {
                auditHistory.forEach((ah) => {
                    const line = document.createElement("div");
                    line.className = "vicms-alert is-info";
                    line.textContent = `${ui.formatDateTime(ah.created_at)} · ${ah.action} (${ah.old_value || "—"} → ${ah.new_value || "—"}) · ${ah.staff_name || "System"} · ${ah.remarks || ""}`;
                    body.appendChild(line);
                });
            }
        } catch (err) {
            body.innerHTML = `<div class="vicms-alert is-error">${err.message}</div>`;
        }
    }

    ui.el("adminModalClose").addEventListener("click", () => {
        ui.el("adminClaimModal").hidden = true;
    });
    ui.el("adminClaimModal").addEventListener("click", (e) => {
        if (e.target.id === "adminClaimModal") ui.el("adminClaimModal").hidden = true;
    });

    // 7. ASSESSMENTS
    let assessmentPage = 1;
    async function loadAssessments() {
        loadedFlags.assessments = true;
        const params = new URLSearchParams({
            page: assessmentPage,
            limit: 25,
            search: ui.el("assessmentSearch").value.trim()
        });
        const data = await api(`/api/admin/assessments?${params.toString()}`);
        const tbody = ui.el("adminAssessmentTable");
        ui.clear(tbody);
        if (!data.assessments.length) ui.emptyRow(tbody, 9, "No assessments found.");
        data.assessments.forEach((a) => {
            const row = tbody.insertRow();
            ui.addCell(row, a.assessment_id);
            ui.addCell(row, a.claim_number || a.claim_id);
            ui.addCell(row, a.customer_name);
            ui.addCell(row, a.surveyor_name || a.surveyor_id);
            ui.addCell(row, ui.formatDate(a.assessment_date));
            ui.addCell(row, a.report_reference);
            ui.addCell(row, ui.formatCurrency(a.estimated_repair_cost));
            ui.addCell(row, ui.statusBadge(a.assessment_status), true);
            ui.addCell(row, a.damage_description);
        });
        ui.el("assessmentPageInfo").textContent = `Page ${data.page} of ${data.totalPages} · ${data.total.toLocaleString("en-IN")} records`;
        ui.el("assessmentPrev").disabled = data.page <= 1;
        ui.el("assessmentNext").disabled = data.page >= data.totalPages;
    }

    // 8. PAYMENTS
    let paymentPage = 1;
    async function loadPayments() {
        loadedFlags.payments = true;
        const params = new URLSearchParams({
            page: paymentPage,
            limit: 25,
            search: ui.el("paymentSearch").value.trim(),
            method: ui.el("paymentMethodFilter").value
        });
        const data = await api(`/api/admin/payments?${params.toString()}`);
        const tbody = ui.el("adminPaymentTable");
        ui.clear(tbody);
        if (!data.payments.length) ui.emptyRow(tbody, 7, "No payment records found.");
        data.payments.forEach((p) => {
            const row = tbody.insertRow();
            [
                p.payment_id,
                p.claim_number || p.claim_id,
                p.customer_name,
                ui.formatDate(p.paid_on),
                ui.formatCurrency(p.amount),
                p.payee,
                String(p.method || "").replaceAll("_", " ")
            ].forEach((val) => ui.addCell(row, val));
        });
        ui.el("paymentPageInfo").textContent = `Page ${data.page} of ${data.totalPages} · ${data.total.toLocaleString("en-IN")} records`;
        ui.el("paymentPrev").disabled = data.page <= 1;
        ui.el("paymentNext").disabled = data.page >= data.totalPages;
    }

    // 9. AUDIT HISTORY
    let auditPage = 1;
    async function loadAudit() {
        loadedFlags.audit = true;
        const params = new URLSearchParams({
            page: auditPage,
            limit: 25,
            search: ui.el("auditSearch").value.trim(),
            action: ui.el("auditActionFilter").value
        });
        const data = await api(`/api/admin/audit-history?${params.toString()}`);
        const tbody = ui.el("adminAuditTable");
        ui.clear(tbody);
        if (!data.auditHistory.length) ui.emptyRow(tbody, 9, "No audit records found.");
        data.auditHistory.forEach((a) => {
            const row = tbody.insertRow();
            [
                a.audit_id,
                a.claim_id,
                a.staff_name || (a.staff_id ? `Staff #${a.staff_id}` : "Policyholder / System"),
                a.assessment_id,
                a.action,
                a.old_value,
                a.new_value,
                a.remarks,
                ui.formatDateTime(a.created_at)
            ].forEach((val) => ui.addCell(row, val));
        });
        ui.el("auditPageInfo").textContent = `Page ${data.page} of ${data.totalPages} · ${data.total.toLocaleString("en-IN")} records`;
        ui.el("auditPrev").disabled = data.page <= 1;
        ui.el("auditNext").disabled = data.page >= data.totalPages;
    }

    // 11. E3 OS ENGINE MONITOR
    async function loadOsMonitor() {
        const data = await api("/api/admin/os-monitor");
        const m = data.monitor;

        ui.el("osKernelStatus").textContent = m.kernelStatus;
        ui.el("osUptime").textContent = `Uptime: ${m.uptimeSeconds}s`;
        ui.el("osActiveCount").textContent = m.processes.activeCount;
        ui.el("osProcessTotals").textContent = `Created ${m.processes.totalCreated} · Completed ${m.processes.totalCompleted} · Failed ${m.processes.totalFailed}`;
        ui.el("osReadyQueueLen").textContent = m.cpuScheduler.readyQueueLength;
        ui.el("osDispatchedCount").textContent = `Dispatched ${m.cpuScheduler.totalDispatched}`;
        ui.el("osMemoryUsed").textContent = `${m.memory.usedMemory} / ${m.memory.totalMemory} KB`;
        ui.el("osMemoryFree").textContent = `Available ${m.memory.availableMemory} KB`;
        ui.el("osWaitingLocks").textContent = m.synchronization.waitingLocks;
        ui.el("osMutexState").textContent = `Mutex: ${m.synchronization.mutexLocked ? "LOCKED" : "UNLOCKED"} (${m.synchronization.mutexWaitingCount} waiting)`;
        ui.el("osIoActive").textContent = m.io.activeRequests;
        ui.el("osIoTotals").textContent = `Total I/O ${m.io.totalIoOperations} · Syscalls ${m.fileSystem.totalSystemCalls}`;

        ui.el("osMemoryPctLabel").textContent = `${m.memory.utilizationPercent}% simulated memory utilized (${m.memory.allocations.length} active allocations)`;
        ui.el("osMemoryBar").style.width = `${Math.min(100, m.memory.utilizationPercent)}%`;
        const np = m.memory.nodeProcess || {};
        ui.el("osNodeMemoryLabel").textContent = `Actual Node.js Process: RSS ${np.rssMB ?? "—"} MB · Heap ${np.heapUsedMB ?? "—"} / ${np.heapTotalMB ?? "—"} MB`;

        const allocList = ui.el("osMemoryAllocList");
        ui.clear(allocList);
        if (!m.memory.allocations.length) {
            allocList.textContent = "All process memory blocks are currently released.";
        } else {
            m.memory.allocations.forEach((a) => {
                const p = document.createElement("p");
                p.style.margin = "4px 0";
                p.textContent = `PID ${a.pid.slice(0, 8)}… → ${a.size} KB`;
                allocList.appendChild(p);
            });
        }

        ui.el("osSchedulerPolicy").textContent = m.cpuScheduler.algorithm;
        const sc = m.processes.stateCounts || {};
        ui.el("osProcessStateSummary").textContent =
            `NEW ${sc.NEW || 0} · READY ${sc.READY || 0} · RUNNING ${sc.RUNNING || 0} · WAITING ${sc.WAITING || 0} · TERMINATED ${sc.TERMINATED || 0} · FAILED ${sc.FAILED || 0}`;

        const rq = ui.el("osReadyQueueList");
        ui.clear(rq);
        if (!m.cpuScheduler.readyQueue.length && !(m.processes.waitingProcesses || []).length) {
            rq.textContent = "FCFS Ready Queue is empty (0 waiting processes).";
        } else {
            m.cpuScheduler.readyQueue.forEach((pid, idx) => {
                const p = document.createElement("p");
                p.style.margin = "4px 0";
                p.textContent = `READY #${idx + 1} PID ${pid}`;
                rq.appendChild(p);
            });
            (m.processes.waitingProcesses || []).forEach((wp) => {
                const p = document.createElement("p");
                p.style.margin = "4px 0";
                p.textContent = `WAITING PID ${wp.pid.slice(0, 8)}… (${wp.name}) on ${wp.waitingOn || "LOCK"}`;
                rq.appendChild(p);
            });
        }

        const rdHost = ui.el("osRecentDispatchesList");
        ui.clear(rdHost);
        const dispatches = (m.cpuScheduler.recentDispatches || []).slice(0, 5);
        if (!dispatches.length) {
            rdHost.textContent = "No FCFS dispatches recorded yet.";
        } else {
            dispatches.forEach((d) => {
                const p = document.createElement("p");
                p.style.margin = "3px 0";
                p.textContent = `Seq #${d.arrivalSeq ?? "—"} · PID ${d.pid.slice(0, 8)}… · Wait ${d.waitTimeMs}ms`;
                rdHost.appendChild(p);
            });
        }

        const lm = m.synchronization.lockManager || {};
        ui.el("osDeadlockPolicy").textContent = `${lm.policy || "FIFO Mutual Exclusion"} · Wait-For Edges: ${(lm.waitForGraph || []).length}`;
        const wfgHost = ui.el("osWaitForGraphList");
        ui.clear(wfgHost);
        if (!lm.waitForGraph || !lm.waitForGraph.length) {
            wfgHost.textContent = "Wait-For Graph: 0 edges (no circular wait / deadlock).";
        } else {
            lm.waitForGraph.forEach((edge) => {
                const p = document.createElement("p");
                p.style.margin = "3px 0";
                p.textContent = `Wait Edge: ${edge.waitingPid.slice(0, 8)}… → held by ${edge.heldByPid.slice(0, 8)}…`;
                wfgHost.appendChild(p);
            });
        }
        const lmHost = ui.el("osLockManagerList");
        ui.clear(lmHost);
        if (!lm.locks || !lm.locks.length) {
            lmHost.textContent = "No claim/resource locks have been acquired in this server session yet.";
        } else {
            lm.locks.slice(0, 12).forEach((lk) => {
                const p = document.createElement("p");
                p.style.margin = "5px 0";
                const owner = lk.ownerPid ? `Owner ${lk.ownerActor || lk.ownerPid.slice(0, 8)}` : "Unlocked";
                p.textContent = `${lk.resourceId} [${lk.state}] · ${owner} · Queue ${lk.waitingCount} · Acquisitions ${lk.acquisitionCount} · Timeouts ${lk.timeoutCount}`;
                lmHost.appendChild(p);
            });
        }

        const resHost = ui.el("osResourceLocksList");
        ui.clear(resHost);
        m.synchronization.resources.forEach((r) => {
            const p = document.createElement("p");
            p.style.margin = "6px 0";
            p.textContent = `[Order ${r.order}] ${r.name}: ${r.available}/${r.capacity} available · Queue: ${r.waitingCount}`;
            resHost.appendChild(p);
        });

        ui.el("osFsNote").textContent = `Simulated Virtual FileSystem: ${m.fileSystem.activeVirtualFiles} active trace files · ${m.fileSystem.totalSystemCalls} syscalls`;
        const devHost = ui.el("osDevicesList");
        ui.clear(devHost);
        m.io.devices.forEach((d) => {
            const p = document.createElement("p");
            p.style.margin = "6px 0";
            const lastOp = d.value && d.value.lastOperation ? ` · Last: ${d.value.lastOperation}` : "";
            p.textContent = `${d.name} [${d.status}]${lastOp}`;
            devHost.appendChild(p);
        });

        const ioHost = ui.el("osRecentIoList");
        ui.clear(ioHost);
        const ioOps = (m.io.recentOperations || []).slice(0, 5);
        if (!ioOps.length) {
            ioHost.textContent = "No I/O operations logged yet.";
        } else {
            ioOps.forEach((op) => {
                const p = document.createElement("p");
                p.style.margin = "3px 0";
                p.textContent = `#${op.ioId} ${op.operationName} (${op.deviceName}) [${op.status}] · ${op.durationMs ?? 0}ms`;
                ioHost.appendChild(p);
            });
        }

        const lockEventsBody = ui.el("osLockEventsTable");
        ui.clear(lockEventsBody);
        const lockEvents = lm.recentEvents || [];
        if (!lockEvents.length) {
            ui.emptyRow(lockEventsBody, 6, "No FIFO lock events recorded yet.");
        } else {
            lockEvents.slice(0, 20).forEach((ev) => {
                const row = lockEventsBody.insertRow();
                ui.addCell(row, ev.eventType);
                ui.addCell(row, ev.resourceId);
                ui.addCell(row, ev.pid ? ev.pid.slice(0, 8) : "—");
                ui.addCell(row, ev.actor || "—");
                const detail = ev.reason || (ev.queuePosition ? `Queue pos #${ev.queuePosition}` : (ev.waitedMs !== undefined ? `Waited ${ev.waitedMs}ms` : "OK"));
                ui.addCell(row, detail);
                ui.addCell(row, ui.formatDateTime(ev.timestamp));
            });
        }

        const actBody = ui.el("osActivityTable");
        ui.clear(actBody);
        if (!m.recentActivity.length) {
            ui.emptyRow(actBody, 9, "No OS process activity recorded yet. Submit a claim, workflow transition, assessment, or payment to trace live kernel operations.");
            return;
        }
        m.recentActivity.forEach((act) => {
            const row = actBody.insertRow();
            ui.addCell(row, act.pid.slice(0, 8));
            ui.addCell(row, act.claimId ? `${act.name} (Claim #${act.claimId})` : act.name);
            ui.addCell(row, act.actor);
            ui.addCell(row, act.resourceName);
            ui.addCell(row, act.deviceName);
            ui.addCell(row, `${act.memoryAllocated} KB`);
            ui.addCell(row, ui.statusBadge(`${act.state}${act.lockState ? `_${act.lockState}` : ""}`), true);
            ui.addCell(row, `${act.durationMs} ms`);
            ui.addCell(row, ui.formatDateTime(act.timestamp));
        });
    }

    ui.el("osRefreshBtn").addEventListener("click", () => loadOsMonitor().catch(handleSectionErr));

    // 12. E1 DAA SUMMARY & BINARY SEARCH LOOKUP
    async function loadDaaSummary(claimId = "") {
        loadedFlags.daa = true;
        const url = claimId ? `/api/admin/daa-summary?claimId=${encodeURIComponent(claimId)}` : "/api/admin/daa-summary";
        const data = await api(url);
        const cards = ui.el("daaComplexityCards");
        ui.clear(cards);
        (data.workflowGraph?.complexities || []).forEach((item) => {
            const card = document.createElement("article");
            card.className = "staff-os-card";
            const h3 = document.createElement("h3");
            h3.textContent = item.name;
            const pPurpose = document.createElement("p");
            pPurpose.style.fontSize = "12.5px";
            pPurpose.textContent = item.purpose || item.explanation;
            const pTimes = document.createElement("p");
            pTimes.style.fontSize = "12px";
            pTimes.textContent = `Best: ${item.bestCaseTime || item.timeComplexity} · Avg: ${item.averageCaseTime || item.timeComplexity} · Worst: ${item.worstCaseTime || item.timeComplexity} · Space: ${item.spaceComplexity}`;
            const pIo = document.createElement("p");
            pIo.style.fontSize = "12px";
            pIo.style.color = "#475569";
            pIo.textContent = `Input: ${item.input || "—"} | Output: ${item.output || "—"}`;
            const pUsage = document.createElement("p");
            pUsage.style.color = "#0F766E";
            pUsage.style.fontSize = "12px";
            pUsage.textContent = `Usage: ${item.applicationUsage || item.explanation}`;
            card.append(h3, pPurpose, pTimes, pIo, pUsage);
            cards.appendChild(card);
        });
        if (claimId) {
            const msg = ui.el("daaLookupResult");
            msg.textContent = data.daa.found
                ? `Claim ID ${data.daa.targetId} found at sorted index ${data.daa.sortedIndex} across ${data.daa.totalCount} claim IDs (Merge Sort + Binary Search).`
                : `Claim ID ${data.daa.targetId} not found across ${data.daa.totalCount} claim IDs.`;
            msg.className = `form-message ${data.daa.found ? "success" : "error"}`;
        }
    }

    ui.el("daaRunLookupBtn").addEventListener("click", () => {
        const val = ui.el("daaClaimIdInput").value.trim();
        if (!val) return;
        loadDaaSummary(val).catch(handleSectionErr);
    });

    // Pagination & Debounced Search Bindings
    const bindPager = (prevId, nextId, getPage, setPage, loader) => {
        ui.el(prevId).addEventListener("click", () => {
            if (getPage() > 1) {
                setPage(getPage() - 1);
                loader().catch(handleSectionErr);
            }
        });
        ui.el(nextId).addEventListener("click", () => {
            setPage(getPage() + 1);
            loader().catch(handleSectionErr);
        });
    };
    const bindSearch = (inputId, setPage, loader) => {
        let timer;
        ui.el(inputId).addEventListener("input", () => {
            clearTimeout(timer);
            setPage(1);
            timer = setTimeout(() => loader().catch(handleSectionErr), 260);
        });
    };

    bindPager("customerPrev", "customerNext", () => customerPage, (p) => { customerPage = p; }, loadCustomers);
    bindSearch("customerSearch", (p) => { customerPage = p; }, loadCustomers);
    ui.el("customerCreditFilter").addEventListener("change", () => { customerPage = 1; loadCustomers().catch(handleSectionErr); });

    bindPager("policyPrev", "policyNext", () => policyPage, (p) => { policyPage = p; }, loadPolicies);
    bindSearch("policySearch", (p) => { policyPage = p; }, loadPolicies);
    ui.el("policyStatusFilter").addEventListener("change", () => { policyPage = 1; loadPolicies().catch(handleSectionErr); });
    ui.el("policyCoverageFilter").addEventListener("change", () => { policyPage = 1; loadPolicies().catch(handleSectionErr); });

    bindPager("vehiclePrev", "vehicleNext", () => vehiclePage, (p) => { vehiclePage = p; }, loadVehicles);
    bindSearch("vehicleSearch", (p) => { vehiclePage = p; }, loadVehicles);
    ui.el("vehicleBodyFilter").addEventListener("change", () => { vehiclePage = 1; loadVehicles().catch(handleSectionErr); });

    bindPager("claimPrev", "claimNext", () => claimPage, (p) => { claimPage = p; }, loadClaims);
    bindSearch("claimSearch", (p) => { claimPage = p; }, loadClaims);
    ui.el("claimStatusFilter").addEventListener("change", () => { claimPage = 1; loadClaims().catch(handleSectionErr); });
    ui.el("claimSortFilter").addEventListener("change", () => { claimPage = 1; loadClaims().catch(handleSectionErr); });

    bindPager("assessmentPrev", "assessmentNext", () => assessmentPage, (p) => { assessmentPage = p; }, loadAssessments);
    bindSearch("assessmentSearch", (p) => { assessmentPage = p; }, loadAssessments);

    bindPager("paymentPrev", "paymentNext", () => paymentPage, (p) => { paymentPage = p; }, loadPayments);
    bindSearch("paymentSearch", (p) => { paymentPage = p; }, loadPayments);
    ui.el("paymentMethodFilter").addEventListener("change", () => { paymentPage = 1; loadPayments().catch(handleSectionErr); });

    bindPager("auditPrev", "auditNext", () => auditPage, (p) => { auditPage = p; }, loadAudit);
    bindSearch("auditSearch", (p) => { auditPage = p; }, loadAudit);
    ui.el("auditActionFilter").addEventListener("change", () => { auditPage = 1; loadAudit().catch(handleSectionErr); });

    // Initial load
    const hashSection = location.hash ? location.hash.slice(1) : "overview";
    activateSection(hashSection);
    try {
        await loadOverview();
    } catch (err) {
        handleSectionErr(err);
    }
});
