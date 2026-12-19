const app = window.CustomerApp;
const container = document.getElementById("paymentContainer");
const message = document.getElementById("paymentMessage");
const searchInput = document.getElementById("paymentSearch");
const methodFilter = document.getElementById("paymentMethodFilter");
let allPayments = [];

app.wireLogout();

function renderPayments(payments) {
    container.replaceChildren();
    if (!payments.length) {
        app.setEmpty(
            container,
            "No payment records found",
            "Reimbursements recorded by Finance will appear here."
        );
        app.message(message, "");
        return;
    }

    payments.forEach((payment) => {
        const card = document.createElement("article");
        card.className = "customer-claim-card";

        const heading = document.createElement("div");
        heading.className = "customer-claim-heading";
        const title = document.createElement("h2");
        title.textContent = `Payment #${payment.payment_id} · ${payment.claim_number}`;
        const badge = document.createElement("span");
        badge.className = "vicms-badge is-approved";
        badge.textContent = String(payment.method || "payment").replaceAll("_", " ");
        heading.append(app.icon("receipt-text"), title, badge);

        const grid = document.createElement("div");
        grid.className = "customer-claim-details";
        app.field(grid, "Claim Number", payment.claim_number);
        app.field(grid, "Policy Number", payment.policy_number);
        app.field(grid, "Paid On", app.date(payment.paid_on));
        app.field(grid, "Amount", app.amount(payment.amount));
        app.field(grid, "Payee", payment.payee);
        app.field(grid, "Method", String(payment.method || "").replaceAll("_", " "));

        const actions = document.createElement("div");
        actions.className = "customer-card-actions";
        const link = document.createElement("a");
        link.className = "customer-btn customer-btn-secondary";
        link.href = `/customer/claims/${encodeURIComponent(payment.claim_id)}`;
        link.textContent = "View claim details";
        actions.appendChild(link);

        card.append(heading, grid, actions);
        container.appendChild(card);
    });

    app.message(message, `${payments.length} ${payments.length === 1 ? "payment" : "payments"}`);
}

function applyFilters() {
    const q = searchInput.value.trim().toLowerCase();
    const method = methodFilter.value.trim().toLowerCase();
    renderPayments(
        allPayments.filter((p) => {
            const matchMethod = !method || String(p.method || "").toLowerCase() === method;
            const matchSearch =
                !q ||
                [p.claim_number, p.policy_number, p.payee, p.payment_id]
                    .some((v) => String(v || "").toLowerCase().includes(q));
            return matchMethod && matchSearch;
        })
    );
}

searchInput.addEventListener("input", applyFilters);
methodFilter.addEventListener("change", applyFilters);

(async () => {
    try {
        await app.init();
        const data = await app.api("/api/customer/payments");
        allPayments = data.payments || [];

        const totalPaid = allPayments.reduce((sum, p) => sum + Number(p.amount || 0), 0);
        const uniqueClaims = new Set(allPayments.map((p) => p.claim_id)).size;
        document.getElementById("totalPaymentsCount").textContent = allPayments.length.toLocaleString("en-IN");
        document.getElementById("totalReimbursedAmount").textContent = app.amount(totalPaid);
        document.getElementById("uniquePaidClaims").textContent = uniqueClaims.toLocaleString("en-IN");

        renderPayments(allPayments);
    } catch (error) {
        app.message(message, error.message, "error");
        app.setEmpty(container, "Unable to load payment history", error.message);
    }
})();
