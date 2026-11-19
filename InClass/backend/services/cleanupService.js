// inclass-backend/services/cleanupService.js
// Deletes signups that were never finished (email + face not verified).
//
// Like Instagram & co.: registering creates a *pending* account. If the user
// walks away before finishing, the pending account is removed after
// SIGNUP_PENDING_HOURS (default 24) so the email / roll number is free again.
// Signing in to an unfinished signup resets the clock (auth.js touches
// updated_at), so someone actively finishing it is never deleted.

const pool = require("../db");
const logger = require("../utils/logger");

const PENDING_HOURS = Math.max(1, Number(process.env.SIGNUP_PENDING_HOURS || 24));
const EVERY_MS = 60 * 60 * 1000; // hourly

async function deleteAbandonedSignups() {
    try {
        const { rowCount } = await pool.query(
            `DELETE FROM users
        WHERE registration_completed_at IS NULL
          AND role <> 'admin'
          AND GREATEST(created_at, updated_at) < NOW() - make_interval(hours => $1::int)`,
            [PENDING_HOURS],
        );
        if (rowCount > 0) {
            logger.info(`[Cleanup] removed ${rowCount} unfinished signup(s)`);
        }
        return rowCount;
    } catch (err) {
        // 42703 = column missing (migration 003 not run yet): stay quiet
        if (err.code !== "42703") {
            logger.warn("[Cleanup] could not remove unfinished signups", { error: err.message });
        }
        return 0;
    }
}

let timer = null;
function startSignupCleanup() {
    if (timer || process.env.NODE_ENV === "test") return;
    setTimeout(deleteAbandonedSignups, 60 * 1000); // first run 1 min after boot
    timer = setInterval(deleteAbandonedSignups, EVERY_MS);
    timer.unref?.();
}

module.exports = { startSignupCleanup, deleteAbandonedSignups };