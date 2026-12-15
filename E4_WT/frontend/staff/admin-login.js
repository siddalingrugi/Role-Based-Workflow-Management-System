document.addEventListener("DOMContentLoaded", () => {
    const form = document.getElementById("adminLoginForm");
    const button = document.getElementById("adminLoginButton");
    const message = document.getElementById("adminLoginMessage");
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
                    username: document.getElementById("adminUsername").value.trim(),
                    password: document.getElementById("adminPassword").value,
                    role: "ADMIN"
                })
            });
            const data = await response.json();
            if (!response.ok || !data.success) throw new Error(data.message || "Login failed.");
            sessionStorage.setItem("staffToken", data.token);
            sessionStorage.setItem("staffUser", JSON.stringify(data.user));
            message.textContent = "Login successful! Opening Administrator workspace...";
            message.classList.add("success");
            window.location.replace("/staff/admin/dashboard");
        } catch (error) {
            message.textContent = error.message;
            message.classList.add("error");
        } finally {
            button.disabled = false;
            button.innerHTML = "Sign In <span>→</span>";
        }
    });
});
