(() => {
    const token = sessionStorage.getItem("customerToken");

    function logout(reason = "") {
        sessionStorage.removeItem("customerToken");
        sessionStorage.removeItem("customerUser");
        window.location.replace("/customer/login" + (reason ? "?notice=" + reason : ""));
    }

    async function api(path, options = {}) {
        if (!token) {
            logout();
            throw new Error("Please sign in again.");
        }
        const headers = {
            Authorization: `Bearer ${token}`,
            ...(options.headers || {})
        };
        if (options.body && !(options.body instanceof FormData)) {
            headers["Content-Type"] = "application/json";
        }
        const response = await fetch(path, { ...options, headers, cache: "no-store" });
        const data = await response.json().catch(() => ({}));
        if (response.status === 401 || response.status === 403) {
            logout("expired");
            throw new Error(data.message || "Your session has expired.");
        }
        if (!response.ok) throw new Error(data.message || "Request failed.");
        return data;
    }

    function date(value) {
        if (!value) return "Not available";
        const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (match) return `${match[3]}-${match[2]}-${match[1]}`;
        return String(value);
    }

    function dateTime(value) {
        if (!value) return "Not available";
        const parsed = new Date(String(value).replace(" ", "T"));
        if (Number.isNaN(parsed.getTime())) return String(value);
        return parsed.toLocaleString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit"
        });
    }

    function amount(value) {
        if (value === null || value === undefined || value === "") return "Not available";
        const num = Number(value);
        if (!Number.isFinite(num)) return "Not available";
        return `₹${num.toLocaleString("en-IN", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        })}`;
    }

    function formatStatusLabel(status) {
        const text = String(status || "Unknown").replaceAll("_", " ").toLowerCase();
        return text.charAt(0).toUpperCase() + text.slice(1);
    }

    function statusClass(status) {
        return `is-${String(status || "unknown").toLowerCase().replaceAll("_", "-")}`;
    }

    function statusBadge(status) {
        const badge = document.createElement("span");
        badge.className = `vicms-badge ${statusClass(status)}`;
        badge.textContent = formatStatusLabel(status);
        return badge;
    }

    function isPendingStatus(status) {
        return [
            "SUBMITTED",
            "UNDER_REVIEW",
            "CORRECTION_REQUESTED",
            "ASSESSMENT_PENDING",
            "ASSESSED",
            "REPAIR_DOCUMENTS_PENDING",
            "ADDITIONAL_INFORMATION_REQUESTED",
            "CLAIMS_OFFICER_REVIEW",
            "FILED",
            "UNDER REVIEW",
            "INVESTIGATION"
        ].includes(String(status || "").toUpperCase());
    }

    function isApprovedStatus(status) {
        return ["APPROVED", "REIMBURSEMENT_RECORDED"].includes(String(status || "").toUpperCase());
    }

    function isCompletedStatus(status) {
        return ["CLOSED", "PAID"].includes(String(status || "").toUpperCase());
    }

    function renderWorkflowStepper(container, currentStatus) {
        if (!container) return;
        container.replaceChildren();
        const normalized = String(currentStatus || "").toUpperCase();

        const steps = [
            { key: "SUBMITTED", label: "Submitted" },
            { key: "UNDER_REVIEW", label: "Initial review" },
            { key: "ASSESSMENT_PENDING", label: "Survey assigned" },
            { key: "ASSESSED", label: "Assessed" },
            { key: "REPAIR_DOCUMENTS_PENDING", label: "Documents" },
            { key: "CLAIMS_OFFICER_REVIEW", label: "Final review" },
            { key: "APPROVED", label: "Approved" },
            { key: "REIMBURSEMENT_RECORDED", label: "Payment" },
            { key: "CLOSED", label: "Closed" }
        ];

        if (normalized === "REJECTED") {
            const rejectedBanner = document.createElement("div");
            rejectedBanner.className = "vicms-alert is-error";
            rejectedBanner.textContent = "Claim rejected. Check the status history for the reason.";
            container.appendChild(rejectedBanner);
            return;
        }

        if (normalized === "CORRECTION_REQUESTED") {
            const alert = document.createElement("div");
            alert.className = "vicms-alert is-warning";
            alert.textContent = "The claims officer needs a correction. Use the correction form in claim details.";
            container.appendChild(alert);
        } else if (normalized === "ADDITIONAL_INFORMATION_REQUESTED") {
            const alert = document.createElement("div");
            alert.className = "vicms-alert is-warning";
            alert.textContent = "More information is needed. Respond in claim details.";
            container.appendChild(alert);
        }

        const stepper = document.createElement("div");
        stepper.className = "vicms-stepper";
        const activeIdx = steps.findIndex((s) => s.key === normalized);
        // A request pauses the review. No linear stage is selected while awaiting a response.
        if (activeIdx < 0) stepper.classList.add("is-paused");
        stepper.setAttribute("role", "list");
        stepper.setAttribute("aria-label", "Claim progress");

        steps.forEach((step, idx) => {
            const item = document.createElement("div");
            item.className = "vicms-step";
            item.setAttribute("role", "listitem");
            if (idx < activeIdx) item.classList.add("is-done");
            if (idx === activeIdx) {
                item.classList.add("is-current");
                item.setAttribute("aria-current", "step");
            }
            const label = document.createElement("span");
            label.textContent = step.label;
            const state = document.createElement("small");
            state.textContent =
                idx < activeIdx
                    ? "Completed"
                    : idx === activeIdx
                        ? "Current stage"
                        : activeIdx < 0 ? "" : "Pending";
            item.append(label, state);
            stepper.appendChild(item);
        });

        container.appendChild(stepper);
    }

    function setCustomer(profile) {
        const name = profile?.full_name || "Customer";
        const nameEl = document.getElementById("customerName");
        const avatarEl = document.getElementById("customerAvatar");
        if (nameEl) nameEl.textContent = name;
        if (avatarEl) avatarEl.textContent = name.trim().split(/\s+/).slice(0, 2).map(part => part.charAt(0)).join("").toUpperCase();
        const welcome = document.getElementById("welcomeName");
        if (welcome) welcome.textContent = name;
    }

    // A restored history entry must not show a previous policyholder's page.
    window.addEventListener("pageshow", (event) => {
        if (event.persisted && sessionStorage.getItem("customerToken") !== token) {
            window.location.reload();
        }
    });

    function wireMobileNav() {
        const sidebar = document.getElementById("customerSidebar");
        const toggle = document.getElementById("customerSidebarToggle");
        if (!sidebar || !toggle || toggle.dataset.ready) return;
        toggle.dataset.ready = "true";
        const closeButton = document.getElementById("closeSidebar");
        const backdrop = document.querySelector(".vicms-sidebar-backdrop");
        const main = document.querySelector(".dashboard-main");
        const small = window.matchMedia("(max-width: 960px)");

        function setOpen(open) {
            sidebar.classList.toggle("is-open", open);
            backdrop.classList.toggle("is-open", open);
            document.body.classList.toggle("menu-open", open);
            toggle.setAttribute("aria-expanded", String(open));
            main.inert = open;
            document.querySelector(".skip").inert = open;
            if (open) closeButton.focus();
            else if (small.matches) toggle.focus();
        }

        toggle.addEventListener("click", () => setOpen(true));
        closeButton.addEventListener("click", () => setOpen(false));
        backdrop.addEventListener("click", () => setOpen(false));
        small.addEventListener("change", () => setOpen(false));
        sidebar.addEventListener("keydown", (event) => {
            if (event.key === "Escape" && sidebar.classList.contains("is-open")) setOpen(false);
        });
    }

    async function init() {
        if (!token) {
            logout();
            throw new Error("Please sign in.");
        }
        wireMobileNav();
        const data = await api("/api/customer/me");
        setCustomer(data.policyholder);
        return data.policyholder;
    }

    function wireLogout() {
        const button = document.getElementById("customerLogoutButton");
        const dialog = document.getElementById("logoutDialog");
        if (!button || !dialog) return;
        button.addEventListener("click", () => {
            dialog.returnValue = "";
            dialog.showModal();
        });
        dialog.addEventListener("close", () => {
            if (dialog.returnValue === "logout") logout("signed-out");
        });
    }

    function message(element, text, type = "") {
        if (!element) return;
        element.textContent = text;
        element.classList.remove("error", "success", "warning");
        if (type) element.classList.add(type);
    }

    function setEmpty(parent, title, subtitle = "") {
        if (!parent) return;
        // A details card keeps its heading when its data section is empty.
        const titleNode = parent.querySelector(":scope > .customer-claim-heading");
        parent.replaceChildren();
        if (titleNode) parent.appendChild(titleNode);
        const box = document.createElement("div");
        box.className = "vicms-empty-box";
        const strong = document.createElement("strong");
        strong.textContent = title;
        box.append(icon("inbox"), strong);
        if (subtitle && !title.startsWith("Unable to load")) {
            const p = document.createElement("p");
            p.textContent = subtitle;
            box.appendChild(p);
        }
        if (title.startsWith("Unable to load")) {
            const retry = document.createElement("button");
            retry.type = "button";
            retry.className = "customer-btn customer-btn-secondary";
            retry.append(icon("refresh-cw"), "Try again");
            retry.addEventListener("click", () => window.location.reload());
            box.appendChild(retry);
        }
        parent.appendChild(box);
    }

    function icon(name) {
        const ns = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(ns, "svg");
        const use = document.createElementNS(ns, "use");
        svg.classList.add("icon");
        svg.setAttribute("aria-hidden", "true");
        use.setAttribute("href", "/customer/assets/icons.svg#" + name);
        svg.append(use);
        return svg;
    }

    function field(parent, label, value) {
        const item = document.createElement("div");
        item.className = "customer-claim-detail-item";
        const small = document.createElement("small");
        small.textContent = label;
        const strong = document.createElement("strong");
        strong.textContent =
            value === null || value === undefined || value === ""
                ? "Not available"
                : String(value);
        item.append(small, strong);
        parent.appendChild(item);
    }

    window.CustomerApp = {
        icon,
        api,
        init,
        logout,
        wireLogout,
        wireMobileNav,
        date,
        dateTime,
        amount,
        formatStatusLabel,
        statusBadge,
        isPendingStatus,
        isApprovedStatus,
        isCompletedStatus,
        renderWorkflowStepper,
        setCustomer,
        message,
        setEmpty,
        field
    };
})();
