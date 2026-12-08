const express = require("express");
const router = express.Router();
const pool = require("../db"); // PostgreSQL connection pool
const auth = require("../middleware/auth"); // JWT middleware
const crypto = require("crypto");
const { clampDuration, closeSession, emitSessionEvent } = require("../services/sessionService");
const { toNumber, isValidLatLng } = require("../utils/geo");
const { signMediaUrl } = require("../utils/mediaUrl");

// ------------------------
// Get logged-in faculty info (real college / department, no placeholders)
// ------------------------
router.get("/me", auth(["faculty"]), async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT u.id, u.name, u.email, u.role, u.employee_id, u.designation,
              COALESCE(c.name, NULLIF(u.college, '')) AS college,
              COALESCE(d.name, NULLIF(u.department, '')) AS department
         FROM users u
         LEFT JOIN colleges c ON c.id = u.college_id
         LEFT JOIN departments d ON d.id = u.department_id
        WHERE u.id = $1 AND u.role = 'faculty'`,
      [req.user.id],
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ message: "Faculty not found" });
    }
    const user = result.rows[0];
    res.json({
      userId: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      id: user.employee_id,
      employee_id: user.employee_id,
      designation: user.designation,
      department: user.department,
      college: user.college,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error fetching faculty info" });
  }
});

// ------------------------
// What's waiting for this faculty (menu badge): join + attendance requests
// ------------------------
router.get("/inbox-count", auth(["faculty"]), async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT
         (SELECT COUNT(*) FROM registrations r JOIN courses c ON c.id = r.course_id
           WHERE c.faculty_id = $1 AND c.is_active AND r.status = 'pending')::int AS joins,
         (SELECT COUNT(*) FROM expired_code_reports e
            JOIN sessions s ON s.id = e.session_id
            JOIN courses c ON c.id = s.course_id
           WHERE c.faculty_id = $1 AND e.status = 'pending')::int AS attendance`,
      [req.user.id],
    );
    const { joins, attendance } = result.rows[0];
    res.json({ joins, attendance, total: joins + attendance });
  } catch (err) {
    console.error("Inbox count error:", err);
    res.status(500).json({ message: "Server error" });
  }
});

// ------------------------
// Course helpers
// ------------------------
const COURSE_CODE = /^[A-Z0-9][A-Z0-9 -]{1,19}$/;

/** Validates a create/edit body. Accepts both old and new field names. */
function readCourseInput(body = {}, { partial = false } = {}) {
  const errors = [];
  const out = {};
  const has = (...keys) => keys.some((k) => body[k] !== undefined);
  const pick = (...keys) => keys.map((k) => body[k]).find((v) => v !== undefined);

  if (!partial || has("course_code", "courseCode", "code")) {
    const code = String(pick("course_code", "courseCode", "code") || "").trim().toUpperCase().replace(/\s+/g, " ");
    if (!COURSE_CODE.test(code)) errors.push("Course code should be 2-20 letters or numbers, like CS401.");
    out.code = code;
  }
  if (!partial || has("title", "courseName", "course_title")) {
    const title = String(pick("title", "courseName", "course_title") || "").trim().replace(/\s+/g, " ");
    if (title.length < 3 || title.length > 255) errors.push("Course title should be 3-255 characters.");
    out.title = title;
  }
  if (has("planned_classes", "plannedClasses", "total_classes")) {
    const raw = pick("planned_classes", "plannedClasses", "total_classes");
    if (raw === null || raw === "") out.planned_classes = null;
    else {
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 1 || n > 500) errors.push("Planned classes should be between 1 and 500.");
      out.planned_classes = n;
    }
  }
  if (has("section")) {
    const section = String(body.section || "").trim().toUpperCase().replace(/^SECTION\s*/, "");
    if (section && !/^[A-Z0-9]{1,3}$/.test(section)) errors.push("Section should be a letter or short code, like A or B2.");
    out.section = section || null;
  }
  if (has("semester")) {
    const raw = body.semester;
    if (raw === null || raw === "") out.semester = null;
    else {
      const n = Number(raw);
      if (!Number.isInteger(n) || n < 1 || n > 10) errors.push("Semester should be between 1 and 10.");
      out.semester = n;
    }
  }
  if (has("description")) {
    out.description = String(body.description || "").trim().slice(0, 2000) || null;
  }
  return { errors, values: out };
}

async function codeTaken(facultyId, code, exceptId = null) {
  const r = await pool.query(
    `SELECT 1 FROM courses
      WHERE faculty_id = $1 AND LOWER(code) = LOWER($2) AND is_active
        AND ($3::int IS NULL OR id <> $3)
      LIMIT 1`,
    [facultyId, code, exceptId],
  );
  return r.rowCount > 0;
}

// One query for "my courses" and "one course": counts, turnout, live session.
// Attendance % = present + late + excused out of closed sessions.
const COURSE_SELECT = `
  SELECT c.id, c.code AS course_code, c.title, c.description, c.section, c.semester,
         c.planned_classes, c.created_at,
         (SELECT COUNT(*) FROM sessions s WHERE s.course_id = c.id)::int AS sessions_held,
         (SELECT COUNT(*) FROM registrations r JOIN users u ON u.id = r.student_id
           WHERE r.course_id = c.id AND r.status = 'approved')::int AS student_count,
         (SELECT COUNT(*) FROM registrations r
           WHERE r.course_id = c.id AND r.status = 'pending')::int AS pending_count,
         (SELECT ROUND(100.0 * COUNT(*) FILTER (WHERE a.status IN ('present', 'late', 'excused'))
                       / NULLIF(COUNT(*), 0))
            FROM attendance a JOIN sessions s ON s.id = a.session_id
           WHERE s.course_id = c.id AND s.is_active = FALSE)::int AS avg_attendance,
         (SELECT MAX(s.started_at) FROM sessions s WHERE s.course_id = c.id) AS last_session_at,
         (SELECT s.id FROM sessions s
           WHERE s.course_id = c.id AND s.is_active = TRUE
             AND (s.code_expires_at IS NULL OR s.code_expires_at > NOW())
           ORDER BY s.started_at DESC LIMIT 1) AS live_session_id
    FROM courses c`;

function serialiseCourse(row) {
  return {
    id: row.id,
    course_code: row.course_code,
    code: row.course_code,
    title: row.title,
    description: row.description,
    section: row.section,
    semester: row.semester,
    planned_classes: row.planned_classes,
    sessions_held: row.sessions_held || 0,
    total_classes: row.sessions_held || 0, // older pages: classes held
    student_count: row.student_count || 0,
    pending_count: row.pending_count || 0,
    avg_attendance: row.avg_attendance,
    last_session_at: row.last_session_at,
    live_session_id: row.live_session_id,
    has_active_session: Boolean(row.live_session_id),
    created_at: row.created_at,
  };
}

async function loadCourse(courseId, facultyId) {
  const r = await pool.query(`${COURSE_SELECT} WHERE c.id = $1 AND c.faculty_id = $2 AND c.is_active`, [
    courseId,
    facultyId,
  ]);
  return r.rows[0] ? serialiseCourse(r.rows[0]) : null;
}

async function createCourse(req, res) {
  const { errors, values } = readCourseInput(req.body);
  if (errors.length) return res.status(400).json({ message: errors[0], errors });

  try {
    if (await codeTaken(req.user.id, values.code)) {
      return res.status(409).json({ message: `You already have a course with the code ${values.code}.` });
    }
    const faculty = await pool.query("SELECT college_id, department_id FROM users WHERE id = $1", [req.user.id]);
    const inserted = await pool.query(
      `INSERT INTO courses (faculty_id, code, title, description, section, semester, planned_classes,
                            college_id, department_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id`,
      [
        req.user.id,
        values.code,
        values.title,
        values.description ?? null,
        values.section ?? null,
        values.semester ?? null,
        values.planned_classes ?? null,
        faculty.rows[0]?.college_id ?? null,
        faculty.rows[0]?.department_id ?? null,
      ],
    );
    const course = await loadCourse(inserted.rows[0].id, req.user.id);
    return res.status(201).json({ success: true, message: "Course created", course });
  } catch (err) {
    console.error("Create course error:", err);
    return res.status(500).json({ message: "Server error while creating the course" });
  }
}

// ------------------------
// Create a course. POST /courses and the older POST /register-course
// body: { course_code, title, planned_classes?, section?, semester?, description? }
// ------------------------
router.post("/courses", auth(["faculty"]), createCourse);
router.post("/register-course", auth(["faculty"]), createCourse);

// ------------------------
// List all courses by faculty (new courses table)
// ------------------------
router.get("/:facultyId/courses", auth(["faculty", "student"]), async (req, res) => {
  const { facultyId } = req.params;
  const requestingUserId = req.user.id;
  const requestingUserRole = req.user.role;

  console.log(`📚 Courses request for faculty ${facultyId} by ${requestingUserRole} ${requestingUserId}`);

  try {
    // Verify faculty exists and requesting user has permission
    if (requestingUserRole === "faculty" && parseInt(facultyId) !== requestingUserId) {
      return res.status(403).json({ message: "You can only view your own courses." });
    }

    // Convert facultyId to integer
    const facultyIdInt = parseInt(facultyId);
    if (isNaN(facultyIdInt)) {
      return res.status(400).json({ message: "Invalid faculty ID" });
    }

    const result = await pool.query(
      `SELECT
         c.id,
         c.code AS course_code,
         c.title,
         c.description,
         c.credits,
         c.department_id,
         c.college_id,
         c.is_active,
         c.created_at,
         COALESCE((
           SELECT COUNT(DISTINCT s.id)
           FROM sessions s
           WHERE s.course_id = c.id
         ), 0) AS total_classes,
         COALESCE((
           SELECT COUNT(DISTINCT r.student_id)
           FROM registrations r
           WHERE r.course_id = c.id AND r.status = 'approved'
         ), 0) AS student_count,
         EXISTS(
           SELECT 1
           FROM sessions s
           WHERE s.course_id = c.id
             AND s.is_active = TRUE
             AND (s.code_expires_at IS NULL OR s.code_expires_at > NOW())
         ) AS has_active_session
       FROM courses c
       WHERE c.faculty_id = $1
         AND (c.is_active = TRUE OR c.is_active IS NULL)
       ORDER BY c.created_at DESC`,
      [facultyIdInt]
    );

    res.json({
      courses: result.rows.map((row) => ({
        id: row.id,
        courseCode: row.course_code,
        courseName: row.title,
        description: row.description,
        credits: row.credits,
        semester: null,
        academicYear: null,
        departmentId: row.department_id,
        collegeId: row.college_id,
        isActive: row.is_active,
        createdAt: row.created_at,
        totalClasses: parseInt(row.total_classes, 10) || 0,
        studentCount: parseInt(row.student_count, 10) || 0,
        hasActiveSession: row.has_active_session || false,
      })),
    });
  } catch (err) {
    console.error("❌ Error fetching courses:", err);
    res.status(500).json({ error: "Server error while fetching courses" });
  }
});

// ------------------------
// My courses (with counts, turnout and the live session, if any)
// ------------------------
router.get("/my-courses", auth(["faculty"]), async (req, res) => {
  try {
    const result = await pool.query(
      `${COURSE_SELECT} WHERE c.faculty_id = $1 AND c.is_active ORDER BY c.code, c.title`,
      [req.user.id],
    );
    res.json(result.rows.map(serialiseCourse));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error while fetching courses" });
  }
});

// ------------------------
// One course
// ------------------------
router.get("/courses/:courseId", auth(["faculty"]), async (req, res) => {
  try {
    const course = await loadCourse(Number(req.params.courseId), req.user.id);
    if (!course) return res.status(404).json({ message: "Course not found or access denied" });
    res.json(course);
  } catch (err) {
    console.error("Error fetching course:", err);
    res.status(500).json({ error: "Server error while fetching course" });
  }
});

// ------------------------
// Edit a course: PATCH /courses/:courseId (any of code, title, section,
// semester, planned_classes, description)
// ------------------------
router.patch("/courses/:courseId", auth(["faculty"]), async (req, res) => {
  const courseId = Number(req.params.courseId);
  const { errors, values } = readCourseInput(req.body, { partial: true });
  if (errors.length) return res.status(400).json({ message: errors[0], errors });
  const columns = Object.keys(values);
  if (columns.length === 0) return res.status(400).json({ message: "Nothing to change." });

  try {
    const existing = await loadCourse(courseId, req.user.id);
    if (!existing) return res.status(404).json({ message: "Course not found or access denied" });
    if (values.code && (await codeTaken(req.user.id, values.code, courseId))) {
      return res.status(409).json({ message: `You already have a course with the code ${values.code}.` });
    }

    const params = columns.map((key) => values[key]);
    const sets = columns.map((key, i) => `${key} = $${i + 1}`);
    params.push(courseId, req.user.id);
    await pool.query(
      `UPDATE courses SET ${sets.join(", ")} WHERE id = $${params.length - 1} AND faculty_id = $${params.length}`,
      params,
    );
    res.json({ success: true, message: "Course updated", course: await loadCourse(courseId, req.user.id) });
  } catch (err) {
    console.error("Edit course error:", err);
    res.status(500).json({ message: "Server error while updating the course" });
  }
});

// ------------------------
// Archive a course (hidden everywhere, attendance kept)
// ------------------------
router.post("/courses/:courseId/archive", auth(["faculty"]), async (req, res) => {
  const courseId = Number(req.params.courseId);
  try {
    const course = await loadCourse(courseId, req.user.id);
    if (!course) return res.status(404).json({ message: "Course not found or access denied" });
    if (course.live_session_id) {
      return res.status(409).json({ message: "Finish the running session before archiving this course." });
    }
    await pool.query("UPDATE courses SET is_active = FALSE WHERE id = $1 AND faculty_id = $2", [courseId, req.user.id]);
    // Close any request that can no longer be answered
    await pool.query(
      "UPDATE registrations SET status = 'rejected', rejection_reason = 'Course archived' WHERE course_id = $1 AND status = 'pending'",
      [courseId],
    );
    await pool
      .query(
        `INSERT INTO audit_logs (actor_id, action, target_type, target_id, metadata, ip_address)
         VALUES ($1, 'course.archive', 'course', $2, $3, $4)`,
        [req.user.id, courseId, JSON.stringify({ code: course.course_code }), req.ip],
      )
      .catch((e) => console.error("audit log failed:", e.message));
    res.json({ success: true, message: "Course archived" });
  } catch (err) {
    console.error("Archive course error:", err);
    res.status(500).json({ message: "Server error while archiving the course" });
  }
});

// ------------------------
// Attendance register: every approved student x every closed session
// GET /courses/:courseId/register
// ------------------------
const ATTENDED = new Set(["present", "late", "excused"]);

// Optional ?from=YYYY-MM-DD&to=YYYY-MM-DD limits it to classes in that range.
router.get("/courses/:courseId/register", auth(["faculty"]), async (req, res) => {
  const courseId = Number(req.params.courseId);
  const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ""));
  const from = isDate(req.query.from) ? req.query.from : null;
  const to = isDate(req.query.to) ? req.query.to : null;
  const inRange = `($2::date IS NULL OR s.started_at >= ($2::date::timestamp AT TIME ZONE 'Asia/Kolkata'))
                   AND ($3::date IS NULL OR s.started_at < (($3::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata'))`;
  try {
    const course = await loadCourse(courseId, req.user.id);
    if (!course) return res.status(404).json({ message: "Course not found or access denied" });

    const [sessions, students, marks] = await Promise.all([
      pool.query(
        `SELECT s.id, s.started_at, s.is_active,
                (SELECT COUNT(*) FROM attendance a WHERE a.session_id = s.id AND a.status IN ('present','late','excused'))::int AS present_count,
                (SELECT COUNT(*) FROM attendance a WHERE a.session_id = s.id)::int AS marked_count,
                (SELECT COUNT(*) FROM attendance a WHERE a.session_id = s.id AND a.flagged)::int AS flagged_count
           FROM sessions s
          WHERE s.course_id = $1 AND ${inRange}
          ORDER BY s.started_at`,
        [courseId, from, to],
      ),
      pool.query(
        `SELECT u.id, u.name, u.roll_no, u.email, u.passport_photo_url, r.updated_at AS joined_at
           FROM registrations r
           JOIN users u ON u.id = r.student_id AND u.role = 'student'
          WHERE r.course_id = $1 AND r.status = 'approved'
          ORDER BY u.roll_no NULLS LAST, u.name`,
        [courseId],
      ),
      pool.query(
        `SELECT a.student_id, a.session_id, a.status, a.flagged
           FROM attendance a JOIN sessions s ON s.id = a.session_id
          WHERE s.course_id = $1 AND ${inRange}`,
        [courseId, from, to],
      ),
    ]);

    const closedIds = new Set(sessions.rows.filter((x) => !x.is_active).map((x) => x.id));
    const byStudent = new Map();
    marks.rows.forEach((m) => {
      if (!byStudent.has(m.student_id)) byStudent.set(m.student_id, {});
      byStudent.get(m.student_id)[m.session_id] = m.flagged ? `${m.status}*` : m.status;
    });

    const rows = students.rows.map((st) => {
      const statuses = byStudent.get(st.id) || {};
      let attended = 0;
      let counted = 0;
      Object.entries(statuses).forEach(([sessionId, value]) => {
        if (!closedIds.has(Number(sessionId))) return;
        counted += 1;
        if (ATTENDED.has(value.replace("*", ""))) attended += 1;
      });
      return {
        id: st.id,
        name: st.name,
        roll_no: st.roll_no,
        email: st.email,
        photo_url: signMediaUrl(st.passport_photo_url),
        joined_at: st.joined_at,
        attended,
        counted,
        percentage: counted ? Math.round((attended / counted) * 100) : null,
        statuses, // { [sessionId]: 'present' | 'absent' | 'late' | 'excused' (+ '*' = flagged) }
      };
    });

    res.json({
      course,
      threshold: Number(process.env.ATTENDANCE_THRESHOLD || 75),
      from,
      to,
      sessions: sessions.rows.map((x) => ({
        id: x.id,
        started_at: x.started_at,
        is_active: x.is_active,
        present_count: x.present_count,
        marked_count: x.marked_count,
        flagged_count: x.flagged_count,
      })),
      students: rows,
    });
  } catch (err) {
    console.error("Register error:", err);
    res.status(500).json({ message: "Server error while loading the register" });
  }
});

// ------------------------
// Remove a student from a course (their past attendance is kept)
// ------------------------
router.delete("/courses/:courseId/students/:studentId", auth(["faculty"]), async (req, res) => {
  const courseId = Number(req.params.courseId);
  const studentId = Number(req.params.studentId);
  try {
    const course = await loadCourse(courseId, req.user.id);
    if (!course) return res.status(404).json({ message: "Course not found or access denied" });
    const result = await pool.query(
      `UPDATE registrations SET status = 'rejected', rejection_reason = 'Removed by faculty'
        WHERE course_id = $1 AND student_id = $2 AND status = 'approved'
        RETURNING id`,
      [courseId, studentId],
    );
    if (result.rowCount === 0) return res.status(404).json({ message: "That student isn't in this course." });
    await pool
      .query(
        `INSERT INTO audit_logs (actor_id, action, target_type, target_id, metadata, ip_address)
         VALUES ($1, 'course.remove_student', 'user', $2, $3, $4)`,
        [req.user.id, studentId, JSON.stringify({ courseId }), req.ip],
      )
      .catch((e) => console.error("audit log failed:", e.message));
    res.json({ success: true, message: "Student removed from the course" });
  } catch (err) {
    console.error("Remove student error:", err);
    res.status(500).json({ message: "Server error while removing the student" });
  }
});

// ------------------------
// List faculty by college and department
// ------------------------
router.get("/list", auth(["student"]), async (req, res) => {
  const { collegeId, departmentId } = req.query;

  console.log("📋 Faculty list request:", { collegeId, departmentId, userId: req.user.id });

  try {
    let query = `
      SELECT u.id, u.name, u.email, u.roll_no, 
             d.name as department_name, c.name as college_name,
             u.college_id, u.department_id
      FROM users u
      LEFT JOIN departments d ON u.department_id = d.id
      LEFT JOIN colleges c ON u.college_id = c.id
      WHERE u.role = 'faculty'
    `;
    const params = [];

    if (collegeId) {
      // Convert to integer to match database type
      const collegeIdInt = parseInt(collegeId);
      if (!isNaN(collegeIdInt)) {
        params.push(collegeIdInt);
        query += ` AND u.college_id = $${params.length}`;
      }
    }

    if (departmentId) {
      // Convert to integer to match database type
      const departmentIdInt = parseInt(departmentId);
      if (!isNaN(departmentIdInt)) {
        params.push(departmentIdInt);
        query += ` AND u.department_id = $${params.length}`;
      }
    }

    query += " ORDER BY u.name";

    // SECURE: Parameterized query (params array) prevents SQL injection
    console.log("🔍 Executing query:", query);
    console.log("📊 Query parameters:", params);

    const result = await pool.query(query, params);

    console.log(`✅ Found ${result.rowCount} faculty members`);

    res.json({
      faculty: result.rows.map((row) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        rollNo: row.roll_no,
        departmentName: row.department_name,
        collegeName: row.college_name,
      })),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error while fetching faculty" });
  }
});

// ------------------------
// Start an attendance session
// body: { class_id | course_id, duration_seconds?, latitude?, longitude?, radius_m? }
// The timer runs on the server clock from the moment this returns.
// ------------------------
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I
function newSessionCode() {
  let out = "";
  for (let i = 0; i < 6; i += 1) {
    out += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  }
  return out;
}

function serialiseSession(row, extra = {}) {
  return {
    id: row.id,
    course_id: row.course_id,
    class_id: row.course_id,
    code: row.session_code,
    session_code: row.session_code,
    started_at: row.started_at,
    expires_at: row.code_expires_at,
    code_expires_at: row.code_expires_at,
    duration_seconds: row.duration_seconds,
    is_active: Boolean(row.is_active),
    geofence:
      row.latitude !== null && row.latitude !== undefined
        ? { latitude: row.latitude, longitude: row.longitude, radius_m: row.radius_m }
        : null,
    server_time: new Date().toISOString(),
    ...extra,
  };
}

router.post("/start-session", auth(["faculty"]), async (req, res) => {
  const courseId = Number(req.body.class_id || req.body.course_id);
  const facultyId = req.user.id;
  const duration = clampDuration(req.body.duration_seconds ?? req.body.durationSeconds);

  const lat = toNumber(req.body.latitude);
  const lng = toNumber(req.body.longitude);
  const hasFence = isValidLatLng(lat, lng);
  const radius = hasFence
    ? Math.min(5000, Math.max(5, Math.round(toNumber(req.body.radius_m) ?? 50)))
    : null;

  try {
    if (!courseId) {
      return res.status(400).json({ message: "Course ID required" });
    }

    const courseCheck = await pool.query(
      `SELECT c.id, c.title, c.code AS course_code, u.name AS faculty_name
         FROM courses c
         JOIN users u ON u.id = c.faculty_id
        WHERE c.id = $1 AND c.faculty_id = $2`,
      [courseId, facultyId],
    );
    if (courseCheck.rowCount === 0) {
      return res.status(403).json({ message: "You don't have permission to start a session for this course." });
    }
    const course = courseCheck.rows[0];

    // One live session per course. A session whose timer ran out but is not
    // swept yet is closed properly (absent rows) before starting a new one.
    const live = await pool.query(
      `SELECT *, (code_expires_at IS NULL OR code_expires_at > NOW()) AS open_now
         FROM sessions WHERE course_id = $1 AND is_active = TRUE
        ORDER BY created_at DESC`,
      [courseId],
    );
    for (const row of live.rows) {
      if (row.open_now) {
        return res.status(409).json({
          message: "A session is already running for this course.",
          session: serialiseSession(row),
        });
      }
      await closeSession(row.id, "timer_ended");
    }

    let inserted = null;
    for (let attempt = 0; attempt < 5 && !inserted; attempt += 1) {
      try {
        const result = await pool.query(
          `INSERT INTO sessions
             (course_id, faculty_id, session_code, duration_seconds, started_at, code_expires_at,
              is_active, latitude, longitude, radius_m)
           VALUES ($1, $2, $3, $4::int, NOW(), NOW() + make_interval(secs => $4::int), TRUE, $5, $6, $7)
           RETURNING *`,
          [courseId, facultyId, newSessionCode(), duration, hasFence ? lat : null, hasFence ? lng : null, radius],
        );
        inserted = result.rows[0];
      } catch (err) {
        if (err.code !== "23505") throw err; // code collided with a live session; retry
      }
    }
    if (!inserted) {
      return res.status(503).json({ message: "Could not create a session code. Try again." });
    }

    // Students learn that a session started, never the code itself:
    // the code is only on the classroom screen.
    emitSessionEvent(inserted.id, courseId, "session:started", {
      sessionId: inserted.id,
      id: inserted.id,
      courseId,
      classId: courseId,
      courseName: course.title,
      courseCode: course.course_code,
      room: course.course_code,
      facultyId,
      facultyName: course.faculty_name,
      startedAt: inserted.started_at,
      expiresAt: inserted.code_expires_at,
      expires_at: inserted.code_expires_at,
      durationSeconds: inserted.duration_seconds,
      geofence: hasFence,
      serverTime: new Date().toISOString(),
    });

    res.json({
      message: "Session started",
      session: serialiseSession(inserted, { course_title: course.title, course_code: course.course_code }),
    });
  } catch (err) {
    console.error("Start session error:", err);
    res.status(500).json({ error: "Server error while starting session" });
  }
});

// ------------------------
// Get all sessions for faculty
// ------------------------
router.get("/sessions", auth(["faculty"]), async (req, res) => {
  const facultyId = req.user.id;
  try {
    const result = await pool.query(
      `SELECT s.*, c.title, c.code AS course_code,
              (s.is_active AND (s.code_expires_at IS NULL OR s.code_expires_at > NOW())) AS open_now,
              (SELECT COUNT(*) FROM attendance a WHERE a.session_id = s.id AND a.status IN ('present','late'))::int AS present_count,
              (SELECT COUNT(*) FROM attendance a WHERE a.session_id = s.id AND a.flagged)::int AS flagged_count,
              (SELECT COUNT(*) FROM attendance a WHERE a.session_id = s.id)::int AS marked_count,
              (SELECT COUNT(*) FROM expired_code_reports e WHERE e.session_id = s.id AND e.status = 'pending')::int AS request_count
         FROM sessions s
         JOIN courses c ON c.id = s.course_id
        WHERE c.faculty_id = $1
          AND ($2::int IS NULL OR s.course_id = $2)
        ORDER BY s.created_at DESC
        LIMIT 500`,
      [facultyId, Number(req.query.course) || null],
    );

    res.json(
      result.rows.map((row) =>
        serialiseSession(row, {
          is_active: row.open_now,
          created_at: row.created_at,
          createdAt: row.created_at,
          course_title: row.title,
          course_code: row.course_code,
          present_count: row.present_count,
          flagged_count: row.flagged_count,
          // closed sessions have a row for every student (absent included)
          marked_count: row.marked_count,
          request_count: row.request_count,
        }),
      ),
    );
  } catch (err) {
    console.error("Error fetching sessions:", err);
    res.status(500).json({ error: "Server error while fetching sessions" });
  }
});

// ------------------------
// Get single session by ID
// ------------------------
router.get("/sessions/:sessionId", auth(["faculty"]), async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT s.*, c.title, c.code AS course_code,
              (s.is_active AND (s.code_expires_at IS NULL OR s.code_expires_at > NOW())) AS open_now
         FROM sessions s
         JOIN courses c ON c.id = s.course_id
        WHERE s.id = $1 AND c.faculty_id = $2`,
      [req.params.sessionId, req.user.id],
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ message: "Session not found or access denied" });
    }
    const row = result.rows[0];
    res.json(
      serialiseSession(row, {
        is_active: row.open_now,
        created_at: row.created_at,
        course_title: row.title,
        course_code: row.course_code,
      }),
    );
  } catch (err) {
    console.error("Error fetching session:", err);
    res.status(500).json({ error: "Server error while fetching session" });
  }
});

// ------------------------
// End a session now. Everyone who has not marked becomes absent.
// ------------------------
router.post("/sessions/:sessionId/end", auth(["faculty"]), async (req, res) => {
  try {
    const owns = await pool.query(
      `SELECT s.id FROM sessions s JOIN courses c ON c.id = s.course_id
        WHERE s.id = $1 AND c.faculty_id = $2`,
      [req.params.sessionId, req.user.id],
    );
    if (owns.rowCount === 0) {
      return res.status(404).json({ message: "Session not found or access denied" });
    }
    const summary = await closeSession(Number(req.params.sessionId), "ended_by_faculty");
    res.json({
      message: summary ? "Session ended" : "Session was already closed",
      summary,
    });
  } catch (err) {
    console.error("Error ending session:", err);
    res.status(500).json({ error: "Server error while ending session" });
  }
});

// ------------------------
// Get course roster (students)
// ------------------------
router.get("/course-roster/:classId", auth(["faculty"]), async (req, res) => {
  const { classId } = req.params;
  const faculty_id = req.user.id;

  try {
    // Verify the course belongs to this faculty
    const classCheck = await pool.query(
      "SELECT id FROM courses WHERE id = $1 AND faculty_id = $2",
      [classId, faculty_id]
    );

    if (classCheck.rowCount === 0) {
      return res.status(404).json({ message: "Course not found or access denied" });
    }

    // Use approved registrations as the roster source in the current schema
    const result = await pool.query(
      `SELECT u.id, u.name, u.roll_no, u.email,
              TRUE as enrolled
       FROM registrations r
       JOIN users u ON r.student_id = u.id
       WHERE r.course_id = $1
         AND r.status = 'approved'
       ORDER BY u.name`,
      [classId]
    );

    res.json({
      roster: result.rows.map(row => ({
        id: row.id,
        name: row.name,
        roll_no: row.roll_no,
        rollNo: row.roll_no,
        email: row.email,
        enrolled: row.enrolled !== false, // Default to true if not specified
      }))
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Failed to fetch course roster" });
  }
});

// ------------------------
// Live roster for one session: every approved student with their row (or none yet)
// GET /session-attendance/:sessionId  and  GET /sessions/:sessionId/attendance
// ------------------------
async function sessionAttendanceHandler(req, res) {
  const { sessionId } = req.params;
  try {
    const sessionCheck = await pool.query(
      `SELECT s.*, c.code AS course_code, c.title,
              (s.is_active AND (s.code_expires_at IS NULL OR s.code_expires_at > NOW())) AS open_now
         FROM sessions s
         JOIN courses c ON c.id = s.course_id
        WHERE s.id = $1 AND c.faculty_id = $2`,
      [sessionId, req.user.id],
    );
    if (sessionCheck.rowCount === 0) {
      return res.status(404).json({ message: "Session not found or access denied." });
    }
    const session = sessionCheck.rows[0];

    const rows = await pool.query(
      `SELECT u.id AS student_id, u.name, u.roll_no, u.passport_photo_url,
              a.id AS attendance_id, a.status, a.marked_at, a.marked_by, a.face_verified,
              a.face_score, a.distance_m, a.accuracy_m, a.flagged, a.flag_reason, a.notes,
              e.id AS request_id, e.status AS request_status, e.reason AS request_reason,
              e.created_at AS request_at
         FROM registrations r
         JOIN users u ON u.id = r.student_id AND u.role = 'student'
         LEFT JOIN attendance a ON a.session_id = $1 AND a.student_id = u.id
         LEFT JOIN expired_code_reports e ON e.session_id = $1 AND e.student_id = u.id
        WHERE r.course_id = $2 AND r.status = 'approved'
        ORDER BY u.roll_no NULLS LAST, u.name`,
      [sessionId, session.course_id],
    );

    const attendance = rows.rows.map((r) => ({
      student_id: r.student_id,
      name: r.name,
      roll_no: r.roll_no,
      photo_url: signMediaUrl(r.passport_photo_url),
      // Until the server has closed the session (timer + grace + sweep),
      // students without a row are still "waiting", not absent.
      status: r.status || (session.is_active ? "waiting" : "absent"),
      present: r.status === "present" || r.status === "late",
      flagged: Boolean(r.flagged),
      flag_reason: r.flag_reason,
      request: r.request_id
        ? { id: r.request_id, status: r.request_status, reason: r.request_reason, created_at: r.request_at }
        : null,
      attendance: r.attendance_id
        ? {
          id: r.attendance_id,
          status: r.status,
          marked_at: r.marked_at,
          created_at: r.marked_at,
          marked_by: r.marked_by,
          face_verified: r.face_verified,
          face_score: r.face_score,
          distance_m: r.distance_m,
          accuracy_m: r.accuracy_m,
          notes: r.notes,
        }
        : null,
    }));

    const counts = {
      total: attendance.length,
      present: attendance.filter((a) => a.present).length,
      absent: attendance.filter((a) => a.status === "absent").length,
      waiting: attendance.filter((a) => a.status === "waiting").length,
      flagged: attendance.filter((a) => a.flagged).length,
      requests: attendance.filter((a) => a.request?.status === "pending").length,
    };

    res.json({
      success: true,
      session: serialiseSession(session, {
        // is_active: not closed yet (absentees not written). accepting: timer still running.
        is_active: Boolean(session.is_active),
        accepting: Boolean(session.open_now),
        course_code: session.course_code,
        course_title: session.title,
      }),
      counts,
      attendance,
    });
  } catch (err) {
    console.error("Session attendance error:", err);
    res.status(500).json({ error: "Server error while fetching session attendance" });
  }
}
router.get("/session-attendance/:sessionId", auth(["faculty"]), sessionAttendanceHandler);
router.get("/sessions/:sessionId/attendance", auth(["faculty"]), sessionAttendanceHandler);

// ------------------------
// Faculty sets a student's status for a session (also clears a review flag)
// body: { student_id, session_id, status?: present|late|absent|excused, reason? }
// ------------------------
const MANUAL_STATUSES = new Set(["present", "late", "absent", "excused"]);

router.post("/manual-attendance", auth(["faculty"]), async (req, res) => {
  const { student_id: studentId, session_id: sessionId, reason } = req.body;
  const status = MANUAL_STATUSES.has(String(req.body.status || "").toLowerCase())
    ? String(req.body.status).toLowerCase()
    : "late";
  const facultyId = req.user.id;

  try {
    if (!studentId || !sessionId) {
      return res.status(400).json({ message: "Student ID and Session ID are required." });
    }

    const sessionCheck = await pool.query(
      `SELECT s.id, s.course_id FROM sessions s JOIN courses c ON c.id = s.course_id
        WHERE s.id = $1 AND c.faculty_id = $2`,
      [sessionId, facultyId],
    );
    if (sessionCheck.rowCount === 0) {
      return res.status(403).json({ message: "You don't have permission to change attendance for this session." });
    }
    const courseId = sessionCheck.rows[0].course_id;

    const enrolled = await pool.query(
      "SELECT 1 FROM registrations WHERE student_id = $1 AND course_id = $2 AND status = 'approved'",
      [studentId, courseId],
    );
    if (enrolled.rowCount === 0) {
      return res.status(400).json({ message: "Student is not enrolled in this course." });
    }

    const note = (reason && String(reason).slice(0, 300)) || "Set by faculty";
    const result = await pool.query(
      `INSERT INTO attendance (student_id, session_id, course_id, status, marked_by, notes)
       VALUES ($1, $2, $3, $4, 'faculty', $5)
       ON CONFLICT (session_id, student_id) DO UPDATE
         SET status = EXCLUDED.status, marked_by = 'faculty', notes = EXCLUDED.notes,
             flagged = FALSE, marked_at = CURRENT_TIMESTAMP
       RETURNING id, status, marked_at`,
      [studentId, sessionId, courseId, status, note],
    );

    // A pending attendance request from this student is answered by this change
    await pool
      .query(
        `UPDATE expired_code_reports
            SET status = $3, faculty_id = $4, faculty_response = $5, resolved_at = CURRENT_TIMESTAMP
          WHERE session_id = $1 AND student_id = $2 AND status = 'pending'`,
        [sessionId, studentId, status === "absent" ? "rejected" : "approved", facultyId, note],
      )
      .catch((e) => console.error("request resolve failed:", e.message));

    await pool
      .query(
        `INSERT INTO audit_logs (actor_id, action, target_type, target_id, metadata, ip_address)
         VALUES ($1, 'attendance.override', 'attendance', $2, $3, $4)`,
        [facultyId, result.rows[0].id, JSON.stringify({ sessionId, studentId, status, reason: note }), req.ip],
      )
      .catch((e) => console.error("audit log failed:", e.message));

    emitSessionEvent(Number(sessionId), courseId, "attendance:updated", {
      sessionId: Number(sessionId),
      studentId: Number(studentId),
      status,
      flagged: false,
      marked_by: "faculty",
    });

    res.json({ success: true, message: "Attendance updated.", attendance: result.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "Server error while updating attendance" });
  }
});

// ------------------------
// Enroll student in a class
// ------------------------
router.post("/enroll-student", auth(["faculty"]), async (req, res) => {
  const { student_id, class_id } = req.body;
  const faculty_id = req.user.id;

  try {
    if (!student_id || !class_id) {
      return res.status(400).json({ message: "Student ID and Class ID are required." });
    }

    // Verify the class belongs to this faculty
    const classCheck = await pool.query(
      "SELECT id FROM courses WHERE id = $1 AND faculty_id = $2",
      [class_id, faculty_id]
    );
    if (classCheck.rowCount === 0) {
      return res.status(403).json({ message: "You don't have permission to enroll students in this class." });
    }

    // Verify the user is a student
    const studentCheck = await pool.query(
      "SELECT id FROM users WHERE id = $1 AND role = 'student'",
      [student_id]
    );
    if (studentCheck.rowCount === 0) {
      return res.status(400).json({ message: "Invalid student ID." });
    }

    // Enroll the student by creating an approved registration record
    const result = await pool.query(
      `INSERT INTO registrations (student_id, course_id, status)
       VALUES ($1, $2, 'approved')
       ON CONFLICT (student_id, course_id)
       DO UPDATE SET status = 'approved', updated_at = CURRENT_TIMESTAMP
       RETURNING id`,
      [student_id, class_id]
    );

    res.status(201).json({
      message: "Student enrolled successfully.",
      enrollment_id: result.rows[0].id,
    });
  } catch (err) {
    if (err.code === "23505") {
      return res.status(400).json({ message: "Student is already enrolled in this course." });
    }
    console.error(err);
    res.status(500).json({ error: "Server error while enrolling student" });
  }
});

// ------------------------
// Get pending students for faculty approval
// ------------------------
router.get("/pending-students", auth(["faculty"]), async (req, res) => {
  const facultyId = req.user.id;

  try {
    const result = await pool.query(
      `SELECT 
        r.id as pending_id,
        r.status,
        r.registered_at as created_at,
        u.id as student_id,
        u.name as student_name,
        u.email as student_email,
        u.roll_no as student_roll_no,
        u.mobile_number,
        u.country_code,
        u.college,
        u.passport_photo_url,
        c.id as course_id,
        c.code as course_code,
        c.title as course_name
      FROM registrations r
      JOIN courses c ON r.course_id = c.id
      JOIN users u ON r.student_id = u.id
      WHERE c.faculty_id = $1 AND c.is_active AND LOWER(r.status) = 'pending'
      ORDER BY r.registered_at DESC`,
      [facultyId]
    );

    res.json({
      pendingStudents: result.rows.map((row) => ({
        pendingId: row.pending_id,
        status: row.status,
        createdAt: row.created_at,
        facultyNotes: null,
        course: {
          id: row.course_id,
          courseCode: row.course_code,
          courseName: row.course_name,
        },
        student: {
          id: row.student_id,
          name: row.student_name,
          email: row.student_email,
          rollNo: row.student_roll_no,
          mobileNumber: row.mobile_number,
          countryCode: row.country_code,
          college: row.college,
          passportPhotoUrl: signMediaUrl(row.passport_photo_url),
        },
      })),
    });
  } catch (err) {
    console.error("Error fetching pending students:", err);
    res.status(500).json({ error: "Server error while fetching pending students" });
  }
});

// ------------------------
// Approve or reject pending student
// ------------------------
router.post("/pending-students/:pendingId/approve", auth(["faculty"]), async (req, res) => {
  const facultyId = req.user.id;
  const { pendingId } = req.params;
  const { notes } = req.body;

  try {
    // Verify the registration belongs to this faculty
    const checkResult = await pool.query(
      `SELECT r.student_id
       FROM registrations r
       JOIN courses c ON r.course_id = c.id
       WHERE r.id = $1 AND c.faculty_id = $2 AND LOWER(r.status) = 'pending'`,
      [pendingId, facultyId]
    );

    if (checkResult.rowCount === 0) {
      return res.status(404).json({ message: "Pending student request not found or already processed" });
    }

    const studentId = checkResult.rows[0].student_id;

    // Update registration status
    await pool.query(
      `UPDATE registrations 
       SET status = 'approved', updated_at = CURRENT_TIMESTAMP
       WHERE id = $1`,
      [pendingId]
    );

    res.json({
      success: true,
      message: "Student approved successfully",
      studentId: studentId,
    });
  } catch (err) {
    console.error("Error approving student:", err);
    res.status(500).json({ error: "Server error while approving student" });
  }
});

router.post("/pending-students/:pendingId/reject", auth(["faculty"]), async (req, res) => {
  const facultyId = req.user.id;
  const { pendingId } = req.params;
  const { notes } = req.body;

  try {
    // Verify the registration belongs to this faculty
    const checkResult = await pool.query(
      `SELECT r.student_id
       FROM registrations r
       JOIN courses c ON r.course_id = c.id
       WHERE r.id = $1 AND c.faculty_id = $2 AND LOWER(r.status) = 'pending'`,
      [pendingId, facultyId]
    );

    if (checkResult.rowCount === 0) {
      return res.status(404).json({ message: "Pending student request not found or already processed" });
    }

    // Update registration status
    await pool.query(
      `UPDATE registrations 
       SET status = 'rejected', updated_at = CURRENT_TIMESTAMP
       WHERE id = $1`,
      [pendingId]
    );

    res.json({
      success: true,
      message: "Student request rejected",
    });
  } catch (err) {
    console.error("Error rejecting student:", err);
    res.status(500).json({ error: "Server error while rejecting student" });
  }
});

// @route   POST /api/faculty/registrations/:registrationId/approve
// @desc    Approve a course registration request
// @access  Private (faculty)
router.post("/registrations/:registrationId/approve", auth(["faculty"]), async (req, res) => {
  try {
    const facultyId = req.user.id;
    const { registrationId } = req.params;

    // Verify registration belongs to faculty
    const regCheck = await pool.query(
      `SELECT r.*, u.name as student_name, c.faculty_id
       FROM registrations r
       JOIN courses c ON r.course_id = c.id
       JOIN users u ON r.student_id = u.id
       WHERE r.id = $1 AND c.faculty_id = $2`,
      [registrationId, facultyId]
    );

    if (regCheck.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: "Registration request not found or you don't have access to it.",
      });
    }

    const registration = regCheck.rows[0];

    if (registration.status !== "pending") {
      return res.status(400).json({
        success: false,
        message: "Registration request has already been processed.",
      });
    }

    // Update status to approved
    await pool.query(
      `UPDATE registrations 
       SET status = 'approved', updated_at = CURRENT_TIMESTAMP
       WHERE id = $1`,
      [registrationId]
    );

    // Emit socket event
    const io = req.app.get("io");
    if (io) {
      io.to(`student:${registration.student_id}`).emit("registration:approved", {
        registrationId,
        courseId: registration.course_id,
        facultyId: facultyId,
      });
      io.to(`faculty:${facultyId}`).emit("registration:processed", {
        registrationId,
        status: "approved",
      });
    }

    res.json({
      success: true,
      message: "Course registration approved successfully.",
    });
  } catch (err) {
    console.error("Error approving registration:", err);
    res.status(500).json({
      success: false,
      error: "Server error while approving registration.",
    });
  }
});

// @route   POST /api/faculty/registrations/:registrationId/reject
// @desc    Reject a course registration request
// @access  Private (faculty)
router.post("/registrations/:registrationId/reject", auth(["faculty"]), async (req, res) => {
  try {
    const facultyId = req.user.id;
    const { registrationId } = req.params;
    const { reason } = req.body;

    if (!reason || !reason.trim()) {
      return res.status(400).json({
        success: false,
        message: "Rejection reason is required.",
      });
    }

    // Verify registration belongs to faculty
    const regCheck = await pool.query(
      `SELECT r.*, u.name as student_name, c.faculty_id
       FROM registrations r
       JOIN courses c ON r.course_id = c.id
       JOIN users u ON r.student_id = u.id
       WHERE r.id = $1 AND c.faculty_id = $2`,
      [registrationId, facultyId]
    );

    if (regCheck.rowCount === 0) {
      return res.status(404).json({
        success: false,
        message: "Registration request not found or you don't have access to it.",
      });
    }

    const registration = regCheck.rows[0];

    if (registration.status !== "pending") {
      return res.status(400).json({
        success: false,
        message: "Registration request has already been processed.",
      });
    }

    // Update status to rejected
    await pool.query(
      `UPDATE registrations 
       SET status = 'rejected', rejection_reason = $1, updated_at = CURRENT_TIMESTAMP
       WHERE id = $2`,
      [reason.trim(), registrationId]
    );

    // Emit socket event
    const io = req.app.get("io");
    if (io) {
      io.to(`student:${registration.student_id}`).emit("registration:rejected", {
        registrationId,
        courseId: registration.course_id,
        facultyId: facultyId,
        reason: reason.trim(),
      });
      io.to(`faculty:${facultyId}`).emit("registration:processed", {
        registrationId,
        status: "rejected",
      });
    }

    res.json({
      success: true,
      message: "Course registration rejected successfully.",
    });
  } catch (err) {
    console.error("Error rejecting registration:", err);
    res.status(500).json({
      success: false,
      error: "Server error while rejecting registration.",
    });
  }
});

module.exports = router;