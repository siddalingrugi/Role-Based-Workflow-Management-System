const app = window.CustomerApp;
const container = document.getElementById("vehiclesContainer");
const message = document.getElementById("infoMessage");
const searchInput = document.getElementById("vehicleSearch");
let allVehicles = [];

app.wireLogout();

function renderVehicles(items) {
    container.replaceChildren();
    if (!items.length) {
        app.setEmpty(
            container,
            "No vehicles found",
            "No insured vehicles match your search criteria."
        );
        app.message(message, "");
        return;
    }

    items.forEach((v) => {
        const card = document.createElement("article");
        card.className = "customer-claim-card";

        const heading = document.createElement("div");
        heading.className = "customer-claim-heading";
        const title = document.createElement("h2");
        title.textContent = `${v.make} ${v.model} (${v.model_year})`;
        const badge = document.createElement("span");
        badge.className = "vicms-badge is-submitted";
        badge.textContent = v.body_type || "Vehicle";
        heading.append(app.icon("car-front"), title, badge);

        const grid = document.createElement("div");
        grid.className = "customer-claim-details";
        app.field(grid, "Vehicle ID", v.vehicle_id);
        app.field(grid, "VIN", v.vin);
        app.field(grid, "Body Type", v.body_type);
        app.field(grid, "Model Year", v.model_year);
        app.field(grid, "Market Value", app.amount(v.market_value));

        card.append(heading, grid);
        container.appendChild(card);
    });

    app.message(message, `${items.length} ${items.length === 1 ? "vehicle" : "vehicles"}`);
}

searchInput.addEventListener("input", () => {
    const q = searchInput.value.trim().toLowerCase();
    renderVehicles(
        allVehicles.filter((v) =>
            !q ||
            [v.make, v.model, v.vin, v.body_type, v.model_year, v.vehicle_id]
                .some((val) => String(val || "").toLowerCase().includes(q))
        )
    );
});

(async () => {
    try {
        await app.init();
        const data = await app.api("/api/customer/vehicles");
        allVehicles = data.vehicles || [];
        renderVehicles(allVehicles);
    } catch (error) {
        app.message(message, error.message, "error");
        app.setEmpty(container, "Unable to load vehicles", error.message);
    }
})();
