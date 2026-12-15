const app = CustomerApp;
const message = document.getElementById("profileMessage");
app.wireLogout();
(async () => {
    try {
        const p = await app.init();
        const values = {
            profileId: p.policyholder_id, profileFullName: p.full_name,
            profileDob: app.date(p.date_of_birth), profileState: p.state,
            profileCity: p.city, profileZip: p.zip_code,
            profileLicensed: app.date(p.licensed_since), profileCredit: p.credit_band
        };
        Object.entries(values).forEach(([id, value]) => {
            document.getElementById(id).textContent = value ?? "Not available";
        });
        app.message(message, "Profile loaded successfully.", "success");
    } catch (error) { app.message(message, error.message, "error"); }
})();