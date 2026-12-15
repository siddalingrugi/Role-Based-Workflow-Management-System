document.addEventListener("DOMContentLoaded", () => {
    window.ClaimsOfficerApp.initQueuePage({
        statuses: ["REJECTED"],
        countElId: "rejectedClaimsCount"
    });
});
