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
        forfeited:
          row.my_flag_reason === "left_attendance_screen" ||
          (row.my_flag_reason === "left_after_marking" && row.my_status === "absent"),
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
         a.session_id,
         s.course_id,
         COALESCE(s.started_at, a.marked_at) AS date,
         a.status,
         c.title AS subject,
         c.code AS course_code,
         u.name AS faculty,
         e.status AS request_status,
         e.faculty_response AS request_response,
         (a.status = 'absent' AND e.id IS NULL AND s.is_active = FALSE
           AND s.started_at > NOW() - make_interval(days => $2::int)
           AND EXISTS (SELECT 1 FROM registrations r
                        WHERE r.course_id = s.course_id AND r.student_id = a.student_id
                          AND r.status = 'approved')) AS can_request
       FROM attendance a
       INNER JOIN sessions s ON s.id = a.session_id
       INNER JOIN courses c ON c.id = s.course_id
       INNER JOIN users u ON u.id = c.faculty_id
       LEFT JOIN expired_code_reports e ON e.session_id = a.session_id AND e.student_id = a.student_id
       WHERE a.student_id = $1
       ${dateFilter}
       ORDER BY COALESCE(s.started_at, a.marked_at) DESC
       LIMIT 500`,
      [studentId, Math.max(1, Number(process.env.ATTENDANCE_REQUEST_DAYS) || 7)],
    );

    res.json({
      history: result.rows.map((row) => ({
        id: row.id,
        sessionId: row.session_id,
        courseId: row.course_id,
        // Attendance request ("I was in class but couldn't mark")
        canRequest: Boolean(row.can_request),
        requestStatus: row.request_status || null,
        requestResponse: row.request_response || null,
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
         -- late and excused (e.g. on duty) count as attended, same as the faculty register
         COUNT(*) FILTER (WHERE LOWER(status) IN ('present', 'late', 'excused'))::int AS present,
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

// @route   GET /api/student/course-catalog
// @desc    Every faculty member of the student's college with their courses,
//          the student's own department first, plus the student's request
//          status for each course. One request instead of one per faculty.
// @access  Private (student)
router.get("/course-catalog", auth(["student"]), async (req, res) => {
  const studentId = req.user.id;

  try {
    const me = (
      await pool.query(
        `SELECT u.college_id, u.department_id,
                COALESCE(c.name, u.college) AS college_name,
                COALESCE(d.name, u.department) AS department_name
           FROM users u
           LEFT JOIN colleges c ON c.id = u.college_id
           LEFT JOIN departments d ON d.id = u.department_id
          WHERE u.id = $1`,
        [studentId],
      )
    ).rows[0];

    if (!me?.college_id) {
      return res.json({
        college: me?.college_name || null,
        department: me?.department_name || null,
        departmentId: me?.department_id || null,
        faculty: [],
        reason: "NO_COLLEGE",
      });
    }

    // Approved faculty who finished sign-up, in the same college
    const facultyRows = (
      await pool.query(
        `SELECT u.id, u.name, u.email, u.designation, u.department_id,
                COALESCE(d.name, u.department) AS department_name
           FROM users u
           LEFT JOIN departments d ON d.id = u.department_id
          WHERE u.role = 'faculty'
            AND u.college_id = $1
            AND u.approval_status = 'approved'
            AND u.registration_completed_at IS NOT NULL
            AND u.is_active = TRUE
          ORDER BY (u.department_id IS NOT DISTINCT FROM $2::int) DESC, u.name`,
        [me.college_id, me.department_id],
      )
    ).rows;

    const facultyIds = facultyRows.map((f) => f.id);
    const courseRows = facultyIds.length
      ? (
        await pool.query(
          `SELECT c.id, c.code, c.title, c.credits, c.semester, c.section, c.faculty_id,
                    r.status AS my_status, r.rejection_reason AS my_rejection_reason,
                    (SELECT COUNT(*)::int FROM registrations x
                      WHERE x.course_id = c.id AND x.status = 'approved') AS student_count
               FROM courses c
               LEFT JOIN registrations r ON r.course_id = c.id AND r.student_id = $2
              WHERE c.faculty_id = ANY($1::int[])
                AND (c.is_active = TRUE OR c.is_active IS NULL)
              ORDER BY c.code NULLS LAST, c.title`,
          [facultyIds, studentId],
        )
      ).rows
      : [];

    const coursesByFaculty = new Map();
    courseRows.forEach((row) => {
      const list = coursesByFaculty.get(row.faculty_id) || [];
      list.push({
        id: row.id,
        courseCode: row.code,
        courseName: row.title,
        credits: row.credits,
        semester: row.semester,
        section: row.section,
        studentCount: row.student_count,
        myStatus: row.my_status || null, // null | pending | approved | rejected
        rejectionReason: row.my_rejection_reason || null,
      });
      coursesByFaculty.set(row.faculty_id, list);
    });

    res.json({
      college: me.college_name,
      department: me.department_name,
      departmentId: me.department_id,
      faculty: facultyRows.map((f) => ({
        id: f.id,
        name: f.name,
        email: f.email,
        designation: f.designation,
        departmentId: f.department_id,
        departmentName: f.department_name,
        sameDepartment: f.department_id !== null && f.department_id === me.department_id,
        courses: coursesByFaculty.get(f.id) || [],
      })),
    });
  } catch (error) {
    console.error("Failed to load course catalog:", error.message);
    res.status(500).json({ success: false, error: { message: "Failed to load courses." } });
  }
});

// @route   GET /api/student/my-courses
// @desc    Courses the student asked to join, with attendance per course
// @access  Private (student)
router.get("/my-courses", auth(["student"]), async (req, res) => {
  const studentId = req.user.id;

  try {
    const result = await pool.query(
      `SELECT r.id AS registration_id, r.status, r.registered_at, r.rejection_reason,
              c.id AS course_id, c.code, c.title, c.section, c.semester, c.planned_classes,
              c.is_active AS course_active,
              u.name AS faculty_name,
              (SELECT MAX(s.started_at) FROM sessions s WHERE s.course_id = c.id) AS last_class_at,
              (SELECT COUNT(*)::int FROM attendance a
                WHERE a.course_id = c.id AND a.student_id = $1) AS sessions_held,
              (SELECT COUNT(*)::int FROM attendance a
                WHERE a.course_id = c.id AND a.student_id = $1
                  AND a.status IN ('present', 'late', 'excused')) AS present
         FROM registrations r
         JOIN courses c ON c.id = r.course_id
         LEFT JOIN users u ON u.id = c.faculty_id
        WHERE r.student_id = $1
        ORDER BY (r.status = 'approved') DESC, (r.status = 'pending') DESC, c.code`,
      [studentId],
    );

    res.json({
      threshold: Number(process.env.ATTENDANCE_THRESHOLD || 75),
      courses: result.rows.map((row) => ({
        registrationId: row.registration_id,
        status: row.status,
        requestedAt: row.registered_at,
        rejectionReason: row.rejection_reason,
        courseId: row.course_id,
        courseCode: row.code,
        courseName: row.title,
        facultyName: row.faculty_name,
        section: row.section,
        semester: row.semester,
        plannedClasses: row.planned_classes,
        archived: row.course_active === false,
        lastClassAt: row.last_class_at,
        sessionsHeld: row.sessions_held,
        present: row.present,
        percentage:
          row.sessions_held > 0 ? Math.round((row.present / row.sessions_held) * 100) : null,
      })),
    });
  } catch (error) {
    console.error("Failed to load my courses:", error.message);
    res.status(500).json({ success: false, error: { message: "Failed to load your courses." } });
  }
});

module.exports = router;