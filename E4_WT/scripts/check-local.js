// Read-only checks for the owner's existing VICMS installation.
const path = require("node:path");
require("dotenv").config({path:path.resolve(__dirname, "../../E2_DBMS/.env"), quiet:true});
const accounts = [
    [1, "claims.officer", "CLAIMS_OFFICER"],
    [2, "surveyor", "SURVEYOR"],
    [3, "finance.officer", "FINANCE_OFFICER"],
    [4, "admin", "ADMIN"]
];
const tables = ["policyholders", "staff_accounts", "policies", "vehicles", "claims", "assessments", "claim_payments", "audit_history"];
async function verify() {
    const missing = ["DB_HOST","DB_PORT","DB_USER","DB_NAME","JWT_SECRET"].filter(k => !process.env[k]?.trim());
    if (missing.length || process.env.DB_NAME !== "kaggle_auto_insurance_db") {
        console.error("Check the local E2_DBMS/.env file and target database.",missing.length ? "Missing fields: "+missing.join(", ") : "");
        process.exitCode=1;
        return;
    }
    const pool = require("../backend/db").promise();
    let conn;
    try {
        conn=await pool.getConnection();
        await conn.query("START TRANSACTION READ ONLY");
        const [[version]]=await conn.query("SELECT VERSION() AS version");
        console.log("Connected to MySQL",version.version);
        const [found]=await conn.query("SELECT TABLE_NAME AS name, ENGINE AS engine FROM information_schema.tables WHERE table_schema=DATABASE()");
        for (const table of tables) {
            const record=found.find(row=>row.name===table);
            if (!record || record.engine!=="InnoDB") {
                console.error("Review table or storage engine:",table);
                process.exitCode=1;
                continue;
            }
            await conn.query("SELECT 1 FROM "+table+" LIMIT 1");
            console.log("Readable:",table);
        }
        const [rows]=await conn.query("SELECT staff_id,username,staff_role,account_status FROM staff_accounts WHERE staff_id IN (1,2,3,4)");
        for (const [id,name,role] of accounts) {
            const ok=rows.some(row=>Number(row.staff_id)===id && row.username===name &&
                row.staff_role===role && row.account_status.toLowerCase()==="active");
            console.log(role,ok?"matches":"check the existing account");
            if (!ok) process.exitCode=1;
        }
        console.log("No writes made. Test sign-in separately.");
    } finally {
        if (conn) {
            await conn.rollback().catch(()=>{});
            conn.release();
        }
        await pool.end();
    }
}
verify().catch(error=>{
    console.error("Check failed:",error.code || "configuration error");
    process.exitCode=1;
});
