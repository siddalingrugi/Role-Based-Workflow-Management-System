class MemoryManager {
    constructor(totalMemory = 1024) {
        if (!Number.isInteger(totalMemory) || totalMemory <= 0) {
            throw new Error("Invalid total memory size.");
        }

        this.totalMemory = totalMemory;
        this.allocations = new Map();
    }

    allocate(pid, size) {
        if (!pid) {
            throw new Error("Valid process ID is required.");
        }

        if (!Number.isInteger(size) || size <= 0) {
            throw new Error("Invalid memory size.");
        }

        if (this.allocations.has(pid)) {
            throw new Error("Process already has allocated memory.");
        }

        if (this.getUsedMemory() + size > this.totalMemory) {
            throw new Error("Insufficient memory.");
        }

        this.allocations.set(pid, size);
        return true;
    }

    release(pid) {
        return this.allocations.delete(pid);
    }

    getUsedMemory() {
        let usedMemory = 0;

        for (const size of this.allocations.values()) {
            usedMemory += size;
        }

        return usedMemory;
    }

    getAvailableMemory() {
        return this.totalMemory - this.getUsedMemory();
    }
}

module.exports = MemoryManager;