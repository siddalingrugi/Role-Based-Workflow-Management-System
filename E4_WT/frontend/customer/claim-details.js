const app = window.CustomerApp;
const container = document.getElementById("claimDetailContainer");
const message = document.getElementById("detailMessage");
const headingEl = document.getElementById("claimDetailHeading");

app.wireLogout();

function buildCard(titleText, badgeNode = null) {
    const card = document.createElement("article");
    card.className = "customer-claim-card";
    card.style.marginBottom = "20px";
    const heading = document.createElement("div");
    heading.className = "customer-claim-heading";
    const h3 = document.createElement("h3");
    h3.textContent = titleText;
    heading.appendChild(h3);
    if (badgeNode) heading.appendChild(badgeNode);
    card.appendChild(heading);
    return card;
}

function renderActionForms(claim) {
    const status = String(claim.status || "").toUpperCase();
    if (status === "CORRECTION_REQUESTED") {
        const card = buildCard("Action Required: Submit Claim Corrections");
        const note = document.createElement("div");
        note.className = "vicms-alert is-warning";
        note.textContent = "Update the corrected claim details below and resubmit for review.";
        card.appendChild(note);

        const form = document.createElement("form");
        form.innerHTML = `
            <div class="claim-form-group"><label for="corrLossDate">Loss Date *</label><input id="corrLossDate" type="date" required></div>
            <div class="claim-form-group"><label for="corrLossState">Loss State *</label><input id="corrLossState" type="text" maxlength="10" required></div>
            <div class="claim-form-group"><label for="corrPeril">Peril *</label>
                <select id="corrPeril" required>
                    <option value="animal">Animal</option><option value="collision">Collision</option>
                    <option value="fire">Fire</option><option value="flood">Flood</option>
                    <option value="glass">Glass</option><option value="hail">Hail</option>
                    <option value="theft">Theft</option><option value="vandalism">Vandalism</option>
                </select>
            </div>
            <div class="claim-form-group"><label for="corrAmount">Claim Amount (₹) *</label><input id="corrAmount" type="number" min="0.01" step="0.01" required></div>
            <div class="claim-form-group"><label for="corrRemarks">Correction Notes</label><textarea id="corrRemarks" rows="3" maxlength="500" placeholder="Explain what was corrected..."></textarea></div>
            <p id="corrMsg" class="claim-message" role="status"></p>
            <button type="submit" class="customer-btn" id="corrSubmitBtn">Resubmit Corrected Claim</button>
        `;
        card.appendChild(form);
        form.querySelector("#corrLossDate").value = String(claim.loss_date || "").slice(0, 10);
        form.querySelector("#corrLossState").value = claim.loss_state || "";
        form.querySelector("#corrPeril").value = claim.peril || "collision";
        form.querySelector("#corrAmount").value = claim.claim_amount || "";

        form.addEventListener("submit", async (e) => {
            e.preventDefault();
            const btn = form.querySelector("#corrSubmitBtn");
            const msg = form.querySelector("#corrMsg");
            btn.disabled = true;
            try {
                const res = await app.api(`/api/customer/claims/${encodeURIComponent(claim.claim_id)}/resubmit`, {
                    method: "POST",
                    body: JSON.stringify({
                        loss_date: form.querySelector("#corrLossDate").value,
                        loss_state: form.querySelector("#corrLossState").value.trim(),
                        peril: form.querySelector("#corrPeril").value,
                        claim_amount: form.querySelector("#corrAmount").value,
                        remarks: form.querySelector("#corrRemarks").value.trim()
                    })
                });
                app.message(msg, res.message, "success");
                await loadClaimDetails(claim.claim_id);
            } catch (err) {
                app.message(msg, err.message, "error");
                btn.disabled = false;
            }
        });
        return card;
    }

    if (status === "ADDITIONAL_INFORMATION_REQUESTED") {
        const card = buildCard("Action Required: Provide Additional Information");
        const note = document.createElement("div");
        note.className = "vicms-alert is-warning";
        note.textContent = "Submit your clarification remarks so the Claims Officer can resume document review.";
        card.appendChild(note);

        const form = document.createElement("form");
        form.innerHTML = `
            <div class="claim-form-group"><label for="infoRemarks">Response / Clarification *</label><textarea id="infoRemarks" rows="3" maxlength="500" required placeholder="Provide the requested details..."></textarea></div>
            <p id="infoMsg" class="claim-message" role="status"></p>
            <button type="submit" class="customer-btn" id="infoSubmitBtn">Submit Additional Information</button>
        `;
        card.appendChild(form);
        form.addEventListener("submit", async (e) => {
            e.preventDefault();
            const btn = form.querySelector("#infoSubmitBtn");
            const msg = form.querySelector("#infoMsg");
            btn.disabled = true;
            try {
                const res = await app.api(`/api/customer/claims/${encodeURIComponent(claim.claim_id)}/provide-info`, {
                    method: "POST",
                    body: JSON.stringify({
                        remarks: form.querySelector("#infoRemarks").value.trim()
                    })
                });
                app.message(msg, res.message, "success");
                await loadClaimDetails(claim.claim_id);
            } catch (err) {
                app.message(msg, err.message, "error");
                btn.disabled = false;
            }
        });
        return card;
    }

    return null;
}

async function loadClaimDetails(claimId) {
    container.replaceChildren();
    const loading = document.createElement("div");
    loading.className = "vicms-loading-box";
    loading.textContent = "Loading claim details...";
    container.appendChild(loading);

    try {
        await app.init();
        const data = await app.api(`/api/customer/claims/${encodeURIComponent(claimId)}`);
        const { claim, assessment, payments, auditHistory } = data;
        headingEl.textContent = `Claim ${claim.claim_number}`;

        container.replaceChildren();

        // 1. Overview & Workflow Progress
        const overviewCard = buildCard(
            `${claim.claim_number} · Claim Overview`,
            app.statusBadge(claim.status)
        );
        const stepperHost = document.createElement("div");
        app.renderWorkflowStepper(stepperHost, claim.status);
        const overviewGrid = document.createElement("div");
        overviewGrid.className = "customer-claim-details";
        app.field(overviewGrid, "Claim ID", claim.claim_id);
        app.field(overviewGrid, "Claim Number", claim.claim_number);
        app.field(overviewGrid, "Loss Date", app.date(claim.loss_date));
        app.field(overviewGrid, "Reported On", app.date(claim.reported_on));
        app.field(overviewGrid, "Loss State", claim.loss_state);
        app.field(overviewGrid, "Incident Peril", claim.peril);
        app.field(overviewGrid, "Claim Amount", app.amount(claim.claim_amount));
        app.field(overviewGrid, "Reserve Amount", app.amount(claim.reserve_amount));
        app.field(overviewGrid, "Paid Total", app.amount(claim.paid_total));
        overviewCard.append(stepperHost, overviewGrid);
        container.appendChild(overviewCard);

        // Action form if correction/additional info requested
        const actionCard = renderActionForms(claim);
        if (actionCard) container.appendChild(actionCard);

        // 2. Policy & Vehicle
        const policyCard = buildCard("Policy & Insured Vehicle");
        const pvGrid = document.createElement("div");
        pvGrid.className = "customer-claim-details";
        app.field(pvGrid, "Policy Number", claim.policy_number);
        app.field(pvGrid, "Coverage", claim.coverage);
        app.field(pvGrid, "Deductible", app.amount(claim.deductible));
        app.field(pvGrid, "Policy Period", `${app.date(claim.start_date)} to ${app.date(claim.end_date)}`);
        app.field(pvGrid, "Vehicle", `${claim.make} ${claim.model} (${claim.model_year})`);
        app.field(pvGrid, "VIN", claim.vin);
        app.field(pvGrid, "Body Type", claim.body_type);
        app.field(pvGrid, "Market Value", app.amount(claim.market_value));
        policyCard.appendChild(pvGrid);
        container.appendChild(policyCard);

        // 3. Surveyor Assessment
        const assessCard = buildCard("Surveyor Assessment");
        if (!assessment) {
            app.setEmpty(assessCard, "No assessment recorded yet", "An inspection report will appear here once completed by a Surveyor.");
        } else {
            const aGrid = document.createElement("div");
            aGrid.className = "customer-claim-details";
            app.field(aGrid, "Assessment ID", assessment.assessment_id);
            app.field(aGrid, "Surveyor", assessment.surveyor_name || "Assigned Surveyor");
            app.field(aGrid, "Assessment Date", app.date(assessment.assessment_date));
            app.field(aGrid, "Report Reference", assessment.report_reference);
            app.field(aGrid, "Estimated Repair Cost", app.amount(assessment.estimated_repair_cost));
            app.field(aGrid, "Status", assessment.assessment_status);
            app.field(aGrid, "Damage Description", assessment.damage_description);
            assessCard.appendChild(aGrid);
        }
        container.appendChild(assessCard);

        // 4. Payments
        const payCard = buildCard("Recorded Claim Payments");
        if (!payments || !payments.length) {
            app.setEmpty(payCard, "No payments recorded", "Payments appear here after claim approval and Finance processing.");
        } else {
            payments.forEach((p) => {
                const pGrid = document.createElement("div");
                pGrid.className = "customer-claim-details";
                pGrid.style.borderBottom = "1px solid #eef2f7";
                pGrid.style.paddingBottom = "12px";
                app.field(pGrid, "Payment ID", `#${p.payment_id}`);
                app.field(pGrid, "Paid On", app.date(p.paid_on));
                app.field(pGrid, "Amount", app.amount(p.amount));
                app.field(pGrid, "Payee", p.payee);
                app.field(pGrid, "Method", String(p.method || "").replaceAll("_", " "));
                payCard.appendChild(pGrid);
            });
        }
        container.appendChild(payCard);

        // 5. Audit / Status Timeline
        const auditCard = buildCard("Workflow Audit Timeline");
        if (!auditHistory || !auditHistory.length) {
            app.setEmpty(auditCard, "No status transitions logged yet", "Transitions will appear as staff process your claim.");
        } else {
            const list = document.createElement("div");
            list.className = "customer-timeline";
            auditHistory.forEach((entry) => {
                const item = document.createElement("div");
                item.className = "customer-timeline-item";
                const hdr = document.createElement("header");
                const left = document.createElement("strong");
                left.textContent = `${entry.action}: ${entry.old_value || "—"} → ${entry.new_value || "—"}`;
                const right = document.createElement("span");
                right.textContent = app.dateTime(entry.created_at);
                hdr.append(left, right);
                const meta = document.createElement("p");
                meta.textContent = `By: ${entry.staff_name || "Policyholder / System"}${entry.remarks ? ` · ${entry.remarks}` : ""}`;
                item.append(hdr, meta);
                list.appendChild(item);
            });
            auditCard.appendChild(list);
        }
        container.appendChild(auditCard);

        app.message(message, "Claim details loaded.", "success");
    } catch (error) {
        app.message(message, error.message, "error");
        app.setEmpty(container, "Unable to load claim details", error.message);
    }
}

const pathMatch = location.pathname.match(/\/customer\/claims\/(\d+)/);
const claimIdParam = new URLSearchParams(location.search).get("claimId") || (pathMatch ? pathMatch[1] : null);
if (!claimIdParam) {
    app.init().catch(() => {});
    app.message(message, "No claim selected. Choose a claim from My Claims.", "error");
    app.setEmpty(container, "No claim ID specified", "Select a claim from My Claims to view full details.");
} else {
    loadClaimDetails(claimIdParam);
}
