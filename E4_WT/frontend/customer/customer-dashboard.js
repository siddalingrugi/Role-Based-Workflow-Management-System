const app = window.CustomerApp;
app.wireLogout();

(async () => {
    const recent = document.getElementById("recentClaims");
    const statusMsg = document.getElementById("dashboardStatusMsg");

    try {
        await app.init();
        const [policiesData, vehiclesData, claimsData] = await Promise.all([
            app.api("/api/customer/policies"),
            app.api("/api/customer/vehicles"),
            app.api("/api/customer/claims")
        ]);

        const policies = policiesData.policies || [];
        const vehicles = vehiclesData.vehicles || [];
        const claims = claimsData.claims || [];

        const activePolicies = policies.filter(
            (p) => String(p.status || "").toLowerCase() === "active"
        ).length;

        const pendingCount = claims.filter((c) => app.isPendingStatus(c.status)).length;
        const approvedCount = claims.filter((c) => app.isApprovedStatus(c.status)).length;
        const completedCount = claims.filter((c) => app.isCompletedStatus(c.status)).length;

        document.getElementById("totalPolicies").textContent = policies.length.toLocaleString("en-IN");
        document.getElementById("activePoliciesNote").textContent = `${activePolicies} active`;
        document.getElementById("totalVehicles").textContent = vehicles.length.toLocaleString("en-IN");
        document.getElementById("totalClaims").textContent = claims.length.toLocaleString("en-IN");
        document.getElementById("pendingClaims").textContent = pendingCount.toLocaleString("en-IN");
        document.getElementById("approvedClaims").textContent = approvedCount.toLocaleString("en-IN");
        document.getElementById("completedClaims").textContent = completedCount.toLocaleString("en-IN");

        recent.replaceChildren();
        if (!claims.length) {
            app.setEmpty(
                recent,
                "No claims have been recorded yet",
                "When you submit a claim under an active policy, it will appear here."
            );
            return;
        }

        const table = document.createElement("table");
        table.setAttribute("aria-label", "Recent claims");
        const columns = ["Claim", "Policy", "Loss date", "Claimed", "Paid", "Status", "Actions"];
        const header = table.createTHead().insertRow();
        columns.forEach((text) => {
            const th = document.createElement("th");
            th.scope = "col";
            th.textContent = text;
            header.append(th);
        });
        const tbody = table.createTBody();
        claims.slice(0, 5).forEach((claim) => {
            const row = tbody.insertRow();
            function cell(value) {
                const td = row.insertCell();
                td.dataset.label = columns[td.cellIndex];
                if (value != null) td.append(value);
                return td;
            }
            const id = encodeURIComponent(claim.claim_id);
            const details = document.createElement("a");
            details.href = `/customer/claims/${id}`;
            details.textContent = claim.claim_number;
            const incident = document.createElement("small");
            incident.textContent = claim.peril;
            cell(details).append(incident);
            cell(claim.policy_number);
            cell(app.date(claim.loss_date));
            cell(app.amount(claim.claim_amount));
            cell(app.amount(claim.paid_total));
            cell(app.statusBadge(claim.status));
            const track = document.createElement("a");
            track.className = "text-link";
            track.href = `/customer/track?claimId=${id}`;
            track.setAttribute("aria-label", `Track ${claim.claim_number}`);
            track.append("Track", app.icon("arrow-right"));
            cell(track);
        });
        recent.append(table);
    } catch (error) {
        app.message(statusMsg, error.message, "error");
        app.setEmpty(recent, "Unable to load dashboard activity", error.message);
    }
})();
