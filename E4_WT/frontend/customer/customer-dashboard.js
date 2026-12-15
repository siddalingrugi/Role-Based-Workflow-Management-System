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

        claims.slice(0, 5).forEach((claim) => {
            const card = document.createElement("article");
            card.className = "customer-claim-card";

            const heading = document.createElement("div");
            heading.className = "customer-claim-heading";
            const title = document.createElement("h3");
            title.textContent = `${claim.claim_number} · ${claim.peril}`;
            heading.append(title, app.statusBadge(claim.status));

            const grid = document.createElement("div");
            grid.className = "customer-claim-details";
            app.field(grid, "Policy Number", claim.policy_number);
            app.field(grid, "Loss Date", app.date(claim.loss_date));
            app.field(grid, "Claim Amount", app.amount(claim.claim_amount));
            app.field(grid, "Paid Total", app.amount(claim.paid_total));

            const actions = document.createElement("div");
            actions.className = "customer-card-actions";

            const detailsLink = document.createElement("a");
            detailsLink.className = "customer-btn";
            detailsLink.href = `/customer/claims/${encodeURIComponent(claim.claim_id)}`;
            detailsLink.textContent = "View Claim Details";

            const trackLink = document.createElement("a");
            trackLink.className = "customer-btn customer-btn-secondary";
            trackLink.href = `/customer/track?claimId=${encodeURIComponent(claim.claim_id)}`;
            trackLink.textContent = "Track Progress";

            actions.append(detailsLink, trackLink);
            card.append(heading, grid, actions);
            recent.appendChild(card);
        });
    } catch (error) {
        app.message(statusMsg, error.message, "error");
        app.setEmpty(recent, "Unable to load dashboard activity", error.message);
    }
})();
