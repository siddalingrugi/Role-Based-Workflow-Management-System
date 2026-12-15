const loginForm = document.getElementById("claimsLoginForm");
const message = document.getElementById("claimsLoginMessage");
const loginButton = document.getElementById("claimsLoginButton");

loginForm.addEventListener("submit", async function (event) {
    event.preventDefault();

    const username = document.getElementById("username").value.trim();
    const password = document.getElementById("password").value;

    message.textContent = "";
    message.className = "staff-auth-message";

    loginButton.disabled = true;
    loginButton.textContent = "Signing in...";

    try {
        const response = await fetch("/api/staff/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                username,
                password,
                role: "CLAIMS_OFFICER"
            })
        });

        const data = await response.json();

        if (!response.ok) {
            throw new Error(data.message || "Claims Officer login failed.");
        }

        if (!data.user || String(data.user.role).toUpperCase() !== "CLAIMS_OFFICER") {
            throw new Error("This account is not authorized for Claims Officer access.");
        }

        if (!data.token) {
            throw new Error("Authentication token was not received.");
        }

        sessionStorage.setItem("staffToken", data.token);
        sessionStorage.setItem("staffUser", JSON.stringify(data.user));

        message.textContent = "Login successful! Opening Claims Officer dashboard...";
        message.classList.add("success");

        window.location.replace("/staff/claims-officer/dashboard");
    } catch (error) {
        message.textContent = error.message;
        message.classList.add("error");
    } finally {
        loginButton.disabled = false;
        loginButton.innerHTML = "Sign In <span>→</span>";
    }
});
