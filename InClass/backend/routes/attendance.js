// inclass-backend/routes/attendance.js
// Student side of an attendance session.
//
//   POST /api/attendance/mark     code + face (+ location) -> present
//   POST /api/attendance/forfeit  student left the attendance screen -> absent

const express = require("express");
const router = express.Router();
const { pool } = require("../config/database");
const auth = require("../middleware/auth");
const logger = require("../utils/logger");
const { verifyFace: verifyFaceWithAi } = require("../services/aiFaceClient");
const { checkGeofence, geofenceMode } = require("../utils/geo");
const { emitSessionEvent } = require("../services/sessionService");

const FORFEIT_REASON = "left_attendance_screen";

const FLAG_MESSAGES = {
  location_unavailable:
    "Your location could not be read, so your faculty may review this attendance.",
  outside_geofence:
    "You appear to be outside the classroom area, so your faculty will review this attendance.",
  low_gps_accuracy:
    "Your location was not precise enough, so your faculty may review this attendance.",
};

const BLOCK_MESSAGES = {
  location_unavailable:
    "Turn on location access for this site, then try again. It is required for this class.",
  outside_geofence:
    "You are outside the classroom area for this session, so attendance cannot be marked.",
};

function normaliseCode(value) {
  return String(value || "").trim().toUpperCase();
}

/** True when the row is the automatic "didn't mark in time" absent row. */
function isAutoAbsent(row) {
  return row && row.status === "absent" && row.marked_by === "system" && !row.flag_reason;
}

// @route   POST /api/attendance/mark
// @desc    Mark attendance with the classroom code and a live face capture
// @access  Private (student)
router.post("/mark", auth(["student"]), async (req, res) => {
  const studentId = req.user.id;
  const code = normaliseCode(req.body.code);
  const { faceImage } = req.body;

  try {
    if (!code) {
      return res.status(400).json({ message: "Attendance code is required." });
    }

    // 1. The session must be open at the moment this request ARRIVED.
    //    Expiry is judged by the database clock, never the phone's clock.
    const sessionResult = await pool.query(
      `SELECT s.id, s.course_id, s.code_expires_at, s.latitude, s.longitude, s.radius_m,
              (s.code_expires_at IS NULL OR s.code_expires_at > NOW()) AS open_now
         FROM sessions s
         JOIN registrations r
           ON r.course_id = s.course_id AND r.student_id = $2 AND r.status = 'approved'
        WHERE s.session_code = $1 AND s.is_active = TRUE
        ORDER BY s.created_at DESC
        LIMIT 1`,
      [code, studentId],
    );

    if (sessionResult.rowCount === 0) {
      // Was it one of this student's sessions that already closed?
      const recent = await pool.query(
        `SELECT s.id, s.code_expires_at
           FROM sessions s
           JOIN registrations r
             ON r.course_id = s.course_id AND r.student_id = $2 AND r.status = 'approved'
          WHERE s.session_code = $1
            AND s.created_at > NOW() - INTERVAL '1 hour'
          ORDER BY s.created_at DESC
          LIMIT 1`,
        [code, studentId],
      );
      if (recent.rowCount > 0) {
        return res.status(400).json({
          message: "This session has ended.",
          expired: true,
          session_id: recent.rows[0].id,
          expires_at: recent.rows[0].code_expires_at,
        });
      }
      return res.status(400).json({ message: "Invalid code, or this class is not one of yours." });
    }

    const session = sessionResult.rows[0];

    if (!session.open_now) {
      return res.status(400).json({
        message: "Time is up for this session.",
        expired: true,
        session_id: session.id,
        expires_at: session.code_expires_at,
      });
    }

    // 2. Already have a row for this session?
    const existing = await pool.query(
      "SELECT status, marked_by, flag_reason FROM attendance WHERE session_id = $1 AND student_id = $2",
      [session.id, studentId],
    );
    if (existing.rowCount > 0 && !isAutoAbsent(existing.rows[0])) {
      if (existing.rows[0].flag_reason === FORFEIT_REASON) {
        return res.status(403).json({
          message:
            "You left the attendance screen during this session, so it is recorded as absent.",
          forfeited: true,
        });
      }
      return res.status(400).json({ message: "You have already marked attendance for this session." });
    }

    // 3. Geofence (cheap, so check before the slow face step)
    const geo = checkGeofence(session, {
      latitude: req.body.latitude,
      longitude: req.body.longitude,
      accuracy: req.body.accuracy,
    });
    if (geofenceMode() === "block" && BLOCK_MESSAGES[geo.reason]) {
      return res.status(403).json({
        message: BLOCK_MESSAGES[geo.reason],
        geofence: geo.reason,
        distance_m: geo.distance_m,
      });
    }

    // 4. Face
    const faceCheck = await pool.query(
      "SELECT 1 FROM users WHERE id = $1 AND (face_enrolled = TRUE OR embedding IS NOT NULL)",
      [studentId],
    );
    if (faceCheck.rowCount === 0) {
      return res.status(403).json({
        message: "Face enrollment required to mark attendance. Please enroll your face first.",
        faceEnrolled: false,
      });
    }
    if (!faceImage) {
      return res.status(400).json({ message: "Face verification is required." });
    }

    let faceScore = null;
    try {
      const verification = await verifyFaceWithAi({ userId: studentId, image: faceImage });
      faceScore = Number(verification.confidence || 0);
      if (!verification.verified) {
        return res.status(403).json({
          message:
            verification.instruction ||
            "Face did not match your account. Face the camera in good light and try again.",
          score: faceScore,
        });
      }
    } catch (faceError) {
      logger.error("Face verification error", { error: faceError.message });
      return res.status(503).json({ message: "Face check is unavailable. Try again in a moment." });
    }

    // 5. Record it. Replaces only the automatic absent row (a request that
    //    arrived in time but finished after the sweep closed the session).
    const flagged = Boolean(geo.reason);
    const insert = await pool.query(
      `INSERT INTO attendance
         (student_id, session_id, course_id, status, marked_by, face_verified, face_score,
          latitude, longitude, accuracy_m, distance_m, flagged, flag_reason)
       VALUES ($1, $2, $3, 'present', 'student', TRUE, $4, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (session_id, student_id) DO UPDATE
         SET status = 'present', marked_by = 'student', marked_at = CURRENT_TIMESTAMP,
             face_verified = TRUE, face_score = EXCLUDED.face_score,
             latitude = EXCLUDED.latitude, longitude = EXCLUDED.longitude,
             accuracy_m = EXCLUDED.accuracy_m, distance_m = EXCLUDED.distance_m,
             flagged = EXCLUDED.flagged, flag_reason = EXCLUDED.flag_reason, notes = NULL
         WHERE attendance.status = 'absent'
           AND attendance.marked_by = 'system'
           AND attendance.flag_reason IS NULL
       RETURNING id, marked_at`,
      [
        studentId,
        session.id,
        session.course_id,
        faceScore,
        geo.latitude,
        geo.longitude,
        geo.accuracy_m,
        geo.distance_m,
        flagged,
        geo.reason,
      ],
    );
    if (insert.rowCount === 0) {
      return res.status(400).json({ message: "You have already marked attendance for this session." });
    }
    const record = insert.rows[0];

    // 6. Tell the faculty's live screen
    const student = (
      await pool.query("SELECT id, name, roll_no FROM users WHERE id = $1", [studentId])
    ).rows[0];
    emitSessionEvent(session.id, session.course_id, "attendance:marked", {
      attendanceId: record.id,
      sessionId: session.id,
      courseId: session.course_id,
      classId: session.course_id,
      studentId: student.id,
      studentName: student.name,
      studentRollNo: student.roll_no,
      timestamp: record.marked_at,
      status: "present",
      face_verified: true,
      face_match_score: faceScore,
      flagged,
      flag_reason: geo.reason,
      distance_m: geo.distance_m,
    });

    res.json({
      success: true,
      message: flagged ? "Attendance marked. " + FLAG_MESSAGES[geo.reason] : "Attendance marked.",
      attendanceId: record.id,
      timestamp: record.marked_at,
      faceVerified: true,
      faceMatchScore: faceScore,
      flagged,
      flagReason: geo.reason,
    });
  } catch (err) {
    logger.error("Attendance marking error", { error: err.message });
    res.status(500).json({ message: "Server error while marking attendance." });
  }
});

// @route   POST /api/attendance/forfeit
// @desc    The student left the attendance screen (exited fullscreen, switched
//          tab or app) before finishing. Records absent for this session.
// @access  Private (student)
router.post("/forfeit", auth(["student"]), async (req, res) => {
  const studentId = req.user.id;
  const sessionId = Number(req.body.session_id || req.body.sessionId) || null;
  const code = normaliseCode(req.body.code);
  const detail = String(req.body.reason || "left_screen").slice(0, 60);

  if (!sessionId && !code) {
    return res.status(400).json({ message: "session_id or code is required." });
  }

  try {
    const sessionResult = await pool.query(
      `SELECT s.id, s.course_id
         FROM sessions s
         JOIN registrations r
           ON r.course_id = s.course_id AND r.student_id = $3 AND r.status = 'approved'
        WHERE s.is_active = TRUE
          AND ( ($1::int IS NOT NULL AND s.id = $1) OR ($1::int IS NULL AND s.session_code = $2) )
        ORDER BY s.created_at DESC
        LIMIT 1`,
      [sessionId, code || null, studentId],
    );
    if (sessionResult.rowCount === 0) {
      // Nothing open to forfeit; not an error for the client.
      return res.json({ success: true, recorded: false });
    }
    const session = sessionResult.rows[0];

    // If they already marked present, leaving afterwards changes nothing.
    const insert = await pool.query(
      `INSERT INTO attendance
         (student_id, session_id, course_id, status, marked_by, flagged, flag_reason, notes)
       VALUES ($1, $2, $3, 'absent', 'system', TRUE, $4, $5)
       ON CONFLICT (session_id, student_id) DO NOTHING
       RETURNING id, marked_at`,
      [studentId, session.id, session.course_id, FORFEIT_REASON, `Left during attendance: ${detail}`],
    );

    if (insert.rowCount > 0) {
      const student = (
        await pool.query("SELECT id, name, roll_no FROM users WHERE id = $1", [studentId])
      ).rows[0];
      emitSessionEvent(session.id, session.course_id, "attendance:marked", {
        attendanceId: insert.rows[0].id,
        sessionId: session.id,
        courseId: session.course_id,
        classId: session.course_id,
        studentId: student.id,
        studentName: student.name,
        studentRollNo: student.roll_no,
        timestamp: insert.rows[0].marked_at,
        status: "absent",
        flagged: true,
        flag_reason: FORFEIT_REASON,
      });
    }

    res.json({ success: true, recorded: insert.rowCount > 0 });
  } catch (err) {
    logger.error("Attendance forfeit error", { error: err.message });
    res.status(500).json({ message: "Server error." });
  }
});

module.exports = router;