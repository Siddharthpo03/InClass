// frontend/src/utils/deviceToken.js
// "This browser is a device you've signed in on before."
//
// After signing in, the server sends a device token. We keep one per email
// (a shared computer can be used by several people) and send it with the
// next sign-in, so faculty and admins aren't asked for an email code again
// and students don't get a "new sign-in" email every time.
//
// It survives signing out on purpose. Changing the password or "sign out
// everywhere" makes the server forget it anyway.

const KEY = "inclass_devices";

function readAll() {
    try {
        const value = JSON.parse(localStorage.getItem(KEY) || "{}");
        return value && typeof value === "object" ? value : {};
    } catch {
        return {};
    }
}

export function getDeviceToken(email) {
    const key = String(email || "").trim().toLowerCase();
    return key ? readAll()[key] || undefined : undefined;
}

export function saveDeviceToken(email, token) {
    const key = String(email || "").trim().toLowerCase();
    if (!key || !token) return;
    try {
        const all = readAll();
        all[key] = token;
        // keep it small
        const keys = Object.keys(all);
        if (keys.length > 10) delete all[keys[0]];
        localStorage.setItem(KEY, JSON.stringify(all));
    } catch {
        /* private mode: they'll just get a code next time */
    }
}