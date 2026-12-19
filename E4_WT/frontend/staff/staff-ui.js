(() => {
    function el(id) {
        return document.getElementById(id);
    }

    function clear(node) {
        if (node) node.replaceChildren();
    }

    function text(value, fallback = "—") {
        return value === null || value === undefined || value === "" ? fallback : String(value);
    }

    function formatCurrency(value, symbol = "₹") {
        const num = Number(value);
        if (!Number.isFinite(num)) return "—";
        return `${symbol}${num.toLocaleString("en-IN", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        })}`;
    }

    function formatDate(value) {
        if (!value) return "—";
        const raw = String(value).slice(0, 10);
        const parsed = new Date(`${raw}T00:00:00`);
        if (Number.isNaN(parsed.getTime())) return String(value);
        return parsed.toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric"
        });
    }

    function formatDateTime(value) {
        if (!value) return "—";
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

    const STATUS_LABELS = {
        SUBMITTED: "New Submission",
        UNDER_REVIEW: "Under Review",
        ASSESSMENT_PENDING: "Inspection Pending",
        INVESTIGATION: "Under Investigation",
        ASSESSED: "Inspection Completed",
        REPAIR_DOCUMENTS_PENDING: "Documents Required",
        CLAIMS_OFFICER_REVIEW: "Final Review",
        CORRECTION_REQUESTED: "Correction Requested",
        ADDITIONAL_INFORMATION_REQUESTED: "Additional Information Requested",
        APPROVED: "Approved",
        REIMBURSEMENT_RECORDED: "Payment Recorded",
        CLOSED: "Closed",
        REJECTED: "Rejected"
    };

    function statusLabel(status) {
        const key = String(status || "UNKNOWN").toUpperCase();
        return STATUS_LABELS[key] || key.toLowerCase().replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
    }

    function statusBadge(status) {
        const span = document.createElement("span");
        const clean = String(status || "UNKNOWN").toUpperCase();
        span.className = `vicms-badge is-${clean.toLowerCase().replaceAll("_", "-")}`;
        span.textContent = statusLabel(clean);
        return span;
    }

    function addCell(row, value, asNode = false) {
        const td = document.createElement("td");
        if (asNode && value instanceof Node) {
            td.appendChild(value);
        } else {
            td.textContent = text(value);
        }
        row.appendChild(td);
        return td;
    }

    function emptyRow(tbody, colspan, message) {
        if (!tbody) return;
        tbody.replaceChildren();
        const row = tbody.insertRow();
        const td = row.insertCell();
        td.colSpan = colspan;
        td.style.textAlign = "center";
        td.style.padding = "24px";
        td.style.color = "#64748b";
        const notice = document.createElement("span");
        notice.className = "table-notice";
        notice.textContent = message;
        td.append(notice);
    }

    function renderBarChart(container, items, valueFormatter = (v) => Number(v).toLocaleString("en-IN")) {
        if (!container) return;
        container.replaceChildren();
        if (!items || !items.length) {
            const p = document.createElement("p");
            p.style.color = "#64748b";
            p.textContent = "No chart data available.";
            container.appendChild(p);
            return;
        }
        const max = Math.max(...items.map((item) => Number(item.count || item.value || 0)), 1);
        const list = document.createElement("div");
        list.className = "vicms-bar-list";
        items.forEach((item) => {
            const val = Number(item.count ?? item.value ?? 0);
            const pct = Math.max(2, Math.round((val / max) * 100));

            const row = document.createElement("div");
            row.className = "vicms-bar-row";

            const label = document.createElement("span");
            label.className = "vicms-bar-label";
            label.textContent = item.label || "Unknown";
            label.title = item.label || "";

            const track = document.createElement("div");
            track.className = "vicms-bar-track";
            const fill = document.createElement("div");
            fill.className = "vicms-bar-fill";
            fill.style.width = `${pct}%`;
            track.appendChild(fill);

            const valueSpan = document.createElement("span");
            valueSpan.className = "vicms-bar-value";
            valueSpan.textContent = valueFormatter(val);

            row.append(label, track, valueSpan);
            list.appendChild(row);
        });
        container.appendChild(list);
    }

    function renderWorkflowStepper(container, currentStatus) {
        if (!container) return;
        container.replaceChildren();
        const normalized = String(currentStatus || "").toUpperCase();
        const steps = [
            { key: "SUBMITTED", label: "Submitted" },
            { key: "UNDER_REVIEW", label: "Under Review" },
            { key: "ASSESSMENT_PENDING", label: "Assessment Pending" },
            { key: "ASSESSED", label: "Assessed" },
            { key: "REPAIR_DOCUMENTS_PENDING", label: "Doc Review" },
            { key: "CLAIMS_OFFICER_REVIEW", label: "Officer Review" },
            { key: "APPROVED", label: "Approved" },
            { key: "REIMBURSEMENT_RECORDED", label: "Payment" },
            { key: "CLOSED", label: "Closed" }
        ];

        if (normalized === "REJECTED") {
            const alert = document.createElement("div");
            alert.className = "vicms-alert is-error";
            alert.textContent = "Claim Status: REJECTED (Eligible for closure by Claims Officer)";
            container.appendChild(alert);
            return;
        }

        const stepper = document.createElement("div");
        stepper.className = "vicms-stepper";
        const idxCurrent = steps.findIndex((s) => s.key === normalized);

        steps.forEach((step, idx) => {
            const box = document.createElement("div");
            box.className = "vicms-step";
            if (idxCurrent !== -1) {
                if (idx < idxCurrent) box.classList.add("is-done");
                else if (idx === idxCurrent) box.classList.add("is-current");
            }
            const name = document.createElement("span");
            name.textContent = step.label;
            const state = document.createElement("small");
            state.textContent =
                idxCurrent !== -1 && idx < idxCurrent
                    ? "Done"
                    : idxCurrent !== -1 && idx === idxCurrent
                        ? "Current"
                        : "Pending";
            box.append(name, state);
            stepper.appendChild(box);
        });
        container.appendChild(stepper);
    }

    function wireMobileDrawer() {
        const sidebar = document.querySelector(".staff-sidebar");
        const topbar = document.querySelector(".staff-dashboard-topbar");
        if (!sidebar || !topbar) return;

        let toggle = document.getElementById("staffSidebarToggle");
        if (!toggle) {
            toggle = document.createElement("button");
            toggle.id = "staffSidebarToggle";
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

        toggle.setAttribute("aria-expanded", "false");
        const close = () => {
            toggle.setAttribute("aria-expanded", "false");
            document.body.classList.remove("drawer-open");
            sidebar.classList.remove("is-open");
            backdrop.classList.remove("is-open");
        };

        toggle.addEventListener("click", () => {
            const open = sidebar.classList.toggle("is-open");
            toggle.setAttribute("aria-expanded", String(open));
            document.body.classList.toggle("drawer-open", open);
            backdrop.classList.toggle("is-open");
        });
        document.addEventListener("keydown", event => {
            if (event.key === "Escape" && sidebar.classList.contains("is-open")) {
                close();
                toggle.focus();
            }
        });
        window.matchMedia("(max-width: 960px)").addEventListener("change", close);
        backdrop.addEventListener("click", close);
        sidebar.querySelectorAll("a").forEach((a) => a.addEventListener("click", close));
    }

    function createDetailGrid(items) {
        const grid = document.createElement("div");
        grid.className = "staff-detail-grid";
        items.forEach(([label, val]) => {
            const box = document.createElement("div");
            box.className = "staff-detail-box";
            const small = document.createElement("small");
            small.textContent = label;
            const strong = document.createElement("strong");
            strong.textContent = text(val);
            box.append(small, strong);
            grid.appendChild(box);
        });
        return grid;
    }

    // Use real links for fragments. Render on history traversal as well as direct entry.
    function routeSections(titles, fallback, show, detail, loadDetail) {
        const host = detail && document.querySelector("#" + detail + " .vicms-empty-box")?.parentElement;
        const empty = host?.innerHTML;
        const render = () => {
            const [key, query] = location.hash.slice(1).split("?");
            const target = Object.hasOwn(titles, key) ? key : fallback;
            if (key !== target) history.replaceState(null, "", "#" + target);
            show(target);
            document.querySelectorAll(".staff-sidebar-nav a").forEach(link => {
                if (link.dataset.section === target) link.setAttribute("aria-current", "page");
                else link.removeAttribute("aria-current");
            });
            if (target === detail) {
                const id = new URLSearchParams(query).get("id");
                if (/^[1-9]\d*$/.test(id)) loadDetail(id);
                else if (host) {
                    host.innerHTML = empty;
                    document.querySelector("#" + detail + " input").value = "";
                }
            }
            window.scrollTo(0, 0);
        };
        window.addEventListener("hashchange", render);
        document.querySelectorAll("a[data-section]").forEach(a => a.addEventListener("click", e => {
            if (e.ctrlKey || e.metaKey || e.shiftKey) return;
            e.preventDefault();
            if (location.hash === a.hash) render();
            else location.hash = a.hash;
        }));
        render();
    }

    function requestDecision(message, mode = "confirm", initial = "") {
        return new Promise(resolve => {
            const dialog = document.createElement("dialog");
            dialog.setAttribute("aria-labelledby", "decisionTitle");
            dialog.innerHTML = '<form method="dialog"><h2 id="decisionTitle"></h2><p></p><input aria-label="Response"><div class="staff-inline-actions"><button type="button">Cancel</button><button class="staff-primary-button" value="accept">Confirm</button></div></form>';
            const field = dialog.querySelector("input");
            const cancel = dialog.querySelector("button");
            dialog.querySelector("h2").textContent = mode === "notice" ? "Please review" : "Confirm action";
            dialog.querySelector("p").textContent = message;
            cancel.hidden = mode === "notice";
            cancel.onclick = () => dialog.close();
            field.hidden = mode !== "input";
            field.value = initial;
            if (mode === "notice") dialog.querySelector(".staff-primary-button").textContent = "Close";
            dialog.onclose = () => {
                dialog.remove();
                resolve(dialog.returnValue === "accept" ? (mode === "input" ? field.value : true) : null);
            };
            document.body.append(dialog);
            dialog.showModal();
        });
    }

    function validClaimId(input) {
        input.required = true;
        input.max = String(Number.MAX_SAFE_INTEGER);
        return input.reportValidity();
    }

    window.StaffUI = {
        validClaimId,
        confirm: msg => requestDecision(msg),
        prompt: (msg, value) => requestDecision(msg, "input", value),
        notice: msg => requestDecision(msg, "notice"),
        routeSections,
        el,
        clear,
        text,
        formatCurrency,
        formatDate,
        formatDateTime,
        statusBadge,
        statusLabel,
        addCell,
        emptyRow,
        renderBarChart,
        renderWorkflowStepper,
        wireMobileDrawer,
        createDetailGrid
    };
})();
