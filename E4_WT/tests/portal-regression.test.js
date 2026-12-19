// Isolated Express tests. No real database or network outside loopback.
const {test} = require("node:test");
const assert = require("node:assert/strict");
const random = () => require("node:crypto").randomBytes(24).toString("hex");
const bcrypt = require("bcryptjs");
const password = random();
Object.assign(process.env, {DB_NAME:"test", DB_USER:"test", DB_PASSWORD:"", DB_HOST:"127.0.0.1", DB_PORT:"1", JWT_SECRET:random()});
const staff = ["ADMIN","CLAIMS_OFFICER","SURVEYOR","FINANCE_OFFICER"].map((role,i)=>({
    username:role, full_name:"Test User", staff_role:role, staff_id:i+1,
    account_status:"active", password_hash:bcrypt.hashSync(password,5)
}));
let stage, duplicate=false, commits=0, rollbacks=0, active=[1,5];
async function query(sql,args=[]) {
    if (sql.includes("FROM policyholders")) return [[{policyholder_id:1,full_name:"Test Customer"}]];
    if (sql.includes("GET_LOCK")) return [[{acquired:1}]];
    if (sql.includes("RELEASE_LOCK")) return [[]];
    if (sql.includes("MAX(payment_id)")) return [[{highest_id:20}]];
    if (sql.includes("ORDER BY staff_id FOR UPDATE")) return [active.map(staff_id=>({staff_id}))];
    if (sql.includes("FROM staff_accounts")) return [staff.filter(x=>[x.staff_id,x.username].includes(args[0]))];
    if (sql.includes("FROM policies")) return [[{policy_id:1}]];
    if (sql.includes("MAX(claim_id)")) return [[{highest_id:8}]];
    if (sql.includes("FROM claims")) return [[{claim_id:1, workflow_status:stage, current_workflow:stage, claim_amount:150, reserve_amount:100, paid_total:20}]];
    if (sql.includes("SELECT new_value")) return [[]];
    if (sql.includes("SELECT assessment_id")) return [duplicate?[{assessment_id:1}]:[]];
    if (sql.includes("INSERT INTO staff_accounts")) assert.ok(await bcrypt.compare(password,args[2]));
    if (/^\s*(INSERT|UPDATE)/.test(sql)) return [{insertId:5,affectedRows:1}];
    throw Error("Unexpected test query");
}
const mock = {execute:query, query, getConnection:async()=>({
    query,execute:query,beginTransaction:async()=>{},commit:async()=>{commits++},
    rollback:async()=>{rollbacks++},release(){}
})};
const path = require.resolve("../backend/db");
require.cache[path] = {loaded:true,exports:{promise:()=>mock}};
const app = require("../backend/server");
test("portal routes using an isolated persistence adapter", async t=>{
    const server=app.listen(0,"127.0.0.1");
    await new Promise(resolve=>server.once("listening",resolve));
    t.after(()=>server.close());
    const tokens=[];
    let count=0;
    async function check(url,role,status,body,method=body?"POST":"GET") {
        const r=await fetch("http://127.0.0.1:"+server.address().port+"/api/"+url,{
            method,headers:{"Content-Type":"application/json",...(tokens[role]?{Authorization:"Bearer "+tokens[role]}:{})},
            body:JSON.stringify(body)
        });
        assert.equal(r.status,status,url+" expected "+status+" got "+r.status);
        count++;
        return r.json();
    }
    const urls=["admin/overview","staff/claims","staff/surveyor/claims","finance/overview"];
    for (const [i,user] of staff.entries()){
        const role=user.staff_role;
        tokens[i]=(await check("staff/login",null,200,{username:role,role,password})).token;
        assert.equal((await check("staff/me",i,200)).user.role,role);
        for (const [j,url] of urls.entries()) if (i!==j) await check(url,i,403);
        await check(urls[i],null,401);
        await check("customer/me",i,403);
    }
    await check("staff/login",null,401,{username:"ADMIN",role:"ADMIN",password:random()});
    staff[2].account_status="inactive";
    await check("staff/me",2,403);
    staff[2].account_status="active";
    tokens[4]=(await check("customer/verify",null,200,{policyholder_id:1,date_of_birth:"1990-02-01"})).token;
    await check("customer/me",4,200);
    for (const url of urls) await check(url,4,403);
    const filing = {policy_id:1,loss_date:"2025-10-10",loss_state:"KA",peril:"collision",claim_amount:"1200.00"};
    await check("customer/claims",4,400,{...filing,claim_amount:"0"});
    const filed = await check("customer/claims",4,201,filing);
    assert.equal(filed.claim.workflow_status,"SUBMITTED");
    assert.equal(filed.claim.claim_id,9);
    const create={username:"new.user",full_name:"New User",staff_role:"SURVEYOR",password};
    await check("admin/staff",0,201,create);
    const status={account_status:"inactive"};
    await check("admin/staff/1/status",0,400,status,"PATCH");
    await check("admin/staff/2/status",0,200,status,"PATCH");
    active=[5];
    await check("admin/staff/2/status",0,409,status,"PATCH");
    const claim="staff/claims/1/";
    stage="SUBMITTED";
    await check(claim+"start-review",1,200,{});
    stage="UNDER_REVIEW";
    await check(claim+"request-correction",1,200,{remarks:"Missing document"});
    await check(claim+"start-investigation",1,200,{});
    await check(claim+"decision",1,409,{next_status:"APPROVED"});
    stage="CLAIMS_OFFICER_REVIEW";
    await check(claim+"decision",1,400,{next_status:"REJECTED",remarks:" "});
    await check(claim+"decision",1,200,{next_status:"REJECTED",remarks:"Outside coverage"});
    await check(claim+"decision",1,200,{next_status:"APPROVED",reserve_amount:100});
    stage="ASSESSMENT_PENDING";
    const report={estimated_repair_cost:100,damage_description:"Damaged bumper"};
    const assessment="staff/surveyor/claims/1/assessment";
    await check(assessment,2,400,{...report,estimated_repair_cost:-1});
    await check(assessment,2,201,report);
    duplicate=true;
    await check(assessment,2,409,report);
    const payment="finance/1/reimbursements";
    const data={amount:30,method:"bank_transfer",payee:"policyholder"};
    await check(payment,3,409,data);
    stage="APPROVED";
    await check(payment,3,409,{...data,amount:81});
    assert.equal((await check(payment,3,201,data)).outstanding_amount,50);
    stage="REIMBURSEMENT_RECORDED";
    assert.equal((await check(payment,3,201,{...data,amount:80})).workflow_status,"CLOSED");
    for (const amount of ["0.001", true, 1.234, -1, "0", "1e3"]) {
        await check(payment,3,400,{...data,amount});
    }
    await check(payment,3,400,{...data,paid_on:"2026-02-30"});
    await check("admin/staff",0,400,[]);
    assert.equal(commits,10);
    assert.equal(rollbacks,5);
    t.diagnostic(count+" HTTP checks passed");
});
