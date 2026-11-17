// inclass-backend/routes/student.js

const express = require("express");
const router = express.Router();
const { pool } = require("../config/database");
const auth = require("../middleware/auth");

function buildDateFilter(range) {
  switch ((range || "all").toLowerCase()) {
    case "week":
      return "AND a.marked_at >= NOW() - INTERVAL '7 days'";
    case "month":
      return "AND a.marked_at >= NOW() - INTERVAL '30 days'";
    default:
      return "";
  }
}

router.get("/active-sessions", auth(["student"]), async (req, res) => {
  const studentId = req.user.id;

  try {
    // NOTE: the session code is deliberately NOT returned. Students must read
    // it from the classroom screen; sending it here would let anyone mark
    // attendance from home.
    const result = await pool.query(
      `SELECT
         s.id,
         s.started_at,
         s.code_expires_at,
         s.duration_seconds,
         (s.latitude IS NOT NULL) AS has_geofence,
         c.id AS course_id,
         c.title AS course_name,
         c.code AS course_code,
         u.name AS faculty_name,
         a.status AS my_status,
         a.flag_reason AS my_flag_reason
       FROM sessions s
       JOIN courses c ON c.id = s.course_id
       JOIN users u ON u.id = c.faculty_id
       JOIN registrations r
         ON r.course_id = c.id AND r.student_id = $1 AND r.status = 'approved'
       LEFT JOIN attendance a ON a.session_id = s.id AND a.student_id = $1
       WHERE s.is_active = TRUE
         AND (s.code_expires_at IS NULL OR s.code_expires_at > NOW())
       ORDER BY s.created_at DESC`,
      [studentId],
    );

    res.json({
      serverTime: new Date().toISOString(),
      sessions: result.rows.map((row) => ({
        id: row.id,
        name: row.course_name,
        faculty: row.faculty_name,
        room: row.course_code,
        courseCode: row.course_code,
        classId: row.course_id,
        courseId: row.course_id,
        startedAt: row.started_at,
        expiresAt: row.code_expires_at,
        durationSeconds: row.duration_seconds,
        geofence: row.has_geofence,
        myStatus: row.my_status || null, // null = not marked yet
        forfeited: row.my_flag_reason === "left_attendance_screen",
        time: row.code_expires_at
          ? new Date(row.code_expires_at).toLocaleTimeString("en-IN", {
            hour: "2-digit",
            minute: "2-digit",
            timeZone: "Asia/Kolkata",
          })
          : "",
      })),
    });
  } catch (error) {
    console.error("Failed to fetch active sessions:", error);
    res.status(500).json({
      success: false,
      error: { message: "Failed to fetch active sessions." },
    });
  }
});

router.get("/attendance-history", auth(["student"]), async (req, res) => {
  const studentId = req.user.id;
  const dateFilter = buildDateFilter(req.query.range);

  try {
    const result = await pool.query(
      `SELECT
         a.id,
         a.marked_at AS date,
         a.status,
         c.title AS subject,
         c.code AS course_code,
         u.name AS faculty
       FROM attendance a
       INNER JOIN sessions s ON s.id = a.session_id
       INNER JOIN courses c ON c.id = s.course_id
       INNER JOIN users u ON u.id = c.faculty_id
       WHERE a.student_id = $1
       ${dateFilter}
       ORDER BY a.marked_at DESC
       LIMIT 100`,
      [studentId],
    );

    res.json({
      history: result.rows.map((row) => ({
        id: row.id,
        date: row.date,
        status: row.status,
        subject: row.subject,
        faculty: row.faculty,
        courseCode: row.course_code,
      })),
    });
  } catch (error) {
    console.error("Failed to fetch attendance history:", error);
    res.status(500).json({
      success: false,
      error: { message: "Failed to fetch attendance history." },
    });
  }
});

router.get("/attendance-stats", auth(["student"]), async (req, res) => {
  const studentId = req.user.id;

  try {
    const result = await pool.query(
      `SELECT
         COUNT(*)::int AS total_classes,
         COUNT(*) FILTER (WHERE LOWER(status) = 'present')::int AS present,
         COUNT(*) FILTER (WHERE LOWER(status) = 'absent')::int AS absent
       FROM attendance
       WHERE student_id = $1`,
      [studentId],
    );

    const stats = result.rows[0] || {
      total_classes: 0,
      present: 0,
      absent: 0,
    };
    const totalClasses = Number(stats.total_classes || 0);
    const present = Number(stats.present || 0);
    const absent = Number(stats.absent || 0);
    const percentage =
      totalClasses > 0 ? Math.round((present / totalClasses) * 100) : 0;

    res.json({
      percentage,
      totalClasses,
      present,
      absent,
    });
  } catch (error) {
    console.error("Failed to fetch attendance stats:", error);
    res.status(500).json({
      success: false,
      error: { message: "Failed to fetch attendance stats." },
    });
  }
});

module.exports = router;