document.addEventListener("DOMContentLoaded", () => {
    const form = document.getElementById("financeLoginForm");
    const button = document.getElementById("financeLoginButton");
    const message = document.getElementById("financeLoginMessage");
    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        button.disabled = true;
        button.textContent = "Signing in...";
        message.textContent = "";
        message.className = "staff-auth-message";
        try {
            const response = await fetch("/api/staff/login", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    username: document.getElementById("financeUsername").value.trim(),
                    password: document.getElementById("financePassword").value,
                    role: "FINANCE_OFFICER"
                })
            });
            const data = await response.json();
            if (!response.ok || !data.success) throw new Error(data.message || "Login failed.");
            sessionStorage.setItem("staffToken", data.token);
            sessionStorage.setItem("staffUser", JSON.stringify(data.user));
            message.textContent = "Login successful! Opening Finance workspace...";
            message.classList.add("success");
            window.location.replace("/staff/finance/dashboard");
        } catch (error) {
            message.textContent = error.message;
            message.classList.add("error");
        } finally {
            button.disabled = false;
            button.innerHTML = "Sign In <span>→</span>";
        }
    });
});
