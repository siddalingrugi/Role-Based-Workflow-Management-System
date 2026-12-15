document.addEventListener("DOMContentLoaded", () => {
    window.ClaimsOfficerApp.initQueuePage({
        statuses: ["ASSESSMENT_PENDING", "ASSESSED"],
        countElId: "investigationCount"
    });
});
