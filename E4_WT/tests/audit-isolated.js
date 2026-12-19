// Execute the original E2 audit exercise against an in-memory test adapter.
// There is no database connection and no SQL is executed.
const dbPath = require.resolve("../../E2_DBMS/database/db");
const original = {audit_id:1,staff_id:1,customer_id:1,claim_id:1,action:"TEST"};
let pending;
async function execute(sql, args=[]) {
    if (sql.includes("INSERT INTO AUDIT_HISTORY")) {
        pending={audit_id:2,action:args[4]};
        return [{insertId:2}];
    }
    if (sql.includes("WHERE audit_id = ?")) {
        return [[original,pending].filter(row=>row?.audit_id===args[0])];
    }
    if (sql.includes("SELECT")) return [[original]];
    throw Error("Unexpected operation");
}
const db={query:execute,execute,beginTransaction:async()=>{},rollback:async()=>{pending=null;},
    getConnection:async()=>db,release(){},end:async()=>{}};
require.cache[dbPath]={loaded:true,exports:{promise:()=>db}};
const originalError=console.error;
console.error=(...args)=>{process.exitCode=1; originalError(...args);};
console.log("Isolated E2 exercise. These results do not verify MySQL.");
require("../../E2_DBMS/tests/testAuditHistory");
