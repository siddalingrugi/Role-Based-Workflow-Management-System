class FileSystemManager {
    constructor() {
        this.files = new Map();
    }

    validateName(name) {
        if (typeof name !== "string" || !name.trim()) {
            throw new Error("Valid filename is required.");
        }
    }

    create(name, content = "") {
        this.validateName(name);

        if (typeof content !== "string") {
            throw new Error("File content must be a string.");
        }

        if (this.files.has(name)) {
            throw new Error("File already exists.");
        }

        this.files.set(name, content);
        return true;
    }

    read(name) {
        this.validateName(name);

        if (!this.files.has(name)) {
            throw new Error("File not found.");
        }

        return this.files.get(name);
    }

    write(name, content) {
        this.validateName(name);

        if (typeof content !== "string") {
            throw new Error("File content must be a string.");
        }

        if (!this.files.has(name)) {
            throw new Error("File not found.");
        }

        this.files.set(name, content);
        return true;
    }

    delete(name) {
        this.validateName(name);
        return this.files.delete(name);
    }
}

module.exports = FileSystemManager;