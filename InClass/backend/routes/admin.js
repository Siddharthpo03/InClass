// inclass-backend/routes/admin.js
// Admin portal API (mounted at /inclass/admin).
//
// Two kinds of admin, same role:
//   InClass admin      users.college_id IS NULL   -> every institution
//   Institution admin  users.college_id = <id>    -> only that college
//
// Every list and every action below is limited to the admin's scope, and
// every change is written to audit_logs.

const express = require("express");
const router = express.Router();
const crypto = require("crypto");
const bcrypt = require("bcrypt");
const pool = require("../db");
const auth = require("../middleware/auth");
const logger = require("../utils/logger");
const { signMediaUrl } = require("../utils/mediaUrl");
const { loginLimiter } = require("../middleware/rateLimiter");
const { issueLoginToken, revokeAllSessions } = require("../utils/sessionGuard");
const { finishSignIn } = require("../utils/signInGuard");
const { sendAdminInvite } = require("../utils/email");
const {
  asyncHandler,
  ValidationError,
  AuthenticationError,
  AuthorizationError,
  NotFoundError,
} = require("../utils/errorHandler");

// Optional extra passphrase screen before the admin login form.
const ADMIN_GATE_PASSPHRASE = process.env.ADMIN_GATE_PASSPHRASE || null;

// Admins sign in again every 12 hours.
const issueAdminToken = (user) => issueLoginToken(user, "12h");

const ROLES = ["student", "faculty", "admin"];
// compared against when the email doesn't exist, so timing gives nothing away
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 10);
const clip = (value, max) => String(value ?? "").trim().replace(/\s+/g, " ").slice(0, max);

async function audit(req, action, targetType, targetId, metadata = {}) {
  await pool
    .query(
      `INSERT INTO audit_logs (actor_id, action, target_type, target_id, metadata, ip_address)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [req.user.id, action, targetType, targetId, JSON.stringify(metadata), String(req.ip || "").slice(0, 64)],
    )
    .catch((e) => logger.warn("audit log failed: " + e.message));
}

// ===========================================================================
// Sign-in
// ===========================================================================

// @route   GET /inclass/admin/login   (does the login page need the passphrase?)
router.get("/login", (req, res) => {
  res.json({ success: true, requiresPassphrase: Boolean(ADMIN_GATE_PASSPHRASE) });
});

// @route   POST /inclass/admin/login/verify-gate
router.post(
  "/login/verify-gate",
  loginLimiter,
  asyncHandler(async (req, res) => {
    if (!ADMIN_GATE_PASSPHRASE) return res.json({ success: true });
    const passphrase = String(req.body?.passphrase || "");
    const a = Buffer.from(passphrase);
    const b = Buffer.from(ADMIN_GATE_PASSPHRASE);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      throw new AuthenticationError("Invalid passphrase.");
    }
    res.json({ success: true });
  }),
);

// @route   POST /inclass/admin/login  { email, password, deviceToken? }
// One message for every failure, so the form can't be used to find accounts.
router.post(
  "/login",
  loginLimiter,
  asyncHandler(async (req, res) => {
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    if (!email || !password) throw new ValidationError("Email and password are required.");

    const result = await pool.query(
      "SELECT * FROM users WHERE LOWER(email) = $1 AND role = 'admin' LIMIT 1",
      [email],
    );
    const user = result.rows[0];
    const ok = await bcrypt.compare(password, user?.password || DUMMY_HASH);
    if (!user || !ok) throw new AuthenticationError("Wrong email or password.");
    if (user.is_active === false) throw new AuthenticationError("This admin account has been disabled.");

    // New device -> emailed code (finished at POST /api/auth/login/verify-device)
    return finishSignIn(req, res, user, {
      issueToken: issueAdminToken,
      body: { user: { id: user.id, name: user.name, email: user.email, role: user.role } },
    });
  }),
);

// ===========================================================================
// Everything below: signed-in admins only, limited to their scope
// ===========================================================================
async function loadScope(req, res, next) {
  try {
    const { rows } = await pool.query(
      `SELECT u.id, u.name, u.email, u.college_id, c.name AS college_name
         FROM users u LEFT JOIN colleges c ON c.id = u.college_id
        WHERE u.id = $1 AND u.role = 'admin'`,
      [req.user.id],
    );
    if (!rows[0]) return res.status(403).json({ success: false, message: "Admin access only." });
    req.admin = { ...rows[0], superAdmin: rows[0].college_id === null };
    req.scopeCollege = rows[0].college_id; // null = everything
    return next();
  } catch (err) {
    return next(err);
  }
}

const adminOnly = [auth(["admin"]), loadScope];
const superOnly = (req, res, next) =>
  req.admin?.superAdmin
    ? next()
    : res.status(403).json({ success: false, message: "Only InClass admins can do this." });

/** Loads a user the admin may manage, or throws. */
async function loadManagedUser(req, id) {
  const { rows } = await pool.query(
    `SELECT u.id, u.name, u.email, u.role, u.college_id, u.is_active, u.face_enrolled
       FROM users u WHERE u.id = $1`,
    [Number(id)],
  );
  const target = rows[0];
  if (!target) throw new NotFoundError("User");
  if (req.scopeCollege !== null && Number(target.college_id) !== Number(req.scopeCollege)) {
    throw new NotFoundError("User");
  }
  if (Number(target.id) === Number(req.user.id)) {
    throw new ValidationError("You can't do this to your own account. Use Account instead.");
  }
  if (target.role === "admin" && target.college_id === null && !req.admin.superAdmin) {
    throw new AuthorizationError("Only InClass admins can manage this account.");
  }
  return target;
}

// @route   GET /inclass/admin/me
router.get(
  "/me",
  adminOnly,
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      admin: {
        id: req.admin.id,
        name: req.admin.name,
        email: req.admin.email,
        superAdmin: req.admin.superAdmin,
        college: req.admin.college_id ? { id: req.admin.college_id, name: req.admin.college_name } : null,
      },
    });
  }),
);

// @route   GET /inclass/admin/dashboard
//          Counts, attendance over the last 14 days, recent activity.
router.get(
  "/dashboard",
  adminOnly,
  asyncHandler(async (req, res) => {
    const college = req.scopeCollege;
    const [stats, trend, activity] = await Promise.all([
      pool.query(
        `SELECT
           (SELECT COUNT(*) FROM users WHERE role = 'student' AND registration_completed_at IS NOT NULL
              AND ($1::int IS NULL OR college_id = $1))::int AS students,
           (SELECT COUNT(*) FROM users WHERE role = 'faculty' AND registration_completed_at IS NOT NULL
              AND approval_status = 'approved' AND ($1::int IS NULL OR college_id = $1))::int AS faculty,
           (SELECT COUNT(*) FROM users WHERE role = 'faculty' AND registration_completed_at IS NOT NULL
              AND approval_status = 'pending' AND ($1::int IS NULL OR college_id = $1))::int AS pending_faculty,
           (SELECT COUNT(*) FROM users WHERE is_active = FALSE AND ($1::int IS NULL OR college_id = $1))::int AS disabled,
           (SELECT COUNT(*) FROM courses c JOIN users f ON f.id = c.faculty_id
             WHERE c.is_active AND ($1::int IS NULL OR f.college_id = $1))::int AS courses,
           (SELECT COUNT(*) FROM sessions s JOIN users f ON f.id = s.faculty_id
             WHERE s.is_active AND (s.code_expires_at IS NULL OR s.code_expires_at > NOW())
               AND ($1::int IS NULL OR f.college_id = $1))::int AS live_sessions,
           (SELECT COUNT(*) FROM sessions s JOIN users f ON f.id = s.faculty_id
             WHERE s.started_at > date_trunc('day', NOW()) AND ($1::int IS NULL OR f.college_id = $1))::int AS sessions_today,
           (SELECT COUNT(*) FROM colleges WHERE is_active)::int AS colleges`,
        [college],
      ),
      pool.query(
        `SELECT to_char(d.day, 'YYYY-MM-DD') AS day,
                COUNT(DISTINCT s.id)::int AS sessions,
                COUNT(a.id) FILTER (WHERE a.status IN ('present', 'late', 'excused'))::int AS present,
                COUNT(a.id)::int AS marked
           FROM generate_series(date_trunc('day', NOW()) - INTERVAL '13 days', date_trunc('day', NOW()), INTERVAL '1 day') AS d(day)
           LEFT JOIN sessions s ON s.started_at >= d.day AND s.started_at < d.day + INTERVAL '1 day' AND s.is_active = FALSE
                 AND EXISTS (SELECT 1 FROM users f WHERE f.id = s.faculty_id AND ($1::int IS NULL OR f.college_id = $1))
           LEFT JOIN attendance a ON a.session_id = s.id
          GROUP BY d.day ORDER BY d.day`,
        [college],
      ),
      pool.query(
        `SELECT l.id, l.action, l.target_type, l.target_id, l.metadata, l.created_at,
                a.name AS actor_name, a.role AS actor_role, t.name AS target_name
           FROM audit_logs l
           LEFT JOIN users a ON a.id = l.actor_id
           LEFT JOIN users t ON t.id = l.target_id AND l.target_type = 'user'
          WHERE ($1::int IS NULL OR a.college_id = $1 OR t.college_id = $1)
          ORDER BY l.created_at DESC LIMIT 8`,
        [college],
      ),
    ]);

    res.json({
      success: true,
      stats: stats.rows[0],
      trend: trend.rows.map((r) => ({
        ...r,
        turnout: r.marked ? Math.round((r.present / r.marked) * 100) : null,
      })),
      activity: activity.rows,
    });
  }),
);

// ===========================================================================
// Faculty approvals
// ===========================================================================

// @route   GET /inclass/admin/approvals?status=pending|approved|rejected
router.get(
  "/approvals",
  adminOnly,
  asyncHandler(async (req, res) => {
    const status = ["pending", "approved", "rejected"].includes(req.query.status) ? req.query.status : "pending";
    const college = req.scopeCollege;

    const [list, counts] = await Promise.all([
      pool.query(
        `SELECT u.id, u.name, u.email, u.mobile_number, u.country_code,
                COALESCE(c.name, u.college) AS college, COALESCE(d.name, u.department) AS department,
                u.employee_id, u.designation,
                u.passport_photo_url, u.approval_status, u.face_enrolled,
                u.rejection_reason, u.approved_at, u.created_at,
                a.name AS approved_by_name
           FROM users u
           LEFT JOIN users a ON a.id = u.approved_by
           LEFT JOIN colleges c ON c.id = u.college_id
           LEFT JOIN departments d ON d.id = u.department_id
          WHERE u.role = 'faculty' AND u.approval_status = $1
            AND u.registration_completed_at IS NOT NULL
            AND ($2::int IS NULL OR u.college_id = $2)
          ORDER BY u.created_at DESC
          LIMIT 500`,
        [status, college],
      ),
      pool.query(
        `SELECT approval_status, COUNT(*)::int AS n
           FROM users WHERE role = 'faculty' AND registration_completed_at IS NOT NULL
            AND ($1::int IS NULL OR college_id = $1)
          GROUP BY approval_status`,
        [college],
      ),
    ]);

    const byStatus = { pending: 0, approved: 0, rejected: 0 };
    counts.rows.forEach((r) => {
      byStatus[r.approval_status] = r.n;
    });

    res.json({
      success: true,
      status,
      users: list.rows.map((u) => ({ ...u, passport_photo_url: signMediaUrl(u.passport_photo_url) })),
      count: list.rowCount,
      counts: byStatus,
    });
  }),
);

// @route   PATCH /inclass/admin/users/:id/approval   { status, reason? }
router.patch(
  "/users/:id/approval",
  adminOnly,
  asyncHandler(async (req, res) => {
    const { status } = req.body;
    const reason = req.body.reason ? clip(req.body.reason, 300) : null;
    if (!["approved", "rejected"].includes(status)) {
      throw new ValidationError("Status must be 'approved' or 'rejected'.");
    }

    const result = await pool.query(
      `UPDATE users
          SET approval_status = $1::varchar,
              approved_by      = CASE WHEN $1::varchar = 'approved' THEN $3::int ELSE NULL END,
              approved_at      = CASE WHEN $1::varchar = 'approved' THEN CURRENT_TIMESTAMP ELSE NULL END,
              rejection_reason = CASE WHEN $1::varchar = 'rejected' THEN $4::text ELSE NULL END,
              updated_at       = CURRENT_TIMESTAMP
        WHERE id = $2 AND role = 'faculty' AND registration_completed_at IS NOT NULL
          AND ($5::int IS NULL OR college_id = $5)
        RETURNING id, name, email, approval_status, approved_at, rejection_reason`,
      [status, req.params.id, req.user.id, reason, req.scopeCollege],
    );
    if (result.rowCount === 0) throw new NotFoundError("Faculty account");

    await audit(req, status === "approved" ? "faculty.approve" : "faculty.reject", "user", Number(req.params.id), {
      email: result.rows[0].email,
      reason,
    });
    res.json({ success: true, user: result.rows[0] });
  }),
);

// ===========================================================================
// People
// ===========================================================================

// @route   GET /inclass/admin/users?role=&q=&status=active|disabled&college=&page=
router.get(
  "/users",
  adminOnly,
  asyncHandler(async (req, res) => {
    const role = ROLES.includes(req.query.role) ? req.query.role : "student";
    const q = clip(req.query.q, 100).toLowerCase();
    const status = ["active", "disabled"].includes(req.query.status) ? req.query.status : "all";
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = 50;
    const college = req.scopeCollege ?? (Number(req.query.college) || null);

    const params = [role, college];
    const where = ["u.role = $1", "($2::int IS NULL OR u.college_id = $2)", "u.registration_completed_at IS NOT NULL OR u.role = 'admin'"];
    if (q) {
      params.push(`%${q}%`);
      where.push(`(LOWER(u.name) LIKE $${params.length} OR LOWER(u.email) LIKE $${params.length}
                   OR LOWER(COALESCE(u.roll_no, '')) LIKE $${params.length} OR LOWER(COALESCE(u.employee_id, '')) LIKE $${params.length})`);
    }
    if (status === "active") where.push("u.is_active");
    if (status === "disabled") where.push("NOT u.is_active");
    if (req.query.department) {
      params.push(Number(req.query.department));
      where.push(`u.department_id = $${params.length}`);
    }

    const whereSql = where.map((w) => `(${w})`).join(" AND ");
    const [list, total] = await Promise.all([
      pool.query(
        `SELECT u.id, u.name, u.email, u.role, u.roll_no, u.employee_id, u.designation, u.section, u.semester,
                u.is_active, u.face_enrolled, u.approval_status, u.passport_photo_url, u.created_at,
                c.name AS college, d.name AS department,
                (SELECT MAX(created_at) FROM login_events le WHERE le.user_id = u.id) AS last_sign_in
           FROM users u
           LEFT JOIN colleges c ON c.id = u.college_id
           LEFT JOIN departments d ON d.id = u.department_id
          WHERE ${whereSql}
          ORDER BY u.is_active DESC, u.name
          LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
        params,
      ),
      pool.query(`SELECT COUNT(*)::int AS n FROM users u WHERE ${whereSql}`, params),
    ]);

    res.json({
      success: true,
      role,
      page,
      pageSize,
      total: total.rows[0].n,
      users: list.rows.map((u) => ({ ...u, passport_photo_url: signMediaUrl(u.passport_photo_url) })),
    });
  }),
);

// @route   GET /inclass/admin/users/:id   details, courses, recent sign-ins
router.get(
  "/users/:id",
  adminOnly,
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(
      `SELECT u.id, u.name, u.email, u.role, u.roll_no, u.employee_id, u.designation, u.section, u.semester,
              u.mobile_number, u.country_code, u.is_active, u.face_enrolled, u.approval_status,
              u.passport_photo_url, u.created_at, u.password_changed_at, u.college_id,
              c.name AS college, d.name AS department
         FROM users u
         LEFT JOIN colleges c ON c.id = u.college_id
         LEFT JOIN departments d ON d.id = u.department_id
        WHERE u.id = $1`,
      [Number(req.params.id)],
    );
    const user = rows[0];
    if (!user || (req.scopeCollege !== null && Number(user.college_id) !== Number(req.scopeCollege))) {
      throw new NotFoundError("User");
    }

    const [courses, signIns, history] = await Promise.all([
      user.role === "student"
        ? pool.query(
          `SELECT c.id, c.code, c.title, r.status,
                  (SELECT COUNT(*) FROM attendance a JOIN sessions s ON s.id = a.session_id
                    WHERE s.course_id = c.id AND a.student_id = $1 AND s.is_active = FALSE)::int AS held,
                  (SELECT COUNT(*) FROM attendance a JOIN sessions s ON s.id = a.session_id
                    WHERE s.course_id = c.id AND a.student_id = $1 AND s.is_active = FALSE
                      AND a.status IN ('present', 'late', 'excused'))::int AS attended
             FROM registrations r JOIN courses c ON c.id = r.course_id
            WHERE r.student_id = $1 ORDER BY c.code`,
          [user.id],
        )
        : user.role === "faculty"
          ? pool.query(
            `SELECT c.id, c.code, c.title, c.is_active,
                    (SELECT COUNT(*) FROM registrations r WHERE r.course_id = c.id AND r.status = 'approved')::int AS students,
                    (SELECT COUNT(*) FROM sessions s WHERE s.course_id = c.id)::int AS held
               FROM courses c WHERE c.faculty_id = $1 ORDER BY c.is_active DESC, c.code`,
            [user.id],
          )
          : Promise.resolve({ rows: [] }),
      pool.query(
        `SELECT device, ip_address, new_device, method, created_at
           FROM login_events WHERE user_id = $1 ORDER BY created_at DESC LIMIT 8`,
        [user.id],
      ),
      pool.query(
        `SELECT l.action, l.metadata, l.created_at, a.name AS actor_name
           FROM audit_logs l LEFT JOIN users a ON a.id = l.actor_id
          WHERE (l.target_type = 'user' AND l.target_id = $1) OR l.actor_id = $1
          ORDER BY l.created_at DESC LIMIT 10`,
        [user.id],
      ),
    ]);

    res.json({
      success: true,
      user: { ...user, passport_photo_url: signMediaUrl(user.passport_photo_url) },
      courses: courses.rows.map((c) =>
        user.role === "student" ? { ...c, percentage: c.held ? Math.round((c.attended / c.held) * 100) : null } : c,
      ),
      signIns: signIns.rows,
      history: history.rows,
    });
  }),
);

// @route   POST /inclass/admin/users/:id/status   { active: boolean, reason? }
router.post(
  "/users/:id/status",
  adminOnly,
  asyncHandler(async (req, res) => {
    const target = await loadManagedUser(req, req.params.id);
    const active = req.body?.active === true;
    const reason = clip(req.body?.reason, 300) || null;
    await pool.query("UPDATE users SET is_active = $2 WHERE id = $1", [target.id, active]);
    if (!active) await revokeAllSessions(target.id); // signs them out at once
    await audit(req, active ? "user.enable" : "user.disable", "user", target.id, { email: target.email, reason });
    res.json({
      success: true,
      message: active ? `${target.name} can sign in again.` : `${target.name} is disabled and signed out.`,
    });
  }),
);

// @route   POST /inclass/admin/users/:id/sign-out   (every device)
router.post(
  "/users/:id/sign-out",
  adminOnly,
  asyncHandler(async (req, res) => {
    const target = await loadManagedUser(req, req.params.id);
    await revokeAllSessions(target.id);
    await audit(req, "user.force_sign_out", "user", target.id, { email: target.email });
    res.json({ success: true, message: `${target.name} is signed out of every device.` });
  }),
);

// @route   POST /inclass/admin/users/:id/reset-face
//          Removes the stored face; they set it up again at their next sign-in.
router.post(
  "/users/:id/reset-face",
  adminOnly,
  asyncHandler(async (req, res) => {
    const target = await loadManagedUser(req, req.params.id);
    if (target.role === "admin") throw new ValidationError("Admin accounts don't use a face.");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("UPDATE users SET embedding = NULL, face_enrolled = FALSE WHERE id = $1", [target.id]);
      await client.query("UPDATE biometric_face SET is_active = FALSE WHERE user_id = $1", [target.id]).catch(() => { });
      await revokeAllSessions(target.id, client);
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK").catch(() => { });
      throw err;
    } finally {
      client.release();
    }
    await audit(req, "user.reset_face", "user", target.id, { email: target.email, reason: clip(req.body?.reason, 300) || null });
    res.json({
      success: true,
      message: `${target.name}'s face was removed. They'll set it up again the next time they sign in.`,
    });
  }),
);

// ===========================================================================
// Institution: colleges, departments, admins
// ===========================================================================

// @route   GET /inclass/admin/colleges   (institution admins see their own)
router.get(
  "/colleges",
  adminOnly,
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(
      `SELECT c.id, c.name, c.city, c.state, c.country, c.type, c.is_active, c.created_at,
              COALESCE((c.settings->>'student_alerts')::boolean, TRUE) AS student_alerts,
              (SELECT COUNT(*) FROM users u WHERE u.college_id = c.id AND u.role = 'student'
                 AND u.registration_completed_at IS NOT NULL)::int AS students,
              (SELECT COUNT(*) FROM users u WHERE u.college_id = c.id AND u.role = 'faculty'
                 AND u.registration_completed_at IS NOT NULL)::int AS faculty,
              (SELECT COUNT(*) FROM users u WHERE u.college_id = c.id AND u.role = 'admin')::int AS admins
         FROM colleges c
        WHERE ($1::int IS NULL OR c.id = $1)
        ORDER BY c.is_active DESC, c.name`,
      [req.scopeCollege],
    );
    res.json({ success: true, colleges: rows });
  }),
);

function readCollege(body = {}, partial = false) {
  const out = {};
  if (!partial || body.name !== undefined) {
    out.name = clip(body.name, 255);
    if (out.name.length < 3) throw new ValidationError("Give the institution's full name.");
  }
  ["city", "state", "country", "type"].forEach((key) => {
    if (body[key] !== undefined) out[key] = clip(body[key], 100) || null;
  });
  if (body.is_active !== undefined) out.is_active = Boolean(body.is_active);
  return out;
}

// @route   POST /inclass/admin/colleges   (InClass admins)
router.post(
  "/colleges",
  adminOnly,
  superOnly,
  asyncHandler(async (req, res) => {
    const v = readCollege(req.body);
    try {
      const { rows } = await pool.query(
        `INSERT INTO colleges (name, city, state, country, type)
         VALUES ($1, $2, $3, COALESCE($4, 'India'), COALESCE($5, 'University')) RETURNING *`,
        [v.name, v.city ?? null, v.state ?? null, v.country ?? null, v.type ?? null],
      );
      await audit(req, "college.create", "college", rows[0].id, { name: v.name });
      res.status(201).json({ success: true, college: rows[0] });
    } catch (err) {
      if (err.code === "23505") throw new ValidationError("An institution with this name already exists.");
      throw err;
    }
  }),
);

// @route   PATCH /inclass/admin/colleges/:id   (InClass admins)
router.patch(
  "/colleges/:id",
  adminOnly,
  superOnly,
  asyncHandler(async (req, res) => {
    const v = readCollege(req.body, true);
    const keys = Object.keys(v);
    if (!keys.length) throw new ValidationError("Nothing to change.");
    try {
      const { rows } = await pool.query(
        `UPDATE colleges SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(", ")} WHERE id = $1 RETURNING *`,
        [Number(req.params.id), ...keys.map((k) => v[k])],
      );
      if (!rows[0]) throw new NotFoundError("Institution");
      await audit(req, "college.update", "college", rows[0].id, v);
      res.json({ success: true, college: rows[0] });
    } catch (err) {
      if (err.code === "23505") throw new ValidationError("An institution with this name already exists.");
      throw err;
    }
  }),
);

// @route   PATCH /inclass/admin/colleges/:id/settings   { student_alerts: boolean }
//          InClass admins for any institution, institution admins for their own.
router.patch(
  "/colleges/:id/settings",
  adminOnly,
  asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (req.scopeCollege !== null && Number(req.scopeCollege) !== id) throw new NotFoundError("Institution");
    if (typeof req.body?.student_alerts !== "boolean") throw new ValidationError("Nothing to change.");
    const { rows } = await pool.query(
      `UPDATE colleges SET settings = COALESCE(settings, '{}'::jsonb) || jsonb_build_object('student_alerts', $2::boolean)
        WHERE id = $1 RETURNING id, name, settings`,
      [id, req.body.student_alerts],
    );
    if (!rows[0]) throw new NotFoundError("Institution");
    await audit(req, "college.settings", "college", id, { student_alerts: req.body.student_alerts });
    res.json({ success: true, college: rows[0] });
  }),
);

// @route   GET /inclass/admin/departments
router.get(
  "/departments",
  adminOnly,
  asyncHandler(async (req, res) => {
    const { rows } = await pool.query(
      `SELECT d.id, d.name, d.code, d.is_active,
              (SELECT COUNT(*) FROM users u WHERE u.department_id = d.id
                 AND u.registration_completed_at IS NOT NULL
                 AND ($1::int IS NULL OR u.college_id = $1))::int AS people
         FROM departments d
        ORDER BY d.is_active DESC, d.name`,
      [req.scopeCollege],
    );
    res.json({ success: true, departments: rows });
  }),
);

// @route   POST /inclass/admin/departments   { name, code }   (InClass admins)
router.post(
  "/departments",
  adminOnly,
  superOnly,
  asyncHandler(async (req, res) => {
    const name = clip(req.body?.name, 255);
    const code = clip(req.body?.code, 20).toUpperCase() || null;
    if (name.length < 2) throw new ValidationError("Give the department a name.");
    try {
      const { rows } = await pool.query(
        "INSERT INTO departments (name, code, description) VALUES ($1, $2, $1) RETURNING *",
        [name, code],
      );
      await audit(req, "department.create", "department", rows[0].id, { name, code });
      res.status(201).json({ success: true, department: rows[0] });
    } catch (err) {
      if (err.code === "23505") throw new ValidationError("A department with this name already exists.");
      throw err;
    }
  }),
);

// @route   PATCH /inclass/admin/departments/:id   { name?, code?, is_active? }   (InClass admins)
router.patch(
  "/departments/:id",
  adminOnly,
  superOnly,
  asyncHandler(async (req, res) => {
    const sets = [];
    const params = [Number(req.params.id)];
    if (req.body?.name !== undefined) {
      const name = clip(req.body.name, 255);
      if (name.length < 2) throw new ValidationError("Give the department a name.");
      params.push(name);
      sets.push(`name = $${params.length}`);
    }
    if (req.body?.code !== undefined) {
      params.push(clip(req.body.code, 20).toUpperCase() || null);
      sets.push(`code = $${params.length}`);
    }
    if (req.body?.is_active !== undefined) {
      params.push(Boolean(req.body.is_active));
      sets.push(`is_active = $${params.length}`);
    }
    if (!sets.length) throw new ValidationError("Nothing to change.");
    try {
      const { rows } = await pool.query(`UPDATE departments SET ${sets.join(", ")} WHERE id = $1 RETURNING *`, params);
      if (!rows[0]) throw new NotFoundError("Department");
      await audit(req, "department.update", "department", rows[0].id, req.body);
      res.json({ success: true, department: rows[0] });
    } catch (err) {
      if (err.code === "23505") throw new ValidationError("A department with this name already exists.");
      throw err;
    }
  }),
);

// @route   POST /inclass/admin/admins   { name, email, college_id|null }   (InClass admins)
//          Creates the account with a random password and emails them how to
//          set their own (Forgot password on the admin sign-in page).
router.post(
  "/admins",
  adminOnly,
  superOnly,
  asyncHandler(async (req, res) => {
    const name = clip(req.body?.name, 255);
    const email = String(req.body?.email || "").trim().toLowerCase();
    const collegeId = req.body?.college_id ? Number(req.body.college_id) : null;
    if (name.length < 2) throw new ValidationError("Enter the admin's name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ValidationError("Enter a valid email address.");

    let college = null;
    if (collegeId) {
      college = (await pool.query("SELECT id, name FROM colleges WHERE id = $1", [collegeId])).rows[0];
      if (!college) throw new ValidationError("Choose an institution.");
    }

    const existing = await pool.query("SELECT id, role FROM users WHERE LOWER(email) = $1", [email]);
    if (existing.rowCount) {
      throw new ValidationError(`This email already has a ${existing.rows[0].role} account. Use another email.`);
    }

    const randomPassword = crypto.randomBytes(24).toString("base64url");
    const { rows } = await pool.query(
      `INSERT INTO users (name, email, password, role, college_id, college, approval_status,
                          registration_completed_at, email_verified_at, is_active)
       VALUES ($1, $2, $3, 'admin', $4, $5, 'approved', NOW(), NOW(), TRUE)
       RETURNING id, name, email, college_id`,
      [name, email, await bcrypt.hash(randomPassword, 12), college?.id ?? null, college?.name ?? null],
    );

    const site = (process.env.FRONTEND_URL || process.env.CLIENT_URL || "https://inclass.siddharthp.com").split(",")[0].trim();
    const invite = await sendAdminInvite({
      to: email,
      name,
      scopeLabel: college ? `admin for ${college.name}` : "InClass admin for every institution",
      loginUrl: `${site.replace(/\/$/, "")}/inclass/admin/login`,
    });

    await audit(req, "admin.create", "user", rows[0].id, { email, college: college?.name || "all" });
    res.status(201).json({
      success: true,
      admin: rows[0],
      emailed: invite.success,
      message: invite.success
        ? `${name} was emailed how to set a password.`
        : `Account created, but the email couldn't be sent. Ask ${name} to use "Forgot password" on the admin sign-in page.`,
    });
  }),
);

// ===========================================================================
// Reports
// ===========================================================================

// @route   GET /inclass/admin/reports?from=YYYY-MM-DD&to=YYYY-MM-DD&college=
//          Attendance by department and by course, and every student below
//          the minimum, for classes held in the date range.
router.get(
  "/reports",
  adminOnly,
  asyncHandler(async (req, res) => {
    const college = req.scopeCollege ?? (Number(req.query.college) || null);
    const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ""));
    const from = isDate(req.query.from) ? req.query.from : null;
    const to = isDate(req.query.to) ? req.query.to : null;
    const t = Number(process.env.ATTENDANCE_THRESHOLD || 75);
    const params = [college, from, to];

    // one row per (student, course) for classes in range
    const base = `
      WITH marks AS (
        SELECT a.student_id, s.course_id, a.status
          FROM attendance a
          JOIN sessions s ON s.id = a.session_id AND s.is_active = FALSE
          JOIN courses c  ON c.id = s.course_id
          JOIN users f    ON f.id = c.faculty_id
         WHERE ($1::int IS NULL OR f.college_id = $1)
           AND ($2::date IS NULL OR s.started_at >= ($2::date::timestamp AT TIME ZONE 'Asia/Kolkata'))
           AND ($3::date IS NULL OR s.started_at < (($3::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata'))
      ),
      per AS (
        SELECT student_id, course_id, COUNT(*)::int AS held,
               COUNT(*) FILTER (WHERE status IN ('present', 'late', 'excused'))::int AS attended
          FROM marks GROUP BY student_id, course_id
      )`;

    const [departments, courses, low] = await Promise.all([
      pool.query(
        `${base}
         SELECT COALESCE(d.name, 'No department') AS name,
                COUNT(DISTINCT per.student_id)::int AS students,
                SUM(per.held)::int AS marks,
                SUM(per.attended)::int AS attended,
                ROUND(100.0 * SUM(per.attended) / NULLIF(SUM(per.held), 0))::int AS pct,
                COUNT(DISTINCT per.student_id) FILTER (WHERE 100.0 * per.attended / NULLIF(per.held, 0) < ${t})::int AS low_students
           FROM per JOIN users u ON u.id = per.student_id
           LEFT JOIN departments d ON d.id = u.department_id
          GROUP BY d.name ORDER BY pct NULLS LAST, name`,
        params,
      ),
      pool.query(
        `${base}
         SELECT c.id, c.code, c.title, f.name AS faculty,
                (SELECT COUNT(*) FROM sessions s WHERE s.course_id = c.id AND s.is_active = FALSE
                   AND ($2::date IS NULL OR s.started_at >= ($2::date::timestamp AT TIME ZONE 'Asia/Kolkata'))
                   AND ($3::date IS NULL OR s.started_at < (($3::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata')))::int AS classes,
                COUNT(DISTINCT per.student_id)::int AS students,
                ROUND(100.0 * SUM(per.attended) / NULLIF(SUM(per.held), 0))::int AS pct,
                COUNT(*) FILTER (WHERE 100.0 * per.attended / NULLIF(per.held, 0) < ${t})::int AS low_students
           FROM per JOIN courses c ON c.id = per.course_id JOIN users f ON f.id = c.faculty_id
          GROUP BY c.id, c.code, c.title, f.name ORDER BY pct NULLS LAST, c.code`,
        params,
      ),
      pool.query(
        `${base}
         SELECT u.id AS student_id, u.name, u.roll_no, u.email, d.name AS department,
                c.code, c.title, per.attended, per.held,
                ROUND(100.0 * per.attended / NULLIF(per.held, 0))::int AS pct
           FROM per
           JOIN users u ON u.id = per.student_id
           JOIN courses c ON c.id = per.course_id
           LEFT JOIN departments d ON d.id = u.department_id
          WHERE 100.0 * per.attended / NULLIF(per.held, 0) < ${t}
          ORDER BY pct, u.name LIMIT 2000`,
        params,
      ),
    ]);

    res.json({
      success: true,
      threshold: t,
      from,
      to,
      departments: departments.rows,
      courses: courses.rows,
      low: low.rows,
    });
  }),
);

// ===========================================================================
// Messages from the public site's forms (InClass admins only)
// ===========================================================================

// @route   GET /inclass/admin/messages?status=new|read|done&kind=&q=
router.get(
  "/messages",
  adminOnly,
  superOnly,
  asyncHandler(async (req, res) => {
    const status = ["new", "read", "done"].includes(req.query.status) ? req.query.status : null;
    const kind = ["contact", "report", "support", "newsletter", "job"].includes(req.query.kind) ? req.query.kind : null;
    const q = String(req.query.q || "").trim().slice(0, 100);
    const { rows } = await pool.query(
      `SELECT m.id, m.kind, m.name, m.email, m.phone, m.subject, m.message, m.details, m.status,
              m.created_at, m.handled_at, h.name AS handled_by_name
         FROM contact_messages m
         LEFT JOIN users h ON h.id = m.handled_by
        WHERE ($1::text IS NULL OR m.status = $1)
          AND ($2::text IS NULL OR m.kind = $2)
          AND ($3::text = '' OR m.email ILIKE '%' || $3 || '%' OR m.name ILIKE '%' || $3 || '%'
               OR m.subject ILIKE '%' || $3 || '%' OR m.message ILIKE '%' || $3 || '%')
        ORDER BY m.created_at DESC
        LIMIT 300`,
      [status, kind, q],
    );
    const counts = await pool.query(
      `SELECT COUNT(*) FILTER (WHERE status = 'new')::int AS new,
              COUNT(*) FILTER (WHERE kind = 'newsletter')::int AS subscribers
         FROM contact_messages`,
    );
    res.json({ success: true, messages: rows, counts: counts.rows[0] });
  }),
);

// @route   PATCH /inclass/admin/messages/:id   { status: new|read|done }
router.patch(
  "/messages/:id",
  adminOnly,
  superOnly,
  asyncHandler(async (req, res) => {
    const status = req.body?.status;
    if (!["new", "read", "done"].includes(status)) throw new ValidationError("Unknown status.");
    const { rows } = await pool.query(
      `UPDATE contact_messages
          SET status = $2::text,
              handled_by = CASE WHEN $2::text = 'new' THEN NULL ELSE $3::int END,
              handled_at = CASE WHEN $2::text = 'new' THEN NULL ELSE CURRENT_TIMESTAMP END
        WHERE id = $1
        RETURNING id, status`,
      [Number(req.params.id) || 0, status, req.user.id],
    );
    if (!rows[0]) throw new NotFoundError("Message");
    res.json({ success: true, message: rows[0] });
  }),
);

// ===========================================================================
// Activity (audit log)
// ===========================================================================

// @route   GET /inclass/admin/audit?action=&q=&from=&to=&page=&limit=
router.get(
  "/audit",
  adminOnly,
  asyncHandler(async (req, res) => {
    const limit = Math.min(5000, Math.max(1, Number(req.query.limit) || 50));
    const page = Math.max(1, Number(req.query.page) || 1);
    const params = [req.scopeCollege];
    const where = ["($1::int IS NULL OR a.college_id = $1 OR t.college_id = $1)"];
    if (req.query.action) {
      params.push(`${clip(req.query.action, 40)}%`);
      where.push(`l.action LIKE $${params.length}`);
    }
    if (req.query.q) {
      params.push(`%${clip(req.query.q, 100).toLowerCase()}%`);
      where.push(`(LOWER(COALESCE(a.name, '')) LIKE $${params.length} OR LOWER(COALESCE(t.name, '')) LIKE $${params.length}
                   OR LOWER(COALESCE(a.email, '')) LIKE $${params.length} OR LOWER(COALESCE(t.email, '')) LIKE $${params.length})`);
    }
    if (req.query.from) {
      params.push(req.query.from);
      where.push(`l.created_at >= $${params.length}::date`);
    }
    if (req.query.to) {
      params.push(req.query.to);
      where.push(`l.created_at < ($${params.length}::date + INTERVAL '1 day')`);
    }

    const sql = `FROM audit_logs l
                 LEFT JOIN users a ON a.id = l.actor_id
                 LEFT JOIN users t ON t.id = l.target_id AND l.target_type = 'user'
                WHERE ${where.join(" AND ")}`;
    const [list, total] = await Promise.all([
      pool.query(
        `SELECT l.id, l.action, l.target_type, l.target_id, l.metadata, l.ip_address, l.created_at,
                a.name AS actor_name, a.email AS actor_email, a.role AS actor_role,
                t.name AS target_name, t.email AS target_email
         ${sql}
         ORDER BY l.created_at DESC
         LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
        params,
      ),
      pool.query(`SELECT COUNT(*)::int AS n ${sql}`, params),
    ]);
    res.json({ success: true, page, limit, total: total.rows[0].n, logs: list.rows });
  }),
);

module.exports = router;