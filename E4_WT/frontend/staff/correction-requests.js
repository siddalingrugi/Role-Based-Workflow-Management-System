document.addEventListener("DOMContentLoaded", () => {
    window.ClaimsOfficerApp.initQueuePage({
        statuses: ["CORRECTION_REQUESTED", "ADDITIONAL_INFORMATION_REQUESTED"],
        countElId: "correctionRequestsCount"
    });
});
