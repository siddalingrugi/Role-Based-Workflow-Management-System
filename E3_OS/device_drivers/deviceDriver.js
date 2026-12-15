class DeviceDriver {
    constructor() {
        this.devices = new Map();
    }

    register(name, initialValue = null) {
        if (!name || this.devices.has(name)) {
            throw new Error("Invalid or duplicate device.");
        }

        this.devices.set(name, {
            name,
            value: initialValue,
            status: "AVAILABLE"
        });

        return true;
    }

    get(name) {
        return this.devices.get(name) || null;
    }

    read(name) {
        const device = this.get(name);

        if (!device) {
            throw new Error("Device not found.");
        }

        if (device.status !== "AVAILABLE") {
            throw new Error("Device is unavailable.");
        }

        return device.value;
    }

    write(name, value) {
        const device = this.get(name);

        if (!device) {
            throw new Error("Device not found.");
        }

        if (device.status !== "AVAILABLE") {
            throw new Error("Device is unavailable.");
        }

        device.value = value;
        return true;
    }

    setStatus(name, status) {
        const device = this.get(name);

        if (!device) {
            throw new Error("Device not found.");
        }

        if (!["AVAILABLE", "UNAVAILABLE"].includes(status)) {
            throw new Error("Invalid device status.");
        }

        device.status = status;
        return true;
    }

    listDevices() {
        return [...this.devices.values()];
    }
}

module.exports = DeviceDriver;