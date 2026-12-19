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
    ui.el("adminProfileHeading").textContent = user.full_name || "Administrator";
    ui.el("adminProfileInitial").textContent = (user.full_name || "A").trim().charAt(0).toUpperCase();
    ui.el("profileStaffId").textContent = user.staff_id || "—";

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
        "admin-profile": "Administrator Profile"
    };

    // Refresh data on re-entry, including after an interrupted request.
    const latestRequest = new Map();

    function activateSection(sectionId) {
        const target = sectionTitles[sectionId] ? sectionId : "overview";
        document.querySelectorAll(".staff-section-view").forEach((sec) => {
            sec.hidden = sec.id !== target;
        });
        document.querySelectorAll("#adminNavigation a").forEach((link) => {
            link.classList.toggle("active", link.dataset.section === target);
        });
        ui.el("adminOverviewError").textContent = "";
        ui.el("adminPageTitle").textContent = sectionTitles[target];
        ui.el("adminBreadcrumb").textContent = `Staff Portal / Administrator / ${sectionTitles[target]}`;

        if (target === "overview" || target === "staff-management") loadOverview().catch(handleSectionErr);
        if (target === "customer-management") loadCustomers().catch(handleSectionErr);
        if (target === "policy-management") loadPolicies().catch(handleSectionErr);
        if (target === "vehicle-management") loadVehicles().catch(handleSectionErr);
        if (target === "claim-management") loadClaims().catch(handleSectionErr);
        if (target === "assessment-overview") loadAssessments().catch(handleSectionErr);
        if (target === "payment-overview") loadPayments().catch(handleSectionErr);
        if (target === "audit-history") loadAudit().catch(handleSectionErr);
    }



    function handleSectionErr(err) {
        console.error(err);
        ui.el("adminOverviewError").textContent = err.message;
    }

    // 1. OVERVIEW & STAFF
    let allStaff = [];
    let staffPage = 1;
    const staffLimit = 15;
    for (const [id, change] of [["staffPrev", -1], ["staffNext", 1]]) {
        ui.el(id).addEventListener("click", () => {
            staffPage += change;
            renderStaffTable();
        });
    }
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
            ui.el("adminStatusChart"),
            (data.claimStatuses || []).map((item) => ({
                label: String(item.status || "unknown"),
                count: Number(item.total)
            }))
        );

        allStaff = data.staff || [];
        renderStaffTable();
    }

    function renderStaffTable(event) {
        if (event) staffPage = 1;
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

        const pages = Math.max(1, Math.ceil(filtered.length / staffLimit));
        staffPage = Math.min(pages, Math.max(1, staffPage));
        ui.el("staffPrev").disabled = staffPage === 1;
        ui.el("staffNext").disabled = staffPage === pages;
        ui.el("staffPage").textContent = `Page ${staffPage} of ${pages} · ${filtered.length} accounts`;
        if (!filtered.length) return ui.emptyRow(tbody, 7, "No matching staff accounts found.");

        filtered.slice((staffPage - 1) * staffLimit, staffPage * staffLimit).forEach((staff) => {
            const row = tbody.insertRow();
            ui.addCell(row, staff.staff_id);
            ui.addCell(row, staff.full_name);
            ui.addCell(row, staff.username);
            ui.addCell(row, staff.staff_role.replaceAll("_", " ").toLowerCase().replace(/\b\w/g, c => c.toUpperCase()));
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
                if (!await ui.confirm(`${next === "inactive" ? "Deactivate" : "Activate"} ${staff.username}?`)) return;
                btn.disabled = true;
                try {
                    await api(`/api/admin/staff/${staff.staff_id}/status`, {
                        method: "PATCH",
                        body: JSON.stringify({ account_status: next })
                    });
                    await loadOverview().catch(handleSectionErr);
                } catch (err) {
                    await ui.notice(err.message);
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
            await loadOverview().catch(handleSectionErr);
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
        const version = Symbol();
        latestRequest.set("customers", version);
        const params = new URLSearchParams({
            page: customerPage,
            limit: 25,
            search: ui.el("customerSearch").value.trim(),
            creditBand: ui.el("customerCreditFilter").value
        });
        const data = await api(`/api/admin/customers?${params.toString()}`);
        if (latestRequest.get("customers") !== version) return;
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
        ui.el("adminModalClose").focus();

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
            body.textContent = err.message;
        }
    }

    // 4. POLICIES
    let policyPage = 1;
    async function loadPolicies() {
        const version = Symbol();
        latestRequest.set("policies", version);
        const params = new URLSearchParams({
            page: policyPage,
            limit: 25,
            search: ui.el("policySearch").value.trim(),
            status: ui.el("policyStatusFilter").value,
            coverage: ui.el("policyCoverageFilter").value
        });
        const data = await api(`/api/admin/policies?${params.toString()}`);
        if (latestRequest.get("policies") !== version) return;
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
        const version = Symbol();
        latestRequest.set("vehicles", version);
        const params = new URLSearchParams({
            page: vehiclePage,
            limit: 25,
            search: ui.el("vehicleSearch").value.trim(),
            bodyType: ui.el("vehicleBodyFilter").value
        });
        const data = await api(`/api/admin/vehicles?${params.toString()}`);
        if (latestRequest.get("vehicles") !== version) return;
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
        const version = Symbol();
        latestRequest.set("claims", version);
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
        if (latestRequest.get("claims") !== version) return;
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
        ui.el("adminModalClose").focus();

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
            body.textContent = err.message;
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
        const version = Symbol();
        latestRequest.set("assessments", version);
        const params = new URLSearchParams({
            page: assessmentPage,
            limit: 25,
            search: ui.el("assessmentSearch").value.trim()
        });
        const data = await api(`/api/admin/assessments?${params.toString()}`);
        if (latestRequest.get("assessments") !== version) return;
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
        const version = Symbol();
        latestRequest.set("payments", version);
        const params = new URLSearchParams({
            page: paymentPage,
            limit: 25,
            search: ui.el("paymentSearch").value.trim(),
            method: ui.el("paymentMethodFilter").value
        });
        const data = await api(`/api/admin/payments?${params.toString()}`);
        if (latestRequest.get("payments") !== version) return;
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
        const version = Symbol();
        latestRequest.set("audit", version);
        const params = new URLSearchParams({
            page: auditPage,
            limit: 25,
            search: ui.el("auditSearch").value.trim(),
            action: ui.el("auditActionFilter").value
        });
        const data = await api(`/api/admin/audit-history?${params.toString()}`);
        if (latestRequest.get("audit") !== version) return;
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

    document.addEventListener("keydown", event => {
        if (event.key === "Escape") ui.el("adminClaimModal").hidden = true;
    });
    window.addEventListener("hashchange", () => { ui.el("adminClaimModal").hidden = true; });

    // Initial load
    ui.routeSections(sectionTitles, "overview", activateSection);
});
