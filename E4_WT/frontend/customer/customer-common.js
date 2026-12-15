(() => {
    const token = sessionStorage.getItem("customerToken");

    function logout() {
        sessionStorage.removeItem("customerToken");
        sessionStorage.removeItem("customerUser");
        window.location.replace("/customer/login");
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
            logout();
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
        return String(status || "UNKNOWN").replaceAll("_", " ");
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
            { key: "SUBMITTED", label: "1. Submitted" },
            { key: "UNDER_REVIEW", label: "2. Initial Review" },
            { key: "ASSESSMENT_PENDING", label: "3. Survey Assigned" },
            { key: "ASSESSED", label: "4. Assessed" },
            { key: "REPAIR_DOCUMENTS_PENDING", label: "5. Doc Review" },
            { key: "CLAIMS_OFFICER_REVIEW", label: "6. Final Review" },
            { key: "APPROVED", label: "7. Approved" },
            { key: "REIMBURSEMENT_RECORDED", label: "8. Payment" },
            { key: "CLOSED", label: "9. Closed" }
        ];

        if (normalized === "REJECTED") {
            const rejectedBanner = document.createElement("div");
            rejectedBanner.className = "vicms-alert is-error";
            rejectedBanner.textContent = "Claim Decision: REJECTED — Review remarks in audit history.";
            container.appendChild(rejectedBanner);
            return;
        }

        if (normalized === "CORRECTION_REQUESTED") {
            const alert = document.createElement("div");
            alert.className = "vicms-alert is-warning";
            alert.textContent = "Action Needed: Claims Officer requested corrections before review can continue.";
            container.appendChild(alert);
        } else if (normalized === "ADDITIONAL_INFORMATION_REQUESTED") {
            const alert = document.createElement("div");
            alert.className = "vicms-alert is-warning";
            alert.textContent = "Action Needed: Additional information was requested during document review.";
            container.appendChild(alert);
        }

        const stepper = document.createElement("div");
        stepper.className = "vicms-stepper";
        const activeIdx = steps.findIndex((s) => s.key === normalized);

        steps.forEach((step, idx) => {
            const item = document.createElement("div");
            item.className = "vicms-step";
            if (activeIdx !== -1) {
                if (idx < activeIdx) item.classList.add("is-done");
                else if (idx === activeIdx) item.classList.add("is-current");
            }
            const label = document.createElement("span");
            label.textContent = step.label;
            const state = document.createElement("small");
            state.textContent =
                activeIdx !== -1 && idx < activeIdx
                    ? "Completed"
                    : activeIdx !== -1 && idx === activeIdx
                        ? "Current Stage"
                        : "Pending";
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
        if (avatarEl) avatarEl.textContent = name.charAt(0).toUpperCase();
        const welcome = document.getElementById("welcomeName");
        if (welcome) welcome.textContent = name;
    }

    function wireMobileNav() {
        const sidebar = document.querySelector(".dashboard-sidebar");
        const topbar = document.querySelector(".dashboard-topbar");
        if (!sidebar || !topbar) return;

        let toggle = document.getElementById("customerSidebarToggle");
        if (!toggle) {
            toggle = document.createElement("button");
            toggle.id = "customerSidebarToggle";
            toggle.type = "button";
            toggle.className = "vicms-mobile-toggle";
            toggle.setAttribute("aria-label", "Toggle navigation menu");
            toggle.textContent = "☰";
            topbar.prepend(toggle);
        }

        let backdrop = document.querySelector(".vicms-sidebar-backdrop");
        if (!backdrop) {
            backdrop = document.createElement("div");
            backdrop.className = "vicms-sidebar-backdrop";
            document.body.appendChild(backdrop);
        }

        const close = () => {
            sidebar.classList.remove("is-open");
            backdrop.classList.remove("is-open");
        };

        toggle.addEventListener("click", () => {
            sidebar.classList.toggle("is-open");
            backdrop.classList.toggle("is-open");
        });
        backdrop.addEventListener("click", close);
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
        if (button) button.addEventListener("click", logout);
    }

    function message(element, text, type = "") {
        if (!element) return;
        element.textContent = text;
        element.className = `claim-message ${type}`.trim();
    }

    function setEmpty(parent, title, subtitle = "") {
        if (!parent) return;
        parent.replaceChildren();
        const box = document.createElement("div");
        box.className = "vicms-empty-box";
        const strong = document.createElement("strong");
        strong.textContent = title;
        box.appendChild(strong);
        if (subtitle) {
            const p = document.createElement("p");
            p.textContent = subtitle;
            box.appendChild(p);
        }
        parent.appendChild(box);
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
