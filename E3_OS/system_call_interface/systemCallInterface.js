
class SystemCallInterface {
    constructor(kernel) {
        this.kernel = kernel;
    }

    async execute(operation, ...args) {
        const calls = {
            createFile: name => this.kernel.fileSystem.create(name),
            readFile: name => this.kernel.fileSystem.read(name),
            deleteFile: name => this.kernel.fileSystem.delete(name),
            allocateMemory: (pid, size) =>
                this.kernel.memoryManager.allocate(pid, size),
            releaseMemory: pid =>
                this.kernel.memoryManager.release(pid)
        };

        if (!calls[operation]) {
            throw new Error("Unsupported system call.");
        }

        return calls[operation](...args);
    }
}

module.exports = SystemCallInterface;
