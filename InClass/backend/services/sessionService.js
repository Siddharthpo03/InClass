// inclass-backend/services/sessionService.js
// The attendance-session engine.
//
//  * The server clock is the only clock that matters. A session is open
//    until sessions.code_expires_at.
//  * A student whose request ARRIVED before the deadline may still finish
//    face verification during a short grace period.
//  * When a session closes (timer or faculty "End now"), every approved
//    student without a row gets an 'absent' row. Absent is the default.

const pool = require("../db");
const logger = require("../utils/logger");
const socketIO = require("../socket");

// Session timer limits (seconds)
const MIN_DURATION = 15;
const MAX_DURATION = 300;
const DEFAULT_DURATION = 60;

// How long after the deadline a request that arrived in time may still
// finish (face verification can take a while). Keep >= AI_FACE_TIMEOUT_MS.
const SUBMIT_GRACE_SECONDS = Math.max(
    5,
    Number(process.env.SUBMIT_GRACE_SECONDS) ||
    Math.ceil((Number(process.env.AI_FACE_TIMEOUT_MS) || 15000) / 1000) + 5,
);

const SWEEP_INTERVAL_MS = 5000;

function clampDuration(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return DEFAULT_DURATION;
    return Math.min(MAX_DURATION, Math.max(MIN_DURATION, Math.round(n)));
}

/** Sends one event to everyone watching a session (faculty + its course). */
function emitSessionEvent(sessionId, courseId, event, payload) {
    try {
        const io = socketIO.getIO();
        if (!io) return;
        // socket.io's .to() returns a new operator, so reassign when chaining.
        let target = io.to(`session_${sessionId}`).to(`session:${sessionId}`);
        // Check-in events carry student names: faculty screens (session rooms)
        // only. Session start/end also go to the course room for students.
        if (!event.startsWith("attendance:")) target = target.to(`class_${courseId}`);
        target.emit(event, payload);
    } catch (err) {
        logger.warn("Socket emit failed", { event, sessionId, error: err.message });
    }
}

/**
 * Closes one session inside an existing transaction client and fills in
 * absent rows. Returns null if it was already closed.
 */
async function closeSessionWithClient(client, sessionId, reason) {
    const closed = await client.query(
        `UPDATE sessions
        SET is_active = FALSE,
            ended_at = CURRENT_TIMESTAMP,
            code_expires_at = LEAST(COALESCE(code_expires_at, CURRENT_TIMESTAMP), CURRENT_TIMESTAMP)
      WHERE id = $1 AND is_active = TRUE
      RETURNING id, course_id`,
        [sessionId],
    );
    if (closed.rowCount === 0) return null;

    const { course_id: courseId } = closed.rows[0];

    const absent = await client.query(
        `INSERT INTO attendance (student_id, session_id, course_id, status, marked_by, notes)
     SELECT r.student_id, $1, $2, 'absent', 'system', 'Did not mark attendance before the timer ended'
       FROM registrations r
       JOIN users u ON u.id = r.student_id AND u.role = 'student'
      WHERE r.course_id = $2 AND r.status = 'approved'
     ON CONFLICT (session_id, student_id) DO NOTHING`,
        [sessionId, courseId],
    );

    const counts = await client.query(
        `SELECT
        COUNT(*) FILTER (WHERE status IN ('present', 'late'))::int AS present,
        COUNT(*) FILTER (WHERE status = 'absent')::int            AS absent,
        COUNT(*) FILTER (WHERE flagged)::int                       AS flagged
       FROM attendance WHERE session_id = $1`,
        [sessionId],
    );

    return {
        sessionId,
        courseId,
        reason,
        absentAdded: absent.rowCount,
        ...counts.rows[0],
    };
}

/** Closes a session now (faculty "End now"). */
async function closeSession(sessionId, reason = "ended_by_faculty") {
    const client = await pool.connect();
    let summary = null;
    try {
        await client.query("BEGIN");
        summary = await closeSessionWithClient(client, sessionId, reason);
        await client.query("COMMIT");
    } catch (err) {
        await client.query("ROLLBACK").catch(() => { });
        throw err;
    } finally {
        client.release();
    }

    if (summary) {
        const payload = { ...summary, id: summary.sessionId, classId: summary.courseId };
        emitSessionEvent(summary.sessionId, summary.courseId, "session:ended", payload);
        emitSessionEvent(summary.sessionId, summary.courseId, "sessionEnded", payload);
    }
    return summary;
}

/**
 * Closes every session whose timer (plus grace) has run out.
 * Safe with several server instances: rows are claimed with SKIP LOCKED.
 */
async function closeExpiredSessions() {
    const client = await pool.connect();
    const summaries = [];
    try {
        await client.query("BEGIN");
        const due = await client.query(
            `SELECT id FROM sessions
        WHERE is_active = TRUE
          AND code_expires_at IS NOT NULL
          AND code_expires_at <= CURRENT_TIMESTAMP - make_interval(secs => $1::int)
        ORDER BY code_expires_at
        LIMIT 50
        FOR UPDATE SKIP LOCKED`,
            [SUBMIT_GRACE_SECONDS],
        );
        for (const row of due.rows) {
            const summary = await closeSessionWithClient(client, row.id, "timer_ended");
            if (summary) summaries.push(summary);
        }
        await client.query("COMMIT");
    } catch (err) {
        await client.query("ROLLBACK").catch(() => { });
        throw err;
    } finally {
        client.release();
    }

    for (const s of summaries) {
        const payload = { ...s, id: s.sessionId, classId: s.courseId };
        emitSessionEvent(s.sessionId, s.courseId, "session:ended", payload);
        emitSessionEvent(s.sessionId, s.courseId, "sessionEnded", payload);
        logger.info("Session closed by timer", s);
    }
    return summaries;
}

let sweepTimer = null;
let sweeping = false;

/** Starts the background sweep. Call once after the server starts. */
function startSessionSweeper() {
    if (sweepTimer) return;
    sweepTimer = setInterval(async () => {
        if (sweeping) return;
        sweeping = true;
        try {
            await closeExpiredSessions();
        } catch (err) {
            logger.error("Session sweep failed", { error: err.message });
        } finally {
            sweeping = false;
        }
    }, SWEEP_INTERVAL_MS);
    sweepTimer.unref?.();
    logger.info("Session sweeper started", {
        everyMs: SWEEP_INTERVAL_MS,
        graceSeconds: SUBMIT_GRACE_SECONDS,
    });
}

function stopSessionSweeper() {
    if (sweepTimer) clearInterval(sweepTimer);
    sweepTimer = null;
}

module.exports = {
    MIN_DURATION,
    MAX_DURATION,
    DEFAULT_DURATION,
    SUBMIT_GRACE_SECONDS,
    clampDuration,
    emitSessionEvent,
    closeSession,
    closeExpiredSessions,
    startSessionSweeper,
    stopSessionSweeper,
};