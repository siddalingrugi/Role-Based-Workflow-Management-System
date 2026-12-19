document.addEventListener("DOMContentLoaded", async () => {
    const ui = window.StaffUI;
    const LOGIN_PAGE = "/staff/surveyor/login";
    const PAGE_SIZE = 20;

    let claimsPage = 1;
    let historyPage = 1;
    let claimsTotalPages = 1;
    let historyTotalPages = 1;

    StaffSession.bindLogout("staffLogoutButton", LOGIN_PAGE);
    ui.wireMobileDrawer();

    const staff = await StaffSession.requireRole("SURVEYOR", LOGIN_PAGE);
    if (!staff) return;
    StaffSession.displayUser(staff);

    // Profile
    ui.el("profileStaffId").textContent = staff.staff_id ?? "—";
    ui.el("profileStaffName").textContent = staff.full_name || "—";
    ui.el("profileHeadingName").textContent = staff.full_name || "Surveyor";
    ui.el("profileInitial").textContent = (staff.full_name || "S").trim().charAt(0).toUpperCase();
    ui.el("assessmentDate").value = new Date().toLocaleDateString("en-CA");

    const pageTitles = {
        dashboard: "Surveyor Overview",
        assignedClaims: "Assigned Claims",
        pendingAssessments: "Pending Assessments",
        assessmentHistory: "Completed Assessments",
        assessmentDetails: "Assessment Details",
        submitAssessment: "Submit Assessment",
        myProfile: "Surveyor Profile"
    };

    function showSection(sectionId) {
        const target = pageTitles[sectionId] ? sectionId : "dashboard";
        document.querySelectorAll(".staff-section-view").forEach((section) => {
            section.hidden = section.id !== target;
        });
        document.querySelectorAll("#surveyorNavigation a").forEach((link) => {
            link.classList.toggle("active", link.dataset.section === target);
        });
        ui.el("pageHeading").textContent = pageTitles[target];
        ui.el("surveyorBreadcrumb").textContent = `Staff Portal / Surveyor / ${pageTitles[target]}`;

        if (target === "assignedClaims" || target === "pendingAssessments") {
            claimsPage = 1;
            loadClaims();
        }
        if (target === "assessmentHistory") loadHistory();
    }



    async function api(url, options = {}) {
        const response = await fetch(url, {
            ...options,
            headers: {
                Authorization: `Bearer ${StaffSession.getToken()}`,
                ...(options.body ? { "Content-Type": "application/json" } : {}),
                ...options.headers
            },
            cache: "no-store"
        });
        const result = await response.json().catch(() => ({}));
        if (response.status === 401 || response.status === 403) {
            StaffSession.clearSession();
            window.location.replace(LOGIN_PAGE);
            throw new Error("Your session has expired. Please log in again.");
        }
        if (!response.ok || !result.success) {
            throw new Error(result.message || `Request failed (${response.status}).`);
        }
        return result;
    }

    async function loadOverview() {
        const data = await api("/api/staff/surveyor/overview");
        const s = data.statistics || {};
        ui.el("totalInvestigationClaims").textContent = Number(s.investigationClaims || 0).toLocaleString("en-IN");
        ui.el("pendingAssessmentsCount").textContent = Number(s.pendingAssessments || 0).toLocaleString("en-IN");
        ui.el("completedAssessmentsCount").textContent = Number(s.completedAssessments || 0).toLocaleString("en-IN");
        ui.el("totalRepairEstimate").textContent = ui.formatCurrency(s.totalRepairEstimate || 0);

        const pill = ui.el("surveyorNotifPill");
        pill.textContent = `Pending inspections: ${Number(s.pendingAssessments || 0)}`;
        pill.className = `staff-notif-pill ${Number(s.pendingAssessments || 0) > 0 ? "is-warn" : ""}`;
    }

    function openSubmitForClaim(claim) {
        location.hash = "#submitAssessment";
        if (ui.el("assessmentClaimId").value !== String(claim.claim_id)) ui.el("assessmentForm").reset();
        ui.el("assessmentClaimId").value = claim.claim_id;
        ui.el("selectedClaimInfo").textContent = `Submitting assessment for ${claim.claim_number} (${claim.customer_name})`;
        ui.el("assessmentDate").value = new Date().toLocaleDateString("en-CA");
        ui.el("assessmentMessage").textContent = "";

        const ctx = ui.el("submitClaimContext");
        ctx.hidden = false;
        ui.clear(ctx);
        ctx.appendChild(
            ui.createDetailGrid([
                ["Claim Number", claim.claim_number],
                ["Policyholder", claim.customer_name],
                ["Vehicle", `${claim.model_year || ""} ${claim.make || ""} ${claim.model || ""}`],
                ["VIN", claim.vin],
                ["Market Value", ui.formatCurrency(claim.market_value)],
                ["Peril", claim.peril],
                ["Claimed Amount", ui.formatCurrency(claim.claim_amount)],
                ["Deductible", ui.formatCurrency(claim.deductible)]
            ])
        );
    }

    async function loadClaimDetails(claimId) {
        const route = "#assessmentDetails?id=" + encodeURIComponent(claimId);
        if (!/^[1-9]\d*$/.test(String(claimId))) return;
        if (location.hash !== route) {
            location.hash = route;
            return;
        }
        ui.el("surveyorDetailClaimId").value = claimId;

        const host = ui.el("surveyorDetailContainer");
        host.innerHTML = '<div class="vicms-loading-box">Loading claim and assessment details...</div>';

        try {
            const data = await api(`/api/staff/surveyor/claims/${encodeURIComponent(claimId)}`);
            if (location.hash !== route) return;
            const { claim, assessment } = data;
            ui.clear(host);

            host.appendChild(
                ui.createDetailGrid([
                    ["Claim Number", claim.claim_number],
                    ["Workflow Status", claim.workflow_status],
                    ["Policyholder", `${claim.customer_name} (${claim.city || ""}, ${claim.state || ""})`],
                    ["Policy Number", claim.policy_number],
                    ["Coverage & Deductible", `${claim.coverage} · ${ui.formatCurrency(claim.deductible)}`],
                    ["Vehicle", `${claim.model_year} ${claim.make} ${claim.model} (${claim.body_type})`],
                    ["VIN", claim.vin],
                    ["Market Value", ui.formatCurrency(claim.market_value)],
                    ["Peril & Loss State", `${claim.peril} · ${claim.loss_state}`],
                    ["Loss Date", ui.formatDate(claim.loss_date)],
                    ["Claimed Amount", ui.formatCurrency(claim.claim_amount)]
                ])
            );

            const h3 = document.createElement("h3");
            h3.textContent = "Assessment Record";
            host.appendChild(h3);

            if (!assessment) {
                const empty = document.createElement("div");
                empty.className = "vicms-empty-box";
                empty.innerHTML = "<strong>No assessment submitted yet</strong>";
                host.appendChild(empty);
                if (claim.workflow_status === "ASSESSMENT_PENDING") {
                    const btn = document.createElement("button");
                    btn.type = "button";
                    btn.className = "staff-primary-button";
                    btn.style.marginTop = "12px";
                    btn.textContent = "Assess This Claim Now";
                    btn.addEventListener("click", () => openSubmitForClaim(claim));
                    host.appendChild(btn);
                }
            } else {
                host.appendChild(
                    ui.createDetailGrid([
                        ["Assessment ID", assessment.assessment_id],
                        ["Surveyor", assessment.surveyor_name || assessment.surveyor_id],
                        ["Assessment Date", ui.formatDate(assessment.assessment_date)],
                        ["Report Reference", assessment.report_reference],
                        ["Estimated Repair Cost", ui.formatCurrency(assessment.estimated_repair_cost)],
                        ["Status", assessment.assessment_status],
                        ["Damage Description", assessment.damage_description]
                    ])
                );
            }
        } catch (err) {
            host.textContent = err.message;
        }
    }

    let claimsVersion = 0;
    async function loadClaims() {
        const version = ++claimsVersion;
        const pendingContainer = ui.el("pendingClaimsContainer");
        const assignedBody = ui.el("assignedClaimsTable");
        pendingContainer.textContent = "Loading investigation claims...";
        ui.emptyRow(assignedBody, 8, "Loading assigned claims...");

        try {
            const search = !ui.el("assignedClaims").hidden ? ui.el("assignedSearch").value.trim() : "";
            const result = await api(
                `/api/staff/surveyor/claims?page=${claimsPage}&limit=${PAGE_SIZE}&search=${encodeURIComponent(search)}`
            );

            if (version !== claimsVersion) return;
            claimsTotalPages = Math.max(1, result.totalPages || 1);
            ui.el("claimsPageInfo").textContent = `Page ${claimsPage} of ${claimsTotalPages}`;
            ui.el("assignedPageInfo").textContent = `Page ${claimsPage} of ${claimsTotalPages} · ${result.count} records`;
            ui.el("previousClaimsPage").disabled = claimsPage <= 1;
            ui.el("nextClaimsPage").disabled = claimsPage >= claimsTotalPages;
            ui.el("assignedPrev").disabled = claimsPage <= 1;
            ui.el("assignedNext").disabled = claimsPage >= claimsTotalPages;

            ui.clear(pendingContainer);
            ui.clear(assignedBody);

            const claims = result.claims || [];
            if (!claims.length) {
                pendingContainer.innerHTML = '<div class="vicms-empty-box"><strong>No pending assessments</strong><p>No investigation claims are currently awaiting assessment.</p></div>';
                ui.emptyRow(assignedBody, 8, "No investigation claims are currently awaiting assessment.");
                return;
            }

            claims.forEach((claim) => {
                // Card view in Pending Assessments
                const card = document.createElement("article");
                card.className = "staff-recent-claim-card";
                const details = document.createElement("div");
                details.className = "staff-recent-claim-details";
                [
                    `Claim: ${claim.claim_number} (#${claim.claim_id})`,
                    `Customer: ${claim.customer_name} · Policy: ${claim.policy_number}`,
                    `Vehicle: ${claim.model_year || ""} ${claim.make || ""} ${claim.model || ""} (VIN: ${claim.vin || "—"})`,
                    `Peril: ${claim.peril} · Loss Date: ${ui.formatDate(claim.loss_date)} · State: ${claim.loss_state || "—"}`,
                    `Claim Amount: ${ui.formatCurrency(claim.claim_amount)} · Market Value: ${ui.formatCurrency(claim.market_value)}`
                ].forEach((line) => {
                    const p = document.createElement("p");
                    p.textContent = line;
                    details.appendChild(p);
                });

                const btnGroup = document.createElement("div");
                btnGroup.className = "staff-inline-actions";
                const assessBtn = document.createElement("button");
                assessBtn.className = "staff-primary-button";
                assessBtn.type = "button";
                assessBtn.textContent = "Assess Claim";
                assessBtn.addEventListener("click", () => openSubmitForClaim(claim));

                const detBtn = document.createElement("button");
                detBtn.type = "button";
                detBtn.className = "staff-secondary-button";
                detBtn.textContent = "Details";
                detBtn.addEventListener("click", () => loadClaimDetails(claim.claim_id));

                btnGroup.append(assessBtn, detBtn);
                card.append(details, btnGroup);
                pendingContainer.appendChild(card);

                // Table row in Assigned Claims
                const row = assignedBody.insertRow();
                ui.addCell(row, claim.claim_number || `#${claim.claim_id}`);
                ui.addCell(row, claim.customer_name);
                ui.addCell(row, claim.policy_number);
                ui.addCell(row, `${claim.model_year || ""} ${claim.make || ""} ${claim.model || ""}`);
                ui.addCell(row, claim.peril);
                ui.addCell(row, ui.formatDate(claim.loss_date));
                ui.addCell(row, ui.formatCurrency(claim.claim_amount));
                const actCell = row.insertCell();
                const tBtns = document.createElement("div");
                tBtns.className = "staff-inline-actions";
                const tAssess = document.createElement("button");
                tAssess.type = "button";
                tAssess.className = "table-action-button is-primary";
                tAssess.textContent = "Assess";
                tAssess.addEventListener("click", () => openSubmitForClaim(claim));
                const tDet = document.createElement("button");
                tDet.type = "button";
                tDet.className = "table-action-button";
                tDet.textContent = "Details";
                tDet.addEventListener("click", () => loadClaimDetails(claim.claim_id));
                tBtns.append(tAssess, tDet);
                actCell.appendChild(tBtns);
            });
        } catch (error) {
            if (version !== claimsVersion) return;
            pendingContainer.textContent = error.message;
            ui.emptyRow(assignedBody, 8, error.message);
        }
    }

    let historyVersion = 0;
    async function loadHistory() {
        const version = ++historyVersion;
        const historyContainer = ui.el("assessmentHistoryContainer");
        historyContainer.textContent = "Loading assessment history...";

        try {
            const search = ui.el("historySearch") ? ui.el("historySearch").value.trim() : "";
            const result = await api(
                `/api/staff/surveyor/assessments?page=${historyPage}&limit=${PAGE_SIZE}&search=${encodeURIComponent(search)}`
            );

            if (version !== historyVersion) return;
            historyTotalPages = Math.max(1, result.totalPages || 1);
            ui.el("historyPageInfo").textContent = `Page ${historyPage} of ${historyTotalPages}`;
            ui.el("previousHistoryPage").disabled = historyPage <= 1;
            ui.el("nextHistoryPage").disabled = historyPage >= historyTotalPages;

            ui.clear(historyContainer);
            const items = result.assessments || [];
            if (!items.length) {
                historyContainer.innerHTML = '<div class="vicms-empty-box"><strong>No completed assessments</strong><p>Assessments submitted by you will appear here.</p></div>';
                return;
            }

            items.forEach((item) => {
                const card = document.createElement("article");
                card.className = "staff-recent-claim-card";
                const details = document.createElement("div");
                details.className = "staff-recent-claim-details";
                [
                    `Assessment #${item.assessment_id} · Claim ${item.claim_number}`,
                    `Customer: ${item.customer_name || "—"} · Vehicle: ${item.model_year || ""} ${item.make || ""} ${item.model || ""}`,
                    `Assessment Date: ${ui.formatDate(item.assessment_date)} · Reference: ${item.report_reference || "Not provided"}`,
                    `Estimated Repair Cost: ${ui.formatCurrency(item.estimated_repair_cost)} · Status: ${item.assessment_status}`,
                    `Damage: ${item.damage_description}`
                ].forEach((line) => {
                    const p = document.createElement("p");
                    p.textContent = line;
                    details.appendChild(p);
                });

                const detBtn = document.createElement("button");
                detBtn.type = "button";
                detBtn.textContent = "View Details";
                detBtn.addEventListener("click", () => loadClaimDetails(item.claim_id));

                card.append(details, detBtn);
                historyContainer.appendChild(card);
            });
        } catch (error) {
            if (version !== historyVersion) return;
            historyContainer.textContent = error.message;
        }
    }

    function clearClaimContext() {
        ui.el("submitClaimContext").hidden = true;
        ui.el("selectedClaimInfo").textContent = "Select a pending claim or enter its ID below.";
    }
    ui.el("assessmentClaimId").addEventListener("input", clearClaimContext);
    ui.el("cancelAssessmentButton").addEventListener("click", clearClaimContext);
    ui.el("cancelAssessmentButton").addEventListener("click", () => {
        ui.el("assessmentForm").reset();
        ui.el("assessmentDate").value = new Date().toLocaleDateString("en-CA");
        ui.el("submitClaimContext").hidden = true;
        ui.el("assessmentMessage").textContent = "";
    });

    ui.el("assessmentForm").addEventListener("submit", async (event) => {
        event.preventDefault();
        const button = ui.el("submitAssessmentButton");
        const message = ui.el("assessmentMessage");
        const claimId = ui.el("assessmentClaimId").value.trim();

        const payload = {
            assessment_date: ui.el("assessmentDate").value,
            report_reference: ui.el("reportReference").value.trim(),
            estimated_repair_cost: ui.el("repairCost").value,
            damage_description: ui.el("damageDescription").value.trim()
        };

        if (!claimId || !payload.assessment_date || payload.estimated_repair_cost === "" || !payload.damage_description) {
            message.textContent = "Please complete all required fields.";
            message.className = "form-message error";
            return;
        }

        button.disabled = true;
        button.textContent = "Submitting...";
        message.textContent = "";

        try {
            const result = await api(`/api/staff/surveyor/claims/${encodeURIComponent(claimId)}/assessment`, {
                method: "POST",
                body: JSON.stringify(payload)
            });
            message.textContent = `${result.message} (Assessment #${result.assessment.assessment_id})`;
            message.className = "form-message success";

            ui.el("assessmentForm").reset();
            ui.el("assessmentDate").value = new Date().toLocaleDateString("en-CA");
            ui.el("submitClaimContext").hidden = true;
            claimsPage = 1;
            historyPage = 1;
            clearClaimContext();
            await loadOverview().catch(error => { ui.el("surveyError").textContent = error.message; });
        } catch (error) {
            message.textContent = error.message;
            message.className = "form-message error";
        } finally {
            button.disabled = false;
            button.textContent = "Submit Assessment";
        }
    });

    ui.el("surveyorLoadDetailBtn").addEventListener("click", () => {
        const val = ui.el("surveyorDetailClaimId").value.trim();
        if (ui.validClaimId(ui.el("surveyorDetailClaimId"))) loadClaimDetails(val);
    });

    let assignTimer, histTimer;
    ui.el("assignedSearch").addEventListener("input", () => {
        clearTimeout(assignTimer);
        claimsPage = 1;
        assignTimer = setTimeout(loadClaims, 250);
    });
    ui.el("historySearch").addEventListener("input", () => {
        clearTimeout(histTimer);
        historyPage = 1;
        histTimer = setTimeout(loadHistory, 250);
    });

    const prevClaims = () => { if (claimsPage > 1) { claimsPage--; loadClaims(); } };
    const nextClaims = () => { if (claimsPage < claimsTotalPages) { claimsPage++; loadClaims(); } };
    ui.el("previousClaimsPage").addEventListener("click", prevClaims);
    ui.el("nextClaimsPage").addEventListener("click", nextClaims);
    ui.el("assignedPrev").addEventListener("click", prevClaims);
    ui.el("assignedNext").addEventListener("click", nextClaims);

    ui.el("previousHistoryPage").addEventListener("click", () => { if (historyPage > 1) { historyPage--; loadHistory(); } });
    ui.el("nextHistoryPage").addEventListener("click", () => { if (historyPage < historyTotalPages) { historyPage++; loadHistory(); } });

    ui.routeSections(pageTitles, "dashboard", showSection, "assessmentDetails", loadClaimDetails);
    try {
        await loadOverview();
    } catch (error) {
        ui.el("surveyError").textContent = error.message;
    }
});
