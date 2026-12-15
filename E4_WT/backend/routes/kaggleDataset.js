const express = require("express");
const router = express.Router();
const { authenticateToken, authorizeRoles } = require("../middleware/authMiddleware");
const { getSummary, getRecords } = require("../services/kaggleDatasetService");
const osEngine = require("../services/osEngineService");

router.use(authenticateToken, authorizeRoles("ADMIN", "FINANCE_OFFICER", "CLAIMS_OFFICER"));

router.get("/summary", async (req, res) => {
    try {
        const data = await osEngine.executeDatasetRead(
            req.user?.username || "STAFF",
            "KAGGLE_SUMMARY",
            () => getSummary()
        );
        res.json({ success: true, source: "Kaggle VehicleInsuranceData.csv", data });
    } catch (error) {
        console.error("Kaggle summary error:", error.message);
        res.status(500).json({ success: false, message: "Unable to read the Kaggle dataset." });
    }
});

router.get("/records", async (req, res) => {
    try {
        const result = await osEngine.executeDatasetRead(
            req.user?.username || "STAFF",
            "KAGGLE_RECORDS",
            () => getRecords({
                page: req.query.page,
                pageSize: req.query.pageSize,
                search: req.query.search,
                policyType: req.query.policyType,
                coverage: req.query.coverage,
                vehicleClass: req.query.vehicleClass,
                salesChannel: req.query.salesChannel
            })
        );
        res.json({ success: true, ...result });
    } catch (error) {
        console.error("Kaggle records error:", error.message);
        res.status(500).json({ success: false, message: "Unable to retrieve Kaggle records." });
    }
});

module.exports = router;
