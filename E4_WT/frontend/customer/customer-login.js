const form = document.getElementById("customerLoginForm");
const message = document.getElementById("customerLoginMessage");
const button = document.getElementById("customerLoginButton");

const buttonLabel = button.querySelector("span");
const notice = new URLSearchParams(location.search).get("notice");
if (notice && !sessionStorage.getItem("customerToken")) {
    if (notice === "signed-out") {
        message.textContent = "You’ve signed out successfully.";
        message.classList.add("success");
    } else if (notice === "expired") {
        message.textContent = "Your session has ended. Please sign in again.";
        message.classList.add("warning");
    }
    history.replaceState(null, "", location.pathname);
}

form.addEventListener("submit", async (event) => {
    event.preventDefault();
    message.textContent = "";
    message.className = "auth-message";

    const policyholderIdRaw = document.getElementById("policyholderId").value.trim();
    const dateOfBirth = document.getElementById("dateOfBirth").value;
    const policyholderIdNum = Number(policyholderIdRaw);

    if (!Number.isInteger(policyholderIdNum) || policyholderIdNum <= 0 || !dateOfBirth) {
        message.textContent = "Enter a valid numeric policyholder ID and your date of birth.";
        message.classList.add("error");
        const invalidId = !Number.isInteger(policyholderIdNum) || policyholderIdNum <= 0;
        document.getElementById(invalidId ? "policyholderId" : "dateOfBirth").focus();
        return;
    }

    button.disabled = true;
    buttonLabel.textContent = "Verifying…";
    button.setAttribute("aria-busy", "true");

    try {
        const response = await fetch("/api/customer/verify", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                policyholder_id: policyholderIdNum,
                date_of_birth: dateOfBirth
            })
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || "Verification failed.");
        if (!data.token || !data.policyholder) {
            throw new Error("The server returned incomplete verification data.");
        }

        sessionStorage.setItem("customerToken", data.token);
        sessionStorage.setItem("customerUser", JSON.stringify(data.policyholder));
        message.textContent = "Verification successful. Opening dashboard...";
        message.classList.add("success");
        window.location.replace("/customer/dashboard");
    } catch (error) {
        message.textContent = error.message;
        message.classList.add("error");
    } finally {
        button.disabled = false;
        buttonLabel.textContent = "Verify and sign in";
        button.removeAttribute("aria-busy");
    }
});
