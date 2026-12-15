document.addEventListener("DOMContentLoaded", async () => {
    const ui = window.StaffUI;
    const app = window.ClaimsOfficerApp;

    StaffSession.bindLogout("staffLogoutButton", app.LOGIN_PAGE);
    ui.wireMobileDrawer();

    const staff = await StaffSession.requireRole("CLAIMS_OFFICER", app.LOGIN_PAGE);
    if (!staff) return;
    StaffSession.displayUser(staff);

    const root = ui.el("claimDetailRoot");
    const msg = ui.el("claimDetailMsg");
    const claimId = new URLSearchParams(location.search).get("claimId");

    function buildSection(title, badge = null) {
        const sec = document.createElement("section");
        sec.className = "staff-dashboard-section";
        const hdr = document.createElement("div");
        hdr.className = "staff-section-heading";
        hdr.style.display = "flex";
        hdr.style.justifyContent = "space-between";
        hdr.style.alignItems = "center";
        hdr.style.flexWrap = "wrap";
        hdr.style.gap = "10px";
        const h2 = document.createElement("h2");
        h2.textContent = title;
        hdr.appendChild(h2);
        if (badge) hdr.appendChild(badge);
        sec.appendChild(hdr);
        return sec;
    }

    function renderWorkflowActions(section, claim, workflow) {
        const status = workflow.current;
        const form = document.createElement("div");
        form.className = "admin-create-form";

        const remarksLabel = document.createElement("label");
        remarksLabel.textContent = "Officer Remarks";
        const remarksInput = document.createElement("input");
        remarksInput.type = "text";
        remarksInput.maxLength = 500;
        remarksInput.placeholder = "Enter review or decision remarks...";
        remarksLabel.appendChild(remarksInput);

        const reserveLabel = document.createElement("label");
        reserveLabel.textContent = "Reserve Amount (₹, optional on approval)";
        const reserveInput = document.createElement("input");
        reserveInput.type = "number";
        reserveInput.min = "0.01";
        reserveInput.step = "0.01";
        reserveInput.placeholder = String(claim.claimed_amount || "");
        reserveLabel.appendChild(reserveInput);

        if (["SUBMITTED", "UNDER_REVIEW", "ASSESSED", "REPAIR_DOCUMENTS_PENDING", "CLAIMS_OFFICER_REVIEW", "REJECTED"].includes(status)) {
            form.appendChild(remarksLabel);
            if (status === "CLAIMS_OFFICER_REVIEW") form.appendChild(reserveLabel);
        }

        const btnRow = document.createElement("div");
        btnRow.className = "staff-inline-actions";
        btnRow.style.gridColumn = "1 / -1";

        const exec = async (endpoint, body = null) => {
            try {
                const res = await app.runTransition(claim.claim_id, endpoint, body);
                msg.textContent = res.message;
                msg.className = "form-message success";
                await loadDetails();
            } catch (err) {
                msg.textContent = err.message;
                msg.className = "form-message error";
            }
        };

        const addAction = (label, cls, fn) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = cls;
            btn.textContent = label;
            btn.addEventListener("click", fn);
            btnRow.appendChild(btn);
        };

        if (status === "SUBMITTED") {
            addAction("Start Initial Review", "staff-secondary-button", () =>
                exec("start-review", { remarks: remarksInput.value.trim() || "Initial review started." })
            );
            addAction("Send to Surveyor", "staff-primary-button", () =>
                exec("start-investigation")
            );
            addAction("Request Correction", "table-action-button is-warn", () => {
                if (!remarksInput.value.trim()) {
                    msg.textContent = "Enter correction remarks first.";
                    msg.className = "form-message error";
                    return;
                }
                exec("request-correction", { remarks: remarksInput.value.trim() });
            });
        } else if (status === "UNDER_REVIEW") {
            addAction("Send to Surveyor", "staff-primary-button", () => exec("start-investigation"));
            addAction("Request Correction", "table-action-button is-warn", () => {
                if (!remarksInput.value.trim()) {
                    msg.textContent = "Enter correction remarks first.";
                    msg.className = "form-message error";
                    return;
                }
                exec("request-correction", { remarks: remarksInput.value.trim() });
            });
            addAction("Proceed to Document Review", "staff-secondary-button", () =>
                exec("skip-to-documents", { remarks: remarksInput.value.trim() || "Proceeding to repair document review." })
            );
        } else if (status === "ASSESSED") {
            addAction("Advance to Document Review", "staff-primary-button", () =>
                exec("advance-to-final-review", { remarks: remarksInput.value.trim() || "Assessment reviewed; repair documentation pending." })
            );
        } else if (status === "REPAIR_DOCUMENTS_PENDING") {
            addAction("Confirm Documents for Final Review", "staff-primary-button", () =>
                exec("confirm-documents", { remarks: remarksInput.value.trim() || "Supporting documentation confirmed." })
            );
            addAction("Request Additional Info", "table-action-button is-warn", () => {
                if (!remarksInput.value.trim()) {
                    msg.textContent = "Enter remarks specifying what additional information is needed.";
                    msg.className = "form-message error";
                    return;
                }
                exec("request-additional-info", { remarks: remarksInput.value.trim() });
            });
        } else if (status === "CLAIMS_OFFICER_REVIEW") {
            addAction("Approve Claim", "staff-primary-button", () => {
                const payload = {
                    next_status: "APPROVED",
                    remarks: remarksInput.value.trim() || "Claim approved after final review."
                };
                if (reserveInput.value.trim()) payload.reserve_amount = Number(reserveInput.value.trim());
                exec("decision", payload);
            });
            addAction("Reject Claim", "table-action-button is-danger", () => {
                if (!remarksInput.value.trim()) {
                    msg.textContent = "Rejection remarks are required.";
                    msg.className = "form-message error";
                    return;
                }
                exec("decision", {
                    next_status: "REJECTED",
                    remarks: remarksInput.value.trim()
                });
            });
        } else if (status === "REJECTED") {
            addAction("Close Rejected Claim", "table-action-button is-danger", () =>
                exec("close", { remarks: remarksInput.value.trim() || "Rejected claim closed." })
            );
        } else {
            const info = document.createElement("p");
            info.style.margin = "0";
            info.style.color = "#5b7087";
            info.textContent =
                status === "APPROVED" || status === "REIMBURSEMENT_RECORDED"
                    ? "Claim is in Finance queue for reimbursement processing."
                    : status === "CLOSED"
                        ? "This claim is in terminal CLOSED state."
                        : "Awaiting action from Policyholder or Surveyor.";
            btnRow.appendChild(info);
        }

        form.appendChild(btnRow);
        section.appendChild(form);

        const graphNote = document.createElement("p");
        graphNote.style.fontSize = "12px";
        graphNote.style.color = "#5b7087";
        graphNote.textContent = `E1 Valid Next Transitions: ${(workflow.allowedNext || []).join(", ") || "None (Terminal)"} · Reachable Stages (DFS): ${(workflow.reachableStages || []).join(" → ")}`;
        section.appendChild(graphNote);
    }

    async function loadDetails() {
        if (!claimId) {
            root.innerHTML = '<div class="vicms-empty-box"><strong>No claim ID provided</strong><p>Select a claim from All Claims.</p></div>';
            return;
        }
        root.innerHTML = '<div class="vicms-loading-box">Loading claim workflow details...</div>';

        try {
            const data = await app.api(`/api/staff/claims/${encodeURIComponent(claimId)}`);
            const { claim, assessment, payments, auditHistory, workflow } = data;
            ui.el("claimDetailHeading").textContent = `Claim ${claim.claim_number || `#${claim.claim_id}`}`;
            ui.clear(root);

            // 1. Workflow & Actions
            const wfSec = buildSection("Workflow Status & E1 Actions", ui.statusBadge(workflow.current));
            const stepper = document.createElement("div");
            ui.renderWorkflowStepper(stepper, workflow.current);
            wfSec.appendChild(stepper);
            renderWorkflowActions(wfSec, claim, workflow);
            root.appendChild(wfSec);

            // 2. Claim, Policyholder & Vehicle
            const infoSec = buildSection("Claim, Policyholder & Vehicle Information");
            infoSec.appendChild(
                ui.createDetailGrid([
                    ["Claim ID", claim.claim_id],
                    ["Claim Number", claim.claim_number],
                    ["Policyholder", `${claim.customer_name} (ID ${claim.policyholder_id})`],
                    ["Location", `${claim.customer_city || ""}, ${claim.customer_state || ""} ${claim.customer_zip || ""}`],
                    ["Credit Band", claim.credit_band],
                    ["Policy Number", claim.policy_number],
                    ["Coverage & Deductible", `${claim.coverage} · ${ui.formatCurrency(claim.deductible)}`],
                    ["Vehicle", `${claim.make} ${claim.model} (${claim.model_year})`],
                    ["VIN", claim.vin],
                    ["Market Value", ui.formatCurrency(claim.market_value)],
                    ["Loss Date / State", `${ui.formatDate(claim.loss_date)} · ${claim.loss_state}`],
                    ["Peril", claim.peril],
                    ["Claimed Amount", ui.formatCurrency(claim.claimed_amount)],
                    ["Reserve Amount", ui.formatCurrency(claim.reserve_amount)],
                    ["Paid Total", ui.formatCurrency(claim.paid_total)]
                ])
            );
            root.appendChild(infoSec);

            // 3. Assessment
            const assessSec = buildSection("Surveyor Assessment");
            if (!assessment) {
                assessSec.innerHTML += '<div class="vicms-empty-box"><strong>No assessment yet</strong><p>Surveyor assessment will appear here once submitted.</p></div>';
            } else {
                assessSec.appendChild(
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
            root.appendChild(assessSec);

            // 4. Payments
            const paySec = buildSection(`Recorded Payments (${(payments || []).length})`);
            if (!payments || !payments.length) {
                paySec.innerHTML += '<div class="vicms-empty-box"><strong>No payments recorded</strong></div>';
            } else {
                payments.forEach((p) => {
                    paySec.appendChild(
                        ui.createDetailGrid([
                            ["Payment ID", p.payment_id],
                            ["Paid On", ui.formatDate(p.paid_on)],
                            ["Amount", ui.formatCurrency(p.amount)],
                            ["Payee", p.payee],
                            ["Method", p.method]
                        ])
                    );
                });
            }
            root.appendChild(paySec);

            // 5. Audit History
            const auditSec = buildSection(`Audit History (${(auditHistory || []).length})`);
            if (!auditHistory || !auditHistory.length) {
                auditSec.innerHTML += '<div class="vicms-empty-box"><strong>No audit entries recorded yet</strong></div>';
            } else {
                auditHistory.forEach((a) => {
                    const row = document.createElement("div");
                    row.className = "vicms-alert is-info";
                    row.textContent = `${ui.formatDateTime(a.created_at)} · ${a.action} (${a.old_value || "—"} → ${a.new_value || "—"}) · ${a.staff_name || "Policyholder / System"} · ${a.remarks || ""}`;
                    auditSec.appendChild(row);
                });
            }
            root.appendChild(auditSec);
        } catch (err) {
            root.innerHTML = `<div class="vicms-alert is-error">${err.message}</div>`;
        }
    }

    await loadDetails();
});
