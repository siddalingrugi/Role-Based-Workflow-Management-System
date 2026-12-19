const { Kernel } = require("../../../E3_OS/kernel/kernel");

const MAX_ACTIVITY_LOG = 100;
const MAX_TRACKED_PROCESSES = 200;

class OSEngineService {
    constructor() {
        this.kernel = new Kernel();
        this.startedAt = new Date().toISOString();
        this.activityLog = [];
        this.stats = {
            totalCreated: 0,
            totalCompleted: 0,
            totalFailed: 0,
            totalDispatched: 0,
            totalSystemCalls: 0,
            totalIoOperations: 0
        };

        // Register OS subsystem resources in strict ascending acquisition order to prevent deadlock
        this.kernel.resourceManager.register("CLAIM_DB", 1);
        this.kernel.resourceManager.register("ASSESSMENT_DB", 1);
        this.kernel.resourceManager.register("PAYMENT_DB", 1);
        this.kernel.resourceManager.register("AUDIT_LOG", 1);

        // Register virtual device abstractions
        this.kernel.ioManager.registerDevice("MYSQL_PRIMARY", {
            database: process.env.DB_NAME || "kaggle_auto_insurance_db",
            lastOperation: "INIT"
        });
        this.kernel.ioManager.registerDevice("AUDIT_STORAGE", {
            table: "audit_history",
            lastAuditAt: null
        });
        this.kernel.ioManager.registerDevice("KAGGLE_CSV_READER", {
            file: "VehicleInsuranceData.csv",
            mode: "READ_ONLY"
        });
    }

    _recordActivity(entry) {
        this.activityLog.unshift(entry);
        if (this.activityLog.length > MAX_ACTIVITY_LOG) {
            this.activityLog.length = MAX_ACTIVITY_LOG;
        }
    }

    _pruneOldProcesses() {
        const processes = this.kernel.processManager.processes;
        if (processes.size <= MAX_TRACKED_PROCESSES) return;

        for (const [pid, proc] of processes.entries()) {
            if (processes.size <= MAX_TRACKED_PROCESSES) break;
            if (proc.state === "TERMINATED" || proc.state === "FAILED") {
                processes.delete(pid);
            }
        }
    }

    async executeClaimOperation({
        name,
        actor = "SYSTEM",
        claimId = null,
        lockResources = null,
        lockTimeoutMs = 10000,
        resourceName = "CLAIM_DB",
        deviceName = "MYSQL_PRIMARY",
        memorySize = 48,
        lockAudit = false,
        metadata = {},
        task
    }) {
        const startedMs = Date.now();
        let pid = null;
        let virtualTraceFile = null;

        const targetLocks = Array.isArray(lockResources) && lockResources.length
            ? [...new Set(lockResources.filter(Boolean))]
            : (claimId ? [`CLAIM:${claimId}`] : (resourceName ? [resourceName] : []));

        this.stats.totalCreated += 1;

        const processTask = async () => {
            const safeSize = Math.min(256, Math.max(16, Number(memorySize) || 48));
            await this.kernel.systemCall("allocateMemory", pid, safeSize);
            this.stats.totalSystemCalls += 1;

            try {
                // Step 1: Acquire application-level FIFO lock(s) BEFORE entering DB transaction
                if (targetLocks.length) {
                    this.kernel.processManager.setLockState(pid, "REQUESTED");
                    try {
                        await this.kernel.lockManager.acquireMany(targetLocks, pid, {
                            actor,
                            claimId,
                            timeoutMs: lockTimeoutMs,
                            onWait: (resId) => {
                                this.kernel.processManager.setWaiting(pid, resId);
                            },
                            onGrant: () => {
                                this.kernel.processManager.setLockState(pid, "GRANTED");
                                this.kernel.processManager.setRunning(pid);
                            }
                        });
                        this.kernel.processManager.setRunning(pid);
                    } catch (lockError) {
                        const isTimeout = /timeout/i.test(lockError.message);
                        this.kernel.processManager.setLockState(pid, isTimeout ? "TIMEOUT" : "FAILED");
                        throw lockError;
                    }
                }

                // Step 2: Acquire ordered subsystem resource slots
                const acquireSubsystemResource = async (resKey) => {
                    const resInfo = this.kernel.resourceManager.resources.get(resKey);
                    const mustWait = !resInfo || resInfo.available <= 0 || resInfo.queue.length > 0;
                    if (mustWait) {
                        this.kernel.processManager.setWaiting(pid, resKey);
                    }
                    await this.kernel.resourceManager.acquire(resKey, pid);
                    if (mustWait) {
                        this.kernel.processManager.setRunning(pid);
                    }
                };

                if (resourceName) {
                    await acquireSubsystemResource(resourceName);
                }
                if (lockAudit && resourceName !== "AUDIT_LOG") {
                    await acquireSubsystemResource("AUDIT_LOG");
                }

                // Step 3: Allocate simulated virtual process trace file in FileSystemManager
                virtualTraceFile = `proc_${pid.slice(0, 8)}.log`;
                await this.kernel.systemCall("createFile", virtualTraceFile);
                this.stats.totalSystemCalls += 1;

                // Step 4: Execute protected I/O & transactional database operation
                const result = await this.kernel.ioManager.execute(async () => {
                    this.stats.totalIoOperations += 1;
                    const taskResult = await task({ pid });

                    await this.kernel.mutex.runExclusive(async () => {
                        this.kernel.ioManager.deviceDriver.write(deviceName, {
                            lastOperation: name,
                            actor,
                            pid,
                            claimId,
                            timestamp: new Date().toISOString()
                        });
                        if (lockAudit) {
                            this.kernel.ioManager.deviceDriver.write("AUDIT_STORAGE", {
                                lastOperation: name,
                                actor,
                                claimId,
                                timestamp: new Date().toISOString()
                            });
                        }
                        this.kernel.fileSystem.write(
                            virtualTraceFile,
                            JSON.stringify({
                                pid,
                                name,
                                actor,
                                claimId,
                                locks: targetLocks,
                                metadata,
                                completedAt: new Date().toISOString()
                            })
                        );
                    });

                    return taskResult;
                }, { operationName: name, deviceName, actor, claimId });

                return result;
            } finally {
                // Step 5: Always release OS FIFO locks and subsystem resources in reverse order
                if (lockAudit && resourceName !== "AUDIT_LOG") {
                    this.kernel.resourceManager.release("AUDIT_LOG", pid);
                }
                if (resourceName) {
                    this.kernel.resourceManager.release(resourceName, pid);
                }
                if (targetLocks.length) {
                    this.kernel.lockManager.releaseAll(pid, "OPERATION_FINALLY");
                    const procRef = this.kernel.processManager.get(pid);
                    if (procRef && procRef.lockState === "GRANTED") {
                        procRef.lockState = "RELEASED";
                    }
                }
            }
        };

        pid = this.kernel.createProcess(name, processTask, {
            processType: name,
            actor,
            claimId
        });
        const proc = this.kernel.processManager.get(pid);
        if (proc) {
            proc.resourceName = targetLocks.join(", ") || resourceName;
        }

        try {
            this.stats.totalDispatched += 1;
            const output = await this.kernel.runNextProcess();
            this.stats.totalCompleted += 1;

            this._recordActivity({
                pid,
                name,
                actor,
                claimId,
                resourceName: targetLocks.join(", ") || resourceName,
                deviceName,
                memoryAllocated: memorySize,
                state: proc ? proc.state : "TERMINATED",
                lockState: proc ? proc.lockState : "RELEASED",
                createdAt: proc ? proc.createdAt : null,
                startedAt: proc ? proc.startedAt : null,
                completedAt: proc ? proc.completedAt : new Date().toISOString(),
                durationMs: Date.now() - startedMs,
                timestamp: new Date().toISOString(),
                metadata
            });

            return output;
        } catch (error) {
            this.stats.totalFailed += 1;
            this._recordActivity({
                pid,
                name,
                actor,
                claimId,
                resourceName: targetLocks.join(", ") || resourceName,
                deviceName,
                memoryAllocated: memorySize,
                state: proc ? proc.state : "FAILED",
                lockState: proc ? proc.lockState : "FAILED",
                createdAt: proc ? proc.createdAt : null,
                startedAt: proc ? proc.startedAt : null,
                completedAt: proc ? proc.completedAt : new Date().toISOString(),
                error: error.message,
                durationMs: Date.now() - startedMs,
                timestamp: new Date().toISOString(),
                metadata
            });
            throw error;
        } finally {
            if (virtualTraceFile && this.kernel.fileSystem.files.has(virtualTraceFile)) {
                try {
                    await this.kernel.systemCall("deleteFile", virtualTraceFile);
                    this.stats.totalSystemCalls += 1;
                } catch {
                    // ignore cleanup failure
                }
            }
            this._pruneOldProcesses();
        }
    }

    async executeDatasetRead(actor = "ADMIN", operation = "KAGGLE_READ", task) {
        return this.kernel.ioManager.execute(async () => {
            this.stats.totalIoOperations += 1;
            const output = await task();
            this.kernel.ioManager.deviceDriver.write("KAGGLE_CSV_READER", {
                file: "VehicleInsuranceData.csv",
                mode: "READ_ONLY",
                lastOperation: operation,
                actor,
                timestamp: new Date().toISOString()
            });
            return output;
        }, { operationName: operation, deviceName: "KAGGLE_CSV_READER", actor });
    }

    recordDatasetRead(actor = "ADMIN", operation = "KAGGLE_READ") {
        this.stats.totalIoOperations += 1;
        this.kernel.ioManager.deviceDriver.write("KAGGLE_CSV_READER", {
            file: "VehicleInsuranceData.csv",
            mode: "READ_ONLY",
            lastOperation: operation,
            actor,
            timestamp: new Date().toISOString()
        });
    }

    getHttpError(error, fallbackMessage) {
        const msg = error && error.message ? error.message : "";
        if (/Lock timeout/i.test(msg)) {
            return { statusCode: 503, message: msg };
        }
        if (/Deadlock prevented/i.test(msg)) {
            return { statusCode: 409, message: msg };
        }
        return { statusCode: 500, message: fallbackMessage };
    }

    getMonitorSnapshot() {
        const allProcesses = [...this.kernel.processManager.processes.values()];
        const stateCounts = {
            NEW: 0,
            READY: 0,
            RUNNING: 0,
            WAITING: 0,
            TERMINATED: 0,
            FAILED: 0
        };
        allProcesses.forEach((p) => {
            if (Object.prototype.hasOwnProperty.call(stateCounts, p.state)) {
                stateCounts[p.state] += 1;
            }
        });

        const activeProcesses = allProcesses
            .filter((p) => ["NEW", "READY", "RUNNING", "WAITING"].includes(p.state))
            .map((p) => ({
                pid: p.pid,
                name: p.name,
                processType: p.processType || p.name,
                state: p.state,
                lockState: p.lockState || "NONE",
                waitingOn: p.waitingOn || null,
                actor: p.actor || "SYSTEM",
                claimId: p.claimId ?? null,
                resourceName: p.resourceName || null,
                createdAt: p.createdAt || null,
                startedAt: p.startedAt || null
            }));

        const waitingProcesses = activeProcesses.filter((p) => p.state === "WAITING");
        const readyQueue = this.kernel.scheduler.getQueue();
        const usedMemory = this.kernel.memoryManager.getUsedMemory();
        const totalMemory = this.kernel.memoryManager.totalMemory;
        const availableMemory = this.kernel.memoryManager.getAvailableMemory();

        const allocations = [...this.kernel.memoryManager.allocations.entries()].map(
            ([pid, size]) => ({ pid, size })
        );

        const heldByResource = {};
        for (const [pid, heldList] of this.kernel.resourceManager.processAllocations.entries()) {
            heldList.forEach((resName) => {
                if (!heldByResource[resName]) heldByResource[resName] = [];
                heldByResource[resName].push(pid);
            });
        }

        const resources = [...this.kernel.resourceManager.resources.entries()].map(
            ([name, info]) => ({
                name,
                order: this.kernel.resourceManager.resourceOrder.get(name),
                capacity: info.capacity,
                available: info.available,
                waitingCount: info.queue.length,
                waitingProcesses: info.queue.map((q) => q.processId),
                heldBy: heldByResource[name] || []
            })
        );

        const lockSnapshot = this.kernel.lockManager.getSnapshot();
        const totalWaitingLocks =
            resources.reduce((sum, r) => sum + r.waitingCount, 0) + lockSnapshot.waitingCount;
        const memUsage = process.memoryUsage();
        const toMB = (bytes) => Number((bytes / (1024 * 1024)).toFixed(2));

        return {
            kernelStatus: "ACTIVE",
            startedAt: this.startedAt,
            uptimeSeconds: Math.floor((Date.now() - Date.parse(this.startedAt)) / 1000),
            processes: {
                totalCreated: this.stats.totalCreated,
                totalCompleted: this.stats.totalCompleted,
                totalFailed: this.stats.totalFailed,
                trackedCount: allProcesses.length,
                activeCount: activeProcesses.length,
                waitingCount: waitingProcesses.length,
                readyCount: readyQueue.length,
                stateCounts,
                activeProcesses,
                waitingProcesses
            },
            cpuScheduler: {
                algorithm: "FCFS (First-Come, First-Served)",
                readyQueueLength: readyQueue.length,
                readyQueue,
                totalDispatched: this.stats.totalDispatched,
                recentDispatches: this.kernel.scheduler.getRecentDispatches()
            },
            memory: {
                simulated: true,
                unit: "KB (simulated)",
                totalMemory,
                usedMemory,
                availableMemory,
                utilizationPercent: Number(((usedMemory / totalMemory) * 100).toFixed(2)),
                allocations,
                nodeProcess: {
                    rssMB: toMB(memUsage.rss),
                    heapUsedMB: toMB(memUsage.heapUsed),
                    heapTotalMB: toMB(memUsage.heapTotal)
                }
            },
            synchronization: {
                mutexLocked: this.kernel.mutex.locked,
                mutexWaitingCount: this.kernel.mutex.queue.length,
                waitingLocks: totalWaitingLocks,
                resources,
                lockManager: lockSnapshot
            },
            io: {
                activeRequests: this.kernel.ioManager.activeRequests,
                totalIoOperations: this.stats.totalIoOperations,
                devices: this.kernel.ioManager.listDevices(),
                recentOperations: this.kernel.ioManager.getRecentOperations()
            },
            fileSystem: {
                simulated: true,
                description: "In-memory virtual trace file table (does not write physical OS files)",
                activeVirtualFiles: this.kernel.fileSystem.files.size,
                virtualFiles: [...this.kernel.fileSystem.files.keys()],
                totalSystemCalls: this.stats.totalSystemCalls
            },
            recentActivity: this.activityLog.slice(0, 30)
        };
    }
}

module.exports = new OSEngineService();
