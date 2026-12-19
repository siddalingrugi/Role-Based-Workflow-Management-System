const { randomUUID } = require("crypto");

class ProcessManager {
    constructor(
        resourceManager = null,
        memoryManager = null,
        threadManager = null,
        scheduler = null,
        lockManager = null
    ) {
        this.processes = new Map();
        this.resourceManager = resourceManager;
        this.memoryManager = memoryManager;
        this.threadManager = threadManager;
        this.scheduler = scheduler;
        this.lockManager = lockManager;
    }

    create(name, task, metadata = {}) {
        const pid = randomUUID();
        const now = new Date().toISOString();

        // Explicit NEW -> READY lifecycle initialization
        const processRecord = {
            pid,
            name,
            processType: metadata.processType || name,
            actor: metadata.actor || "SYSTEM",
            claimId: metadata.claimId ?? null,
            state: "NEW",
            lockState: "NONE",
            waitingOn: null,
            createdAt: now,
            startedAt: null,
            completedAt: null,
            task
        };

        processRecord.state = "READY";
        this.processes.set(pid, processRecord);

        return pid;
    }

    get(pid) {
        return this.processes.get(pid) || null;
    }

    setWaiting(pid, resourceId = null) {
        const process = this.get(pid);
        if (!process) return false;
        if (process.state === "RUNNING" || process.state === "READY") {
            process.state = "WAITING";
            process.lockState = "WAITING";
            process.waitingOn = resourceId;
            return true;
        }
        return false;
    }

    setRunning(pid) {
        const process = this.get(pid);
        if (!process) return false;
        if (process.state === "WAITING" || process.state === "READY") {
            process.state = "RUNNING";
            process.lockState = "GRANTED";
            process.waitingOn = null;
            return true;
        }
        return false;
    }

    setLockState(pid, lockState) {
        const process = this.get(pid);
        if (!process) return false;
        process.lockState = lockState;
        return true;
    }

    cleanupResources(pid, reason = "PROCESS_CLEANUP") {
        let releasedResources = 0;

        if (this.threadManager) {
            this.threadManager.terminateByProcess(pid);
        }

        if (this.lockManager) {
            this.lockManager.cancelPending(pid);
            releasedResources += this.lockManager.releaseAll(pid, reason);
        }

        if (this.resourceManager) {
            this.resourceManager.cancelPending(pid);
            releasedResources += this.resourceManager.releaseAll(pid);
        }

        if (this.memoryManager) {
            this.memoryManager.release(pid);
        }

        const proc = this.get(pid);
        if (proc && proc.lockState === "GRANTED") {
            proc.lockState = "RELEASED";
        }

        if (proc) {
            proc.waitingOn = null;
        }

        return releasedResources;
    }

    async execute(pid) {
        const process = this.get(pid);

        if (!process || process.state !== "READY") {
            throw new Error("Process is unavailable.");
        }

        process.state = "RUNNING";
        process.startedAt = new Date().toISOString();

        try {
            const result = await process.task();
            process.state = "TERMINATED";
            process.completedAt = new Date().toISOString();
            this.cleanupResources(pid, "COMPLETED");
            return result;
        } catch (error) {
            process.state = "FAILED";
            process.completedAt = new Date().toISOString();
            this.cleanupResources(pid, "FAILED");
            throw error;
        }
    }

    terminate(pid) {
        const process = this.get(pid);

        if (!process || process.state === "RUNNING") {
            return false;
        }

        process.state = "TERMINATED";
        process.completedAt = new Date().toISOString();
        this.cleanupResources(pid, "TERMINATED");

        if (this.scheduler) {
            this.scheduler.remove(pid);
        }

        return true;
    }
}

module.exports = ProcessManager;
