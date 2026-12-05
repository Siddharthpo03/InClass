// inclass-backend/routes/reports.js
// Attendance requests ("I was in class but couldn't mark").
//
//   Student  POST /reports/expired-code          { session_id, reason }
//            GET  /reports/my-requests
//   Faculty  GET  /reports/expired-codes?status=pending|all
//            POST /reports/expired-code/:id/approve  { response? }  -> marked present
//            POST /reports/expired-code/:id/reject   { response? }
//
// Rules: the session has finished, the student is in the course and was
// marked absent, and the session is at most REQUEST_WINDOW_DAYS old.
// One request per student per session. Faculty can also answer a request
// by simply changing the student's status on the session screen.
//
// (The table is still called expired_code_reports for compatibility.)

const express = require("express");
const pool = require("../db");
const { signMediaUrl } = require("../utils/mediaUrl");
const auth = require("../middleware/auth");
const { emitSessionEvent } = require("../services/sessionService");
const {
  asyncHandler,
  ValidationError,
  AuthorizationError,
  NotFoundError,
} = require("../utils/errorHandler");

const router = express.Router();

const REQUEST_WINDOW_DAYS = Math.max(1, Number(process.env.ATTENDANCE_REQUEST_DAYS) || 7);
const MIN_REASON = 5;
const MAX_REASON = 500;

const cleanText = (value, max) => String(value || "").trim().replace(/\s+/g, " ").slice(0, max);

async function audit(req, action, targetId, metadata) {
  await pool
    .query(
      `INSERT INTO audit_logs (actor_id, action, target_type, target_id, metadata, ip_address)
       VALUES ($1, $2, 'attendance_request', $3, $4, $5)`,
      [req.user.id, action, targetId, JSON.stringify(metadata || {}), req.ip],
    )
    .catch((e) => console.error("audit log failed:", e.message));
}

const REQUEST_SELECT = `
  SELECT e.id, e.student_id, e.session_id, e.reason, e.status, e.faculty_response,
         e.created_at, e.resolved_at,
         u.name AS student_name, u.roll_no AS student_roll_no, u.passport_photo_url,
         s.started_at, s.course_id,
         c.code AS course_code, c.title AS course_title, c.faculty_id,
         a.status AS attendance_status
    FROM expired_code_reports e
    JOIN users u    ON u.id = e.student_id
    JOIN sessions s ON s.id = e.session_id
    JOIN courses c  ON c.id = s.course_id
    LEFT JOIN attendance a ON a.session_id = e.session_id AND a.student_id = e.student_id`;

function serialise(row) {
  return {
    id: row.id,
    student_id: row.student_id,
    student_name: row.student_name,
    student_roll_no: row.student_roll_no,
    student_photo_url: signMediaUrl(row.passport_photo_url),
    session_id: row.session_id,
    session_started_at: row.started_at,
    course_id: row.course_id,
    course_code: row.course_code,
    course_title: row.course_title,
    reason: row.reason,
    status: row.status,
    faculty_response: row.faculty_response,
    attendance_status: row.attendance_status,
    created_at: row.created_at,
    resolved_at: row.resolved_at,
  };
}

// ---------------------------------------------------------------------------
// Student: ask to be marked present
// ---------------------------------------------------------------------------
router.post(
  "/expired-code",
  auth(["student"]),
  asyncHandler(async (req, res) => {
    const sessionId = Number(req.body.session_id || req.body.sessionId);
    const reason = cleanText(req.body.reason, MAX_REASON);
    if (!sessionId) throw new ValidationError("Choose the class you're asking about.");
    if (reason.length < MIN_REASON) {
      throw new ValidationError("Tell your faculty briefly what happened (at least a few words).");
    }

    const found = await pool.query(
      `SELECT s.id, s.course_id, s.is_active, s.started_at,
              (s.started_at > NOW() - make_interval(days => $3::int)) AS recent,
              c.faculty_id,
              EXISTS (SELECT 1 FROM registrations r
                       WHERE r.course_id = s.course_id AND r.student_id = $2 AND r.status = 'approved') AS enrolled,
              a.status AS attendance_status
         FROM sessions s
         JOIN courses c ON c.id = s.course_id
         LEFT JOIN attendance a ON a.session_id = s.id AND a.student_id = $2
        WHERE s.id = $1`,
      [sessionId, req.user.id, REQUEST_WINDOW_DAYS],
    );
    const session = found.rows[0];
    if (!session || !session.enrolled) throw new NotFoundError("Class session");
    if (session.is_active) {
      throw new ValidationError("This class is still taking attendance. Mark it now with the code on the screen.");
    }
    if (session.attendance_status && session.attendance_status !== "absent") {
      throw new ValidationError("You're already marked for this class.");
    }
    if (!session.recent) {
      throw new ValidationError(`Requests can only be made within ${REQUEST_WINDOW_DAYS} days of the class.`);
    }

    let inserted;
    try {
      inserted = await pool.query(
        `INSERT INTO expired_code_reports (student_id, session_id, reason, status)
         VALUES ($1, $2, $3, 'pending')
         RETURNING id, created_at`,
        [req.user.id, sessionId, reason],
      );
    } catch (err) {
      if (err.code === "23505") throw new ValidationError("You've already sent a request for this class.");
      throw err;
    }

    await audit(req, "attendance_request.create", inserted.rows[0].id, { sessionId });

    emitSessionEvent(sessionId, session.course_id, "attendance:request", {
      sessionId,
      studentId: req.user.id,
      requestId: inserted.rows[0].id,
    });

    res.status(201).json({
      success: true,
      message: "Request sent. Your faculty will review it.",
      request: { id: inserted.rows[0].id, status: "pending", created_at: inserted.rows[0].created_at },
    });
  }),
);

// ---------------------------------------------------------------------------
// Student: my requests
// ---------------------------------------------------------------------------
router.get(
  "/my-requests",
  auth(["student"]),
  asyncHandler(async (req, res) => {
    const result = await pool.query(
      `${REQUEST_SELECT} WHERE e.student_id = $1 ORDER BY e.created_at DESC LIMIT 100`,
      [req.user.id],
    );
    res.json({ success: true, requests: result.rows.map(serialise), windowDays: REQUEST_WINDOW_DAYS });
  }),
);

// ---------------------------------------------------------------------------
// Faculty (own courses) / admin (all): list requests
// ---------------------------------------------------------------------------
router.get(
  "/expired-codes",
  auth(["faculty", "admin"]),
  asyncHandler(async (req, res) => {
    const status = String(req.query.status || "pending").toLowerCase();
    const params = [];
    const where = [];
    if (req.user.role === "faculty") {
      params.push(req.user.id);
      where.push(`c.faculty_id = $${params.length}`);
    }
    if (["pending", "approved", "rejected"].includes(status)) {
      params.push(status);
      where.push(`e.status = $${params.length}`);
    }
    if (req.query.session) {
      params.push(Number(req.query.session));
      where.push(`e.session_id = $${params.length}`);
    }
    const result = await pool.query(
      `${REQUEST_SELECT}
        ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
        ORDER BY (e.status = 'pending') DESC, e.created_at DESC
        LIMIT 300`,
      params,
    );
    res.json({ success: true, reports: result.rows.map(serialise) });
  }),
);

async function loadOwnPending(req) {
  const result = await pool.query(`${REQUEST_SELECT} WHERE e.id = $1`, [Number(req.params.reportId)]);
  const row = result.rows[0];
  if (!row) throw new NotFoundError("Request");
  if (Number(row.faculty_id) !== Number(req.user.id)) {
    throw new AuthorizationError("This request isn't for one of your courses.");
  }
  if (row.status !== "pending") throw new ValidationError("This request has already been answered.");
  return row;
}

// ---------------------------------------------------------------------------
// Faculty: approve -> the student is marked present
// ---------------------------------------------------------------------------
router.post(
  "/expired-code/:reportId/approve",
  auth(["faculty"]),
  asyncHandler(async (req, res) => {
    const row = await loadOwnPending(req);
    const response = cleanText(req.body.response, 300) || "Approved";

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `UPDATE expired_code_reports
            SET status = 'approved', faculty_id = $2, faculty_response = $3, resolved_at = CURRENT_TIMESTAMP
          WHERE id = $1`,
        [row.id, req.user.id, response],
      );
      await client.query(
        `INSERT INTO attendance (student_id, session_id, course_id, status, marked_by, notes)
         VALUES ($1, $2, $3, 'present', 'faculty', $4)
         ON CONFLICT (session_id, student_id) DO UPDATE
           SET status = 'present', marked_by = 'faculty', notes = EXCLUDED.notes,
               flagged = FALSE, marked_at = CURRENT_TIMESTAMP`,
        [row.student_id, row.session_id, row.course_id, `Request approved: ${row.reason}`.slice(0, 300)],
      );
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK").catch(() => { });
      throw err;
    } finally {
      client.release();
    }

    await audit(req, "attendance_request.approve", row.id, {
      sessionId: row.session_id,
      studentId: row.student_id,
    });
    emitSessionEvent(row.session_id, row.course_id, "attendance:updated", {
      sessionId: row.session_id,
      studentId: row.student_id,
      status: "present",
      flagged: false,
      marked_by: "faculty",
    });

    res.json({ success: true, message: `${row.student_name} is marked present.` });
  }),
);

// ---------------------------------------------------------------------------
// Faculty: decline
// ---------------------------------------------------------------------------
router.post(
  "/expired-code/:reportId/reject",
  auth(["faculty"]),
  asyncHandler(async (req, res) => {
    const row = await loadOwnPending(req);
    const response = cleanText(req.body.response, 300) || "Declined";
    await pool.query(
      `UPDATE expired_code_reports
          SET status = 'rejected', faculty_id = $2, faculty_response = $3, resolved_at = CURRENT_TIMESTAMP
        WHERE id = $1`,
      [row.id, req.user.id, response],
    );
    await audit(req, "attendance_request.reject", row.id, {
      sessionId: row.session_id,
      studentId: row.student_id,
    });
    res.json({ success: true, message: "Request declined." });
  }),
);

module.exports = router;