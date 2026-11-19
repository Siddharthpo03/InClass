// frontend/src/utils/onboardingSession.js
// Remembers the signup that is in progress in this browser tab.
//
// /auth/register (or /auth/login for an unfinished signup) returns a short-
// lived onboarding token. The onboarding page needs it to enroll the face.
// It lives in sessionStorage: closing the tab forgets it, and the user simply
// signs in again to continue (which issues a fresh token).

const KEY = "inclass_onboarding";

export function saveOnboardingSession({ userId, onboardingToken, role, approvalStatus, emailVerified }) {
    try {
        const previous = loadOnboardingSession() || {};
        const next = {
            ...previous,
            userId: String(userId),
            token: onboardingToken || previous.token || null,
            role: role || previous.role || null,
            approvalStatus: approvalStatus || previous.approvalStatus || null,
            emailVerified: Boolean(emailVerified ?? previous.emailVerified),
            savedAt: Date.now(),
        };
        sessionStorage.setItem(KEY, JSON.stringify(next));
        return next;
    } catch {
        return null;
    }
}

export function loadOnboardingSession() {
    try {
        const raw = sessionStorage.getItem(KEY);
        const value = raw ? JSON.parse(raw) : null;
        return value && value.userId && value.token ? value : null;
    } catch {
        return null;
    }
}

export function updateOnboardingSession(patch) {
    const current = loadOnboardingSession();
    if (!current) return null;
    try {
        const next = { ...current, ...patch };
        sessionStorage.setItem(KEY, JSON.stringify(next));
        return next;
    } catch {
        return current;
    }
}

export function clearOnboardingSession() {
    try {
        sessionStorage.removeItem(KEY);
    } catch {
        /* ignore */
    }
    try {
        localStorage.removeItem("pendingUserId");
        localStorage.removeItem("user_id");
        localStorage.removeItem("user_role");
        localStorage.removeItem("registrationData");
    } catch {
        /* ignore */
    }
}