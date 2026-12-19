/**
 * Shared authentication & role guard for all Staff Portal pages.
 * Uses GET /api/staff/me.
 */
const StaffSession = (() => {
    const TOKEN_KEY = "staffToken";
    const USER_KEY = "staffUser";
    const ROLE_LOGIN_PAGES = {
        CLAIMS_OFFICER: "/staff/claims-officer/login",
        SURVEYOR: "/staff/surveyor/login",
        FINANCE_OFFICER: "/staff/finance/login",
        ADMIN: "/staff/admin/login"
    };

    let currentUser = null;
    let verificationPromise = null;

    function getToken() {
        return sessionStorage.getItem(TOKEN_KEY);
    }

    function clearSession() {
        sessionStorage.removeItem(TOKEN_KEY);
        sessionStorage.removeItem(USER_KEY);
        currentUser = null;
        verificationPromise = null;
    }

    function loginUrlFor(role, fallback = "/staff") {
        return ROLE_LOGIN_PAGES[String(role || "").toUpperCase()] || fallback;
    }

    function redirectToLogin(loginPage = "/staff", clear = true) {
        if (clear) {
            clearSession();
        }

        const currentPath = window.location.pathname.replace(/\/+$/, "");
        const targetPath = loginPage.replace(/\/+$/, "");

        if (currentPath !== targetPath) {
            window.location.replace(loginPage);
        }
    }

    async function requireRole(expectedRole = "CLAIMS_OFFICER", loginPage = null) {
        const targetLogin = loginPage || loginUrlFor(expectedRole);
        if (verificationPromise) return verificationPromise;

        verificationPromise = (async () => {
            const token = getToken();
            let storedUser;

            try {
                storedUser = JSON.parse(sessionStorage.getItem(USER_KEY) || "null");
            } catch {
                redirectToLogin(targetLogin);
                return null;
            }

            if (!token || !storedUser) {
                redirectToLogin(targetLogin);
                return null;
            }

            try {
                const response = await fetch("/api/staff/me", {
                    method: "GET",
                    headers: { Authorization: `Bearer ${token}` },
                    cache: "no-store"
                });

                if (response.status === 401 || response.status === 403) {
                    redirectToLogin(targetLogin);
                    return null;
                }

                if (!response.ok) {
                    throw new Error(`Session verification failed (${response.status}).`);
                }

                const result = await response.json();
                const user = result.user;
                const actualRole = String(user?.role || "").trim().toUpperCase();
                const storedRole = String(storedUser?.role || "").trim().toUpperCase();
                const expected = String(expectedRole || "").trim().toUpperCase();

                if (!result.success || !user) {
                    redirectToLogin(targetLogin);
                    return null;
                }

                if (actualRole !== expected || storedRole !== expected) {
                    redirectToLogin(targetLogin, false);
                    return null;
                }

                currentUser = user;
                sessionStorage.setItem(USER_KEY, JSON.stringify(user));
                return user;
            } catch (error) {
                verificationPromise = null;
                console.error("Staff session verification error:", error);

                const main = document.querySelector(".staff-dashboard-content");
                if (main) {
                    const error = document.createElement("p");
                    error.className = "form-message error";
                    error.setAttribute("role", "alert");
                    error.textContent = "Unable to verify your session. Check your connection and try again.";
                    const retry = document.createElement("button");
                    retry.textContent = "Retry";
                    retry.onclick = () => location.reload();
                    main.replaceChildren(error, retry);
                }
                return null;
            }
        })();

        return verificationPromise;
    }

    function displayUser(user = currentUser) {
        if (!user) return;

        const name = user.full_name || "Staff Member";
        const initial = name.charAt(0).toUpperCase();

        ["staffName", "adminUserName", "staffUserName"].forEach((id) => {
            const node = document.getElementById(id);
            if (node) node.textContent = name;
        });
        ["staffAvatar", "adminAvatar", "staffUserAvatar"].forEach((id) => {
            const node = document.getElementById(id);
            if (node) node.textContent = initial;
        });
        ["welcomeStaffName", "adminWelcomeName", "staffWelcomeName"].forEach((id) => {
            const node = document.getElementById(id);
            if (node) node.textContent = name.split(" ")[0];
        });
    }

    function bindLogout(buttonId = "staffLogoutButton", loginPage = "/staff") {
        const button = document.getElementById(buttonId);
        if (!button) return;

        button.addEventListener("click", () => {
            clearSession();
            window.location.replace(loginPage);
        });
    }

    return { getToken, clearSession, requireRole, displayUser, bindLogout, loginUrlFor };
})();
