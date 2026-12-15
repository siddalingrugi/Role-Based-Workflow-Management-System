const MAX_DISPATCH_HISTORY = 50;

class CPUScheduler {
    constructor() {
        this.readyQueue = [];
        this.arrivalSeq = 0;
        this.enqueuedMeta = new Map();
        this.recentDispatches = [];
    }

    add(pid) {
        this.arrivalSeq += 1;
        this.readyQueue.push(pid);
        this.enqueuedMeta.set(pid, {
            arrivalSeq: this.arrivalSeq,
            enqueuedAt: new Date().toISOString(),
            enqueuedMs: Date.now()
        });
    }

    remove(pid) {
        const index = this.readyQueue.indexOf(pid);

        if (index === -1) {
            return false;
        }

        this.readyQueue.splice(index, 1);
        this.enqueuedMeta.delete(pid);
        return true;
    }

    next() {
        const pid = this.readyQueue.shift() || null;
        if (!pid) return null;

        const meta = this.enqueuedMeta.get(pid);
        this.enqueuedMeta.delete(pid);
        const nowMs = Date.now();

        this.recentDispatches.unshift({
            pid,
            arrivalSeq: meta ? meta.arrivalSeq : null,
            enqueuedAt: meta ? meta.enqueuedAt : null,
            dispatchedAt: new Date(nowMs).toISOString(),
            waitTimeMs: meta ? Math.max(0, nowMs - meta.enqueuedMs) : 0
        });
        if (this.recentDispatches.length > MAX_DISPATCH_HISTORY) {
            this.recentDispatches.length = MAX_DISPATCH_HISTORY;
        }

        return pid;
    }

    getQueue() {
        return [...this.readyQueue];
    }

    getRecentDispatches() {
        return [...this.recentDispatches];
    }
}

module.exports = CPUScheduler;
