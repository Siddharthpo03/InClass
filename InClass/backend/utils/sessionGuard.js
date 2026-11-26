// inclass-backend/utils/sessionGuard.js
// Sign-in tokens that can be cancelled.
//
// Every login token carries `tv` = the user's token_version at sign-in.
// Changing or resetting the password, "sign out of all devices", or an admin
// deactivating the account bumps users.token_version, so every token issued
// before that stops working at once (on every device).
//
// Tokens issued before this feature have no `tv`; they count as version 0,
// which is what every account starts with, so nobody is signed out by the
// upgrade.

const jwt = require("jsonwebtoken");
const pool = require("../db");

const CACHE_MS = 30 * 1000;
const cache = new Map(); // userId -> { version, active, at }

async function loadState(userId) {
    const hit = cache.get(userId);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit;

    const { rows } = await pool.query(
        "SELECT token_version, is_active FROM users WHERE id = $1",
        [userId],
    );
    const state = rows[0]
        ? { version: Number(rows[0].token_version) || 0, active: rows[0].is_active !== false, at: Date.now() }
        : { version: null, active: false, at: Date.now() };
    cache.set(userId, state);
    if (cache.size > 20000) cache.clear(); // simple memory bound
    return state;
}

/**
 * Is this decoded login token still valid?
 * @returns {Promise<{ ok: true } | { ok: false, code: string, message: string }>}
 */
async function checkTokenCurrent(payload) {
    const userId = Number(payload?.id);
    if (!userId) return { ok: false, code: "INVALID_TOKEN", message: "Invalid or expired token." };

    const state = await loadState(userId);
    if (state.version === null) {
        return { ok: false, code: "ACCOUNT_NOT_FOUND", message: "This account no longer exists." };
    }
    if (!state.active) {
        return {
            ok: false,
            code: "ACCOUNT_DISABLED",
            message: "This account has been disabled. Contact your institute.",
        };
    }
    if ((Number(payload.tv) || 0) !== state.version) {
        return {
            ok: false,
            code: "SESSION_REVOKED",
            message: "You were signed out. Please sign in again.",
        };
    }
    return { ok: true };
}

/** Cancel every existing sign-in of this user. Returns the new version. */
async function revokeAllSessions(userId, client = pool) {
    const { rows } = await client.query(
        "UPDATE users SET token_version = token_version + 1 WHERE id = $1 RETURNING token_version",
        [userId],
    );
    cache.delete(Number(userId));
    return Number(rows[0]?.token_version) || 0;
}

/** Login token for a user row ({ id, role, token_version }). */
function issueLoginToken(user, expiresIn = "24h") {
    return jwt.sign(
        { id: user.id, role: user.role, tv: Number(user.token_version) || 0 },
        process.env.JWT_SECRET,
        { expiresIn },
    );
}

function forgetUser(userId) {
    cache.delete(Number(userId));
}

module.exports = { checkTokenCurrent, revokeAllSessions, issueLoginToken, forgetUser };