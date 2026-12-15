document.addEventListener("DOMContentLoaded", () => {
    window.ClaimsOfficerApp.initQueuePage({
        statuses: ["SUBMITTED", "UNDER_REVIEW", "REPAIR_DOCUMENTS_PENDING", "CLAIMS_OFFICER_REVIEW"],
        countElId: "pendingReviewsCount"
    });
});
