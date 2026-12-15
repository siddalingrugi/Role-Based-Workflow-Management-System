document.addEventListener("DOMContentLoaded", () => {
    window.ClaimsOfficerApp.initQueuePage({
        statuses: ["APPROVED", "REIMBURSEMENT_RECORDED", "CLOSED"],
        countElId: "approvedClaimsCount"
    });
});
