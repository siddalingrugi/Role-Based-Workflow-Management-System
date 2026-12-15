
const { randomUUID } = require("crypto");

class ThreadManager {
    constructor() {
        this.threads = new Map();
    }

    create(pid, name, task) {
        if (!pid || typeof task !== "function") {
            throw new Error("Valid process ID and thread task are required.");
        }

        const tid = randomUUID();

        this.threads.set(tid, {
            tid,
            pid,
            name,
            state: "READY",
            task
        });

        return tid;
    }

    get(tid) {
        return this.threads.get(tid) || null;
    }

    getByProcess(pid) {
        return [...this.threads.values()].filter(
            thread => thread.pid === pid
        );
    }

    async execute(tid) {
        const thread = this.get(tid);

        if (!thread || thread.state !== "READY") {
            throw new Error("Thread is unavailable.");
        }

        thread.state = "RUNNING";

        try {
            const result = await thread.task();
            thread.state = "TERMINATED";
            return result;
        } catch (error) {
            thread.state = "FAILED";
            throw error;
        }
    }

    terminate(tid) {
        const thread = this.get(tid);

        if (!thread || thread.state === "RUNNING") {
            return false;
        }

        thread.state = "TERMINATED";
        return true;
    }

    terminateByProcess(pid) {
        let terminatedCount = 0;

        for (const thread of this.getByProcess(pid)) {
            if (thread.state === "READY" && this.terminate(thread.tid)) {
                terminatedCount++;
            }
        }

        return terminatedCount;
    }
}

module.exports = ThreadManager;
