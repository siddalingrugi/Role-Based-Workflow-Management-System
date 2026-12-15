const Mutex = require("../synchronization/mutex");
const LockManager = require("../synchronization/lockManager");
const ProcessManager = require("../process_manager/processManager");
const CPUScheduler = require("../cpu_scheduler/cpuScheduler");
const MemoryManager = require("../memory_manager/memoryManager");
const FileSystemManager = require("../file_system/fileSystemManager");
const IOManager = require("../io_manager/ioManager");
const ResourceManager = require("../concurrency/resourceManager");
const SystemCallInterface = require("../system_call_interface/systemCallInterface");
const ThreadManager = require("../thread_manager/threadManager");

class Kernel {
    constructor() {
        this.resourceManager = new ResourceManager();
        this.memoryManager = new MemoryManager();
        this.threadManager = new ThreadManager();
        this.scheduler = new CPUScheduler();
        this.lockManager = new LockManager();

        this.processManager = new ProcessManager(
            this.resourceManager,
            this.memoryManager,
            this.threadManager,
            this.scheduler,
            this.lockManager
        );
        this.mutex = new Mutex();
        this.fileSystem = new FileSystemManager();
        this.ioManager = new IOManager();
        this.systemCalls = new SystemCallInterface(this);
    }

    createProcess(name, task, metadata = {}) {
        const pid = this.processManager.create(name, task, metadata);
        this.scheduler.add(pid);
        return pid;
    }

    async runNextProcess() {
        const pid = this.scheduler.next();

        if (!pid) {
            return null;
        }

        return this.processManager.execute(pid);
    }

    async systemCall(operation, ...args) {
        return this.systemCalls.execute(operation, ...args);
    }
}

module.exports = {
    Kernel,
    Mutex,
    LockManager,
    ProcessManager,
    CPUScheduler,
    MemoryManager,
    FileSystemManager,
    IOManager,
    ResourceManager,
    SystemCallInterface,
    ThreadManager
};
