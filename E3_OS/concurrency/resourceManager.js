
class ResourceManager {
    constructor() {
        this.resources = new Map();
        this.resourceOrder = new Map();
        this.nextOrder = 1;
        this.processAllocations = new Map();
    }

    register(name, capacity = 1) {
        if (!Number.isInteger(capacity) || capacity <= 0) {
            throw new Error("Invalid resource capacity.");
        }

        if (this.resources.has(name)) {
            throw new Error("Resource already registered.");
        }

        this.resources.set(name, {
            capacity,
            available: capacity,
            queue: []
        });

        this.resourceOrder.set(name, this.nextOrder++);
    }

    async acquire(name, processId) {
        const resource = this.resources.get(name);

        if (!resource) {
            throw new Error("Unknown resource.");
        }

        if (!processId) {
            throw new Error("Process ID is required.");
        }

        const held = this.processAllocations.get(processId) || [];

        if (held.length > 0 && !held.includes(name)) {
            const highestOrder = Math.max(
                ...held.map(item => this.resourceOrder.get(item))
            );

            if (this.resourceOrder.get(name) <= highestOrder) {
                throw new Error(
                    "Resource order violation: acquire resources in ascending order."
                );
            }
        }

        if (held.includes(name)) {
            throw new Error("Process already holds this resource.");
        }

        if (resource.available > 0 && resource.queue.length === 0) {
            resource.available--;
        } else {
            await new Promise((resolve, reject) => {
                resource.queue.push({
                    processId,
                    resolve,
                    reject
                });
            });
        }

        const updatedHeld = this.processAllocations.get(processId) || [];
        updatedHeld.push(name);
        this.processAllocations.set(processId, updatedHeld);

        return true;
    }

    release(name, processId) {
        const resource = this.resources.get(name);

        if (!resource || !processId) {
            return false;
        }

        const held = this.processAllocations.get(processId) || [];
        const index = held.indexOf(name);

        if (index === -1) {
            return false;
        }

        held.splice(index, 1);

        if (held.length === 0) {
            this.processAllocations.delete(processId);
        } else {
            this.processAllocations.set(processId, held);
        }

        const next = resource.queue.shift();

        if (next) {
            next.resolve();
        } else {
            resource.available++;
        }

        return true;
    }

    cancelPending(processId) {
        if (!processId) {
            return 0;
        }

        let cancelledCount = 0;

        for (const resource of this.resources.values()) {
            const remainingQueue = [];

            for (const request of resource.queue) {
                if (request.processId === processId) {
                    cancelledCount++;
                    request.reject(
                        new Error("Process resource request cancelled.")
                    );
                } else {
                    remainingQueue.push(request);
                }
            }

            resource.queue = remainingQueue;
        }

        return cancelledCount;
    }

    releaseAll(processId) {
        const held = [...(this.processAllocations.get(processId) || [])];

        for (const name of held.reverse()) {
            this.release(name, processId);
        }

        return held.length;
    }
}

module.exports = ResourceManager;
