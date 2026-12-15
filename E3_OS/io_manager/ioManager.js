const DeviceDriver = require("../device_drivers/deviceDriver");

const MAX_IO_HISTORY = 50;

class IOManager {
    constructor() {
        this.activeRequests = 0;
        this.deviceDriver = new DeviceDriver();
        this.operationSeq = 0;
        this.recentOperations = [];
    }

    async execute(operation, meta = {}) {
        if (typeof operation !== "function") {
            throw new Error("Valid I/O operation is required.");
        }

        this.activeRequests++;
        this.operationSeq += 1;
        const startedMs = Date.now();
        const record = {
            ioId: this.operationSeq,
            operationName: meta.operationName || "IO_OPERATION",
            deviceName: meta.deviceName || "SYSTEM_IO",
            actor: meta.actor || "SYSTEM",
            claimId: meta.claimId ?? null,
            status: "IN_PROGRESS",
            startedAt: new Date(startedMs).toISOString(),
            completedAt: null,
            durationMs: null,
            error: null
        };
        this.recentOperations.unshift(record);
        if (this.recentOperations.length > MAX_IO_HISTORY) {
            this.recentOperations.length = MAX_IO_HISTORY;
        }

        try {
            const result = await operation();
            const finishedMs = Date.now();
            record.status = "COMPLETED";
            record.completedAt = new Date(finishedMs).toISOString();
            record.durationMs = finishedMs - startedMs;
            return result;
        } catch (error) {
            const finishedMs = Date.now();
            record.status = "FAILED";
            record.completedAt = new Date(finishedMs).toISOString();
            record.durationMs = finishedMs - startedMs;
            record.error = error.message;
            throw error;
        } finally {
            this.activeRequests--;
        }
    }

    registerDevice(name, initialValue = null) {
        return this.deviceDriver.register(name, initialValue);
    }

    async readDevice(name) {
        return this.execute(async () => this.deviceDriver.read(name), {
            operationName: "DEVICE_READ",
            deviceName: name
        });
    }

    async writeDevice(name, value) {
        return this.execute(async () => this.deviceDriver.write(name, value), {
            operationName: "DEVICE_WRITE",
            deviceName: name
        });
    }

    setDeviceStatus(name, status) {
        return this.deviceDriver.setStatus(name, status);
    }

    listDevices() {
        return this.deviceDriver.listDevices();
    }

    getRecentOperations() {
        return this.recentOperations.map((op) => ({ ...op }));
    }
}

module.exports = IOManager;
