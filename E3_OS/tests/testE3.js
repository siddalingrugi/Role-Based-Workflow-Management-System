
const { Kernel, Mutex } = require("../kernel/kernel");
const assert = require("assert");

async function runTests() {
    const kernel = new Kernel();

    console.log("E3 OS ENGINE TESTING STARTED\n");

    // TEST 1: Process creation
    const pid = kernel.createProcess("ClaimProcess", async () => "Completed");
    assert.strictEqual(kernel.processManager.get(pid).state, "READY");
    console.log("PASS: Process creation");

    // TEST 2: FCFS scheduling
    assert.strictEqual(kernel.scheduler.next(), pid);
    console.log("PASS: FCFS CPU scheduling");

    // TEST 3: Process execution
    const result = await kernel.processManager.execute(pid);
    assert.strictEqual(result, "Completed");
    assert.strictEqual(kernel.processManager.get(pid).state, "TERMINATED");
    console.log("PASS: Process execution");

    // TEST 4: Mutual exclusion
    const mutex = new Mutex();
    let counter = 0;

    await Promise.all(Array.from({ length: 100 }, () =>
        mutex.runExclusive(async () => {
            const current = counter;
            await new Promise(resolve => setTimeout(resolve, 1));
            counter = current + 1;
        })
    ));

    assert.strictEqual(counter, 100);
    console.log("PASS: Mutual exclusion and concurrent access");

    // TEST 5: Memory allocation and release
    kernel.memoryManager.allocate("P1", 256);
    assert.strictEqual(kernel.memoryManager.getAvailableMemory(), 768);
    kernel.memoryManager.release("P1");
    assert.strictEqual(kernel.memoryManager.getAvailableMemory(), 1024);
    console.log("PASS: Memory allocation and release");

    // TEST 6: File system
    kernel.fileSystem.create("claim.txt", "Claim submitted");
    assert.strictEqual(kernel.fileSystem.read("claim.txt"), "Claim submitted");
    kernel.fileSystem.write("claim.txt", "Claim approved");
    assert.strictEqual(kernel.fileSystem.read("claim.txt"), "Claim approved");
    console.log("PASS: File create, read and write");

    // TEST 7: I/O management
    const ioResult = await kernel.ioManager.execute(async () => "IO Complete");
    assert.strictEqual(ioResult, "IO Complete");
    assert.strictEqual(kernel.ioManager.activeRequests, 0);
    console.log("PASS: I/O request management");

    // TEST 8: Resource acquisition and release
    kernel.resourceManager.register("Printer", 1);
    await kernel.resourceManager.acquire("Printer", "P1");
    assert.strictEqual(kernel.resourceManager.resources.get("Printer").available, 0);
    kernel.resourceManager.release("Printer", "P1");
    console.log("PASS: Resource acquisition and release");

    // TEST 9: System call interface
    await kernel.systemCall("createFile", "system.txt");
    assert.strictEqual(await kernel.systemCall("readFile", "system.txt"), "");
    console.log("PASS: System call interface");

    // TEST 10: Invalid system call
    await assert.rejects(
        kernel.systemCall("invalidOperation"),
        /Unsupported system call/
    );
    console.log("PASS: Invalid system call rejection");

    // TEST 11: FIFO resource waiting
    kernel.resourceManager.register("SharedResource", 1);
    await kernel.resourceManager.acquire("SharedResource", "P1");

    const order = [];

    const firstWaiter = kernel.resourceManager
        .acquire("SharedResource", "P2")
        .then(() => order.push("P2"));

    const secondWaiter = kernel.resourceManager
        .acquire("SharedResource", "P3")
        .then(() => order.push("P3"));

    kernel.resourceManager.release("SharedResource", "P1");
    await firstWaiter;
    assert.deepStrictEqual(order, ["P2"]);

    kernel.resourceManager.release("SharedResource", "P2");
    await secondWaiter;
    assert.deepStrictEqual(order, ["P2", "P3"]);

    kernel.resourceManager.release("SharedResource", "P3");
    console.log("PASS: FIFO resource waiting");

    // TEST 12: Memory exhaustion
    kernel.memoryManager.allocate("P2", 1024);

    assert.throws(
        () => kernel.memoryManager.allocate("P3", 1),
        /Insufficient memory/
    );

    kernel.memoryManager.release("P2");
    console.log("PASS: Memory exhaustion handling");

    // TEST 13: Process failure
    const failedPid = kernel.createProcess("FailedProcess", async () => {
        throw new Error("Simulated process failure");
    });

    await assert.rejects(
        kernel.processManager.execute(failedPid),
        /Simulated process failure/
    );

    assert.strictEqual(kernel.processManager.get(failedPid).state, "FAILED");
    console.log("PASS: Process failure handling");

    // TEST 14: Global resource ordering
    kernel.resourceManager.register("ResourceA", 1);
    kernel.resourceManager.register("ResourceB", 1);

    await kernel.resourceManager.acquire("ResourceB", "P4");

    await assert.rejects(
        kernel.resourceManager.acquire("ResourceA", "P4"),
        /Resource order violation/
    );

    kernel.resourceManager.releaseAll("P4");
    console.log("PASS: Global resource ordering");

    // TEST 15: Release all process resources
    await kernel.resourceManager.acquire("ResourceA", "P5");
    await kernel.resourceManager.acquire("ResourceB", "P5");

    const releasedCount = kernel.resourceManager.releaseAll("P5");
    assert.strictEqual(releasedCount, 2);
    assert.strictEqual(kernel.resourceManager.processAllocations.has("P5"), false);

    console.log("PASS: Release all process resources");
    // TEST 16: Resource cleanup after successful process execution
    const cleanupSuccessPid = kernel.processManager.create(
        "Cleanup Success",
        async () => "Completed"
    );

    await kernel.resourceManager.acquire("ResourceA", cleanupSuccessPid);

    await kernel.processManager.execute(cleanupSuccessPid);

    assert.strictEqual(
        kernel.resourceManager.processAllocations.has(cleanupSuccessPid),
        false
    );

    console.log("PASS: Resource cleanup after successful execution");

    // TEST 17: Resource cleanup after process failure
    const cleanupFailurePid = kernel.processManager.create(
        "Cleanup Failure",
        async () => {
            throw new Error("Expected failure");
        }
    );

    await kernel.resourceManager.acquire("ResourceA", cleanupFailurePid);

    await assert.rejects(
        kernel.processManager.execute(cleanupFailurePid),
        /Expected failure/
    );

    assert.strictEqual(
        kernel.resourceManager.processAllocations.has(cleanupFailurePid),
        false
    );

    console.log("PASS: Resource cleanup after process failure");

    // TEST 18: Resource cleanup after process termination
    const cleanupTerminatePid = kernel.processManager.create(
        "Cleanup Termination",
        async () => "Not executed"
    );

    await kernel.resourceManager.acquire("ResourceA", cleanupTerminatePid);

    assert.strictEqual(
        kernel.processManager.terminate(cleanupTerminatePid),
        true
    );

    assert.strictEqual(
        kernel.resourceManager.processAllocations.has(cleanupTerminatePid),
        false
    );

    console.log("PASS: Resource cleanup after termination");

    // TEST 28: Memory cleanup after successful process execution
    const memorySuccessPid = kernel.processManager.create(
        "Memory Cleanup Success",
        async () => "Completed"
    );

    kernel.memoryManager.allocate(memorySuccessPid, 128);

    await kernel.processManager.execute(memorySuccessPid);

    assert.strictEqual(
        kernel.memoryManager.allocations.has(memorySuccessPid),
        false
    );

    console.log("PASS: Memory cleanup after successful execution");

    // TEST 29: Memory cleanup after process failure
    const memoryFailurePid = kernel.processManager.create(
        "Memory Cleanup Failure",
        async () => {
            throw new Error("Expected memory cleanup failure");
        }
    );

    kernel.memoryManager.allocate(memoryFailurePid, 128);

    await assert.rejects(
        kernel.processManager.execute(memoryFailurePid),
        /Expected memory cleanup failure/
    );

    assert.strictEqual(
        kernel.memoryManager.allocations.has(memoryFailurePid),
        false
    );

    console.log("PASS: Memory cleanup after process failure");

    // TEST 30: Memory cleanup after process termination
    const memoryTerminatePid = kernel.processManager.create(
        "Memory Cleanup Termination",
        async () => "Not executed"
    );

    kernel.memoryManager.allocate(memoryTerminatePid, 128);

    assert.strictEqual(
        kernel.processManager.terminate(memoryTerminatePid),
        true
    );

    assert.strictEqual(
        kernel.memoryManager.allocations.has(memoryTerminatePid),
        false
    );

    console.log("PASS: Memory cleanup after termination");


        // TEST 19: Thread creation
    const threadPid = kernel.processManager.create(
        "Thread Parent",
        async () => "Parent completed"
    );

    const threadId = kernel.threadManager.create(
        threadPid,
        "Worker Thread",
        async () => "Thread completed"
    );

    assert.ok(threadId);
    assert.strictEqual(
        kernel.threadManager.get(threadId).state,
        "READY"
    );

    console.log("PASS: Thread creation");

    // TEST 20: Thread execution
    const threadResult = await kernel.threadManager.execute(threadId);

    assert.strictEqual(threadResult, "Thread completed");
    assert.strictEqual(
        kernel.threadManager.get(threadId).state,
        "TERMINATED"
    );

    console.log("PASS: Thread execution");

    // TEST 21: Thread failure handling
    const failedThreadId = kernel.threadManager.create(
        threadPid,
        "Failed Thread",
        async () => {
            throw new Error("Simulated thread failure");
        }
    );

    await assert.rejects(
        kernel.threadManager.execute(failedThreadId),
        /Simulated thread failure/
    );

    assert.strictEqual(
        kernel.threadManager.get(failedThreadId).state,
        "FAILED"
    );

    console.log("PASS: Thread failure handling");

    // TEST 22: Thread termination and process lookup
    const terminatedThreadId = kernel.threadManager.create(
        threadPid,
        "Terminated Thread",
        async () => "Not executed"
    );

    assert.strictEqual(
        kernel.threadManager.getByProcess(threadPid).length,
        3
    );

    assert.strictEqual(
        kernel.threadManager.terminate(terminatedThreadId),
        true
    );

    assert.strictEqual(
        kernel.threadManager.get(terminatedThreadId).state,
        "TERMINATED"
    );

    console.log("PASS: Thread termination and process lookup");

        // TEST 23: Device registration
    kernel.ioManager.registerDevice("TestPrinter", "Ready");

    assert.strictEqual(
        kernel.ioManager.listDevices().length > 0,
        true
    );

    console.log("PASS: Device registration");

    // TEST 24: Device reading
    const deviceValue = await kernel.ioManager.readDevice("TestPrinter");

    assert.strictEqual(deviceValue, "Ready");

    console.log("PASS: Device reading");

    // TEST 25: Device writing
    await kernel.ioManager.writeDevice("TestPrinter", "Printed");

    assert.strictEqual(
        await kernel.ioManager.readDevice("TestPrinter"),
        "Printed"
    );

    console.log("PASS: Device writing");

    // TEST 26: Unavailable device handling
    kernel.ioManager.setDeviceStatus("TestPrinter", "UNAVAILABLE");

    await assert.rejects(
        kernel.ioManager.readDevice("TestPrinter"),
        /Device is unavailable/
    );

    console.log("PASS: Unavailable device handling");

    // TEST 27: I/O request tracking
    assert.strictEqual(kernel.ioManager.activeRequests, 0);

    console.log("PASS: I/O request tracking");

    // TEST 31: Cancel pending resource request after process termination
    kernel.resourceManager.register("CancellationResource", 1);

    const blockerPid = "BLOCKER_PROCESS";
    const waitingPid = kernel.processManager.create(
        "Waiting Process",
        async () => "Not executed"
    );

    await kernel.resourceManager.acquire(
        "CancellationResource",
        blockerPid
    );

    const cancelledRequest = kernel.resourceManager
        .acquire("CancellationResource", waitingPid);

    assert.strictEqual(
        kernel.resourceManager.resources.get("CancellationResource").queue.length,
        1
    );

    assert.strictEqual(
        kernel.processManager.terminate(waitingPid),
        true
    );

    await assert.rejects(
        cancelledRequest,
        /Process resource request cancelled/
    );

    assert.strictEqual(
        kernel.resourceManager.resources.get("CancellationResource").queue.length,
        0
    );

    kernel.resourceManager.release("CancellationResource", blockerPid);

    assert.strictEqual(
        kernel.resourceManager.processAllocations.has(waitingPid),
        false
    );

    console.log("PASS: Pending resource request cancellation");

    // TEST 32: FIFO preserved after cancelling a waiting process
    kernel.resourceManager.register("FIFOAfterCancellation", 1);

    const fifoBlocker = "FIFO_BLOCKER";
    const fifoCancelled = "FIFO_CANCELLED";
    const fifoFirst = "FIFO_FIRST";
    const fifoSecond = "FIFO_SECOND";

    await kernel.resourceManager.acquire(
        "FIFOAfterCancellation",
        fifoBlocker
    );

    const cancelledFIFORequest = kernel.resourceManager.acquire(
        "FIFOAfterCancellation",
        fifoCancelled
    );

    const fifoOrder = [];

    const firstFIFORequest = kernel.resourceManager
        .acquire("FIFOAfterCancellation", fifoFirst)
        .then(() => fifoOrder.push(fifoFirst));

    const secondFIFORequest = kernel.resourceManager
        .acquire("FIFOAfterCancellation", fifoSecond)
        .then(() => fifoOrder.push(fifoSecond));

    kernel.resourceManager.cancelPending(fifoCancelled);

    await assert.rejects(
        cancelledFIFORequest,
        /Process resource request cancelled/
    );

    kernel.resourceManager.release(
        "FIFOAfterCancellation",
        fifoBlocker
    );

    await firstFIFORequest;

    assert.deepStrictEqual(fifoOrder, [fifoFirst]);

    kernel.resourceManager.release(
        "FIFOAfterCancellation",
        fifoFirst
    );

    await secondFIFORequest;

    assert.deepStrictEqual(fifoOrder, [fifoFirst, fifoSecond]);

    kernel.resourceManager.release(
        "FIFOAfterCancellation",
        fifoSecond
    );

    console.log("PASS: FIFO preserved after request cancellation");

    // TEST 33: Child thread cleanup after parent process success
    const parentSuccessPid = kernel.processManager.create(
        "Parent Success",
        async () => "Completed"
    );

    const childSuccessId = kernel.threadManager.create(
        parentSuccessPid,
        "Child Success Thread",
        async () => "Not executed"
    );

    const completedChildId = kernel.threadManager.create(
        parentSuccessPid,
        "Completed Child Thread",
        async () => "Completed"
    );

    await kernel.threadManager.execute(completedChildId);
    await kernel.processManager.execute(parentSuccessPid);

    assert.strictEqual(
        kernel.threadManager.get(childSuccessId).state,
        "TERMINATED"
    );

    assert.strictEqual(
        kernel.threadManager.get(completedChildId).state,
        "TERMINATED"
    );

    console.log("PASS: Child thread cleanup after parent success");

    // TEST 34: Child thread cleanup after parent process failure
    const parentFailurePid = kernel.processManager.create(
        "Parent Failure",
        async () => {
            throw new Error("Expected parent failure");
        }
    );

    const childFailureId = kernel.threadManager.create(
        parentFailurePid,
        "Child Failure Thread",
        async () => "Not executed"
    );

    const failedChildId = kernel.threadManager.create(
        parentFailurePid,
        "Failed Child Thread",
        async () => {
            throw new Error("Expected child failure");
        }
    );

    await assert.rejects(
        kernel.threadManager.execute(failedChildId),
        /Expected child failure/
    );

    await assert.rejects(
        kernel.processManager.execute(parentFailurePid),
        /Expected parent failure/
    );

    assert.strictEqual(
        kernel.threadManager.get(childFailureId).state,
        "TERMINATED"
    );

    assert.strictEqual(
        kernel.threadManager.get(failedChildId).state,
        "FAILED"
    );

    console.log("PASS: Child thread cleanup after parent failure");

    // TEST 35: Child thread cleanup after parent termination
    const parentTerminatePid = kernel.processManager.create(
        "Parent Termination",
        async () => "Not executed"
    );

    const childTerminateId = kernel.threadManager.create(
        parentTerminatePid,
        "Child Termination Thread",
        async () => "Not executed"
    );

    assert.strictEqual(
        kernel.processManager.terminate(parentTerminatePid),
        true
    );

    assert.strictEqual(
        kernel.threadManager.get(childTerminateId).state,
        "TERMINATED"
    );

    console.log("PASS: Child thread cleanup after parent termination");


    console.log("\nALL 35 E3 TESTS PASSED.");

}

runTests().catch(error => {
    console.error("\nE3 TEST FAILED:", error);
    process.exitCode = 1;
});
