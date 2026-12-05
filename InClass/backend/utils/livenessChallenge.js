// inclass-backend/utils/livenessChallenge.js
// Random head-turn order for each live-face check.
//
// The server hands the phone a signed token that says "turn LEFT then RIGHT"
// (or the other way round), valid for 3 minutes and bound to one user and one
// scope: a class session id for attendance, or "login" for signing in.
// Frames are only accepted together with a valid token, so the order can't be
// chosen by the phone.

const crypto = require("crypto");
const jwt = require("jsonwebtoken");

const PURPOSE = "liveness";
const LIFETIME_SECONDS = 180;

const MODES = ["off", "flag", "block"];

/**
 * off | flag | block. LIVENESS_MODE covers everything; LOGIN_LIVENESS_MODE
 * (optional) overrides it for sign-in only.
 */
function livenessMode(scope) {
    const loginMode = String(process.env.LOGIN_LIVENESS_MODE || "").toLowerCase();
    if (scope === "login" && MODES.includes(loginMode)) return loginMode;
    const mode = String(process.env.LIVENESS_MODE || "flag").toLowerCase();
    return MODES.includes(mode) ? mode : "flag";
}

function issueChallenge(userId, scope) {
    const steps = crypto.randomInt(2) === 0 ? ["left", "right"] : ["right", "left"];
    const token = jwt.sign(
        { purpose: PURPOSE, sub: String(userId), sid: String(scope), steps, n: crypto.randomUUID() },
        process.env.JWT_SECRET,
        { expiresIn: LIFETIME_SECONDS },
    );
    return { token, steps, expiresIn: LIFETIME_SECONDS };
}

/** Steps for a valid token of this user + scope, otherwise null. */
function readChallenge(token, userId, scope) {
    if (!token || typeof token !== "string") return null;
    try {
        const payload = jwt.verify(token, process.env.JWT_SECRET);
        if (
            payload?.purpose !== PURPOSE ||
            String(payload.sub) !== String(userId) ||
            String(payload.sid) !== String(scope) ||
            !Array.isArray(payload.steps)
        ) {
            return null;
        }
        return payload.steps.filter((step) => step === "left" || step === "right").slice(0, 2);
    } catch {
        return null;
    }
}

module.exports = { issueChallenge, readChallenge, livenessMode };