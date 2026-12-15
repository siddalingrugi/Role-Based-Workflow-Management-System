const app = window.CustomerApp;
const form = document.getElementById("trackClaimForm");
const input = document.getElementById("claimId");
const message = document.getElementById("trackMessage");
const details = document.getElementById("claimDetails");
const button = document.getElementById("trackButton");

app.wireLogout();

function showClaim(claim) {
    details.replaceChildren();

    const heading = document.createElement("div");
    heading.className = "customer-claim-heading";
    const title = document.createElement("h3");
    title.textContent = `${claim.claim_number} (ID #${claim.claim_id})`;
    heading.append(title, app.statusBadge(claim.status));

    const stepperHost = document.createElement("div");
    app.renderWorkflowStepper(stepperHost, claim.status);

    const grid = document.createElement("div");
    grid.className = "customer-claim-details";
    app.field(grid, "Policy Number", claim.policy_number);
    app.field(grid, "Loss Date", app.date(claim.loss_date));
    app.field(grid, "Reported On", app.date(claim.reported_on));
    app.field(grid, "Loss State", claim.loss_state);
    app.field(grid, "Incident Type", claim.peril);
    app.field(grid, "Workflow Status", app.formatStatusLabel(claim.status));
    app.field(grid, "Claim Amount", app.amount(claim.claim_amount));
    app.field(grid, "Reserve Amount", app.amount(claim.reserve_amount));
    app.field(grid, "Paid Total", app.amount(claim.paid_total));

    const actions = document.createElement("div");
    actions.className = "customer-card-actions";
    const detailLink = document.createElement("a");
    detailLink.className = "customer-btn";
    detailLink.href = `/customer/claims/${encodeURIComponent(claim.claim_id)}`;
    detailLink.textContent = "Open Full Claim Details & Timeline →";
    actions.appendChild(detailLink);

    details.append(heading, stepperHost, grid, actions);
    details.style.display = "block";
}

async function track(value) {
    button.disabled = true;
    details.style.display = "none";
    app.message(message, "Searching claim records...");
    try {
        await app.init();
        const data = await app.api(`/api/customer/claims/track?q=${encodeURIComponent(String(value).trim())}`);
        if (!data.claim) throw new Error("No matching claim was found in your account.");
        showClaim(data.claim);
        const daaNote = data.daa && data.daa.found
            ? ` (Verified via E1 Binary Search at index ${data.daa.sortedIndex})`
            : "";
        app.message(message, `Claim information loaded.${daaNote}`, "success");
    } catch (error) {
        app.message(message, error.message, "error");
    } finally {
        button.disabled = false;
    }
}

form.addEventListener("submit", (e) => {
    e.preventDefault();
    if (form.reportValidity()) track(input.value);
});

(async () => {
    const params = new URLSearchParams(location.search);
    const id = params.get("claimId");
    if (id) {
        input.value = id;
        track(id);
    } else {
        try {
            await app.init();
        } catch (e) {
            app.message(message, e.message, "error");
        }
    }
})();
