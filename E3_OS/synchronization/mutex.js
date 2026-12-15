
class Mutex {
    constructor() {
        this.locked = false;
        this.queue = [];
    }

    async acquire() {
        if (!this.locked) {
            this.locked = true;
            return;
        }
        await new Promise(resolve => this.queue.push(resolve));
    }

    release() {
        const next = this.queue.shift();
        if (next) next();
        else this.locked = false;
    }

    async runExclusive(callback) {
        await this.acquire();
        try {
            return await callback();
        } finally {
            this.release();
        }
    }
}

module.exports = Mutex;
