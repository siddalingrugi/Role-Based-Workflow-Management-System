document.addEventListener("DOMContentLoaded", async () => {
    const loginPage = "/staff/claims-officer/login";
    StaffSession.bindLogout("staffLogoutButton", loginPage);
    window.StaffUI.wireMobileDrawer();

    const staff = await StaffSession.requireRole("CLAIMS_OFFICER", loginPage);
    if (!staff) return;

    StaffSession.displayUser(staff);

    document.getElementById("profileStaffId").textContent = staff.staff_id ?? "Not available";
    document.getElementById("profileStaffName").textContent = staff.full_name || "Not available";
    document.getElementById("profileHeadingName").textContent = staff.full_name || "Claims Officer";
    document.getElementById("profileInitial").textContent = (staff.full_name || "C").trim().charAt(0).toUpperCase();
});
