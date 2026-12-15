const MAX_LOCK_EVENTS = 200;
const DEFAULT_TIMEOUT_MS = 10000;

class LockManager {
    constructor(defaultTimeoutMs = DEFAULT_TIMEOUT_MS) {
        this.defaultTimeoutMs = defaultTimeoutMs;
        this.locks = new Map();
        this.processLocks = new Map();
        this.waitFor = new Map();
        this.eventLog = [];
    }

    _logEvent(eventType, details) {
        this.eventLog.unshift({
            timestamp: new Date().toISOString(),
            eventType,
            ...details
        });
        if (this.eventLog.length > MAX_LOCK_EVENTS) {
            this.eventLog.length = MAX_LOCK_EVENTS;
        }
    }

    _getOrCreateLock(resourceId) {
        if (!this.locks.has(resourceId)) {
            this.locks.set(resourceId, {
                resourceId,
                state: "UNLOCKED",
                ownerPid: null,
                ownerActor: null,
                acquiredAt: null,
                waitingQueue: [],
                lastReleasedAt: null,
                lastReleaseReason: null,
                acquisitionCount: 0,
                timeoutCount: 0
            });
        }
        return this.locks.get(resourceId);
    }

    _wouldCauseDeadlock(waitingPid, targetOwnerPid) {
        if (!waitingPid || !targetOwnerPid) return false;
        let current = targetOwnerPid;
        const visited = new Set();

        while (current && !visited.has(current)) {
            if (current === waitingPid) {
                return true;
            }
            visited.add(current);
            current = this.waitFor.get(current) || null;
        }
        return false;
    }

    _recordProcessHold(pid, resourceId) {
        if (!this.processLocks.has(pid)) {
            this.processLocks.set(pid, new Set());
        }
        this.processLocks.get(pid).add(resourceId);
    }

    _removeProcessHold(pid, resourceId) {
        const held = this.processLocks.get(pid);
        if (!held) return;
        held.delete(resourceId);
        if (held.size === 0) {
            this.processLocks.delete(pid);
        }
    }

    async acquire(resourceId, pid, options = {}) {
        if (!resourceId || typeof resourceId !== "string") {
            throw new Error("Valid resource identifier is required.");
        }
        if (!pid) {
            throw new Error("Process ID is required to acquire a lock.");
        }

        const {
            actor = "SYSTEM",
            timeoutMs = this.defaultTimeoutMs,
            claimId = null,
            onWait = null,
            onGrant = null
        } = options;

        const lock = this._getOrCreateLock(resourceId);
        this._logEvent("LOCK_REQUESTED", {
            resourceId,
            pid,
            actor,
            claimId,
            currentOwnerPid: lock.ownerPid,
            queueLength: lock.waitingQueue.length
        });

        if (lock.ownerPid === pid) {
            const err = new Error(`Process ${pid} already holds lock for ${resourceId}.`);
            this._logEvent("LOCK_FAILURE", { resourceId, pid, actor, claimId, reason: err.message });
            throw err;
        }

        if (lock.state === "UNLOCKED" && lock.waitingQueue.length === 0) {
            lock.state = "LOCKED";
            lock.ownerPid = pid;
            lock.ownerActor = actor;
            lock.acquiredAt = new Date().toISOString();
            lock.acquisitionCount += 1;
            this._recordProcessHold(pid, resourceId);

            this._logEvent("LOCK_GRANTED", {
                resourceId,
                pid,
                actor,
                claimId,
                waitedMs: 0
            });
            if (typeof onGrant === "function") onGrant(resourceId);
            return true;
        }

        if (this._wouldCauseDeadlock(pid, lock.ownerPid)) {
            const err = new Error(
                `Deadlock prevented: circular wait detected for process ${pid} on ${resourceId}.`
            );
            this._logEvent("LOCK_FAILURE", {
                resourceId,
                pid,
                actor,
                claimId,
                ownerPid: lock.ownerPid,
                reason: err.message
            });
            throw err;
        }

        const requestedAtMs = Date.now();
        const requestedAt = new Date(requestedAtMs).toISOString();
        const effectiveTimeout = Math.max(100, Number(timeoutMs) || this.defaultTimeoutMs);

        if (typeof onWait === "function") onWait(resourceId);

        await new Promise((resolve, reject) => {
            const entry = {
                pid,
                actor,
                claimId,
                requestedAt,
                requestedAtMs,
                timeoutMs: effectiveTimeout,
                onGrant,
                timer: null,
                resolve,
                reject
            };

            entry.timer = setTimeout(() => {
                const idx = lock.waitingQueue.indexOf(entry);
                if (idx !== -1) {
                    lock.waitingQueue.splice(idx, 1);
                }
                this.waitFor.delete(pid);
                lock.timeoutCount += 1;
                const timeoutErr = new Error(
                    `Lock timeout after ${effectiveTimeout}ms waiting for ${resourceId}.`
                );
                this._logEvent("LOCK_TIMEOUT", {
                    resourceId,
                    pid,
                    actor,
                    claimId,
                    timeoutMs: effectiveTimeout,
                    heldByPid: lock.ownerPid
                });
                reject(timeoutErr);
            }, effectiveTimeout);

            lock.waitingQueue.push(entry);
            if (lock.ownerPid) {
                this.waitFor.set(pid, lock.ownerPid);
            }

            this._logEvent("PROCESS_WAITING", {
                resourceId,
                pid,
                actor,
                claimId,
                ownerPid: lock.ownerPid,
                queuePosition: lock.waitingQueue.length
            });
        });

        return true;
    }

    async acquireMany(resourceIds, pid, options = {}) {
        const ordered = [...new Set((resourceIds || []).filter(Boolean))].sort();
        const acquired = [];
        try {
            for (const resourceId of ordered) {
                await this.acquire(resourceId, pid, options);
                acquired.push(resourceId);
            }
            return acquired;
        } catch (error) {
            for (const resourceId of acquired.reverse()) {
                this.release(resourceId, pid, "ACQUIRE_ROLLBACK");
            }
            throw error;
        }
    }

    release(resourceId, pid, reason = "COMPLETED") {
        const lock = this.locks.get(resourceId);
        if (!lock || !pid || lock.ownerPid !== pid) {
            return false;
        }

        const releasedActor = lock.ownerActor;
        lock.lastReleasedAt = new Date().toISOString();
        lock.lastReleaseReason = reason;
        this._removeProcessHold(pid, resourceId);

        this._logEvent("LOCK_RELEASED", {
            resourceId,
            pid,
            actor: releasedActor,
            reason,
            remainingQueue: lock.waitingQueue.length
        });

        const next = lock.waitingQueue.shift();
        if (next) {
            clearTimeout(next.timer);
            this.waitFor.delete(next.pid);
            lock.state = "LOCKED";
            lock.ownerPid = next.pid;
            lock.ownerActor = next.actor;
            lock.acquiredAt = new Date().toISOString();
            lock.acquisitionCount += 1;
            this._recordProcessHold(next.pid, resourceId);

            // Update wait-for edges for remaining waiters in FIFO queue
            lock.waitingQueue.forEach((waiter) => {
                this.waitFor.set(waiter.pid, next.pid);
            });

            this._logEvent("LOCK_GRANTED", {
                resourceId,
                pid: next.pid,
                actor: next.actor,
                claimId: next.claimId,
                waitedMs: Date.now() - next.requestedAtMs
            });

            if (typeof next.onGrant === "function") next.onGrant(resourceId);
            next.resolve(true);
        } else {
            lock.state = "UNLOCKED";
            lock.ownerPid = null;
            lock.ownerActor = null;
            lock.acquiredAt = null;
        }

        return true;
    }

    releaseAll(pid, reason = "PROCESS_CLEANUP") {
        const held = [...(this.processLocks.get(pid) || [])];
        for (const resourceId of held.reverse()) {
            this.release(resourceId, pid, reason);
        }
        return held.length;
    }

    cancelPending(pid) {
        if (!pid) return 0;
        let cancelled = 0;
        for (const lock of this.locks.values()) {
            const remaining = [];
            for (const waiter of lock.waitingQueue) {
                if (waiter.pid === pid) {
                    clearTimeout(waiter.timer);
                    cancelled += 1;
                    this.waitFor.delete(pid);
                    this._logEvent("LOCK_FAILURE", {
                        resourceId: lock.resourceId,
                        pid,
                        actor: waiter.actor,
                        reason: "Process terminated while waiting for lock."
                    });
                    waiter.reject(new Error("Process lock request cancelled."));
                } else {
                    remaining.push(waiter);
                }
            }
            lock.waitingQueue = remaining;
        }
        return cancelled;
    }

    getSnapshot() {
        const locks = [];
        let activeLocksCount = 0;
        let waitingCount = 0;

        for (const lock of this.locks.values()) {
            if (lock.state === "LOCKED") activeLocksCount += 1;
            waitingCount += lock.waitingQueue.length;
            locks.push({
                resourceId: lock.resourceId,
                state: lock.state,
                ownerPid: lock.ownerPid,
                ownerActor: lock.ownerActor,
                acquiredAt: lock.acquiredAt,
                waitingCount: lock.waitingQueue.length,
                waitingQueue: lock.waitingQueue.map((w, index) => ({
                    position: index + 1,
                    pid: w.pid,
                    actor: w.actor,
                    requestedAt: w.requestedAt,
                    timeoutMs: w.timeoutMs
                })),
                lastReleasedAt: lock.lastReleasedAt,
                lastReleaseReason: lock.lastReleaseReason,
                acquisitionCount: lock.acquisitionCount,
                timeoutCount: lock.timeoutCount
            });
        }

        // Keep active/waiting or recently used locks ordered for UI clarity
        locks.sort((a, b) => {
            if (a.state !== b.state) return a.state === "LOCKED" ? -1 : 1;
            return (b.acquisitionCount || 0) - (a.acquisitionCount || 0);
        });

        const waitForGraph = [...this.waitFor.entries()].map(([waitingPid, heldByPid]) => ({
            waitingPid,
            heldByPid
        }));

        return {
            policy: "FIFO (First-In, First-Out) Mutual Exclusion + Canonical Ordering + Wait-For Cycle Detection",
            defaultTimeoutMs: this.defaultTimeoutMs,
            trackedResources: locks.length,
            activeLocksCount,
            waitingCount,
            waitForGraph,
            locks: locks.slice(0, 40),
            recentEvents: this.eventLog.slice(0, 50)
        };
    }
}

module.exports = LockManager;
