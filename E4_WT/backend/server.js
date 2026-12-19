const express = require("express");
const dotenv = require("dotenv");
const path = require("path");

dotenv.config({ path: path.resolve(__dirname, "../../E2_DBMS/.env") });

const kaggleCustomerRoutes = require("./routes/kaggleCustomer");
const staffAuthRoutes = require("./routes/kaggleStaffAuth");
const staffClaimsRoutes = require("./routes/kaggleStaffClaims");
const surveyorRoutes = require("./routes/kaggleSurveyorAssessments");
const adminRoutes = require("./routes/adminOperations");
const financeRoutes = require("./routes/financeOperations");
const datasetRoutes = require("./routes/kaggleDataset");

const app = express();
const PORT = process.env.PORT || 3000;
const frontendDir = path.resolve(__dirname, "../frontend");

app.use("/api", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
});
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));

app.use("/api", (req, res, next) => {
    if (["POST", "PATCH"].includes(req.method) &&
        (!req.body || typeof req.body !== "object" || Array.isArray(req.body))) {
        return res.status(400).json({success:false, message:"A request body is required."});
    }
    next();
});

// API Routes
app.use("/api/customer", kaggleCustomerRoutes);
app.use("/api/staff", staffAuthRoutes);
app.use("/api/staff", staffClaimsRoutes);
app.use("/api/staff", surveyorRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/finance", financeRoutes);
app.use("/api/dataset", datasetRoutes);

app.get("/api/health", (req, res) => {
    res.json({
        success: true,
        message: "Vehicle Insurance Claim Management System is running."
    });
});

// Clean Portal Page Routes
const sendPage = (relativePath) => (req, res) => {
    res.sendFile(path.join(frontendDir, relativePath));
};

app.get("/", sendPage("index.html"));

// Customer Portal Routes
app.get(["/customer", "/customer/"], sendPage("customer/index.html"));
app.get(["/customer/login", "/customer/login/"], sendPage("customer/login.html"));
app.get(["/customer/dashboard", "/customer/dashboard/"], sendPage("customer/dashboard.html"));
app.get(["/customer/policies", "/customer/policies/"], sendPage("customer/policies.html"));
app.get(["/customer/vehicles", "/customer/vehicles/"], sendPage("customer/vehicles.html"));
app.get(["/customer/claims", "/customer/claims/"], sendPage("customer/my-claims.html"));
app.get(["/customer/claims/new", "/customer/claims/new/"], sendPage("customer/submit-claim.html"));
app.get(["/customer/claims/:claimId", "/customer/claims/:claimId/"], sendPage("customer/claim-details.html"));
app.get(["/customer/track", "/customer/track/"], sendPage("customer/track-claim.html"));
app.get(["/customer/payments", "/customer/payments/"], sendPage("customer/reimbursements.html"));
app.get(["/customer/profile", "/customer/profile/"], sendPage("customer/my-profile.html"));

// Staff Portal Routes
app.get(["/staff", "/staff/"], sendPage("staff/index.html"));
app.get(["/staff/admin/login", "/staff/admin/login/"], sendPage("staff/admin-login.html"));
app.get(["/staff/admin/dashboard", "/staff/admin/dashboard/"], sendPage("staff/admin-dashboard.html"));
app.get(["/staff/finance/login", "/staff/finance/login/"], sendPage("staff/finance-login.html"));
app.get(["/staff/finance/dashboard", "/staff/finance/dashboard/"], sendPage("staff/finance-dashboard.html"));
app.get(["/staff/claims-officer/login", "/staff/claims-officer/login/"], sendPage("staff/claims-login.html"));
app.get(["/staff/claims-officer/dashboard", "/staff/claims-officer/dashboard/"], sendPage("staff/claims-dashboard.html"));
app.get(["/staff/surveyor/login", "/staff/surveyor/login/"], sendPage("staff/surveyor-login.html"));
app.get(["/staff/surveyor/dashboard", "/staff/surveyor/dashboard/"], sendPage("staff/surveyor-dashboard.html"));

// Static Frontend Assets & Direct HTML Pages
app.use(express.static(frontendDir, { redirect: false }));

// API 404 Handler
app.use("/api", (req, res) => {
    res.status(404).json({
        success: false,
        message: "API endpoint not found."
    });
});

// Centralized Safe Error Handler
app.use((err, req, res, next) => {
    if (err.type === "entity.parse.failed" || err.type === "entity.too.large") {
        return res.status(err.status).json({success:false, message:"Invalid request body."});
    }
    console.error("Unhandled server error:", err.code || err.name);
    if (res.headersSent) return next(err);
    return res.status(500).json({
        success: false,
        message: "An unexpected server error occurred."
    });
});

if (require.main === module) {
    app.listen(PORT, () => console.log(`Server running at http://localhost:${PORT}`));
}

module.exports = app;
