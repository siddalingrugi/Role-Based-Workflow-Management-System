
const assert = require("node:assert/strict");
const LockManager = require("../synchronization/lockManager");

const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function runTests() {
    const manager = new LockManager(1000);

    // TEST 1: Immediate lock acquisition
    assert.equal(await manager.acquire("R1", "P1"), true);
    assert.equal(manager.getSnapshot().activeLocksCount, 1);
    console.log("PASS: Immediate lock acquisition");

    // TEST 2: Mutual exclusion
    let secondGranted = false;

    const secondRequest = manager.acquire("R1", "P2")
        .then(() => { secondGranted = true; });

    await delay(20);
    assert.equal(secondGranted, false);

    manager.release("R1", "P1");
    await secondRequest;
    assert.equal(secondGranted, true);
    manager.release("R1", "P2");
    console.log("PASS: Mutual exclusion");

    // TEST 3: FIFO ordering
    await manager.acquire("R2", "P1");

    const order = [];

    const p2 = manager.acquire("R2", "P2").then(() => order.push("P2"));
    const p3 = manager.acquire("R2", "P3").then(() => order.push("P3"));

    await delay(20);
    manager.release("R2", "P1");
    await p2;

    assert.deepEqual(order, ["P2"]);

    manager.release("R2", "P2");
    await p3;

    assert.deepEqual(order, ["P2", "P3"]);
    manager.release("R2", "P3");
    console.log("PASS: FIFO ordering");

    // TEST 4: Pending request cancellation
    await manager.acquire("R3", "P1");

    const cancelledRequest = manager.acquire("R3", "P2");
    const cancellationCheck = assert.rejects(
        cancelledRequest,
        /cancelled/
    );

    await delay(20);
    assert.equal(manager.cancelPending("P2"), 1);
    await cancellationCheck;

    manager.release("R3", "P1");
    assert.equal(manager.getSnapshot().waitingCount, 0);
    console.log("PASS: Pending request cancellation");

    // TEST 5: Timeout
    await manager.acquire("R4", "P1");

    await assert.rejects(
        manager.acquire("R4", "P2", { timeoutMs: 100 }),
        /Lock timeout/
    );

    assert.equal(manager.getSnapshot().waitingCount, 0);
    manager.release("R4", "P1");
    console.log("PASS: Lock timeout");

    // TEST 6: Deadlock prevention
    await manager.acquire("R5", "P1");
    await manager.acquire("R6", "P2");

    const waitingRequest = manager.acquire("R6", "P1");

    await delay(20);

    await assert.rejects(
        manager.acquire("R5", "P2"),
        /Deadlock prevented/
    );

    manager.release("R6", "P2");
    await waitingRequest;

    manager.releaseAll("P1");
    manager.releaseAll("P2");
    console.log("PASS: Deadlock prevention");

    // TEST 7: Multiple resource acquisition
    const acquired = await manager.acquireMany(
        ["R8", "R7", "R8"],
        "P1"
    );

    assert.deepEqual(acquired, ["R7", "R8"]);
    assert.equal(manager.releaseAll("P1"), 2);
    console.log("PASS: Multiple resource acquisition");

    // TEST 8: Release all resources
    await manager.acquire("R9", "P1");
    await manager.acquire("R10", "P1");

    assert.equal(manager.releaseAll("P1"), 2);
    assert.equal(manager.getSnapshot().activeLocksCount, 0);
    console.log("PASS: Release all resources");

    console.log("\nALL 8 LOCK MANAGER TESTS PASSED");
}

runTests().catch(error => {
    console.error("\nLOCK MANAGER TEST FAILED:");
    console.error(error);
    process.exitCode = 1;
});
