// Shared helpers for the faculty attendance screens.

export const DURATION_OPTIONS = [30, 45, 60, 90, 120, 180, 300];
export const RADIUS_OPTIONS = [25, 50, 100];

const PREFS_KEY = "inclass_attendance_prefs";

/** Remembered per-browser choices (timer, location on/off, radius). */
export function loadPrefs() {
    try {
        const saved = JSON.parse(localStorage.getItem(PREFS_KEY) || "{}");
        return {
            duration: DURATION_OPTIONS.includes(saved.duration) ? saved.duration : 60,
            useLocation: Boolean(saved.useLocation),
            radius: RADIUS_OPTIONS.includes(saved.radius) ? saved.radius : 50,
        };
    } catch {
        return { duration: 60, useLocation: false, radius: 50 };
    }
}

export function savePrefs(prefs) {
    try {
        localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
        /* private mode etc. — not important */
    }
}

export function formatDuration(seconds) {
    if (seconds < 60) return `${seconds} s`;
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return s ? `${m} min ${s} s` : `${m} min`;
}

/** 75 -> "1:15" */
export function formatClock(seconds) {
    const safe = Math.max(0, Math.ceil(seconds));
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return `${m}:${String(s).padStart(2, "0")}`;
}

export function formatTime(value) {
    if (!value) return "";
    return new Date(value).toLocaleTimeString("en-IN", {
        hour: "numeric",
        minute: "2-digit",
        second: "2-digit",
    });
}

export function formatDateTime(value) {
    if (!value) return "";
    return new Date(value).toLocaleString("en-IN", {
        weekday: "short",
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
    });
}

export function formatDistance(meters) {
    if (meters === null || meters === undefined) return "";
    if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`;
    return `${Math.round(meters)} m`;
}

/** Human label for a review flag. */
export function flagLabel(reason, distance) {
    switch (reason) {
        case "location_unavailable":
            return "No location";
        case "outside_geofence":
            return distance ? `Outside room · ${formatDistance(distance)}` : "Outside room";
        case "low_gps_accuracy":
            return "Weak GPS";
        case "left_attendance_screen":
            return "Left the screen";
        case "left_after_marking":
            return "Left before code expired";
        case "liveness_failed":
            return "Live-face check unclear";
        case "liveness_missing":
            return "No live-face check";
        default:
            return reason ? reason.replace(/_/g, " ") : "";
    }
}

/**
 * Clock offset between this device and the server, so every screen shows the
 * same countdown even if the projector PC's clock is wrong.
 */
export function serverOffsetMs(serverTimeIso) {
    if (!serverTimeIso) return 0;
    const offset = new Date(serverTimeIso).getTime() - Date.now();
    // Ignore absurd values (bad parse); a few minutes of drift is realistic.
    return Math.abs(offset) < 6 * 60 * 60 * 1000 ? offset : 0;
}

export function apiError(error, fallback) {
    return (
        error?.response?.data?.message ||
        error?.response?.data?.error?.message ||
        (typeof error?.response?.data?.error === "string" ? error.response.data.error : "") ||
        fallback
    );
}

/** Reads the browser's location once, with a clear error message. */
export function getCurrentPosition() {
    return new Promise((resolve, reject) => {
        if (!("geolocation" in navigator)) {
            reject(new Error("This browser can't share location."));
            return;
        }
        navigator.geolocation.getCurrentPosition(
            (pos) =>
                resolve({
                    latitude: pos.coords.latitude,
                    longitude: pos.coords.longitude,
                    accuracy: pos.coords.accuracy,
                }),
            (err) => {
                const messages = {
                    1: "Location permission was denied. Allow it in the browser's site settings and try again.",
                    2: "Your location couldn't be found. Move near a window or turn on Wi-Fi and try again.",
                    3: "Getting your location took too long. Try again.",
                };
                reject(new Error(messages[err.code] || "Couldn't read your location."));
            },
            { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
        );
    });
}

/** Keeps the old dashboard's "running session" card in sync. */
export function rememberActiveSession(session, courseName) {
    try {
        const data = {
            id: session.id,
            sessionId: session.id,
            courseId: session.course_id,
            courseName,
            code: session.code,
            expires_at: session.expires_at,
            started_at: session.started_at,
        };
        localStorage.setItem("activeSession", JSON.stringify(data));
        localStorage.setItem("sessionTimer", String(session.duration_seconds || 60));
        localStorage.setItem("sessionStartTime", String(Date.now()));
    } catch {
        /* ignore */
    }
}

export function forgetActiveSession(sessionId) {
    try {
        const saved = JSON.parse(localStorage.getItem("activeSession") || "null");
        if (!saved || !sessionId || String(saved.id) === String(sessionId)) {
            localStorage.removeItem("activeSession");
            localStorage.removeItem("sessionTimer");
            localStorage.removeItem("sessionStartTime");
        }
    } catch {
        /* ignore */
    }
}