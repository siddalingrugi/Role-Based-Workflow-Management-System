const app = window.CustomerApp;
const form = document.getElementById("claimForm");
const policySelect = document.getElementById("policyId");
const vehicleInfo = document.getElementById("vehicleInfo");
const policyHint = document.getElementById("policyCoverageHint");
const message = document.getElementById("claimMessage");
const button = document.getElementById("submitClaimButton");
const submittedActions = document.getElementById("submittedClaimActions");
let policies = [];

app.wireLogout();

function updateSelectedPolicyDetails() {
    const p = policies.find((x) => String(x.policy_id) === policySelect.value);
    if (!p) {
        vehicleInfo.value = "";
        policyHint.textContent = "Select a policy to see coverage period and vehicle details.";
        return;
    }
    vehicleInfo.value = `${p.make} ${p.model} (${p.model_year})\nVIN ${p.vin}`;
    policyHint.textContent = `${p.policy_number} · ${p.coverage} · Valid ${app.date(p.start_date)} to ${app.date(p.end_date)} · Deductible ${app.amount(p.deductible)}`;
    const dateInput = document.getElementById("incidentDate");
    const todayStr = new Date().toISOString().slice(0, 10);
    const endStr = String(p.end_date).slice(0, 10);
    dateInput.min = String(p.start_date).slice(0, 10);
    dateInput.max = endStr < todayStr ? endStr : todayStr;
}

async function initialize() {
    try {
        await app.init();
        const data = await app.api("/api/customer/policies");
        policies = (data.policies || []).filter((p) => String(p.status).toLowerCase() === "active");
        policySelect.replaceChildren(new Option("Select active policy", ""));
        policies.forEach((p) =>
            policySelect.add(
                new Option(`${p.policy_number} · ${p.make} ${p.model}`, p.policy_id)
            )
        );
        const preselected = new URLSearchParams(location.search).get("policyId");
        if (preselected && policies.some((p) => String(p.policy_id) === preselected)) {
            policySelect.value = preselected;
            updateSelectedPolicyDetails();
            fitVehicleDetails();
        }
        if (!policies.length) {
            app.message(message, "No active policies are available for claim submission.", "error");
            button.disabled = true;
        }
    } catch (error) {
        app.message(message, error.message, "error");
    }
}

policySelect.addEventListener("change", updateSelectedPolicyDetails);
// Keep the full vehicle description visible with long model names and narrow screens.
function fitVehicleDetails() {
    vehicleInfo.style.height = "auto";
    vehicleInfo.style.height = (vehicleInfo.scrollHeight + 2) + "px";
}
if (window.ResizeObserver) new ResizeObserver(fitVehicleDetails).observe(policySelect);
policySelect.addEventListener("change", fitVehicleDetails);

form.addEventListener("submit", async (event) => {
    event.preventDefault();
    submittedActions.replaceChildren();
    if (!form.reportValidity()) return;

    const body = {
        policy_id: Number(policySelect.value),
        loss_date: document.getElementById("incidentDate").value,
        loss_state: document.getElementById("lossState").value.trim(),
        peril: document.getElementById("peril").value,
        claim_amount: document.getElementById("claimedAmount").value
    };

    button.disabled = true;
    button.textContent = "Submitting...";
    app.message(message, "Submitting claim...");

    try {
        const data = await app.api("/api/customer/claims", {
            method: "POST",
            body: JSON.stringify(body)
        });
        app.message(
            message,
            `Claim ${data.claim.claim_number} submitted successfully.`,
            "success"
        );
        const viewBtn = document.createElement("a");
        viewBtn.className = "customer-btn";
        viewBtn.href = `/customer/claims/${encodeURIComponent(data.claim.claim_id)}`;
        viewBtn.textContent = `View ${data.claim.claim_number}`;
        const trackBtn = document.createElement("a");
        trackBtn.className = "customer-btn customer-btn-secondary";
        trackBtn.href = `/customer/track?claimId=${encodeURIComponent(data.claim.claim_id)}`;
        trackBtn.textContent = "Track claim";
        submittedActions.append(viewBtn, trackBtn);

        form.reset();
        fitVehicleDetails();
        vehicleInfo.value = "";
        policyHint.textContent = "Select a policy to see coverage period and vehicle details.";
    } catch (error) {
        app.message(message, error.message, "error");
    } finally {
        button.disabled = false;
        button.textContent = "Submit claim";
    }
});

initialize();
